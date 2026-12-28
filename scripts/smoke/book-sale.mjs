// scripts/smoke/book-sale.mjs
//
// "512 פרוטוקולים" sold on its own, end to end on a LOCAL server (lib/bookSale.ts). Needs book_purchases_2026-12-16.sql run.
// Start the server with BOOK_SALE_ENABLED=1 and the billing account in SANDBOX (GROW_BILLING_ENV=sandbox,
// GROW_BILLING_SHARE_PLATFORM_KEYS=1): no real money can move. Grow's callback cannot reach localhost, so after the real sandbox payment
// page is opened, the script posts the callback itself, exactly in Grow's shape, for the process and amount the server stored.
//   1. sale page in he/ar/en (no Hebrew in ar/en), start -> a Grow sandbox page for 149
//   2. a forged callback (wrong amount) and a refused one (statusCode 3) grant nothing
//   3. the paid callback grants: a new account, its business marked book only, the welcome page offers a password
//   4. the buyer chooses a password, is signed in, reads a protocol that is NOT a free sample, and /dashboard sends her to the book
//   5. her business has no public booking page; "try Kalmea" gives it a 30-day trial and onboarding
//   6. cleanup: the purchase, the account and its business
// Refuses to run against anything but localhost.
import { BASE, REAL_TENANT, admin, newEmail, launch, tenantIdOf } from './lib.mjs';
import { purgeTenant } from './admin-tools.mjs';
import { readFileSync } from 'node:fs';

if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error('book-sale smoke runs on a local server only (SMOKE_BASE)');
const db = admin();
const log = (...a) => console.log('[book-sale]', ...a);
const result = { checks: {} };
const email = newEmail('book');
let purchaseId = null; let userId = null; let tenantId = null;
const HEBREW = /[\u0590-\u05FF]/;
const INDEX = JSON.parse(readFileSync(new URL('../../lib/protocolBook/index.json', import.meta.url), 'utf8'));
const SAMPLES = new Set(['02-01-first-consultation', '03-01-classic-deep-cleansing', '04-01-comedonal-acne-grade1', '06-01-lactic-first-peel', '16-02-brow-shaping-combined']);
const NON_SAMPLE = INDEX.protocols.find((p) => !SAMPLES.has(p.id)).id;

const post = (path, body, type = 'json') => fetch(BASE + path, type === 'json'
  ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
  : { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
const notice = (row, statusCode, sum = row.amount) => ({
  'data[processId]': row.process_id, 'data[transactionId]': `smoke${Date.now()}`, 'data[sum]': String(sum), 'data[statusCode]': statusCode,
  'data[asmachta]': '1000001', 'data[customFields][cField1]': row.id.replace(/-/g, ''), 'data[customFields][cField2]': 'book512s',
});

const { browser, page } = await launch();
try {
  for (const l of ['he', 'ar', 'en']) {
    await page.goto(`${BASE}/protocols${l === 'he' ? '' : '/' + l}`, { waitUntil: 'networkidle' });
    const text = await page.innerText('body');
    result.checks[`sale-${l}`] = { price: /149/.test(text) && /179/.test(text), hebrew: l !== 'he' && HEBREW.test(text) };
    await page.screenshot({ path: `book-sale-${l}.png`, fullPage: true });
  }

  const start = await post('/api/book-sale/start', { email, fullName: 'Smoke Book', phone: '0500000099', lang: 'ar' });
  const sj = await start.json();
  result.checks.start = { status: start.status, growPage: /^https:\/\/sandbox\.meshulam\.co\.il\//.test(sj.url || '') };
  if (!sj.ok) throw new Error('start failed ' + JSON.stringify(sj));
  await page.goto(sj.url, { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(4000);
  result.checks.growShows149 = /149/.test(await page.innerText('body').catch(() => ''));
  await page.screenshot({ path: 'book-grow-sandbox.png' });

  const { data: rows } = await db.from('book_purchases').select('*').eq('email', email.toLowerCase());
  const row = rows[0]; purchaseId = row.id;

  const forged = await (await post(`/api/book-sale/notify?p=${row.id}`, notice(row, '2', 1), 'form')).json();
  const refused = await (await post(`/api/book-sale/notify?p=${row.id}`, notice(row, '3'), 'form')).json();
  result.checks.forged = forged.outcome; result.checks.refused = refused.outcome;
  await db.from('book_purchases').update({ status: 'pending', note: null }).eq('id', row.id); // back to pending for the paid callback
  const paid = await (await post(`/api/book-sale/notify?p=${row.id}`, notice(row, '2'), 'form')).json();
  result.checks.paid = paid.outcome;
  const { data: after } = await db.from('book_purchases').select('*').eq('id', row.id).single();
  userId = after.user_id; tenantId = after.tenant_id;
  if (tenantId === REAL_TENANT) throw new Error('refusing: the real tenant');
  result.checks.granted = { status: after.status, newAccount: !after.existing_user, bookOnlyTenant: !!tenantId && tenantId === (await tenantIdOf(userId)) };

  // The welcome link's token went to Grow's page (only its hash is stored), so the script sets a token of its own (test only) and
  // walks the real welcome page with it.
  const { createHash, randomBytes } = await import('node:crypto');
  const k = randomBytes(24).toString('hex');
  await db.from('book_purchases').update({ claim_hash: createHash('sha256').update(k).digest('hex') }).eq('id', row.id);
  await page.goto(`${BASE}/protocols/welcome/ar?p=${row.id}&k=${k}`, { waitUntil: 'networkidle' });
  await page.waitForSelector('[data-testid="book-welcome-choose-password"]', { timeout: 15000 });
  result.checks.welcomeHebrew = HEBREW.test(await page.innerText('body'));
  await page.screenshot({ path: 'book-welcome-ar.png', fullPage: true });
  await page.fill('[data-testid="book-welcome-password"]', 'Smoke-Book-2026!');
  await page.click('[data-testid="book-welcome-open"]');
  await page.waitForURL(/\/protocols\/read\/ar/, { timeout: 20000 });
  await page.waitForSelector('[data-testid="protocol-book"]', { timeout: 20000 });
  await page.waitForTimeout(1500);
  result.checks.readerLocks = await page.locator('[data-testid="book-locked-item"]').count();
  result.checks.tryLine = await page.locator('[data-testid="book-try-kalmea"]').count();
  await page.screenshot({ path: 'book-reader-ar.png' });
  const full = await page.evaluate(async (id) => (await fetch(`/api/protocol-book/${id}?ed=ar`)).status, NON_SAMPLE);
  result.checks.nonSampleProtocol = full;
  await page.goto(`${BASE}/dashboard`, { waitUntil: 'domcontentloaded' });
  await page.waitForURL(/\/protocols\/read/, { timeout: 25000 }).catch(() => {});
  result.checks.dashboardGoesToBook = /\/protocols\/read/.test(page.url());

  await page.goto(`${BASE}/protocols/read/ar`, { waitUntil: 'networkidle' });
  await page.click('[data-testid="book-try-kalmea"]');
  await page.waitForURL(/\/onboarding/, { timeout: 25000 }).catch(() => {});
  const { data: t } = await db.from('tenants').select('plan_status, trial_ends_at').eq('id', tenantId).single();
  result.checks.tryKalmea = { onboarding: /\/onboarding/.test(page.url()), plan: t.plan_status, trialDays: Math.round((new Date(t.trial_ends_at) - Date.now()) / 86400000) };
} catch (e) {
  result.error = String(e?.message || e);
} finally {
  await browser.close().catch(() => {});
  if (purchaseId) await db.from('book_purchases').delete().eq('id', purchaseId);
  if (tenantId && tenantId !== REAL_TENANT) result.cleanup = await purgeTenant(tenantId, userId).catch((e) => String(e));
  else if (userId) await db.auth.admin.deleteUser(userId).catch(() => {});
  console.log(JSON.stringify(result, null, 2));
}
