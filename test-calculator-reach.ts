// test-calculator-reach.ts
//
// The public money calculator was linked from nowhere (owner, 2026-12-16: "where do people actually get it?"). Pins the three
// ways in: the homepage card in all three languages, the sitemap, and the ad script that reads its numbers from the calculator.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CALC_PATH, calculate, DEFAULTS } from './lib/moneyCalc.ts';

const read = (f: string) => fs.readFileSync(f, 'utf8');

// ── the homepage card ──
const landing = read('app/LandingPage.jsx');
assert.match(landing, /data-testid="landing-calculator"/, 'a calculator card on the homepage');
assert.match(landing, /href=\{`\$\{CALC_PATH\[lang\] \|\| CALC_PATH\.he\}\?utm_source=landing`\}/, 'it opens the calculator in the page language, counted as coming from the homepage');
assert.ok(landing.indexOf('landing-calculator') < landing.indexOf('03 IN THE SYSTEM'), 'right after the fix section, where "did not come back" is mentioned');
for (const lang of ['ar', 'en']) {
  const d = JSON.parse(read(`lib/i18n/strings/site.${lang}.json`));
  for (const k of ['מחשבון חינמי', 'כמה כסף מחכה לך אצל לקוחות שלא חזרו?', 'ארבעה מספרים מהעסק שלך, ותראי את הסכום.', '30 שניות, בלי הרשמה.', 'לבדוק כמה מחכה לי'])
    assert.ok(d[k] && !/[\u0590-\u05FF]/.test(d[k]), `${lang}: ${k}`);
}
assert.match(read('app/landing/waller.css'), /\.wl \.calcband\{/, 'the card has its own style');

// ── the sitemap ──
const sitemap = (await import('./app/sitemap.ts')).default();
const paths = sitemap.map((e: any) => new URL(e.url).pathname);
for (const p of Object.values(CALC_PATH)) assert.ok(paths.includes(p), `the sitemap lists ${p}`);

// ── the ad ──
const ad = read('marketing/calculator-ad.mjs');
assert.match(ad, /import \{ DEFAULTS, calculate, CALC_PATH, fmt \} from '\.\.\/lib\/moneyCalc\.ts'/, 'the ad takes its numbers and address from the calculator');
for (const lang of ['he', 'ar', 'en']) assert.match(ad, new RegExp(`\\n  ${lang}: \\{`), `the ad has ${lang}`);
assert.equal(calculate(DEFAULTS).waiting, 5000, 'the ad\u2019s 5,000 ₪ is still the calculator\u2019s default result');

console.log('calculator reach: ok');
