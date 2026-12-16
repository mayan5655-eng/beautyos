// Walk a brand-new sign-up in Arabic or English at phone width: homepage (with a utm), sign-up, the email link (confirmed
// the way the link would), login, the five onboarding steps, the app. Screenshots at every step, then checks what was
// saved (her language, her source, her treatments) and removes the account and its business.
//   node --env-file=.env.local scripts/smoke/lang-signup.mjs <ar|en> [outDir]
// Then, as a client, books a treatment on her public page in the same language, and finally moves the trial to 3 days left
// and to ended, to see both trial notices.
// Uses only a new kalmea-smoke-*@example.com account. The WhatsApp opt-in box is left unticked, so no message is sent.
// The booking page is always opened and filled in. The booking is SENT only against a local server started with the GREENAPI_*
// keys blank (it would otherwise queue a WhatsApp confirmation); set BOOKING_CHECK=1 to force sending, or BOOKING_CHECK=0 to stop
// before it. TRIAL_CHECK=0 skips the
// trial step.
import fs from 'node:fs';
import { launch, PASSWORD, BASE, newEmail, confirmUser, tenantIdOf, admin } from './lib.mjs';
import { purgeTenant } from './admin-tools.mjs';

const lang = process.argv[2];
if (!['ar', 'en'].includes(lang)) { console.error('usage: lang-signup.mjs <ar|en> [outDir]'); process.exit(1); }
const out = process.argv[3] || `${process.env.TEMP || '/tmp'}/lang-signup-${lang}`;
fs.mkdirSync(out, { recursive: true });
const OWNER = JSON.parse(fs.readFileSync(`lib/i18n/strings/owner.${lang}.json`, 'utf8'));
const SITE = JSON.parse(fs.readFileSync(`lib/i18n/strings/site.${lang}.json`, 'utf8'));
const O = (he) => OWNER[he] ?? he;
const S = (he) => SITE[he] ?? he;
const PUBLIC = JSON.parse(fs.readFileSync(`lib/i18n/strings/public.${lang}.json`, 'utf8'));
const P = (he) => PUBLIC[he] ?? he;
const localBase = /^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(BASE);
const BOOKING = process.env.BOOKING_CHECK ? process.env.BOOKING_CHECK === '1' : localBase;
const TRIAL = process.env.TRIAL_CHECK !== '0';
const email = newEmail(`lang-${lang}`);
const { browser, page, problems } = await launch({ locale: lang === 'ar' ? 'ar-IL' : 'en-IL' });
const log = (...a) => console.log(`[${lang}]`, ...a);
let n = 0;
const shot = async (name, full = false) => page.screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-${name}.png`, fullPage: full });
const htmlLangDir = () => page.evaluate(() => `${document.documentElement.lang}/${document.documentElement.dir || getComputedStyle(document.body).direction}`);
const hebrewLeft = async () => {
  const t = await page.innerText('body');
  return [...new Set((t.match(/[֐-׿][֐-׿"'׳״ ]{2,}/g) || []).map((s) => s.trim()))].slice(0, 12);
};
const result = { lang, email, checks: {} };
let userId = null;

try {
  // 1. homepage, arriving from a reel
  await page.goto(`${BASE}/${lang}?utm_source=instagram&utm_medium=reel&utm_campaign=reel-${lang}`, { waitUntil: 'networkidle' });
  const wrap = await page.$eval('.wl', (e) => `${e.getAttribute('lang')}/${e.getAttribute('dir')}`).catch(() => '?');
  result.checks.landingDir = wrap;
  result.checks.hreflang = await page.$$eval('link[rel=alternate][hreflang]', (l) => l.map((x) => `${x.hreflang}=${new URL(x.href).pathname}`));
  result.checks.canonical = await page.$eval('link[rel=canonical]', (l) => new URL(l.href).pathname).catch(() => null);
  result.checks.landingSwitcher = await page.$$eval('[data-testid="landing-langs"] a', (a) => a.map((x) => new URL(x.href).pathname));
  result.checks.landingHebrew = await hebrewLeft();
  await shot('home-top');
  await shot('home-full', true);
  const consent = page.locator(`button:has-text("${S('לא תודה')}")`).first();
  if (await consent.count() && await consent.isVisible().catch(() => false)) { await shot('home-consent'); await consent.click(); }

  // 2. sign-up, through the page's own button
  await page.locator(`a[href="/signup/${lang}"]`).first().click();
  await page.waitForURL((u) => u.pathname === `/signup/${lang}`, { timeout: 20000 });
  await page.waitForSelector('input[type=email]');
  result.checks.signupDir = await htmlLangDir();
  result.checks.signupHebrew = await hebrewLeft();
  await shot('signup');
  // The sign-up request is caught here and not sent: Supabase would email the (non-existent) address and refuses to. What
  // the form sends is checked, and the same account is made through the admin API with exactly that metadata.
  let sent = null;
  await page.route('**/auth/v1/signup**', async (route) => {
    sent = JSON.parse(route.request().postData() || '{}');
    const { data, error } = await admin().auth.admin.createUser({ email: sent.email, password: sent.password, email_confirm: false, user_metadata: sent.data || {} });
    if (error) throw error;
    userId = data.user.id;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...data.user, identities: [{ id: data.user.id, identity_id: data.user.id, provider: 'email' }] }) });
  });
  await page.fill('input[type=email]', email);
  await page.fill('input[type=password]', PASSWORD);
  await page.click('button[type=submit]');
  await page.waitForFunction((t) => document.body.innerText.includes(t), S('בדקי את המייל'), { timeout: 30000 });
  result.checks.signupSent = { kl_lang: sent?.data?.kl_lang, kl_attr: decodeURIComponent(sent?.data?.kl_attr || '') };
  await shot('signup-check-email');

  // 3. the email link (confirmed the way clicking it would), then login in her language
  const u = await confirmUser(email);
  if (!u) throw new Error('signed-up user not found');
  userId = u.id;
  result.checks.klLang = u.user_metadata?.kl_lang;
  result.checks.klAttr = decodeURIComponent(u.user_metadata?.kl_attr || '');
  await page.goto(`${BASE}/login/${lang}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('input[type=email]');
  result.checks.loginDir = await htmlLangDir();
  result.checks.loginHebrew = await hebrewLeft();
  await shot('login');
  await page.fill('input[type=email]', email);
  await page.fill('input[type=password]', PASSWORD);
  await page.click('button[type=submit]');
  await page.waitForURL((x) => x.pathname.startsWith('/onboarding'), { timeout: 60000 });

  // 4. onboarding, five steps
  const ph = (he) => `input[placeholder="${O(he)}"]`;
  await page.waitForSelector(ph('למשל: סטודיו רונית'), { timeout: 45000 });
  await page.waitForTimeout(800);
  result.checks.onboardingDir = await htmlLangDir();
  result.checks.onboardingHebrew1 = await hebrewLeft();
  await shot('onb-1');
  await page.fill(ph('למשל: סטודיו רונית'), lang === 'ar' ? 'ستوديو تجربة' : 'Test Studio');
  await page.fill(ph('השם שלך'), lang === 'ar' ? 'رنا' : 'Rona');
  const nextBtn = () => page.locator(`button:has-text("${O('הבא ←')}")`).first();
  await nextBtn().click(); await page.waitForTimeout(600);
  await page.fill('input[placeholder="0501234567"]', '0500000000');
  await page.locator(`button:has-text("${O('עוסק פטור')}")`).first().click();
  result.checks.onboardingHebrew2 = await hebrewLeft();
  await shot('onb-2');
  await nextBtn().click(); await page.waitForTimeout(600);
  result.checks.onboardingHebrew3 = await hebrewLeft();
  await shot('onb-3');
  await nextBtn().click(); await page.waitForTimeout(600);
  await page.locator(`button:has-text("${O('קוסמטיקה וטיפוח פנים')}")`).first().click();
  await page.waitForTimeout(800);
  // tick two treatments: they must be saved under their translated names
  for (const he of ['ניקוי פנים עמוק', 'טיפול פנים קלאסי']) await page.getByText(O(he), { exact: true }).first().click();
  await page.waitForTimeout(400);
  result.checks.onboardingHebrew4 = await hebrewLeft();
  await shot('onb-4');
  await shot('onb-4-full', true);
  await nextBtn().click(); await page.waitForTimeout(600);
  result.checks.onboardingHebrew5 = await hebrewLeft();
  await shot('onb-5');
  await page.locator(`button:has-text("${O('סיום ופתיחת היומן ←')}")`).first().click();
  await page.waitForURL((x) => x.pathname.startsWith('/dashboard'), { timeout: 60000 });
  await page.waitForTimeout(5000);

  // 5. the app
  result.checks.appDir = await htmlLangDir();
  result.checks.appUrl = new URL(page.url()).pathname;
  await shot('app');
  for (let i = 0; i < 6; i++) {
    const skip = page.locator(`button:has-text("${O('דלגי')}")`).first();
    if (await skip.count() && await skip.isVisible().catch(() => false)) { await skip.click().catch(() => {}); await page.waitForTimeout(500); } else break;
  }
  await page.waitForTimeout(1500);
  result.checks.appHebrew = await hebrewLeft();
  await shot('app-home');

  // 5b. a client books on her public page, in her language (a fresh browser, as a stranger would arrive)
  {
    const tid = await tenantIdOf(userId);
    const ctx2 = await browser.newContext({ viewport: { width: 430, height: 900 }, isMobile: true, locale: lang === 'ar' ? 'ar-IL' : 'en-IL', timezoneId: 'Asia/Jerusalem' });
    const pub = await ctx2.newPage();
    const pubErrors = [];
    pub.on('pageerror', (e) => pubErrors.push(e.message.slice(0, 200)));
    const pshot = async (name, full = false) => pub.screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-${name}.png`, fullPage: full });
    const pubHebrew = async () => [...new Set(((await pub.innerText('body')).match(/[֐-׿][֐-׿"'׳״ ]{2,}/g) || []).map((x) => x.trim()))].slice(0, 12);
    await pub.goto(`${BASE}/book?t=${tid}`, { waitUntil: 'networkidle' });
    await pub.waitForTimeout(2500);
    result.checks.bookDir = await pub.evaluate(() => `${document.documentElement.lang}/${document.documentElement.dir}`);
    result.checks.bookHebrew = await pubHebrew();
    await pshot('book-page', true);
    await pub.locator(`button:has-text("${P('קביעת תור')}")`).filter({ visible: true }).nth(1).click();
    await pub.waitForTimeout(1500);
    // a weekday that is open by default: the first chip whose day is Monday..Thursday
    const day = pub.locator('.bk-chip').filter({ hasText: /\d/ });
    const labels = await day.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') || ''));
    const weekday = [P('שני'), P('שלישי'), P('רביעי'), P('חמישי')];
    const idx = Math.max(0, labels.findIndex((l) => weekday.some((w) => l.includes(w))));
    await day.nth(idx).click(); await pub.waitForTimeout(2000);
    result.checks.bookDayHebrew = await pubHebrew();
    await pshot('book-day');
    const slot = pub.getByText(/^\d{1,2}:\d{2}$/).filter({ visible: true }).first();
    result.checks.bookSlot = await slot.innerText();
    await slot.click(); await pub.waitForTimeout(800);
    await pub.locator(`button:has-text("${P('המשיכי ←')}")`).first().click(); await pub.waitForTimeout(1500);
    await pub.fill(`input[placeholder="${P('שם מלא')}"]`, lang === 'ar' ? 'سلمى تجربة' : 'Sally Test');
    await pub.fill('input[type=tel]', '0500000099');
    for (const box of await pub.locator('input[type=checkbox]').all()) {
      const lbl = await box.getAttribute('aria-label');
      if (lbl !== P('אשמח לקבל עדכונים ומבצעים')) await box.check();
    }
    result.checks.bookFormHebrew = await pubHebrew();
    await pshot('book-form', true);
    result.checks.bookSent = BOOKING;
    if (BOOKING) {
    await pub.locator(`button:has-text("${P('קביעת תור')}")`).filter({ visible: true }).last().click();
    await pub.waitForFunction((t) => document.body.innerText.includes(t), P('התור נקבע!'), { timeout: 30000 }).catch(() => {});
    await pub.waitForTimeout(1000);
    result.checks.bookDone = (await pub.innerText('body')).includes(P('התור נקבע!'));
    result.checks.bookDoneHebrew = await pubHebrew();
    result.checks.bookDoneText = (await pub.innerText('body')).replace(/\s+/g, ' ').slice(0, 500);
    await pshot('book-done', true);
    }
    result.checks.bookPageErrors = pubErrors;
    await ctx2.close();
    const { data: ap, error: apErr } = await admin().from('appointments').select('name,client_id,confirmation_sent,date,start_minute,self_booked').eq('tenant_id', tid);
    result.checks.bookSaved = apErr ? 'query failed: ' + apErr.message : ap;
  }

  // 5c. the last days of the trial, then after it (this test business only)
  if (TRIAL) {
    const tid = await tenantIdOf(userId);
    for (const [name, days] of [['trial-3-days', 3], ['trial-ended', -2]]) {
      await admin().from('tenants').update({ trial_ends_at: new Date(Date.now() + days * 86400000).toISOString() }).eq('id', tid);
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForTimeout(4000);
      result.checks[name + 'Dir'] = await htmlLangDir();
      result.checks[name + 'Hebrew'] = await hebrewLeft();
      result.checks[name + 'Text'] = (await page.innerText('body')).replace(/\s+/g, ' ').slice(0, 700);
      await shot(name);
    }
  }

  // 6. what was saved
  const tenantId = await tenantIdOf(userId);
  result.tenantId = tenantId;
  const db = admin();
  const { data: st } = await db.from('settings').select('*').eq('tenant_id', tenantId).maybeSingle();
  result.checks.brandingLanguage = st?.branding?.language ?? null;
  const { data: svc } = await db.from('service_prices').select('name').eq('tenant_id', tenantId).limit(4);
  result.checks.services = (svc || []).map((s) => s.name);
  const { data: tn } = await db.from('tenants').select('*').eq('id', tenantId).maybeSingle();
  result.checks.tenant = Object.fromEntries(Object.entries(tn || {}).filter(([k]) => /^(name|slug)$|source|attr|utm/.test(k)));
} catch (e) {
  result.error = String(e?.message || e);
  await shot('error').catch(() => {});
} finally {
  result.problems = problems;
  if (userId) {
    const t = await tenantIdOf(userId).catch(() => null);
    const left = t ? await purgeTenant(t, userId) : null;
    if (!t) await admin().auth.admin.deleteUser(userId).catch(() => {});
    result.cleanup = t ? (left?.length ? left : 'clean') : 'user deleted (no business)';
  }
  await browser.close();
  fs.writeFileSync(`${out}/result.json`, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
}
