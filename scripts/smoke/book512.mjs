// "512 פרוטוקולים" on one NEW smoke tenant at phone size (390x844): first as a free-month account 3 days before the end, then
// the same account marked paying. Real signup and onboarding, the real database and the real /api/protocol-book route.
//   trial:  the countdown card shows, the book opens with the intro and 5 samples, a locked title shows the continue line, a sample opens,
//           the API answers 403 for a locked protocol and 200 for a sample.
//   paying: no countdown card, no locks, a locked-in-trial protocol opens, the API answers 200.
//   English and Arabic screens once each (dev only: kalmea_lang_override).
// The tenant is removed at the end. node --env-file=.env.local scripts/smoke/book512.mjs (SMOKE_BASE, SMOKE_SHOTS=<folder>)
import fs from 'node:fs';
import { launch, PASSWORD, BASE, admin, newEmail, tenantIdOf, REAL_TENANT } from './lib.mjs';
import { purgeTenant } from './admin-tools.mjs';

const log = (...a) => console.log('[book512]', ...a);
const fails = [];
const check = (ok, msg) => { if (ok) log('ok  ', msg); else { fails.push(msg); console.error('[book512] FAIL', msg); } };
const SHOTS = process.env.SMOKE_SHOTS || './book512-shots';
fs.mkdirSync(SHOTS, { recursive: true });
const SAMPLE = '03-01-classic-deep-cleansing';
const LOCKED = '09-01-galvanic-desincrustation';

const db = admin();
const email = newEmail('book512');
const { data: created, error: cErr } = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
if (cErr) throw cErr;
await new Promise((r) => setTimeout(r, 1500));
const userId = created.user.id;
const tenantId = await tenantIdOf(userId);
if (!tenantId || tenantId === REAL_TENANT) throw new Error('bad tenant');
log('base', BASE, 'tenant', tenantId);

const { browser, page, problems } = await launch({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const visible = (sel) => page.locator(sel).filter({ visible: true }).first();
const shot = (name) => page.screenshot({ path: `${SHOTS}/${name}.png` });
// The trial-ending popup ("החודש החינמי שלך מסתיים בעוד 3 ימים") can cover the screen on the 3-days-left account: close it.
const closePopups = async () => { for (let i = 0; i < 3; i++) { const b = visible('[role=dialog] button:has-text("אחר כך"), [role=dialog] button:has-text("סגירה"), [role=dialog] button[aria-label="סגירה"]'); if (await b.count()) { await b.click().catch(() => {}); await page.waitForTimeout(300); } else break; } };
const skipTour = async () => { for (let i = 0; i < 6; i++) { const sk = visible('button:has-text("דלגי")'); if (await sk.count()) { await sk.click().catch(() => {}); await page.waitForTimeout(300); } else break; } };
const home = async () => { await page.goto(`${BASE}/dashboard`, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(5000); await skipTour(); await closePopups(); await page.waitForTimeout(1500); };
const api = (id) => page.evaluate(async (x) => (await fetch(`/api/protocol-book/${x}?ed=he`)).status, id);
const openFromMore = async () => {
  // dispatchEvent: in dev the Next issue badge sits over the "עוד" tab; a real tap is not what this checks
  await visible('nav button[aria-expanded]').dispatchEvent('click'); await page.waitForTimeout(500);
  await visible('[data-testid="book-more"]').click(); await page.waitForTimeout(800);
};
const closeBook = async () => { for (let i = 0; i < 3 && await page.locator('[data-testid="protocol-book"]').count(); i++) { await page.click('[data-testid="book-back"]'); await page.waitForTimeout(300); } };

try {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' }); await page.waitForTimeout(1500);
  await page.fill('input[type=email]', email); await page.fill('input[type=password]', PASSWORD); await page.click('button[type=submit]');
  await page.waitForURL((u) => u.pathname.startsWith('/onboarding'), { timeout: 60000 });
  await page.fill('input[placeholder="למשל: סטודיו רונית"]', 'קליניקת בדיקה ספר');
  await page.fill('input[placeholder="השם שלך"]', 'בודקת');
  await page.click('button:has-text("הבא")'); await page.waitForTimeout(400);
  await page.fill('input[placeholder="0501234567"]', '0500000000');
  await page.click('button:has-text("עוסק פטור")');
  for (let i = 0; i < 2; i++) { await page.click('button:has-text("הבא")'); await page.waitForTimeout(400); }
  await page.click('button:has-text("קוסמטיקה וטיפוח פנים")'); await page.waitForTimeout(700);
  await page.locator('button:has-text("דקות")').filter({ visible: true }).first().click().catch(() => {}); await page.waitForTimeout(200);
  await page.click('button:has-text("הבא")'); await page.waitForTimeout(500);
  await page.click('button:has-text("סיום ופתיחת היומן")');
  await page.waitForSelector('button[aria-label="יומן"]', { timeout: 90000 });

  // ── Free month, 3 days left ─────────────────────────────────────────────────
  const end = new Date(Date.now() + 3 * 864e5 - 3600e3).toISOString();
  const { error: tErr } = await db.from('tenants').update({ plan_status: 'trial', trial_started_at: new Date(Date.now() - 27 * 864e5).toISOString(), trial_ends_at: end }).eq('id', tenantId);
  if (tErr) throw tErr;
  await home();
  const card = page.locator('[data-testid="book-countdown"]');
  check(await card.count() === 1 && (await card.innerText()).includes('עוד 3 ימים נפתחים לך 512 פרוטוקולים'), 'trial, 3 days left: the countdown card');
  await card.scrollIntoViewIfNeeded(); await shot('1-trial-countdown-card');
  await page.click('[data-testid="book-countdown-open"]'); await page.waitForTimeout(800);
  check(await page.locator('[data-testid="protocol-book"]').count() === 1, 'the card opens the book');
  await shot('2-trial-book-top');
  check(await page.locator('[data-testid="book-intro"]').count() === 1, 'the short intro at the top');
  check(await page.locator('[data-testid="book-locked-item"]').count() === 507, `507 locked titles (${await page.locator('[data-testid="book-locked-item"]').count()})`);
  check(await page.locator('[data-testid="book-open-item"]').count() === 10, 'the 5 samples, in the sample list and in their chapters');
  check((await page.locator('[data-testid="book-continue"]').first().innerText()).includes('512 פרוטוקולים נפתחים כשממשיכים עם Kalmea'), 'the continue line');
  const locked = page.locator('[data-testid="book-locked-item"]').nth(40);
  await locked.scrollIntoViewIfNeeded(); await locked.click(); await page.waitForTimeout(400);
  check(await page.locator('[data-testid="book-continue"]').count() === 2, 'a locked title shows the continue line under it');
  await page.evaluate(() => window.scrollBy(0, -120)); await shot('3-trial-locked-tapped');
  check(await api(LOCKED) === 403, 'API: a locked protocol is refused (403)');
  check(await api(SAMPLE) === 200, 'API: a sample opens (200)');
  check(await api('..%2F..%2F.env') === 404, 'API: a made-up id is 404');
  await page.locator('[data-testid="book-search"]').scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator(`[data-testid="book-open-item"]`).first().click(); await page.waitForTimeout(2500);
  check(await page.locator('[data-testid="book-protocol"]').count() === 1, 'a sample protocol opens and renders');
  await shot('4-trial-sample-protocol');
  await page.click('[data-testid="book-ed-en"]'); await page.waitForTimeout(2500);
  check((await page.locator('[data-testid="book-protocol"]').getAttribute('lang')) === 'en', 'the English edition of the sample');
  await shot('5-trial-sample-english');
  await page.click('[data-testid="book-ed-ar"]'); await page.waitForTimeout(2500);
  check((await page.locator('[data-testid="book-protocol"]').getAttribute('lang')) === 'ar', 'the Arabic edition of the sample');
  await shot('5b-trial-sample-arabic');
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  check(w <= 390, `no sideways scroll (${w})`);
  await closeBook();

  // ── Paying ─────────────────────────────────────────────────────────────────
  const { error: aErr } = await db.from('tenants').update({ plan_status: 'active' }).eq('id', tenantId);
  if (aErr) throw aErr;
  await home();
  check(await page.locator('[data-testid="book-countdown"]').count() === 0, 'paying: no countdown card');
  await openFromMore();
  check(await page.locator('[data-testid="protocol-book"]').count() === 1, 'paying: the book opens from "עוד"');
  check(await page.locator('[data-testid="book-locked-item"]').count() === 0, 'paying: no locks');
  check(await page.locator('[data-testid="book-continue"]').count() === 0, 'paying: no continue line');
  await shot('6-paying-book-top');
  check(await api(LOCKED) === 200, 'API: paying opens a protocol that was locked in the trial (200)');
  await page.fill('[data-testid="book-search"]', 'גלווני'); await page.waitForTimeout(400);
  await page.locator('[data-testid="book-open-item"]').first().click(); await page.waitForTimeout(2500);
  check(await page.locator('[data-testid="book-protocol"]').count() === 1, 'paying: a full-book protocol renders');
  await shot('7-paying-protocol');
  await closeBook();

  // ── Arabic and English screens (dev override) ──────────────────────────────
  for (const lang of ['ar', 'en']) {
    await page.evaluate((l) => localStorage.setItem('kalmea_lang_override', l), lang);
    await db.from('tenants').update({ plan_status: 'trial' }).eq('id', tenantId);
    await home();
    await openFromMore().catch(() => {});
    if (await page.locator('[data-testid="protocol-book"]').count()) await shot(`8-trial-book-${lang}`);
    else log('note: could not open the book in', lang);
    await closeBook();
  }
  await page.evaluate(() => localStorage.removeItem('kalmea_lang_override'));
} catch (e) {
  fails.push(String(e && e.message || e));
  console.error(e);
  await shot('error').catch(() => {});
} finally {
  await browser.close();
  log('cleanup', JSON.stringify(await purgeTenant(tenantId, userId)).slice(0, 200));
}
const pageProblems = problems.filter((p) => !/favicon|hydrat/i.test(p));
if (pageProblems.length) log('page problems:', pageProblems.slice(0, 10));
log(fails.length ? `${fails.length} FAILED` : 'all passed', 'shots in', SHOTS);
process.exit(fails.length ? 1 : 0);
