// test-skin-scan-i18n.ts: the public skin scanner speaks the business's language (Arab-sector pilot, Dec 2026). The page reads
// branding.language and translates every line through tr(); the route adds ONE language instruction to the Claude prompt for an
// Arabic or English business and leaves the Hebrew prompt exactly as it was. app/skin-scan/page.jsx, app/api/skin-scan/route.js.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { SKIN_SCAN_ROUTE_HE } from './lib/skinScanRouteText.ts';
import { INVALID_LINK_HE } from './lib/skinScanGuard.ts';
import { trFor } from './lib/i18n/publicTr.ts';
import { resolveBranding } from './lib/branding.js';

const raw = (p: string) => readFileSync(p, { encoding: 'utf8', raw: true } as any).toString();
const page = raw('app/skin-scan/page.jsx');
const route = raw('app/api/skin-scan/route.js');
const ar = JSON.parse(readFileSync('lib/i18n/strings/public.ar.json', 'utf8'));
const en = JSON.parse(readFileSync('lib/i18n/strings/public.en.json', 'utf8'));

// ── the language: the business's, from the branding the page already loads ──
assert.equal(resolveBranding({ branding: { language: 'ar' } }).language, 'ar');
assert.equal(resolveBranding({ branding: { language: 'EN' } }).language, 'en');
assert.equal(resolveBranding({ branding: {} }).language, 'he', 'unset is Hebrew');
assert.ok(page.includes('const lang = brand?.language || "he";'), 'the page takes the language from fetchPublicBranding');
assert.ok(page.includes('const tr = useTr(lang);'), 'tr() in that language');
assert.ok(page.includes('<LangProvider lang={lang}>'), 'child components (viewfinder, footer) read it from the provider');
assert.ok(page.includes('dir={dirOf(lang)} lang={lang}') && !page.includes('dir="rtl"'), 'direction follows the language (English is ltr)');
assert.ok(page.includes('useDocumentLang(lang)'), '<html lang dir> follows too');
assert.ok(page.includes('toLocaleString(localeOf(lang))'), 'prices in her locale');

// ── every visible Hebrew line goes through tr() ──
const code = page.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const jsxText = [...code.matchAll(/>([^<>{}]*[֐-׿][^<>{}]*)</g)].map((m) => m[1].trim());
assert.deepEqual(jsxText, [], 'no bare Hebrew text between tags');
const attrs = [...code.matchAll(/(?:aria-label|placeholder|alt|label)="([^"]*[֐-׿][^"]*)"/g)].map((m) => m[1]);
assert.deepEqual(attrs, [], 'no bare Hebrew attributes');
for (const shown of ['{tr(errorMsg)}', '{tr(sendError)}', '{tr(gateError)}', '{tr(view.summary)}', 'tr(`${INVALID_LINK_HE}`)'])
  assert.ok(page.includes(shown), `route and guard messages are translated on the page: ${shown}`);

// ── the extractor sees the page and its message lists, and nothing is missing ──
const ext = raw('scripts/i18n-extract.mjs');
for (const f of ["'app/skin-scan/page.jsx'", "'lib/skinScanGuard.ts'", "'lib/skinScanRouteText.ts'"]) assert.ok(ext.includes(f), `extractor lists ${f}`);
const missing = JSON.parse(execFileSync(process.execPath, ['scripts/i18n-extract.mjs', 'public', '--missing'], { encoding: 'utf8' }));
assert.deepEqual(missing, [], 'every public key has Arabic and English');

// ── the route's client-facing lines are all listed, and translated ──
// Outside the Claude call (its prompt and its JSON example are Hebrew text that is not a client message).
const outside = route.slice(0, route.indexOf('const systemPrompt')) + route.slice(route.indexOf('// 4. Extract + parse safely'));
const literals = [
  ...[...outside.matchAll(/error: "([^"]*[֐-׿][^"]*)"/g)].map((m) => m[1]),
  ...[...outside.matchAll(/\? "([^"]*[֐-׿][^"]*)"/g)].map((m) => m[1]),
  ...[...outside.matchAll(/: "([^"]*[֐-׿][^"]*)",\n/g)].map((m) => m[1]),
];
assert.ok(literals.length >= 4, 'the route still returns its messages');
for (const l of literals) assert.ok(SKIN_SCAN_ROUTE_HE.includes(l), `not in lib/skinScanRouteText.ts: ${l}`);
// The two-part messages (quota, unavailable), joined as the route joins them.
for (const [a, b] of [...route.matchAll(/"([^"]*[֐-׿][^"]*) " \+\s*"([^"]*)"/g)].map((m) => [m[1], m[2]]))
  assert.ok(SKIN_SCAN_ROUTE_HE.includes(`${a} ${b}`), `not in lib/skinScanRouteText.ts: ${a} ${b}`);
for (const k of [...SKIN_SCAN_ROUTE_HE, INVALID_LINK_HE]) {
  assert.ok(ar[k] && en[k], `no Arabic / English for: ${k}`);
  assert.ok(!/[֐-׿]/.test(ar[k]) && !/[֐-׿]/.test(en[k]), `untranslated Hebrew left in: ${k}`);
}
assert.ok(route.includes('const SCAN_CLOSING = "זו הערכה ראשונית, האבחון המלא בפגישה"') && SKIN_SCAN_ROUTE_HE.includes('זו הערכה ראשונית, האבחון המלא בפגישה'));

// ── translations: Arabic addresses her in the feminine, no copy-rule breakers ──
const trAr = trFor('ar');
const trEn = trFor('en');
assert.equal(trAr('קבלי את הניתוח שלך'), 'احصلي على تحليلكِ');
assert.equal(trAr('מדד העור שלך: {0} מתוך 100', [78]), 'مؤشر بشرتكِ: 78 من 100');
assert.equal(trEn('צילום {0} (חובה)', [trEn('חזית')]), 'Photo: Front (required)');
assert.equal(trFor('he')('צילום {0} (חובה)', ['חזית']), 'צילום חזית (חובה)', 'Hebrew reads exactly as before');
const pageKeys = [...code.matchAll(/tr\("([^"]+)"/g)].map((m) => m[1]);
assert.ok(pageKeys.length >= 100, `the page translates its lines (${pageKeys.length})`);
for (const k of [...pageKeys, ...SKIN_SCAN_ROUTE_HE]) {
  for (const v of [ar[k], en[k]]) {
    assert.ok(v, `no translation for: ${k}`);
    assert.ok(!/[!…]|\.\.\.|\s[–—-]\s/.test(v), `copy rules (no ! / ellipsis / dash): ${v}`);
    assert.ok(!/\p{Extended_Pictographic}/u.test(v), `no emoji: ${v}`);
  }
}

// ── the route: one instruction for ar / en, the Hebrew prompt untouched ──
const prompt = route.slice(route.indexOf('const systemPrompt'), route.indexOf('היי הוגנת ומעודדת'));
assert.ok(!prompt.includes('${reportLang') && !prompt.includes('SCAN_LANGUAGE_NOTE'), 'nothing language-dependent inside the Hebrew prompt');
assert.ok(route.includes('system: reportLang === "ar" || reportLang === "en" ? systemPrompt + SCAN_LANGUAGE_NOTE[reportLang] : systemPrompt,'),
  'the note is appended only for Arabic or English; Hebrew sends systemPrompt as it is');
assert.ok(route.includes('let reportLang = "he";') && route.includes('return langOfSettings(data?.[0]);') && /catch \{\s*return "he";/.test(route),
  'the language comes from her settings; unset or a failed read is Hebrew');
const noteAr = route.slice(route.indexOf('  ar: `'), route.indexOf('  en: `'));
const noteEn = route.slice(route.indexOf('  en: `'), route.indexOf('};', route.indexOf('  en: `')));
assert.ok(/text value of the JSON/.test(noteAr) && /Arabic/.test(noteAr) && /feminine/.test(noteAr) && /every JSON key/.test(noteAr), 'Arabic: every text field in Arabic, keys kept');
assert.ok(/text value of the JSON/.test(noteEn) && /English/.test(noteEn) && !/Arabic/.test(noteEn) && /every JSON key/.test(noteEn), 'English: every text field in English, keys kept');
for (const n of [noteAr, noteEn]) assert.ok(n.includes('קל, בינוני or בולט') && n.includes('matched_service'), 'levels and her service name stay as the page reads them');
// An Arabic report is meant to carry Arabic letters; Hebrew and English still get the stray-letter retry.
assert.ok(route.includes('if (report.valid === false || reportLang === "ar" || !hasForeignScript(report)) break;'));
// The model, effort and token budget did not move.
assert.ok(route.includes('model: MODELS.ideas,') && route.includes('max_tokens: 8000,') && route.includes('output_config: { effort: "low" },'));

console.log('ok - skin scan in the business language');

// An Arabic or English report gets its face map and its products, like a Hebrew one.
{
  const { zonesOf } = await import('./lib/skinScanView.ts');
  const { routineTypesOf } = await import('./lib/products.ts');
  const z = (t: string) => zonesOf(t).join(',');
  assert.equal(z('احمرار خفيف على الخدين والأنف'), 'nose,cheeks');
  assert.equal(z('مسام واضحة في الجبين'), 'forehead');
  assert.equal(z('هالات تحت العينين'), 'eyes');
  assert.equal(z('حبوب في منطقة الذقن'), 'chin');
  assert.equal(z('بشرة خديكِ جافة'), 'cheeks');
  assert.equal(z('عيادة نور'), '', 'عين is not inside another word');
  assert.equal(z('Redness on the cheeks and nose'), 'nose,cheeks');
  assert.equal(z('Fine lines in the eye area'), 'eyes');
  assert.equal(z('anyone'), '');
  assert.equal(z('אדמומיות בלחיים ובאף'), 'nose,cheeks', 'Hebrew unchanged');
  assert.deepEqual(routineTypesOf('غسول لطيف للوجه'), ['cleanser']);
  assert.deepEqual(routineTypesOf('سيروم نياسيناميد 5%'), ['serum']);
  assert.deepEqual(routineTypesOf('واقي الشمس SPF 30'), ['spf']);
  assert.deepEqual(routineTypesOf('فيتامين سي صباحًا'), ['vitamin_c']);
}
console.log('ok - Arabic and English zones and products');
