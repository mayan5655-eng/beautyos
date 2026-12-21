// "512 פרוטוקולים" sold on its own (lib/bookSale.ts, owner decisions 2026-12-16): the whole flow against in-memory stand-ins for the
// database, auth and Grow. What must hold: the book opens only after Grow confirms THIS payment (process id + amount + paid + this
// environment's marker); a refused, forged or other-environment callback grants nothing; the password is chosen once; the manual grant
// works by email and for a paid row that could not be linked; and nothing changes for paying businesses or trial accounts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  startPurchase, applyBookNotification, welcomeState, claimBookAccount, hasBookAccess, manualGrant, buildBookProcessFields,
  bookSaleEnabled, bookMarker, BOOK_PRICE, BOOK_LIST_PRICE, hashClaimToken,
  type BookPurchase, type BookRepo, type BookAccounts, type BookGrow, type BookStatus,
} from './lib/bookSale.ts';
import { BOOK_COPY } from './lib/bookSaleCopy.ts';

const raw = (f: string) => fs.readFileSync(f, { encoding: 'utf8', raw: true } as never).toString().replace(/\r\n/g, '\n');
let n = 0;
const ok = async (name: string, fn: () => unknown) => { await fn(); n++; console.log('ok -', name); };

function memRepo() {
  const rows = new Map<string, BookPurchase>();
  let seq = 0;
  const repo: BookRepo = {
    async insert(row) { const id = `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`; const r = { ...row, id } as BookPurchase; rows.set(id, r); return { ...r }; },
    async get(id) { const r = rows.get(id); return r ? { ...r } : null; },
    async update(id, patch, only?: BookStatus[]) { const r = rows.get(id); if (!r || (only && !only.includes(r.status))) return null; Object.assign(r, patch); return { ...r }; },
    async claim(id, at) { const r = rows.get(id); if (!r || r.status !== 'granted' || r.claimed_at) return false; r.claimed_at = at; return true; },
    async grantedFor(userId) { return [...rows.values()].some((r) => r.user_id === userId && r.status === 'granted'); },
    async list() { return [...rows.values()]; },
  };
  return { rows, repo };
}
function memAccounts(existingEmails: string[] = []) {
  const users = new Map<string, string>(existingEmails.map((e, i) => [e, `old-user-${i}`]));
  const passwords = new Map<string, string>();
  let made = 0;
  const accounts: BookAccounts = {
    async findOrCreate(email) {
      if (users.has(email)) return { userId: users.get(email)!, existing: true, tenantId: null };
      const id = `new-user-${++made}`; users.set(email, id); return { userId: id, existing: false, tenantId: `tenant-of-${id}` };
    },
    async setPassword(userId, pw) { passwords.set(userId, pw); },
  };
  return { users, passwords, accounts, made: () => made };
}
function memGrow() {
  const calls: [string, string][][] = []; const approved: string[] = [];
  const grow: BookGrow = {
    async createProcess(f) { calls.push(f); return { ok: true, processId: `proc${calls.length}`, url: `https://sandbox.meshulam.co.il/pay/${calls.length}` }; },
    async approve(nn) { approved.push(nn.transactionId); },
  };
  return { calls, approved, grow };
}
const creds = { apiKey: 'k', pageCode: 'pc', apiBase: 'https://sandbox.meshulam.co.il/api/light/server/1.0', userId: 'her-grow-user' };
const marker = bookMarker('sandbox');
const notice = (processId: string, sum: number, statusCode = '2', cField2 = marker) => ({
  'data[processId]': processId, 'data[transactionId]': 'tx1', 'data[sum]': String(sum), 'data[statusCode]': statusCode,
  'data[asmachta]': '123456', 'data[customFields][cField2]': cField2,
});
const buy = { email: 'Dana@Example.com', fullName: 'דנה כהן', phone: '050-1234567', lang: 'ar', origin: 'https://kalmea.app' };

await ok('prices are the owner\'s: 149 launch, 179 regular, shown as such in all three languages', () => {
  assert.equal(BOOK_PRICE, 149); assert.equal(BOOK_LIST_PRICE, 179);
  assert.equal(BOOK_COPY.price.he, '149 ₪'); assert.equal(BOOK_COPY.listPrice.he, 'במקום 179 ₪');
  assert.match(BOOK_COPY.listPrice.ar, /179/); assert.match(BOOK_COPY.listPrice.en, /179/);
  for (const [k, e] of Object.entries(BOOK_COPY)) {
    for (const l of ['he', 'ar', 'en'] as const) assert.ok(e[l] && e[l].trim(), `${k}.${l}`);
    assert.ok(!/[֐-׿]/.test(e.ar) && !/[֐-׿]/.test(e.en), `${k}: no Hebrew in ar/en`);
  }
});

await ok('no credit is promised anywhere (owner: "לא אין זיכוי"), only "joining now includes the book"', () => {
  const all = Object.values(BOOK_COPY).flatMap((e) => [e.he, e.ar, e.en]).join('\n');
  assert.doesNotMatch(all, /זיכוי|קיזוז|\bcredit|رصيد/i);
  assert.equal(BOOK_COPY.join.he, 'מצטרפת ל-Kalmea עכשיו? הספר כלול.');
});

await ok('the sale is off unless BOOK_SALE_ENABLED is on', () => {
  assert.equal(bookSaleEnabled({}), false);
  assert.equal(bookSaleEnabled({ BOOK_SALE_ENABLED: '0' }), false);
  assert.equal(bookSaleEnabled({ BOOK_SALE_ENABLED: '1' }), true);
  for (const f of ['app/protocols/page.tsx', 'app/protocols/ar/page.tsx', 'app/protocols/en/page.tsx', 'app/api/book-sale/start/route.ts']) {
    assert.match(raw(f), /bookSaleEnabled\(\)/, f);
  }
});

await ok('start: one payment of 149 on HER Grow account, chargeType 1, no saved card, this environment\'s marker', async () => {
  const { repo, rows } = memRepo(); const g = memGrow();
  const r = await startPurchase(buy, { repo, grow: g.grow, creds, marker });
  assert.ok(r.ok);
  const f = Object.fromEntries(g.calls[0]);
  assert.equal(f.userId, 'her-grow-user'); assert.equal(f.pageCode, 'pc'); assert.equal(f.chargeType, '1'); assert.equal(f.sum, '149.00');
  assert.equal(f.paymentNum, '1'); assert.equal(f.cField2, 'book512s'); assert.ok(!('saveCardToken' in f));
  assert.equal(f['pageField[email]'], 'dana@example.com'); assert.equal(f['pageField[phone]'], '0501234567');
  assert.match(f.successUrl, /^https:\/\/kalmea\.app\/protocols\/welcome\/ar\?p=[0-9a-f-]{36}&k=[0-9a-f]{48}$/);
  assert.match(f.notifyUrl, /^https:\/\/kalmea\.app\/api\/book-sale\/notify\?p=/);
  const row = [...rows.values()][0];
  assert.equal(row.status, 'pending'); assert.equal(row.process_id, 'proc1'); assert.equal(row.amount, 149);
  const token = new URL(f.successUrl).searchParams.get('k')!;
  assert.equal(row.claim_hash, hashClaimToken(token), 'only the hash of the token is stored');
});

await ok('start refuses bad input before anything is stored or opened', async () => {
  const { repo, rows } = memRepo(); const g = memGrow();
  assert.deepEqual(await startPurchase({ ...buy, email: 'x' }, { repo, grow: g.grow, creds, marker }), { ok: false, reason: 'email' });
  assert.deepEqual(await startPurchase({ ...buy, fullName: ' ' }, { repo, grow: g.grow, creds, marker }), { ok: false, reason: 'name' });
  assert.deepEqual(await startPurchase({ ...buy, phone: '03-1234567' }, { repo, grow: g.grow, creds, marker }), { ok: false, reason: 'phone' });
  assert.equal(rows.size, 0); assert.equal(g.calls.length, 0);
});

async function started() {
  const m = memRepo(); const a = memAccounts(); const g = memGrow();
  await startPurchase(buy, { repo: m.repo, grow: g.grow, creds, marker });
  const row = [...m.rows.values()][0];
  const k = new URL(Object.fromEntries(g.calls[0]).successUrl).searchParams.get('k')!;
  return { ...m, ...a, ...g, row, k, d: { repo: m.repo, accounts: a.accounts, grow: g.grow, marker } };
}

await ok('nothing opens before Grow confirms: the welcome page waits', async () => {
  const s = await started();
  assert.deepEqual(await welcomeState(s.row.id, s.k, s.repo), { state: 'waiting' });
  assert.equal(await hasBookAccess('new-user-1', s.repo), false);
});

await ok('a refused payment (statusCode 3) grants nothing', async () => {
  const s = await started();
  assert.equal(await applyBookNotification(s.row.id, notice('proc1', 149, '3'), s.d), 'failed');
  assert.equal(s.rows.get(s.row.id)!.status, 'failed'); assert.equal(s.made(), 0, 'no account made');
  assert.deepEqual(await welcomeState(s.row.id, s.k, s.repo), { state: 'failed' });
});

await ok('a forged callback grants nothing: wrong process, wrong amount, other environment, unknown purchase', async () => {
  const s = await started();
  assert.equal(await applyBookNotification(s.row.id, notice('procX', 149), s.d), 'mismatch');
  assert.equal(await applyBookNotification(s.row.id, notice('proc1', 1), s.d), 'mismatch');
  assert.equal(await applyBookNotification(s.row.id, notice('proc1', 149, '2', 'book512p'), s.d), 'mismatch', 'a production marker on a sandbox deployment');
  assert.equal(await applyBookNotification('00000000-0000-4000-8000-999999999999', notice('proc1', 149), s.d), 'unknown');
  assert.equal(await applyBookNotification(s.row.id, {}, s.d), 'ignored');
  assert.equal(s.rows.get(s.row.id)!.status, 'pending'); assert.equal(s.made(), 0); assert.deepEqual(s.approved, []);
});

await ok('a confirmed payment grants the book to a NEW account, marks its business book-only, approves once', async () => {
  const s = await started();
  assert.equal(await applyBookNotification(s.row.id, notice('proc1', 149), s.d), 'granted');
  const r = s.rows.get(s.row.id)!;
  assert.equal(r.status, 'granted'); assert.equal(r.user_id, 'new-user-1'); assert.equal(r.existing_user, false);
  assert.equal(r.tenant_id, 'tenant-of-new-user-1'); assert.equal(r.transaction_id, 'tx1'); assert.equal(r.asmachta, '123456');
  assert.deepEqual(s.approved, ['tx1']);
  assert.equal(await hasBookAccess('new-user-1', s.repo), true);
  // Grow retries the same callback: nothing changes, no second account.
  assert.equal(await applyBookNotification(s.row.id, notice('proc1', 149), s.d), 'already');
  assert.equal(s.made(), 1);
});

await ok('the password is chosen once, with the token only', async () => {
  const s = await started();
  await applyBookNotification(s.row.id, notice('proc1', 149), s.d);
  assert.deepEqual(await welcomeState(s.row.id, s.k, s.repo), { state: 'choose-password', email: 'dana@example.com', lang: 'ar', paid: 149 }, 'paid: what Grow charged, for the pixel Purchase event');
  assert.deepEqual(await welcomeState(s.row.id, 'f'.repeat(48), s.repo), { state: 'invalid' });
  assert.deepEqual(await claimBookAccount(s.row.id, s.k, 'short', s.d), { ok: false, reason: 'password' });
  assert.deepEqual(await claimBookAccount(s.row.id, 'f'.repeat(48), 'a-good-password', s.d), { ok: false, reason: 'invalid' });
  assert.deepEqual(await claimBookAccount(s.row.id, s.k, 'a-good-password', s.d), { ok: true, email: 'dana@example.com' });
  assert.equal(s.passwords.get('new-user-1'), 'a-good-password');
  assert.deepEqual(await claimBookAccount(s.row.id, s.k, 'another-password', s.d), { ok: false, reason: 'used' });
  assert.equal(s.passwords.get('new-user-1'), 'a-good-password');
  assert.equal((await welcomeState(s.row.id, s.k, s.repo)).state, 'login');
});

await ok('an EXISTING Kalmea account gets the book added and keeps its own password; its business is not touched', async () => {
  const m = memRepo(); const a = memAccounts(['dana@example.com']); const g = memGrow();
  await startPurchase(buy, { repo: m.repo, grow: g.grow, creds, marker });
  const row = [...m.rows.values()][0];
  assert.equal(await applyBookNotification(row.id, notice('proc1', 149), { repo: m.repo, accounts: a.accounts, grow: g.grow, marker }), 'granted');
  const r = m.rows.get(row.id)!;
  assert.equal(r.existing_user, true); assert.equal(r.tenant_id ?? null, null, 'her own business never becomes book-only');
  const k = new URL(Object.fromEntries(g.calls[0]).successUrl).searchParams.get('k')!;
  assert.equal((await welcomeState(row.id, k, m.repo)).state, 'login');
  assert.deepEqual(await claimBookAccount(row.id, k, 'a-good-password', { repo: m.repo, accounts: a.accounts }), { ok: false, reason: 'used' });
  assert.equal(a.passwords.size, 0);
});

await ok('a paid row whose account could not be made goes to her review list, and her grant opens it', async () => {
  const s = await started();
  const broken: BookAccounts = { async findOrCreate() { throw new Error('auth down'); }, async setPassword() {} };
  assert.equal(await applyBookNotification(s.row.id, notice('proc1', 149), { ...s.d, accounts: broken }), 'needs_review');
  assert.equal(s.rows.get(s.row.id)!.status, 'needs_review');
  assert.deepEqual(s.approved, ['tx1'], 'the money is approved even so: she was charged');
  assert.deepEqual(await welcomeState(s.row.id, s.k, s.repo), { state: 'review', paid: 149 }, 'paid even before the account is linked');
  const g = await manualGrant({ purchaseId: s.row.id, adminId: 'admin', origin: 'https://kalmea.app' }, { repo: s.repo, accounts: s.accounts });
  assert.ok(g.ok && /\/protocols\/welcome\/ar\?p=/.test(g.welcomeUrl));
  assert.equal(s.rows.get(s.row.id)!.status, 'granted');
});

await ok('manual grant by email: a new account and a link to choose a password; a new link later still lets it choose', async () => {
  const m = memRepo(); const a = memAccounts();
  const g = await manualGrant({ email: 'Rana@x.co', lang: 'en', adminId: 'admin', origin: 'https://kalmea.app' }, { repo: m.repo, accounts: a.accounts });
  assert.ok(g.ok);
  if (!g.ok) return;
  const row = m.rows.get(g.purchaseId)!;
  assert.equal(row.source, 'manual'); assert.equal(row.amount, 0); assert.equal(row.status, 'granted'); assert.equal(row.tenant_id, 'tenant-of-new-user-1');
  const k = new URL(g.welcomeUrl).searchParams.get('k')!;
  const ws = await welcomeState(g.purchaseId, k, m.repo);
  assert.equal(ws.state, 'choose-password');
  assert.equal((ws as { paid?: number }).paid, undefined, 'a manual grant is not a sale: no pixel Purchase');
  const again = await manualGrant({ purchaseId: g.purchaseId, adminId: 'admin', origin: 'https://kalmea.app' }, { repo: m.repo, accounts: a.accounts });
  assert.ok(again.ok && again.existing === false);
  assert.equal((await welcomeState(g.purchaseId, k, m.repo)).state, 'invalid', 'the old link stops working');
  assert.equal(m.rows.get(g.purchaseId)!.tenant_id, 'tenant-of-new-user-1');
  assert.deepEqual(await manualGrant({ email: 'nope', adminId: 'a', origin: 'x' }, { repo: m.repo, accounts: a.accounts }), { ok: false, reason: 'email' });
});

await ok('access fails closed: no user, or a read error, is no purchase', async () => {
  assert.equal(await hasBookAccess(null, { async grantedFor() { return true; } }), false);
  assert.equal(await hasBookAccess('u', { async grantedFor() { throw new Error('table missing'); } }), false);
});

await ok('buildBookProcessFields carries only Grow-safe text', () => {
  const f = Object.fromEntries(buildBookProcessFields(creds, { amount: 149, fullName: 'דנה כהן', phone: '0501234567', email: 'd@x.co', successUrl: 's', cancelUrl: 'c', notifyUrl: 'n', purchaseId: 'ab-cd', marker }));
  assert.equal(f.description, '512 פרוטוקולים'); assert.equal(f.cField1, 'abcd');
});

await ok('wiring: the notify route checks Grow\'s addresses and is not behind the sale switch; the grant route is admin-only', () => {
  const nt = raw('app/api/book-sale/notify/route.ts');
  assert.match(nt, /ipCheckEnforced\(/); assert.doesNotMatch(nt, /bookSaleEnabled/);
  assert.match(raw('app/api/book-sale/grant/route.ts'), /requirePlatformAdmin\(\)/);
  assert.match(raw('app/dashboard/owner/book/page.tsx'), /requireOwner\(\)/);
});

await ok('a book-only business: no booking page, not a sign-up, and the app sends her to the book', () => {
  assert.match(raw('lib/tenantActive.ts'), /isBookOnlyTenant\(admin as never, tenantId\)/);
  assert.match(raw('lib/subscribersData.ts'), /!bookOnly\.has\(t\.id\)/);
  assert.match(raw('app/dashboard/owner/loader.ts'), /!bookOnly\.has\(t\.id\)/);
  const app = raw('app/beautyos.jsx');
  const i = app.indexOf('/api/book-sale/mine'); const j = app.indexOf('router.replace("/onboarding"); return;');
  assert.ok(i > 0 && j > i, 'asked on the new-account path, before onboarding');
});

await ok('the live 1 ₪ test is admin only, charges TEST_AMOUNT through the same checked flow, and leaves the public page off', () => {
  const r = raw('app/api/book-sale/test/route.ts');
  assert.ok(r.indexOf('requirePlatformAdmin()') < r.indexOf('startPurchase('), 'admin check first');
  assert.match(r, /const TEST_AMOUNT = 1;/);
  assert.match(r, /amount: TEST_AMOUNT/);
  assert.doesNotMatch(r, /bookSaleEnabled\(/);
});

await ok('the public sale page previews only a free sample protocol, never paid content', async () => {
  const { SAMPLE_IDS } = await import('./lib/protocolBook.ts');
  const page = fs.readFileSync('app/protocols/SalePage.tsx', 'utf8');
  const used = [...page.matchAll(/data\/protocol-book\/(?:he|ar|en)\/([\w-]+)\.json/g)].map((m) => m[1]);
  assert.ok(used.length > 0);
  for (const id of used) assert.ok(SAMPLE_IDS.includes(id), `${id} is not a free sample`);
});

await ok('the sale page states the problem, then answers it from the free sample (pregnancy row, when not to treat, doctor)', async () => {
  const page = fs.readFileSync('app/protocols/SalePage.tsx', 'utf8');
  assert.ok(fs.existsSync('public/book/face-massage-map.webp'));
  for (const id of ['book-sale-pain', 'book-sale-steps', 'book-sale-preview-pregnancy', 'book-sale-preview-adjust', 'book-sale-cost', 'book-sale-sticky']) assert.match(page, new RegExp(`data-testid="${id}"`), id);
  assert.ok(page.indexOf('book-sale-pain') < page.indexOf('book-sale-steps'), 'problem before the solution');
  for (const l of ['he', 'ar', 'en']) {
    const p = JSON.parse(fs.readFileSync(`data/protocol-book/${l}/06-01-lactic-first-peel.json`, 'utf8'));
    assert.match(p.glance[3][0], /הריון|الحمل|[Pp]regnan/, `${l}: glance[3] is the pregnancy row`);
    assert.ok(p.contra.items.length >= 3 && p.steps.length && p.after.items.length >= 2 && p.doctor && p.adjust.rows.length >= 9, l);
  }
  assert.equal(BOOK_COPY.heroTitle.he, 'מול כל לקוחה, את יודעת בדיוק מה לעשות.');
});

console.log(`${n} ok`);
