// The rest of the client-facing texts in the business's language (settings.branding.language), after test-client-messages-lang.ts
// and test-pilot-arabic.ts. The same two promises:
//   1. a Hebrew business gets exactly the bytes it got before (each Hebrew text below is pinned literally);
//   2. Arabic and English contain no Hebrew of ours (names and the law's own Hebrew lines aside), and Arabic keeps Western digits.
import assert from 'node:assert/strict';
import { buildSystemPrompt } from './lib/botPrompt.ts';
import { sensitiveMessage } from './lib/botAuto.ts';
import {
  isOptOutReply, optOutAckText, withAdLabel, withMarketingFooter, MARKETING_FOOTER, MARKETING_FOOTER_AR, MARKETING_FOOTER_EN, AD_LABEL,
} from './lib/marketingConsent.js';
import { paymentConfirmMessage, receiptShareTextFor, depositHoldMessage, chargeLinkMessage, paymentDescriptionFor, methodFor } from './lib/clientTexts.ts';
import { requestMessage, requestMessageHe } from './lib/grow/paymentRequest.ts';
import { greet, lines, hebrewDate } from './lib/messages.js';
import { docNameHe, PAYMENT_NOTICE_HE } from './lib/legalReceipts/policy.js';

const HEB = /[֐-׿]/;
const EASTERN_DIGITS = /[٠-٩]/;
const noHebrew = (s: string, what: string) => assert.ok(!HEB.test(s), `${what}: ${s}`);

// ── The promotional label and removal line ──
{
  const he = withMarketingFooter('שלום');
  assert.equal(he, `${AD_LABEL}\nשלום\n\n${MARKETING_FOOTER}`, 'Hebrew unchanged');
  assert.equal(withMarketingFooter('שלום', 'he'), he);
  const en = withMarketingFooter('Hi Dana\nA special offer', 'en');
  assert.ok(en.startsWith(`${AD_LABEL} | Ad\n`), en);
  assert.ok(en.includes(`${MARKETING_FOOTER_EN}\n${MARKETING_FOOTER}`), 'the Hebrew line the law names stays, the English one beside it');
  assert.equal(withAdLabel(en, 'en'), en, 'idempotent');
  assert.equal(withAdLabel(en), en, 'recognised as English without lang');
  assert.equal(withAdLabel('A reminder of your appointment', 'en'), 'A reminder of your appointment', 'not promotional: untouched');
  const ar = withMarketingFooter('مرحبا', 'ar');
  assert.ok(ar.includes(MARKETING_FOOTER_AR) && !ar.includes(MARKETING_FOOTER_EN), 'Arabic unchanged by the English variant');
}

// ── Opt-out ──
for (const t of ['stop', 'STOP', 'Stop.', 'unsubscribe', 'Unsubscribe me', 'remove me', 'Please stop', 'stop messages', 'opt out', 'remove me from the list', 'no more messages'])
  assert.equal(isOptOutReply(t), true, t);
for (const t of ['cancel', 'Cancel', 'cancel my appointment', 'I want to cancel', 'can you stop by at 5?', 'please remove the polish'])
  assert.equal(isOptOutReply(t), false, t);
assert.equal(isOptOutReply('הסר'), true);
assert.equal(isOptOutReply('إزالة'), true);
assert.equal(isOptOutReply('إلغاء'), false);
const ACK_HE = 'הוסרת מרשימת ההודעות. מעכשיו לא יישלחו אלייך הודעות שיווק. תזכורות לתורים ימשיכו להגיע.';
assert.equal(optOutAckText('stop'), ACK_HE, 'a Hebrew business answers "stop" in Hebrew, as before');
assert.equal(optOutAckText('stop', 'he'), ACK_HE);
assert.equal(optOutAckText('הסר', 'en'), ACK_HE, 'she wrote Hebrew: Hebrew');
noHebrew(optOutAckText('stop', 'en'), 'English ack');
assert.ok(/removed/.test(optOutAckText('STOP', 'en')));
noHebrew(optOutAckText('إزالة', 'en'), 'Arabic ack');

// ── The bot ──
{
  const base = { services: [{ name: 'טיפול פנים', price: 300, duration: 60 }], tenantId: 't1', appUrl: 'https://kalmea.app' };
  const he = buildSystemPrompt({ ...base, settings: { business_name: 'סטודיו' } as any });
  assert.equal(buildSystemPrompt({ ...base, settings: { business_name: 'סטודיו', branding: { language: 'he' } } as any }), he);
  assert.ok(he.includes('1. דברי תמיד בעברית'));
  const en = buildSystemPrompt({ ...base, settings: { business_name: 'Studio', branding: { language: 'en' } } as any });
  assert.ok(en.includes('אנגלית או עברית') && en.includes('אם לא ברור, עני באנגלית'));
  assert.ok(!en.includes('דברי תמיד בעברית'));
  const ar = buildSystemPrompt({ ...base, settings: { business_name: 'Studio', branding: { language: 'ar' } } as any });
  assert.ok(ar.includes('אם לא ברור, עני בערבית') && !ar.includes('אנגלית'));
  for (const t of ['I am pregnant, can I do a peel?', 'I take Accutane', 'I want to cancel', 'my skin is burning', 'I want a refund', 'Can I reschedule?'])
    assert.equal(sensitiveMessage(t), true, t);
  for (const t of ['How much is a facial?', 'Do you have time next Tuesday?', 'What is the address?', 'I love the paint colour'])
    assert.equal(sensitiveMessage(t), false, t);
}

// ── Payment confirmation (app/api/send-receipt) ──
{
  // The Hebrew exactly as the route built it before (copied from origin/main ad1c6044).
  const oldHe = (client_name: string, businessName0: string | null, legal: any, amount: number, payment_method: string, payments_text: string, tip: number, date: string | null) => {
    const businessName = businessName0 || 'העסק';
    const title = legal
      ? `${docNameHe(legal.legal_doc_type)}${legal.legal_doc_number ? ' מספר ' + legal.legal_doc_number : ''} מ${businessName}`
      : `${PAYMENT_NOTICE_HE} מ${businessName}`;
    return lines(greet(client_name), title, '', `סכום: ₪${amount}`, `תשלום: ${payment_method || 'מזומן'}${payments_text ? ` (${String(payments_text).slice(0, 120)})` : ''}`,
      Number(tip) > 0 ? `טיפ: ₪${Number(tip)}` : null, date ? hebrewDate(date) : null, '', legal ? 'המסמך:' : null, legal ? legal.legal_doc_url : null,
      legal ? '' : '(אישור תשלום, לא מסמך מס)', '', 'תודה, ונתראה בקרוב.');
  };
  const legal = { legal_doc_type: 'tax_invoice_receipt', legal_doc_number: 1042, legal_doc_url: 'https://doc.test/1042.pdf' };
  for (const [name, biz, lg, amount, method, pt, tip, date] of [
    ['דנה', 'סטודיו נועה', null, 250, 'ביט', '', 0, '2026-12-14'],
    ['', null, legal, 300, '', '3 תשלומים', 20, null],
    ['רונית כהן', 'סטודיו', { ...legal, legal_doc_number: null, legal_doc_type: 'receipt' }, 99.5, 'אשראי', '', 10, '2026-01-02'],
  ] as const) {
    const args = { clientName: name, businessName: biz, legal: lg as any, amount, method, paymentsText: pt, tip, date };
    assert.equal(paymentConfirmMessage({ lang: 'he', ...args }), oldHe(name, biz, lg, amount, method, pt, tip, date), 'Hebrew byte-identical');
    for (const lang of ['ar', 'en'] as const) {
      const m = paymentConfirmMessage({ lang, ...args, clientName: 'Dana', businessName: 'Studio' });
      noHebrew(m.replace(pt, ''), `${lang} payment confirmation`);
      assert.ok(!EASTERN_DIGITS.test(m) && m.includes(`₪${amount}`), m);
    }
  }
  const en = paymentConfirmMessage({ lang: 'en', clientName: 'Dana', businessName: 'Studio', legal, amount: 300, method: 'ביט', tip: 20, date: '2026-12-14' });
  assert.ok(en.includes('Tax invoice and receipt no. 1042 from Studio') && en.includes('Payment: Bit') && en.includes('Tip: ₪20') && en.includes('The document:'));
  assert.ok(paymentConfirmMessage({ lang: 'en', clientName: '', businessName: '', legal: null, amount: 50, method: 'מזומן' }).includes('Payment confirmation from the business'));
  const ar = paymentConfirmMessage({ lang: 'ar', clientName: 'سلمى', businessName: 'Studio', legal: null, amount: 50, method: 'מזומן', date: '2026-12-14' });
  assert.ok(ar.includes('تأكيد دفع من Studio') && ar.includes('الدفع: نقدًا') && ar.includes('14'));
  assert.equal(methodFor('משהו אחר', 'en'), 'משהו אחר', 'a method she typed herself is shown as typed');

  for (const lang of ['ar', 'en'] as const) {
    const t = receiptShareTextFor({ lang, clientName: 'Dana', businessName: 'Studio', docType: 'receipt', issuedUrl: null, amount: 120, method: 'מזומן', dateKey: '2026-12-14' });
    noHebrew(t, `${lang} receipt share`);
    assert.ok(t.includes('₪120') && !EASTERN_DIGITS.test(t));
    assert.ok(receiptShareTextFor({ lang, clientName: '', businessName: '', docType: 'receipt', issuedUrl: 'https://doc.test/x', amount: 1, method: 'ביט', dateKey: '2026-12-14' }).includes('https://doc.test/x'));
  }
}

// ── Payment links ──
{
  const r = { clientName: 'דנה כהן', businessName: 'סטודיו רונית', amount: 100, kind: 'deposit' as const, url: 'https://pay.test/p' };
  assert.equal(requestMessage({ ...r }), requestMessageHe(r));
  assert.equal(requestMessage({ ...r, lang: 'he' }), requestMessageHe(r));
  assert.equal(requestMessageHe(r), 'היי דנה 🌸\nכאן סטודיו רונית. הנה קישור מאובטח למקדמה של ₪100 לשמירת התור:\nhttps://pay.test/p\nהתשלום דרך Grow, ופרטי הכרטיס לא עוברים אליי.');
  for (const lang of ['ar', 'en'] as const) for (const kind of ['deposit', 'full'] as const) {
    const m = requestMessage({ ...r, clientName: 'Dana Cohen', businessName: 'Studio', kind, lang });
    noHebrew(m, `${lang} payment request`);
    assert.ok(m.includes('₪100') && m.includes('https://pay.test/p') && m.includes('Dana') && !m.includes('Cohen'));
  }
  assert.equal(depositHoldMessage({ lang: 'he', clientName: 'דנה', minutes: 30, amount: 80, url: 'https://p.test/d' }),
    'שלום דנה, התור שלך שמור למשך 30 דקות. כדי לאשר אותו משלמים מקדמה של ₪80 בדף תשלום מאובטח: https://p.test/d');
  assert.equal(depositHoldMessage({ lang: 'he', clientName: '', minutes: 30, amount: 80, url: 'u' }), 'שלום, התור שלך שמור למשך 30 דקות. כדי לאשר אותו משלמים מקדמה של ₪80 בדף תשלום מאובטח: u');
  assert.equal(chargeLinkMessage({ lang: 'he', clientName: 'דנה', amount: 1250, url: 'https://p.test/c' }), `שלום דנה, הנה קישור מאובטח לתשלום ₪${(1250).toLocaleString('he-IL')}: https://p.test/c`);
  for (const lang of ['ar', 'en'] as const) {
    const d = depositHoldMessage({ lang, clientName: 'Dana', minutes: 30, amount: 80, url: 'https://p.test/d' });
    const c = chargeLinkMessage({ lang, clientName: 'Dana', amount: 1250, url: 'https://p.test/c' });
    for (const m of [d, c]) { noHebrew(m, lang); assert.ok(!EASTERN_DIGITS.test(m), m); }
    assert.ok(c.includes('₪1,250'), c);
  }
  // The pay page shows the stored (Hebrew, marker) description in her client's language; Hebrew untouched.
  assert.equal(paymentDescriptionFor('מקדמה לטיפול פנים', 'he'), 'מקדמה לטיפול פנים');
  assert.equal(paymentDescriptionFor('מקדמה לטיפול פנים', null), 'מקדמה לטיפול פנים');
  assert.equal(paymentDescriptionFor('מקדמה לטיפול', 'en'), 'Deposit');
  assert.equal(paymentDescriptionFor('מקדמה לFacial', 'en'), 'Deposit: Facial');
  assert.equal(paymentDescriptionFor('מקדמה בקשת תשלום', 'ar'), 'عربون · طلب دفع');
  assert.equal(paymentDescriptionFor('בקשת תשלום · Brows', 'en'), 'Payment request · Brows');
  assert.equal(paymentDescriptionFor('Facial', 'en'), 'Facial');
}

console.log('client-lang-rest: ok');
