// The four legal-wording changes the owner approved on 2026-12-16: the Hebrew version prevails (terms and privacy, three languages);
// the card consent in Arabic and English, stored as she saw it; the WhatsApp clause matches the product (prepared, sent with a tap
// or automatically when that option is on); the annual line says "pay for N months, get 12".
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { billingConsentBody, billingAnnualConsentBody, billingMonthlyConsentBody, withTerms, consentLang, billingConsentTextHe, billingAnnualConsentTextHe, billingMonthlyConsentTextHe, BILLING_TERMS_PARTS } from './lib/billing/consent.ts';
import { founderConsentBody, founderConsentTextHe } from './lib/founder.ts';
import { ANNUAL_MONTHS_PAID } from './lib/pricing.ts';

const raw = (f: string) => fs.readFileSync(f, { encoding: 'utf8', raw: true } as never).toString().replace(/\r\n/g, '\n');
const HE = /[֐-׿]/;
let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };

ok('the Hebrew version prevails: a clause in terms and privacy, in all three languages', () => {
  for (const f of ['app/terms/TermsDoc.tsx', 'app/privacy/PrivacyDoc.tsx']) {
    const s = raw(f);
    assert.match(s, /id="governing-language"/);
    assert.match(s, /הנוסח העברי הוא הקובע/);
    assert.match(s, /the Hebrew version prevails/);
    assert.match(s, /تكون النسخة العبرية هي المعتمدة/);
  }
});

ok('the WhatsApp clause: prepared and sent with a tap, or automatically when the option is on; never "always automatic"', () => {
  const s = raw('app/terms/TermsDoc.tsx');
  assert.match(s, /ונשלחות בלחיצה שלך, או אוטומטית בשמך כשהאפשרות הזו\s+מופעלת/);
  assert.match(s, /with a tap from you, or automatically on your behalf when that option\s+is turned on/);
  assert.match(s, /وتُرسَل بضغطة منكِ، أو تلقائيًا باسمك عندما يكون هذا الخيار مفعّلًا/);
  assert.doesNotMatch(s, /באופן אוטומטי כשהחיבור המרכזי פעיל|automatically sends certain service messages|بشكل تلقائي عندما يكون الاتصال المركزي/);
});

ok(`the annual line: pay for ${ANNUAL_MONTHS_PAID} months, get 12 (the real N from lib/pricing.ts)`, () => {
  const s = raw('app/terms/TermsDoc.tsx');
  assert.match(s, /משלמים על \{ANNUAL_MONTHS_PAID\} חודשים ומקבלים 12\./);
  assert.match(s, /you pay for \{ANNUAL_MONTHS_PAID\} months and get 12\./);
  assert.match(s, /تدفعين ثمن \{ANNUAL_MONTHS_PAID\} أشهر وتحصلين على 12 شهرًا\./);
  assert.doesNotMatch(s, /במקום \{ANNUAL_MONTHS_PAID\}|the price of \{ANNUAL_MONTHS_PAID\}|بدلًا من \{ANNUAL_MONTHS_PAID\}/);
});

ok('the Hebrew consent is stored exactly as before', () => {
  assert.equal(withTerms(billingConsentBody(349, 'he'), 'he'), billingConsentTextHe(349));
  assert.equal(withTerms(billingAnnualConsentBody(3490, '1.1.2027', 'he'), 'he'), billingAnnualConsentTextHe(3490, '1.1.2027'));
  assert.equal(withTerms(billingMonthlyConsentBody(349, '1.1.2027', 'he'), 'he'), billingMonthlyConsentTextHe(349, '1.1.2027'));
  assert.equal(withTerms(founderConsentBody('he'), 'he'), founderConsentTextHe());
});

ok('Arabic and English consents: no Hebrew, the price, Grow, until cancelled, and the terms sentence the card draws', () => {
  for (const l of ['ar', 'en'] as const) {
    for (const t of [billingConsentBody(349, l), billingAnnualConsentBody(3490, '', l), billingMonthlyConsentBody(349, '1.1.2027', l), founderConsentBody(l)]) {
      assert.doesNotMatch(t, HE, t);
      assert.match(t, /Grow/);
    }
    assert.match(billingConsentBody(349, l), /₪349/);
    assert.match(billingMonthlyConsentBody(349, '1.1.2027', l), /1\.1\.2027/);
    assert.equal(withTerms('X', l), `X ${BILLING_TERMS_PARTS[l].join('')}`);
  }
  assert.equal(consentLang('ar'), 'ar'); assert.equal(consentLang('xx'), 'he');
});

ok('the routes store the text in the language she saw, built on the server', () => {
  const card = raw('app/api/billing/card/route.ts');
  assert.match(card, /const lang = consentLang\(body\.lang\);/);
  assert.match(card, /consent_text: withTerms\(/);
  const period = raw('app/api/billing/period/route.ts');
  assert.match(period, /const lang = consentLang\(body\.lang\);/);
  assert.match(period, /consent_text: withTerms\(/);
  for (const f of ['app/BillingCard.jsx', 'app/UpgradesStore.jsx']) assert.match(raw(f), /lang: getActiveLang\(\)/);
});

ok('the card shows the same closing words it stores (the tr() table matches BILLING_TERMS_PARTS)', () => {
  for (const l of ['ar', 'en'] as const) {
    const t = JSON.parse(raw(`lib/i18n/strings/owner.${l}.json`));
    const [a, b, c] = BILLING_TERMS_PARTS[l];
    assert.equal(t['קראתי ואני מסכימה ל'], a);
    assert.equal(t['תנאי השימוש'], b);
    assert.equal(' ' + t['של קלמיה.'], c);
  }
});

console.log(`${n} ok`);
