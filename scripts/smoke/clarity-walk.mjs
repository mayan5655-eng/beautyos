// A first-day walk for ONE new smoke account, at phone size, photographing every screen a new cosmetician meets, for a
// "is it simple and clear?" review (owner, 2026-12-02). Same rules as e2e.mjs: a NEW kalmea-smoke-* account, never the real
// business; run against a local production build started with the WhatsApp/AI keys blanked, so nothing is sent.
//   node --env-file=.env.local scripts/smoke/clarity-walk.mjs <cosmetics|nails> <outDir> [--keep]
// Removes the account at the end unless --keep.
import { launch, PASSWORD, BASE, admin, newEmail, tenantIdOf, REAL_TENANT } from './lib.mjs';
import { purgeTenant } from './admin-tools.mjs';
import fs from 'node:fs';
import path from 'node:path';

const field = process.argv[2] || 'cosmetics';
const outDir = process.argv[3];
const keep = process.argv.includes('--keep');
if (!outDir) throw new Error('output folder needed');
fs.mkdirSync(outDir, { recursive: true });
const nails = field === 'nails';
const log = (...a) => console.log(`[${field}]`, ...a);

const db = admin();
const email = newEmail(`clarity-${field}`);
const { data: created, error: cErr } = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
if (cErr) throw cErr;
await new Promise((r) => setTimeout(r, 1500));
const userId = created.user.id;
const tenantId = await tenantIdOf(userId);
if (!tenantId || tenantId === REAL_TENANT) throw new Error('bad tenant');
log('account', email, 'tenant', tenantId);

const { browser, ctx, page, problems } = await launch({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
await page.setViewportSize({ width: 390, height: 844 });
let n = 0;
const notes = [];
const shot = async (name, full = true) => {
  n++;
  const file = path.join(outDir, `${field}-${String(n).padStart(2, '0')}-${name}.png`);
  await page.screenshot({ path: file, fullPage: full }).catch((e) => log('shot failed', name, e.message));
  const text = (await page.innerText('body').catch(() => '')).replace(/\s+/g, ' ');
  const buttons = await page.$$eval('button, a[href], [role=button]', (els) => els.filter((e) => {
    const r = e.getBoundingClientRect(); const s = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  }).length).catch(() => -1);
  notes.push({ n, name, chars: text.length, tappable: buttons, url: new URL(page.url()).pathname });
  log(`shot ${n} ${name}: ${text.length} chars, ${buttons} tappable`);
};
const visible = (sel) => page.locator(sel).filter({ visible: true }).first();
const tap = async (sel, wait = 600) => { const el = visible(sel); if (await el.count()) { await el.click().catch(() => {}); await page.waitForTimeout(wait); return true; } return false; };

try {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  // Typing before React hydrates is wiped by the first render: fill, and refill until the values stick.
  for (let i = 0; i < 5; i++) {
    await page.fill('input[type=email]', email); await page.fill('input[type=password]', PASSWORD);
    await page.waitForTimeout(500);
    if ((await page.inputValue('input[type=email]')) === email) break;
  }
  await page.click('button[type=submit]');
  await page.waitForURL((u) => u.pathname.startsWith('/onboarding'), { timeout: 60000 });
  await page.waitForTimeout(1200);
  await shot('onboarding-1');
  await page.fill('input[placeholder="למשל: סטודיו רונית"]', nails ? 'סטודיו ניצן (בדיקה)' : 'קליניקת בדיקה');
  await page.fill('input[placeholder="השם שלך"]', 'בודקת');
  await tap('button:has-text("הבא")'); await shot('onboarding-2');
  await page.fill('input[placeholder="0501234567"]', '0500000000');
  await tap('button:has-text("עוסק פטור")', 200);
  await tap('button:has-text("הבא")'); await shot('onboarding-3');
  await tap('button:has-text("הבא")'); await shot('onboarding-4');
  await tap(nails ? 'button:has-text("מניקור ופדיקור")' : 'button:has-text("קוסמטיקה וטיפוח פנים")', 800);
  await shot('onboarding-4-services');
  const svcRows = page.locator('button:has-text("דקות")').filter({ visible: true });
  for (let i = 0; i < Math.min(2, await svcRows.count()); i++) { await svcRows.nth(i).click(); await page.waitForTimeout(200); }
  await tap('button:has-text("הבא")'); await shot('onboarding-5');
  await tap('button:has-text("סיום ופתיחת היומן")', 1000);
  await page.waitForSelector('button[aria-label="יומן"]', { timeout: 90000 });
  await page.waitForTimeout(2500);
  await shot('first-home-with-tour', false);
  for (let i = 0; i < 8; i++) { if (!(await tap('button:has-text("דלגי")', 400))) break; }
  await page.waitForTimeout(800);
  await shot('home');

  const navLabels = await page.$$eval('nav button[aria-label], .mobile-only button[aria-label]', (b) => [...new Set(b.map((x) => x.getAttribute('aria-label')))]);
  log('nav:', navLabels);
  for (const t of navLabels) {
    const btn = page.locator(`button[aria-label="${t}"]`).filter({ visible: true }).first();
    if (!(await btn.count())) continue;
    await btn.click().catch(() => {}); await page.waitForTimeout(2200);
    await shot(`tab-${t.replace(/\s+/g, '_')}`);
  }
  // "More" / menu, if there is one
  for (const label of ['עוד', 'תפריט', 'הגדרות']) {
    if (await tap(`button[aria-label="${label}"]`, 1500)) { await shot(`menu-${label}`); await page.keyboard.press('Escape').catch(() => {}); await page.waitForTimeout(500); }
  }
  // Add a client, from the clients tab
  if (await tap('button[aria-label="לקוחות"]', 1500)) {
    if (await tap('button:has-text("לקוחה חדשה"), button:has-text("הוספת לקוחה"), button[aria-label*="הוספ"]', 1200)) await shot('add-client');
    await page.keyboard.press('Escape').catch(() => {}); await page.waitForTimeout(500);
  }
  // New appointment, from the calendar
  if (await tap('button[aria-label="יומן"]', 1500)) {
    if (await tap('button:has-text("תור חדש"), button[aria-label*="תור חדש"], button[aria-label*="הוספ"]', 1200)) await shot('new-appointment');
    await page.keyboard.press('Escape').catch(() => {}); await page.waitForTimeout(500);
  }
  // The client's side: the public booking page
  await page.goto(`${BASE}/book?t=${tenantId}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3500);
  await shot('client-booking-page');
} catch (e) {
  log('walk stopped:', e.message.slice(0, 200));
  await shot('stopped-here', false);
} finally {
  fs.writeFileSync(path.join(outDir, `${field}-notes.json`), JSON.stringify({ notes, problems }, null, 2));
  await browser.close();
  if (!keep) { const left = await purgeTenant(tenantId, userId).catch((e) => [e.message]); log('cleanup', left.length ? left.join('; ') : 'done'); }
}
