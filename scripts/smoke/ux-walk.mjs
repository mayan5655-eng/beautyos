// The whole user experience of a business that is already working (owner, 2026-12-03: "תעבור על כל חוויית המשתמשת במערכת"):
// a NEW kalmea-smoke-* account is onboarded, filled with a realistic history (scripts/smoke/seed-big.mjs, small counts), and
// every screen is photographed at phone size, then the account is removed (unless --keep). Never the real business. Run
// against a local production build started with the WhatsApp/AI keys blanked, so nothing is sent.
//   node --env-file=.env.local scripts/smoke/ux-walk.mjs <cosmetics|nails> <outDir> [--keep]
import { launch, PASSWORD, BASE, admin, newEmail, tenantIdOf, REAL_TENANT } from './lib.mjs';
import { purgeTenant } from './admin-tools.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const field = process.argv[2] || 'cosmetics';
const outDir = process.argv[3];
const keep = process.argv.includes('--keep');
if (!outDir) throw new Error('output folder needed');
fs.mkdirSync(outDir, { recursive: true });
const nails = field === 'nails';
const log = (...a) => console.log(`[ux ${field}]`, ...a);

const db = admin();
const email = newEmail(`ux-${field}`);
const { data: created, error: cErr } = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
if (cErr) throw cErr;
await new Promise((r) => setTimeout(r, 1500));
const userId = created.user.id;
const tenantId = await tenantIdOf(userId);
if (!tenantId || tenantId === REAL_TENANT) throw new Error('bad tenant');
log('account', email, 'tenant', tenantId);

const { browser, page, problems } = await launch({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
let n = 0;
const notes = [];
const shot = async (name, full = true) => {
  n++;
  const file = path.join(outDir, `${field}-${String(n).padStart(2, '0')}-${name}.png`);
  await page.waitForTimeout(400);
  await page.screenshot({ path: file, fullPage: full }).catch((e) => log('shot failed', name, e.message));
  const text = (await page.innerText('body').catch(() => '')).replace(/\s+/g, ' ');
  const tappable = await page.$$eval('button, a[href], [role=button], select, input', (els) => els.filter((e) => {
    const r = e.getBoundingClientRect(); const s = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  }).length).catch(() => -1);
  const crash = /Kalmea error|משהו נתקע אצלנו/.test(text);
  notes.push({ n, name, chars: text.length, tappable, crash, url: new URL(page.url()).pathname + new URL(page.url()).search });
  log(`shot ${n} ${name}: ${text.length} chars, ${tappable} tappable${crash ? ' CRASH' : ''}`);
};
const visible = (sel) => page.locator(sel).filter({ visible: true }).first();
const tap = async (sel, wait = 900) => { const el = visible(sel); if (await el.count()) { await el.click().catch(() => {}); await page.waitForTimeout(wait); return true; } return false; };
const close = async () => { await page.keyboard.press('Escape').catch(() => {}); await page.waitForTimeout(400); await tap('button[aria-label="סגירה"], button[aria-label="סגור"]', 400); };
const tab = async (label) => { const b = page.locator(`button[aria-label="${label}"]`).filter({ visible: true }).first(); if (await b.count()) { await b.click().catch(() => {}); await page.waitForTimeout(2200); return true; } return false; };

try {
  // ── onboarding, quickly (the first-day screens are clarity-walk.mjs's job) ──
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  for (let i = 0; i < 5; i++) {
    await page.fill('input[type=email]', email); await page.fill('input[type=password]', PASSWORD);
    await page.waitForTimeout(500);
    if ((await page.inputValue('input[type=email]')) === email) break;
  }
  await page.click('button[type=submit]');
  await page.waitForURL((u) => u.pathname.startsWith('/onboarding'), { timeout: 60000 });
  await page.waitForTimeout(1000);
  await page.fill('input[placeholder="למשל: סטודיו רונית"]', nails ? 'סטודיו ניצן (בדיקה)' : 'קליניקת בדיקה');
  await page.fill('input[placeholder="השם שלך"]', 'בודקת');
  await tap('button:has-text("הבא")', 500);
  await page.fill('input[placeholder="0501234567"]', '0500000000');
  await tap('button:has-text("עוסק פטור")', 200);
  await tap('button:has-text("הבא")', 500); await tap('button:has-text("הבא")', 500);
  await tap(nails ? 'button:has-text("מניקור ופדיקור")' : 'button:has-text("קוסמטיקה וטיפוח פנים")', 800);
  const svcRows = page.locator('button:has-text("דקות")').filter({ visible: true });
  for (let i = 0; i < Math.min(4, await svcRows.count()); i++) { await svcRows.nth(i).click(); await page.waitForTimeout(150); }
  await tap('button:has-text("הבא")', 500);
  await tap('button:has-text("סיום ופתיחת היומן")', 1000);
  await page.waitForSelector('button[aria-label="יומן"]', { timeout: 90000 });

  // ── a working business: a realistic history ──
  log('seeding history...');
  execFileSync(process.execPath, ['--env-file=.env.local', 'scripts/smoke/seed-big.mjs', tenantId, '120', '400', '250', '30'], { stdio: 'inherit' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('button[aria-label="יומן"]', { timeout: 90000 });
  await page.waitForTimeout(4000);
  for (let i = 0; i < 8; i++) { if (!(await tap('button:has-text("דלגי")', 300))) break; }

  // ── the owner's day ──
  await tab('היום'); await shot('home');
  await tab('יומן'); await shot('calendar-day');
  if (await tap('button:has-text("שבוע")', 1500)) await shot('calendar-week');
  await tap('button:has-text("יום")', 1200);
  // the first appointment on the day, if any
  if (await tap('[data-testid^="appt-"], .appt-card, button:has-text(":")', 1500)) { await shot('appointment-open'); await close(); }
  if (await tap('button:has-text("תור חדש")', 1500)) { await shot('appointment-new'); await close(); }

  await tab('לקוחות'); await shot('clients');
  const firstClient = page.locator('[data-testid^="client-row"], .client-row, [role="listitem"]').filter({ visible: true }).first();
  if (await firstClient.count()) { await firstClient.click().catch(() => {}); await page.waitForTimeout(1800); await shot('client-card'); await close(); }
  for (const t of ['פניות', 'הודעות']) { if (await tap(`button:has-text("${t}")`, 1500)) await shot(`clients-${t}`); }
  await tap('button:has-text("לקוחות")', 1200);
  if (await tap('button:has-text("מזמן לא הגיעו")', 1800)) { await shot('lapsed'); await close(); }

  await tab('קופה'); await shot('cashier');
  if (await tap('button:has-text("תשלום חדש")', 1500)) { await shot('payment-new'); await close(); }

  await tab('תוכן'); await shot('content');
  if (await tab('עוד')) await shot('more');

  // settings: every group
  await page.goto(`${BASE}/dashboard`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('button[aria-label="יומן"]', { timeout: 90000 }); await page.waitForTimeout(2000);
  if (await tap('button[aria-label="הגדרות"]', 1800)) {
    await shot('settings', false);
    const groups = await page.$$eval('[role="tab"]', (els) => els.filter((e) => e.offsetParent).map((e) => e.textContent.trim()).filter(Boolean));
    log('settings groups:', groups);
    for (const g of groups) { if (await tap(`[role="tab"]:has-text("${g}")`, 1200)) await shot(`settings-${g.replace(/\s+/g, '_')}`, false); }
    await close();
  }

  // ── the client's side ──
  await page.goto(`${BASE}/book?t=${tenantId}`, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(3500);
  await shot('client-booking-page');
  const svc = page.locator('button:has-text("₪"), [data-testid^="service-"]').filter({ visible: true }).first();
  if (await svc.count()) { await svc.click().catch(() => {}); await page.waitForTimeout(2000); await shot('client-booking-pick-time'); }
} catch (e) {
  log('walk stopped:', e.message.slice(0, 200));
  await shot('stopped-here', false);
} finally {
  fs.writeFileSync(path.join(outDir, `${field}-notes.json`), JSON.stringify({ notes, problems }, null, 2));
  await browser.close();
  if (!keep) { const left = await purgeTenant(tenantId, userId).catch((e) => [e.message]); log('cleanup', left.length ? left.join('; ') : 'done'); }
}
