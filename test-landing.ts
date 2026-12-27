// Landing page (2026-10-12): claims that must stay true, and the things that must never regress. Source-level, since the
// page is a server component with no render harness here.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { PLAN_PRICES } from './lib/pricing.ts';

const rd = (p: string) => readFileSync(p, 'utf8').split('\r\n').join('\n');
const page = rd('app/LandingPage.jsx');
const cost = rd('app/landing/CostTable.jsx');
const meta = rd('app/page.tsx');
let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };

ok('the cost total starts at the real sum, never at 0', () => {
  assert.match(cost, /useState\(totalLow\)/);
  assert.match(cost, /useState\(totalHigh\)/);
  assert.doesNotMatch(cost, /useState\(0\)/);
});

ok('the listed ranges add up to the figure on the page', () => {
  const rows = [...page.matchAll(/low: (\d+), high: (\d+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.equal(rows.length, 5); // no receptionist row since 2026-11-16 (owner decision)
  assert.equal(rows.reduce((s, r) => s + r[0], 0), 2331);
  assert.equal(rows.reduce((s, r) => s + r[1], 0), 6068);
});

ok('Kalmea price is shown: launch price 349 only (owner 2026-11-16: no struck regular price), no end date, no limited spots', () => {
  // The numbers live in lib/pricing.ts (test-pricing.ts); the page reads them from there.
  assert.equal(PLAN_PRICES.regular, 499);
  assert.equal(PLAN_PRICES.launch, 349);
  assert.match(page, /<bdi>\{priceHe\(PLAN_PRICES\.launch\)\}<\/bdi> <span/);
  assert.ok(page.includes('>מחיר השקה</p>'));
  assert.doesNotMatch(page, /priceHe\(PLAN_PRICES\.regular\)/, 'no regular price beside it');
  assert.doesNotMatch(page, /20\.10\.2026|LAUNCH_PRICE_CUTOFF_ISO|Date\.now\(\)\s*<=/, 'the launch price has no end date and no automatic expiry');
  assert.doesNotMatch(page, /לכל החיים/, 'the page must not say "for life"');
  assert.doesNotMatch(page, /לחברות הראשונות/);
  assert.doesNotMatch(page, /מקומות|מספר מוגבל|כמות מוגבלת|עד שיגמר|רק ל-\d+ /);
});

ok('the terms page matches the landing: launch price 349 only, no end date', () => {
  const terms = readFileSync('app/terms/TermsDoc.tsx', 'utf8');
  assert.match(terms, /\{priceHe\(PLAN_PRICES\.launch\)\} לחודש/);
  assert.doesNotMatch(terms, /PLAN_PRICES\.regular/);
  assert.doesNotMatch(terms, /20\.10\.2026/);
  assert.doesNotMatch(terms, /לכל החיים/);
});

ok('"no credit card" sits next to both sign-up buttons', () => {
  assert.equal((page.match(/בלי כרטיס אשראי/g) || []).length >= 3, true);
});

ok('no claim about an answering bot, and the win-back day count is the app default (90)', () => {
  assert.doesNotMatch(page, /בוט/);
  assert.match(page, /אחרי 90 יום/);
  assert.doesNotMatch(page, /אחרי 60 יום/);
  assert.match(rd('lib/reminders/smartReminders.js'), /winbackDays: .*: 90,/);
});

ok('who is behind Kalmea has no invented numbers, names or quotes', () => {
  // Since 2026-12-02 (workshop design): the founder copy runs up to the article link, which is its own line.
  const section = page.slice(page.indexOf('WHO IS BEHIND KALMEA'), page.indexOf('END FOUNDER COPY'));
  assert.match(section, /קוסמטיקאית מוסמכת/);
  const text = [...section.matchAll(/>([^<>{}]+)</g)].map((m) => m[1]).join(' ');
  assert.ok(text.length > 40);
  assert.doesNotMatch(text, /\d/);
  assert.doesNotMatch(text, /[“”"]/);
});

ok('FAQ has the five documented answers and the WhatsApp button uses the support number helper', () => {
  // 6 in the Hebrew FAQ, plus FAQ_INTL ("will the app be in my language?"), shown on /ar and /en only.
  assert.equal((page.match(/q: "/g) || []).length, 7);
  assert.match(page, /supportWhatsAppUrl/);
  assert.match(page, /בכל עת/);
  assert.match(page, /תוך 30 יום/);
});

ok('nail techs are addressed and the nails demo link is still there', () => {
  assert.match(page, /מניקוריסטיות/);
  assert.match(page, /\/demo\/nails/);
});

ok('the share card title matches the Hebrew page title', () => {
  const title = 'title: "קלמיה: ניהול העסק לקוסמטיקאיות ולמניקוריסטיות"';
  assert.equal(meta.split(title).length - 1, 3); // page, openGraph, twitter
  assert.match(meta, /twitter: \{/);
});

ok('the page carries no long dashes or arrows, and says who it is for in the hero', () => {
  const copy = (s: string) => s.replace(/^\s*(\/\/|\{?\/\*).*$/gm, '');
  for (const src of [page, cost, meta]) assert.doesNotMatch(copy(src), /[—–←]| -- /);
  const hero = page.slice(page.indexOf('HERO: who it is for'), page.indexOf('01 THE PROBLEM'));
  // Workshop design (owner, 2026-12-02): who it is for is the line right above the headline; the headline is no longer a
  // direct question to the reader (Meta's personal-attributes policy, from the workshop's stress test).
  const kicker = hero.indexOf('נבנתה על ידי קוסמטיקאית, בשביל קוסמטיקאיות ומניקוריסטיות שעובדות לבד');
  assert.ok(kicker > 0 && kicker < hero.indexOf('<h1'));
  assert.match(page, /photo-maayan-treatment\.jpg/, 'the hero is the owner in her own clinic (2026-12-02)');
});

ok('owner, 2026-11-17: her own explainer reel is on the page, with sound, and the file is there', () => {
  assert.match(page, /<DemoVideo mp4="\/media\/landing-founder\.mp4" poster="\/media\/landing-founder\.jpg"[^>]*\bsound\b/);
  assert.ok(existsSync('public/media/landing-founder.mp4') && existsSync('public/media/landing-founder.jpg'));
});

ok('owner, 2026-10-30: nothing AI-made on the page, nothing claims more than the product does', () => {
  assert.doesNotMatch(page, /\/defaults\//, 'the /defaults/ pictures are AI-generated');
  assert.doesNotMatch(page, /presenter|PRESENTER|דמות AI/);
  for (const m of page.matchAll(/"\/landing\/([\w-]+\.jpg)"/g)) assert.ok(existsSync(`public/landing/${m[1]}`), m[1]);
  // Reminders say "automatic" only while the central number really sends (platform_settings, read per request), and "ready"
  // otherwise: every automatic claim sits behind autoReminders.
  const autoClaims = [...page.matchAll(/(תזכורות אוטומטיות|התזכורות יוצאות לבד)/g)];
  assert.equal(autoClaims.length, 2);
  for (const m of autoClaims) {
    const before = page.slice(Math.max(0, m.index! - 30), m.index);
    assert.match(before, /autoReminders \? (tr\()?"$/, `${m[1]} only behind autoReminders`);
  }
  assert.match(page, /const autoReminders = await landingAutoReminders\(\)/);
  assert.match(page, /התזכורות מוכנות בלחיצה/);
  assert.doesNotMatch(page, /[״"]\s*[א-ת ]+\s*[״"]\s*-\s*[א-ת]+/, 'no quoted testimonial');
  // The workshop draft's samples never reach the page.
  const visible = page.replace(/^\s*(\/\/|\{?\/\*).*$/gm, '');
  assert.doesNotMatch(visible, /4\.9|120\+|\$\d|joined this week|Sapir|Lina Haddad/);
  // Owner's rule: no "coming soon". The tile is kept, hidden behind SHOW_SOON_TILE (false).
  assert.match(page, /const SHOW_SOON_TILE = false;/);
  assert.match(page, /\{he && SHOW_SOON_TILE && <li className="tile soon">/);
});

ok('the in-action clips exist and nothing loads before play', () => {
  const ids = [...page.matchAll(/\{ id: "(\w+)", title:/g)].map((m) => m[1]);
  assert.deepEqual(ids, ['booking', 'messages', 'leads']);
  for (const id of ids) for (const ext of ['mp4', 'jpg']) assert.ok(existsSync(`public/media/landing-${id}.${ext}`));
  assert.match(rd('app/landing/DemoVideo.jsx'), /preload="none"/);
  assert.match(page, /השמות בהקלטות בדויים, ושום הודעה לא נשלחה באמת/);
});

ok('the landing page leaves out the business line, terms and privacy keep it', () => {
  assert.match(page, /<KalmeaLegalFooter showBusinessLine=\{false\}/);
  for (const f of ['app/terms/TermsDoc.tsx', 'app/privacy/PrivacyDoc.tsx']) assert.doesNotMatch(rd(f), /showBusinessLine/);
});

ok('the free month without a credit card is said at every call to action', () => {
  // The sign-up link is signupHref ("/signup", or /signup/ar and /signup/en on those pages), set once from sitePath.
  assert.match(page, /const signupHref = sitePath\("\/signup", lang\)/);
  const links = page.split('href={signupHref}').length - 1;
  assert.equal(links, 4); // header, hero, price card, final
  assert.ok((page.match(/בלי כרטיס אשראי/g) || []).length >= 4);
  assert.match(page, /בלי כרטיס אשראי ובלי התחייבות/);
});

ok('avatar pass: both businesses named up top, a demo for each in the hero, and the existing-clients question answered', () => {
  const hero = page.slice(page.indexOf('HERO: who it is for'), page.indexOf('01 THE PROBLEM'));
  assert.match(hero, /data-testid="hero-demos"/);
  assert.match(hero, /DEMOS\.map/);
  assert.doesNotMatch(hero, /<Link href=\{d\.href\}/, 'demo links are plain <a>, no prefetch');
  assert.match(page, /q: "יש לי כבר לקוחות\. צריך להקליד את כולן מחדש\?"/);
  // The file import (Excel / another system) is behind NEXT_PUBLIC_IMPORT_TOOL, so the page does not promise it.
  const faq = page.slice(page.indexOf('const FAQ'), page.indexOf('const COMPARE_EXTRAS'));
  assert.doesNotMatch(faq, /אקסל|מתוכנה אחרת/);
});

console.log(`${n} passed`);

// Landing sharpen (2026-11-10), kept through the workshop design (2026-12-02): founder line up top, a concrete hero line,
// and only claims that are live for every business.
{
  const hero = page.slice(page.indexOf('HERO: who it is for'), page.indexOf('01 THE PROBLEM'));
  assert.match(page, /נולדה מתוך הקליניקה/, 'the founder section stays');
  // The hero line names the deposit only while deposits are on for everyone; otherwise the same line without it.
  assert.match(hero, /claims\.deposits \? (tr\()?"הלקוחות קובעות תור ומשלמות מקדמה לבד מהקישור שלך, גם ב-22:43\."\)? : (tr\()?"הלקוחות קובעות תור לבד מהקישור שלך, גם ב-22:43\."/);
  assert.equal((page.match(/משלמות מקדמה/g) || []).length, 1);
  // Owner, 2026-12-22: "עובדת לבד? העסק לא חייב לעבוד רק עלייך." (was "את קוסמטיקאית. לא מזכירה."), who it is for, and what
  // happens after the free month right under the buttons; the clinic check stays the second button (Hebrew and Arabic).
  assert.match(hero, /עובדת לבד\?("\)\})? <em>(\{tr\(")?העסק לא חייב לעבוד רק עלייך\./);
  // 2026-12-23 "יש יותר מדי טקסט": the hero line is two short sentences, and no extra paragraph under the buttons.
  assert.doesNotMatch(hero, /data-testid="hero-after"/);
  const sub = hero.slice(hero.indexOf('<p className="sub'), hero.indexOf('</p>', hero.indexOf('<p className="sub')));
  assert.ok((sub.match(/tr\("/g) || []).length <= 4, 'the hero line stays short');
  assert.match(hero, /data-testid="hero-quiz"/);
  // The Grow requirement is said next to any deposit claim.
  assert.match(page, /\{claims\.deposits && <p className="note" data-testid="deposit-note"[^>]*>[^<]*Grow[^<]*<\/p>\}/);
  // Automatic reminders are claimed only behind autoReminders (checked above); never the "נשלחות אוטומטית" wording.
  assert.doesNotMatch(page, /נשלחות אוטומטית/);
  // The patch test is never called digital.
  assert.match(page, /הצהרת בריאות דיגיטלית ותזכורת לבדיקת רגישות/);
  assert.doesNotMatch(page, /בדיקת רגישות דיגיטלית/);
  // The terms say the launch price may change with notice, so the page promises no lock-in.
  assert.doesNotMatch(page, /נשארת על המחיר/);
  assert.match(page, /Kalmea לא לוקחת אחוזים מהמכירות שלך/);
  // Testimonials: a slot that renders nothing while the list is empty.
  assert.match(page, /<Testimonials \/>/);
  assert.match(rd('app/landing/Testimonials.jsx'), /if \(list\.length === 0\) return null;/);
  console.log('ok - landing sharpen: founder line, concrete hero line, deposit claims behind the live switch, no lock-in promise');
}
