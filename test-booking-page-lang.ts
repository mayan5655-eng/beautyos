// A business whose language is Arabic or English: her booking page and public page must not show Hebrew product text
// (found by walking a booking as a client, 2026-12-16): the book button fell back to the Hebrew default label, and the
// footer links (accessibility, terms, privacy) were always Hebrew. The skip link is translated while the page is parsed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { resolveBranding } from './lib/branding.js';
import { trFor } from './lib/i18n/publicTr.ts';

const raw = (f: string) => fs.readFileSync(f, { encoding: 'utf8', raw: true } as never).toString().replace(/\r\n/g, '\n');
let n = 0;
const ok = async (name: string, fn: () => unknown) => { await fn(); n++; console.log('ok -', name); };

await ok('no label of her own: ctaLabel is empty, so pages show tr("קביעת תור") in her language', () => {
  assert.equal(resolveBranding({}).ctaLabel, '');
  assert.equal(resolveBranding({ cta_label: 'קביעת תור' }).ctaLabel, '', 'the old stored default counts as no label');
  assert.equal(resolveBranding({ cta_label: '  Book with Rona ' }).ctaLabel, 'Book with Rona', 'her own label is kept');
  assert.equal(resolveBranding({ branding: { booking_cta_label: 'احجزي' } }).ctaLabel, 'احجزي');
  assert.equal(trFor('en')('קביעת תור'), 'Book an appointment');
  assert.ok(!/[֐-׿]/.test(trFor('ar')('קביעת תור')));
  assert.equal(trFor('he')('קביעת תור'), 'קביעת תור', 'Hebrew pages look the same as before');
});

await ok('every use of ctaLabel falls back through tr()', () => {
  for (const f of ['app/BookingPage.jsx', 'app/skin-scan/page.jsx']) {
    const s = raw(f);
    const uses = s.match(/brand\?\.ctaLabel[^\n]{0,40}/g) || [];
    assert.ok(uses.length > 0, f);
    for (const u of uses) assert.match(u, /brand\?\.ctaLabel \|\| tr\("קביעת תור"\)/, `${f}: ${u}`);
  }
});

await ok('her booking page and public page pass her language to the footer links', () => {
  assert.match(raw('app/BookingPage.jsx'), /<PublicFooterLinks lang=\{lang\} \/>/);
  assert.match(raw('app/PublicLandingPage.tsx'), /<PublicFooterLinks lang=\{lang\} \/>/);
  for (const l of ['ar', 'en'] as const) for (const he of ['הצהרת נגישות', 'תנאי שימוש', 'מדיניות פרטיות']) assert.ok(!/[֐-׿]/.test(trFor(l)(he)), `${l}: ${he}`);
});

await ok('the skip link gets its ar/en words at parse time, right after it', () => {
  const s = raw('app/layout.tsx');
  const a = s.indexOf('id="skip-link"'), b = s.indexOf('id="skip-link-lang"');
  assert.ok(a > 0 && b > a, 'script follows the link');
  assert.match(s, /SKIP_LINK_TEXT\.he/);
});

await ok('after a booking, her Today screen has ar/en words: status, month name, month-value lines, suggestion card', () => {
  const OWN = { ar: JSON.parse(raw('lib/i18n/strings/owner.ar.json')), en: JSON.parse(raw('lib/i18n/strings/owner.en.json')) };
  // The extractor collects these modules' Hebrew (scripts/i18n-extract.mjs); test-i18n.ts checks every collected key has ar/en.
  const ext = raw('scripts/i18n-extract.mjs');
  for (const f of ['lib/apptStatus.js', 'lib/monthValue.ts', 'lib/automationSuggest.js']) assert.ok(ext.includes(`'${f}'`), f);
  const keys = ['אישרה', 'ממתינה לאישור', 'לא הגיעה', 'לקוחה חדשה נוספה', 'תור שלקוחה קבעה לבד דרך הקישור', 'שולמו על התורים האלה',
    'להכין הצעה לרשימת ההמתנה כשתור מתבטל?', 'להכין ללקוחות תזכורת כשמגיע הזמן לטיפול הבא?', 'דצמבר', 'ינואר'];
  for (const l of ['ar', 'en'] as const) for (const k of keys) {
    assert.ok(OWN[l][k] && !/[֐-׿]/.test(OWN[l][k]), `${l}: ${k}`);
  }
  assert.match(raw('app/MyDayCard.jsx'), /trv\(apptStatusWord\(r\.appt\)\)/);
  assert.equal((raw('app/MonthlyReportCard.jsx').match(/\{trv\(report\.monthName\)\}/g) || []).length, 3);
});

await ok('add-on buttons in the trial pop-up: one translated sentence; Hebrew reads exactly as addonButtonHe', async () => {
  assert.match(raw('app/BillingCard.jsx'), /tr\("עוד \{0\} \{1\} ב-\{2\}", \[a\.units, trv\(a\.label\), priceHe\(a\.price\)\]\)/);
  const { ADDON_PACKS, addonButtonHe, priceHe } = await import('./lib/pricing.ts');
  for (const p of Object.values(ADDON_PACKS)) {
    assert.equal(trFor('he')('עוד {0} {1} ב-{2}', [p.units, p.unitHe, priceHe(p.price)]), addonButtonHe(p));
  }
  const OWN = { ar: JSON.parse(raw('lib/i18n/strings/owner.ar.json')), en: JSON.parse(raw('lib/i18n/strings/owner.en.json')) };
  for (const l of ['ar', 'en'] as const) assert.ok(/\{0\}.*\{1\}.*\{2\}/.test(OWN[l]['עוד {0} {1} ב-{2}']) && !/[֐-׿]/.test(OWN[l]['עוד {0} {1} ב-{2}']), l);
});

console.log(`\n${n} booking-page language checks passed`);
