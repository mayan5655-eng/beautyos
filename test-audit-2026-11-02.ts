// The ten-roles audit of 2026-11-02: each fix pinned by the failure it prevents.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

let n = 0;
const ok = async (name: string, fn: () => unknown | Promise<unknown>) => { await fn(); n++; console.log('ok -', name); };
const src = (p: string) => readFileSync(p, 'utf8');

// ── security ─────────────────────────────────────────────────────────────────

await ok('the per-payment Grow callbacks accept only Grow addresses: the ?t= token is also in the client\'s /pay link', () => {
  for (const f of ['app/api/grow/notify/route.ts', 'app/api/grow/invoice/route.ts']) {
    const s = src(f);
    const post = s.indexOf('export async function POST');
    const gate = s.indexOf('ipCheckEnforced() && !ipAllowed(ip)', post);
    const work = Math.min(...['applyNotification(', 'applyInvoice('].map((k) => s.indexOf(k, post)).filter((i) => i > 0));
    assert.ok(gate > post && gate < work, `${f}: the address check runs before anything is read or written`);
    assert.ok(s.includes("status: 403"), `${f}: refused with 403`);
  }
});

await ok('a legal document reads the client only within the receipt\'s own business', () => {
  assert.match(src('lib/legalReceipts/service.js'), /from\("clients"\)\.select\("name, phone, email"\)\.eq\("tenant_id", tenantId\)\.eq\("id", receipt\.client_id\)/);
});

await ok('a card charge refuses a client or appointment id of another business', () => {
  const s = src('app/api/grow/charge/route.ts');
  assert.match(s, /from\('clients'\)\.select\('id'\)\.eq\('tenant_id', c\.tenantId\)\.eq\('id', clientId\)/);
  assert.match(s, /from\('appointments'\)\.select\('id'\)\.eq\('tenant_id', c\.tenantId\)\.eq\('id', appointmentId\)/);
  assert.ok(s.indexOf("'הלקוחה או התור לא נמצאו'") < s.indexOf('createCharge('), 'checked before the payment is created');
});

await ok('the waitlist answers the same whether the phone was already waiting (no "is this number on the list" oracle), and shows the privacy notice', () => {
  const route = src('app/api/waitlist/join/route.js');
  assert.ok(!/already:\s*true/.test(route), 'no "already" answer');
  assert.match(src('app/WaitlistJoin.jsx'), /href="\/privacy"/);
});

await ok('the receipts same-business trigger is written as a file (never run from here)', () => {
  const sql = src('supabase/migrations/receipts_client_same_tenant_2026-11-02.sql');
  assert.match(sql, /create trigger receipts_client_same_tenant/);
  assert.match(sql, /before insert or update of client_id on public\.receipts/);
});

// ── reminders ────────────────────────────────────────────────────────────────

await ok('a queued reminder never says "מחר" by itself: it may go out on the day; the browser copies pick the day word from the date', () => {
  const cron = src('lib/reminders/dailyReminders.js');
  assert.ok(!/תזכורת לתור שלך ב\$\{businessName\} מחר/.test(cron), 'no fixed "מחר" in the queued text');
  const app = src('app/beautyos.jsx');
  assert.ok(!/תזכורת לתור שלך ב\$\{businessName\} מחר/.test(app), 'no fixed "מחר" in the browser copies');
  assert.equal((app.match(/msgHebrewDate\(/g) || []).length >= 2, true, 'a Hebrew date, never "2026-11-03"');
});

await ok('the day word is computed from the date', async () => {
  const app = src('app/beautyos.jsx');
  const body = app.slice(app.indexOf('function dayWordFor'), app.indexOf('function dayWordFor') + 400);
  assert.match(body, /diff === 0 \? " היום" : diff === 1 \? " מחר" : ""/);
});

await ok('queuedByTenant counts what each business must send herself', async () => {
  const { queuedByTenant } = await import('./lib/reminders/dailyReminders.js');
  const m = queuedByTenant([
    { tenantId: 'a', status: 'ממתין לשליחה ידנית' }, { tenantId: 'a', status: 'ממתין לשליחה ידנית' },
    { tenantId: 'b', status: 'נשלח' }, { tenantId: 'c', status: 'כבר נשלח' }, { tenantId: 'd', status: 'ממתין לשליחה ידנית' },
  ]);
  assert.deepEqual([...m.entries()], [['a', 2], ['d', 1]]);
  const route = src('app/api/send-reminders/route.js');
  assert.match(route, /kind: "reminders_ready"/);
  assert.ok(route.indexOf('queuedByTenant(run.results)') > route.indexOf('runDailyReminders('), 'after the run');
});

await ok('one reminder per appointment and day, whichever button sent it: claim taken, other queued copies dismissed', async () => {
  const { markReminderHandled } = await import('./lib/reminders/handled.js');
  const calls: Record<string, unknown>[] = [];
  const chain = (rec: Record<string, unknown>) => {
    const c: Record<string, unknown> = {};
    for (const k of ['update', 'eq', 'neq', 'like']) c[k] = (...a: unknown[]) => { (rec[k] as unknown[] | undefined) ? (rec[k] as unknown[]).push(a) : (rec[k] = [a]); return c; };
    c.select = async () => ({ data: [{ id: 'm1' }], error: null });
    return c;
  };
  const db = {
    from(t: string) {
      const rec: Record<string, unknown> = { table: t }; calls.push(rec);
      if (t === 'reminder_claims') return { insert: async (row: unknown) => { rec.insert = row; return { error: null }; } };
      return chain(rec);
    },
  };
  const r = await markReminderHandled(db, { tenantId: 'T', appointmentId: 'A-1', date: '2026-11-03', keepMessageId: 'NEW', now: new Date('2026-11-02T10:00:00Z') });
  assert.deepEqual(r, { claim: 'claimed', closed: 1 });
  assert.deepEqual(calls[0].insert, { appointment_id: 'A-1', kind: 'day_before:2026-11-03' }, 'the same claim key the cron takes');
  const upd = calls[1] as Record<string, unknown[][]>;
  assert.deepEqual(upd.update[0][0], { status: 'dismissed' }, 'dismissed, not "sent": that copy itself never went');
  assert.deepEqual(upd.eq, [['tenant_id', 'T'], ['status', 'pending_manual'], ['message_type', 'reminder']]);
  assert.deepEqual(upd.like[0], ['message_body', '%/confirm?id=A-1&action=confirm%']);
  assert.deepEqual(upd.neq[0], ['id', 'NEW'], 'the copy she is opening right now stays');
  const cron = src('lib/reminders/dailyReminders.js');
  assert.match(cron, /const claimKind = `day_before:\$\{appt\.date\}`/, 'the cron claims the same key');
});

await ok('both manual reminder paths tell the server; cancelled and no-show bookings get no reminder from the dashboard', () => {
  assert.match(src('app/api/send-reminder-manual/route.js'), /markReminderHandled\(supabase/);
  const app = src('app/beautyos.jsx');
  assert.match(app, /fetch\("\/api\/reminders\/handled"/);
  // Three reminder paths, plus (2026-11-03 UX review) the Messages center's reminder list and the till's quick-pay list.
  assert.equal((app.match(/a\.confirmation_status!=="cancelled"&&a\.confirmation_status!==NO_SHOW/g) || []).length, 5);
  assert.match(app, /const reminderTargets=tomorrowAppts\.filter\(a=>!a\.confirmation_sent&&a\.confirmation_status!=="cancelled"&&a\.confirmation_status!==NO_SHOW\)/);
});

await ok('reminder copy says they wait for her, unless the central number really sends', () => {
  const app = src('app/beautyos.jsx');
  assert.ok(!app.includes('כל הודעה כאן יצאה מהתור'), 'the queue never says its messages went out');
  assert.match(app, /ההודעות כאן עוד לא נשלחו/);
});

// ── money ────────────────────────────────────────────────────────────────────

await ok('a card payment through Grow at the till does the same bookkeeping as "רשמי תשלום": deposit, credit, package', () => {
  const app = src('app/beautyos.jsx');
  assert.match(app, /const applyCashierAdjustments = async \(receiptId, snap\)/);
  const panel = app.slice(app.indexOf('<GrowChargePanel'), app.indexOf('<GrowChargePanel') + 1100);
  assert.match(panel, /onPaid=\{async\(receiptId,sc\)=>\{await applyCashierAdjustments\(String\(receiptId\),\{serverConsumes:sc\|\|null,depositUsed:growDepositUsed,creditUsed:growCreditUsed/);
  assert.match(panel, /pkg:drawFromPackage&&cashierPackage\?cashierPackage:null/);
  const save = app.slice(app.indexOf('const handleSaveReceipt'), app.indexOf('const handleSaveReceipt') + 9000);
  assert.match(save, /await applyCashierAdjustments\(String\(data\[0\]\.id\)/);
});

function memoryGrow(over: Record<string, unknown> = {}) {
  const row: Record<string, unknown> = { id: '3f2a9c1e-5b7d-4e2a-9c1f-2b3d4e5f6a7b', tenant_id: 't1', status: 'created', amount: 100, process_id: 'P1', receipt_id: null, client_id: null,
    client_name: 'דנה', appointment_id: null, description: 'טיפול', notify_token: 'x'.repeat(48), invoice_url: null, ...over };
  const docs: [string, string][] = [];
  const repo = {
    async updatePayment(_id: string, patch: Record<string, unknown>) { Object.assign(row, patch); },
    async findByToken() { return { ...row }; },
    async findByProcessId() { return { ...row }; },
    async markPaid(_id: string, patch: Record<string, unknown>) { if (row.status !== 'created') return null; Object.assign(row, patch); return { ...row }; },
    async insertReceipt() { return { id: 'R1' }; },
    async setReceiptDocument(id: string, url: string) { docs.push([id, url]); },
  };
  return { row, docs, deps: { repo, creds: { apiKey: '', pageCode: '', apiBase: '' }, appUrl: 'https://k', newToken: () => 'n' } };
}
const paidCb = (tx: string) => ({ 'data[processId]': 'P1', 'data[transactionId]': tx, 'data[sum]': '100', 'data[statusCode]': '2' });

await ok('a client who pays twice is flagged on the payment, not only in a server log', async () => {
  const { applyNotification } = await import('./lib/grow/service.ts');
  const w = memoryGrow();
  assert.equal((await applyNotification(paidCb('TX1'), 'x'.repeat(48), w.deps as never)).status, 'paid');
  assert.equal((await applyNotification(paidCb('TX2'), 'x'.repeat(48), w.deps as never)).status, 'already');
  assert.equal(w.row.error, 'second_tx:TX2');
  assert.match(src('app/GrowCard.jsx'), /grow-paid-twice/);
  assert.match(src('app/api/grow/status/route.ts'), /created_at, error'/);
});

await ok("Grow's document that arrived before the payment confirmation still reaches the receipt", async () => {
  const { applyNotification } = await import('./lib/grow/service.ts');
  const w = memoryGrow({ invoice_url: 'https://grow.test/doc/9' });
  assert.equal((await applyNotification(paidCb('TX1'), 'x'.repeat(48), w.deps as never)).status, 'paid');
  assert.deepEqual(w.docs, [['R1', 'https://grow.test/doc/9']]);
  assert.match(src('lib/grow/repo.ts'), /transaction_id, invoice_url'/);
});

await ok('a refunded payment cannot be refunded again before add_grow_wallet.sql, and the receipt note is appended, not replaced', () => {
  const r = src('app/api/grow/refund/route.ts');
  assert.ok(r.indexOf("error === 'refunded'") > 0 && r.indexOf("error === 'refunded'") < r.indexOf('createLiveOps('), 'refused before Grow is called');
  assert.match(r, /prior \? `\$\{prior\} · \$\{refundNote\}` : refundNote/);
  assert.match(src('app/GrowCard.jsx'), /את מסמך הזיכוי על המסמך של Grow מפיקים בחשבון Grow/);
});

await ok('the booking page hands back an open payment link for the same visit instead of a second one', () => {
  const r = src('app/api/grow/booking-pay/route.ts');
  assert.ok(r.indexOf(".eq('status', 'created')") > 0 && r.indexOf(".eq('status', 'created')") < r.indexOf('createCharge('));
});

await ok('a legal document is not filed while her business type is only the database default', () => {
  assert.match(src('lib/legalReceipts/service.js'), /skipped: "tax_status_unconfirmed"/);
});

await ok('a document filed by the next-day retry keeps the day the money was received on its payment lines', async () => {
  const { buildDocument } = await import('./lib/legalReceipts/spec.js');
  const d = buildDocument({ receipt: { id: 'r', amount: 300, payment_method: 'מזומן', service: 'פנים', items: '[]' }, taxStatus: 'exempt', date: '2026-11-01', paymentDate: '2026-10-31' });
  assert.equal(d.date, '2026-11-01');
  assert.ok(d.payment.length > 0 && d.payment.every((p: { date: string }) => p.date === '2026-10-31'), JSON.stringify(d.payment));
});

await ok('the nightly check reports a Grow payment whose receipt never got Grow\'s document', () => {
  assert.match(src('lib/invariants.js'), /grow_receipt_without_grow_document/);
});

await ok('Grow documents are named "מסמך Grow", not "קבלה" (for a licensed dealer it is a tax invoice-receipt)', () => {
  for (const f of ['app/GrowCard.jsx', 'app/GrowPaymentRequests.jsx']) assert.ok(!/>קבלה<\/a>/.test(src(f)), f);
  assert.ok(!src('app/beautyos.jsx').includes('>קבלה Grow<'));
});

// ── new user / conversion ────────────────────────────────────────────────────

await ok('a failed card page is said under the button (the blocked screen has no toasts)', () => {
  const b = src('app/BillingCard.jsx');
  assert.match(b, /setCardErr\(m\); toast\?\.\(m, 'error'\)/);
  assert.match(b, /data-testid="billing-card-error"/);
});

await ok('a trial business whose first charge fails keeps working through the grace days', () => {
  const svc = src('lib/billing/service.ts');
  assert.match(svc, /async function keepWorkingInGrace\(d: Deps, tenant: TenantRow \| null, tenantId: string\) \{\n  if \(tenant\?\.plan_status === 'trial'\) await d\.repo\.setPlanStatus\(tenantId, 'active'\);/);
  assert.equal((svc.match(/await keepWorkingInGrace\(d, tenant, sub\.tenant_id\);/g) || []).length, 2, 'on a failure and on an unsettled outcome');
});

await ok('an empty business is not sent to share a booking link that can book nothing', () => {
  const app = src('app/beautyos.jsx');
  const fn = app.slice(app.indexOf('const copyPublicLink = async'), app.indexOf('const copyPublicLink = async') + 1600);
  assert.match(fn, /if \(kind === "book" && activeServices\.length === 0\) \{/);
});

await ok('coming back from the card page says what happened; the tour waits for the import screen', () => {
  const app = src('app/beautyos.jsx');
  assert.match(app, /if \(p\.get\("billing"\) !== "card"\) return;/);
  assert.match(app, /if \(showImportModal \|\| showImportHub\) return;/);
});

await ok('a paused account is pointed to WhatsApp and shown no card form that cannot reopen it', () => {
  const b = src('app/BillingCard.jsx');
  assert.ok(!b.includes('כתבי לנו ב"תקועה?"'));
  assert.equal((b.match(/status !== 'paused'/g) || []).length, 3);
});

await ok('money buttons on her colour use the contrast text colour; one price line from day 23 on', () => {
  assert.ok(!src('app/BillingNotices.jsx').includes("color: 'var(--surface)'"));
  const n = src('lib/trialNudges.ts');
  // 2026-12-15: built with tr() and lib/planCopyOwner.ts priceLineText() (same Hebrew), so the price line is the {1} before "כתבי לנו".
  assert.match(n, /\{1\} כתבי לנו[^\n]*priceLineText\(\)\]/);
  assert.ok(!n.includes('המחיר הרגיל הוא'));
});

await ok('nail technicians are "מניקוריסטית" everywhere a client or the AI reads it', () => {
  assert.ok(!src('lib/ai/marketingAI.ts').includes('מעצבת ציפורניים'));
  assert.ok(!src('app/c/[token]/not-found.tsx').includes('מהקוסמטיקאית שלך'));
  assert.ok(!src('app/layout.tsx').includes('טכנאיות ציפורניים'));
});

await ok('the landing FAQ says the system closes at the end of the trial and nothing is deleted', () => {
  const l = src('app/LandingPage.jsx');
  assert.ok(!l.includes('נסדר את ההמשך יחד'));
  assert.match(l, /בסוף החודש המערכת נסגרת עד שמצטרפים למנוי, ושום דבר לא נמחק/);
  assert.match(l, /כשמבקשים למחוק את החשבון, הנתונים נמחקים תוך 30 יום/);
});

// ── design, copy, performance ────────────────────────────────────────────────

await ok('status colours hold 4.5:1 as text on white and cream', async () => {
  const { contrastRatio } = await import('./lib/theme.ts');
  const css = src('app/globals.css');
  for (const v of ['success', 'warning', 'danger']) {
    const hex = (css.match(new RegExp(`--${v}: (#[0-9A-Fa-f]{6});`)) || [])[1];
    assert.ok(hex, v);
    for (const bg of ['#FFFFFF', '#FBF8F1']) assert.ok(contrastRatio(hex, bg) >= 4.5, `${v} ${hex} on ${bg}: ${contrastRatio(hex, bg).toFixed(2)}`);
  }
});

await ok('the client pay page uses her colour with readable text, and says why the button waits', () => {
  const p = src('app/pay/[token]/PayClient.jsx');
  assert.match(p, /const accent = info\?\.accent \|\| DEFAULT_ACCENT;/);
  assert.match(p, /color: onAccent/);
  assert.match(p, /style=\{\{ color: accentText, fontWeight: 700/);
  assert.match(p, /data-testid="pay-tick-hint"/);
});

await ok('no promise of a receipt "sent to you", no "already received" for a queued greeting, no masculine apology', () => {
  assert.ok(!src('app/BookingPage.jsx').includes('והקבלה נשלחת אלייך'));
  assert.ok(!src('app/GreetingsPanel.jsx').includes('כבר קיבלו השנה'));
  const claim = src('app/claim/[token]/page.tsx');
  assert.ok(!claim.includes('מצטערים') && !claim.includes('—'));
});

await ok('settings and till panels are loaded when first shown, not in the dashboard first download', () => {
  const app = src('app/beautyos.jsx');
  for (const n of ['ClientPrivacyPanel', 'ImportChooser', 'WaitlistOfferSetting', 'GrowChargePanel', 'GrowCashierCredit', 'DepositLinkSheet', 'RebookNextSheet', 'ClientPageSheet', 'GreetingsPanel', 'FieldPicker']) {
    assert.ok(app.includes(`const ${n} = dynamic(() => import("./${n}"), { ssr: false });`), n);
    assert.ok(!app.includes(`import ${n} from "./${n}";`), n);
  }
});

await ok('automatic WhatsApp options are hidden until the central number sends (owner, 2026-11-03); stored values are kept', () => {
  const app = src('app/beautyos.jsx');
  for (const marker of ['<p style={{fontSize:"var(--t-md)",fontWeight:700,color:"var(--ink)",margin:"0 0 4px"}}>וואטסאפ</p>', 'label="התראה גם בוואטסאפ (בנוסף להתראה באפליקציה)"', 'label="שליחת אישור תשלום ללקוחה מיד אחרי הרישום"']) {
    const i = app.indexOf(marker);
    assert.ok(i > 0, marker);
    const gate = app.lastIndexOf('{waCentralConnected===true&&(', i);
    assert.ok(gate > 0 && i - gate < 400, `hidden behind the central-number check: ${marker.slice(0, 40)}`);
  }
});

await ok('visitor analytics run on the public marketing pages only, never in the app or on token links (owner, 2026-11-03)', () => {
  const pa = src('app/PublicAnalytics.tsx');
  assert.ok(pa.includes('ANALYTICS_SRC = "/_vercel/insights/script.js"'));
  // Her own browser opts out with ?no-track=1 (and back in with ?track=1); the script is then never loaded there.
  assert.ok(pa.includes('no-track=1') && pa.includes('localStorage.setItem') && pa.includes('track=1') && pa.includes('return;}catch'));
  for (const f of ['app/LandingPage.jsx', 'app/signup/layout.tsx', 'app/tutorials/page.tsx']) assert.match(src(f), /<PublicAnalytics \/>/, f);
  for (const f of ['app/layout.tsx', 'app/beautyos.jsx', 'app/pay/[token]/PayClient.jsx']) assert.ok(!src(f).includes('PublicAnalytics') && !src(f).includes('_vercel/insights'), `${f}: no analytics`);
});

console.log(`audit 2026-11-02: ${n} ok`);
