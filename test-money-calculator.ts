// test-money-calculator.ts
//
// The public money calculator (app/calculator, lib/moneyCalc.ts, app/api/calculator-lead). Pins the caption's own example, the
// honest rounding, the input bounds, both languages' copy, and the structure that keeps the lead safe: service role only,
// recalculated on the server, nothing sent to the lead, a missing table never blocks her result.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  calculate, parseInput, lapsedFromPct, fmt, fill, sourceFrom, summaryText, ownerAlertText, COPY, CALC_LANGS, DEFAULTS,
} from './lib/moneyCalc.ts';
import { RATE_POLICIES } from './lib/rateLimit.ts';
import { RESERVED_SLUGS } from './lib/slug.ts';

// ── the caption: 20 clients who did not come back × 250 ₪ = 5,000 ₪ waiting ─────────────────────────────
const caption = calculate({ clients: 100, lapsed: 20, price: 250, rhythm: 6 });
assert.equal(caption.waiting, 5000, 'the caption number, exactly');
assert.equal(caption.monthly, 3610, '20 × 250 × (52/12) / 6 = 3,611, rounded to 10');
assert.equal(caption.yearly, 43330, 'a year of the unrounded monthly figure, rounded to 10');
assert.equal(caption.quarter, 900, '1 in 4');
assert.deepEqual(calculate({ clients: 10, lapsed: 0, price: 250, rhythm: 4 }), { waiting: 0, monthly: 0, yearly: 0, quarter: 0 }, 'nobody lapsed: zero, never negative');
const d = parseInput(DEFAULTS);
assert.ok(d && calculate(d).waiting === 5000, 'the defaults show the caption');

// ── input bounds ──────────────────────────────────────────────────────────────────────────────────────────
assert.deepEqual(parseInput({ clients: '120', lapsed: '30', price: '300', rhythm: '4' }), { clients: 120, lapsed: 30, price: 300, rhythm: 4 }, 'strings from inputs');
assert.equal(parseInput({ clients: 10, lapsed: 11, price: 100, rhythm: 4 }), null, 'more lapsed than clients is refused');
assert.equal(parseInput({ clients: 0, lapsed: 0, price: 100, rhythm: 4 }), null, 'no clients');
assert.equal(parseInput({ clients: 10, lapsed: 1, price: 0, rhythm: 4 }), null, 'no price');
assert.equal(parseInput({ clients: 10, lapsed: 1, price: 100, rhythm: 0 }), null, 'rhythm 0 would divide by zero');
assert.equal(parseInput({ clients: 10, lapsed: 1, price: 999999, rhythm: 4 }), null, 'absurd price');
assert.equal(parseInput({ clients: 10, lapsed: 1, price: 100 }), null, 'missing field');
assert.equal(lapsedFromPct(100, 20), 20);
assert.equal(lapsedFromPct(3, 10), 1, 'at least one when she has clients');
assert.equal(lapsedFromPct(0, 10), 0);
assert.equal(fmt(43330), '43,330', 'Western digits with a comma, in both languages');

// ── the visit source ──────────────────────────────────────────────────────────────────────────────────────
assert.equal(sourceFrom('?utm_source=Instagram&x=1'), 'instagram');
assert.equal(sourceFrom('?ref=reel-ar'), 'reel-ar');
assert.equal(sourceFrom('?utm_source=<script>'), 'script', 'cleaned to a short label');
assert.equal(sourceFrom(''), null);

// ── copy: both languages complete, placeholders filled, the offer as in all her copy ──────────────────────
assert.deepEqual([...CALC_LANGS], ['he', 'ar', 'en'], 'all three of the app\'s languages');
const keys = Object.keys(COPY.he).sort();
assert.deepEqual(Object.keys(COPY.ar).sort(), keys, 'Arabic has every Hebrew key');
for (const l of CALC_LANGS) {
  const c = COPY[l];
  for (const k of keys) if (k !== 'arabicNote') assert.ok(String((c as Record<string, unknown>)[k]).trim(), `${l}.${k} is not empty`);
  assert.match(c.ctaTitle, /0 ₪/, `${l}: first month 0 ₪`);
  assert.match(c.ctaSub, l === 'he' ? /2 דקות/ : l === 'ar' ? /دقيقتين/ : /2 minutes/, `${l}: signup in 2 minutes`);
  const s = summaryText(l, { clients: 100, lapsed: 20, price: 250, rhythm: 6 }, caption);
  assert.ok(s.includes('5,000') && s.includes('3,610') && s.includes('kalmea.app/signup') && !/\{\w+\}/.test(s), `${l}: summary filled`);
  assert.ok(!/\{\w+\}/.test(fill(c.resultExplain, { lapsed: 20, price: '250' })), `${l}: explain filled`);
}
assert.match(COPY.he.h1, /לקוחות שלא חזרו/);
assert.match(COPY.he.sub, /הלקוחה הכי רווחית היא זו שכבר הייתה אצלך/, 'her caption line');
assert.ok(!/שלחנו|נשלח/.test(Object.values(COPY.he).join(' ')), 'never claims a message was sent');

const alert = ownerAlertText({ name: 'דנה', phoneE164: '972501234567', lang: 'ar', input: { clients: 100, lapsed: 20, price: 250, rhythm: 6 }, result: caption, source: null, consent: false });
assert.ok(alert.includes('0501234567') && alert.includes('(ערבית)') && alert.includes('https://wa.me/972501234567') && alert.includes('ישיר'), 'owner alert: local number, language, a tap to reply');

// ── wiring ────────────────────────────────────────────────────────────────────────────────────────────────
assert.ok(RATE_POLICIES['calculator-lead'], 'a rate policy exists');
assert.ok(RESERVED_SLUGS.has('calculator'), 'no business can take the address');
const mw = fs.readFileSync('lib/supabase/middleware.ts', 'utf8');
assert.ok(mw.includes("'/calculator'"), '/calculator/ar is public (two segments)');
const route = fs.readFileSync('app/api/calculator-lead/route.ts', 'utf8');
assert.ok(route.includes("checkIpLimit(request, 'calculator-lead')"), 'rate limited first');
assert.ok(route.includes('SUPABASE_SERVICE_ROLE_KEY') && route.includes("from('calculator_leads').insert"), 'service role insert');
assert.ok(/const result = calculate\(input\)/.test(route), 'amounts recalculated on the server');
assert.ok(!/sendWhatsApp\(\s*phone/.test(route), 'nothing is ever sent to the lead');
assert.ok(/return NextResponse\.json\(\{ success: true, saved \}\)/.test(route), 'a failed insert still answers success with saved:false');
assert.ok(route.includes('isReservedTestNumber'), 'test numbers never ring her phone');
const ui = fs.readFileSync('app/calculator/MoneyCalculator.tsx', 'utf8');
assert.ok(ui.includes('/api/calculator-lead') && ui.includes('/signup?utm_source='), 'form posts the lead, CTA goes to signup with attribution');
// Owner 2026-12-17 (conversion campaigns): Kalmea's own pixel runs here too, after consent, with one Lead and no parameters (test-meta-pixel.ts).
assert.ok(ui.includes('<MetaPixel lang={lang} />') && /if \(res\.ok\) trackLead\(\);/.test(ui), 'Kalmea pixel with consent, Lead only after the server took the lead');
const sql = fs.readFileSync('supabase/migrations/pending/add_calculator_leads_2026-12-15.sql', 'utf8');
assert.ok(sql.includes('enable row level security') && sql.includes('revoke all on public.calculator_leads from anon, authenticated'), 'deny-all table');

assert.ok(fs.existsSync('app/calculator/en/page.tsx') && fs.existsSync('app/calculator/ar/page.tsx'), 'a page per language');
assert.ok(ownerAlertText({ name: 'Dana', phoneE164: '972501234567', lang: 'en', input: { clients: 100, lapsed: 20, price: 250, rhythm: 6 }, result: caption, source: 'reel', consent: true }).includes('(אנגלית)'));
assert.ok(sql.includes("lang in ('he', 'ar', 'en')"), 'the table accepts English leads');
assert.ok(ui.includes('dirOf(lang)'), 'English is left to right');
console.log('test-money-calculator: ok');
