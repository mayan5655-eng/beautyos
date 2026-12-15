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
import { skinReportMessage } from './lib/clientTexts.ts';
import { buildMessage as skinFollowupMessage, buildSkinFollowupSuggestions } from './lib/skinFollowup.js';
import { intakeFormMessage } from './lib/intakeGate.ts';
import { loyaltyMessage } from './lib/loyalty.js';
import { referralMessage, referralMessageHe } from './lib/bookingSource.ts';
import { reviewMessage } from './lib/marketingToday.ts';
import { firstLinkMessage } from './lib/firstBooking.js';
import { dateFor } from './lib/clientMessages.ts';
import { PUBLIC_ERRORS_HE } from './lib/publicErrors.ts';
import { trFor } from './lib/i18n/publicTr.ts';
import { readFileSync } from 'node:fs';
import { voucherShareText, statusFor, voucherDateFor, STATUS_HE, dateHe } from './lib/giftVouchers.ts';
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

// ── Gift vouchers ──
{
  const o = { businessName: 'סטודיו נועה', recipientName: 'דנה', url: 'https://k.test/v/x' };
  assert.equal(voucherShareText(o), 'דנה, יש לך מתנה 🎁 שובר אצל סטודיו נועה. כל הפרטים והקוד כאן:\nhttps://k.test/v/x');
  assert.equal(voucherShareText(o, 'he'), voucherShareText(o));
  for (const lang of ['ar', 'en'] as const) {
    const t = voucherShareText({ businessName: 'Studio Noa', recipientName: 'Dana', url: 'https://k.test/v/x' }, lang);
    noHebrew(t, `${lang} voucher share`); assert.ok(t.startsWith('Dana') && t.endsWith('\nhttps://k.test/v/x'));
    assert.ok(!HEB.test(voucherShareText({ businessName: '', recipientName: '', url: 'u' }, lang)));
  }
  for (const st of ['active', 'used', 'expired', 'void'] as const) {
    assert.equal(statusFor(st, 'he'), STATUS_HE[st]);
    for (const lang of ['ar', 'en'] as const) noHebrew(statusFor(st, lang), st);
  }
  const iso = '2027-03-05T10:00:00Z';
  assert.equal(voucherDateFor(iso, 'he'), dateHe(iso));
  assert.equal(voucherDateFor(iso, 'ar').replace(/\u200f/g, ''), '5/3/2027', 'Arabic: Western digits');
  assert.ok(!EASTERN_DIGITS.test(voucherDateFor(iso, 'ar')));
  assert.equal(voucherDateFor(iso, 'en'), '05/03/2027');

  const { importApp } = await import('./testkit/render.mjs' as string);
  const mod = await importApp('app/GiftVoucherMarketingCard.jsx');
  for (const c of mod.VOUCHER_COPY) assert.equal(mod.copyFor(c, 'he'), c, 'Hebrew: the same entry');
  for (const lang of ['ar', 'en'] as const) {
    for (const c of mod.VOUCHER_COPY) {
      const l = mod.copyFor(c, lang);
      assert.equal(l.label, c.label, 'the label is her screen, not the client text');
      for (const t of [l.text, l.offline].filter(Boolean)) {
        noHebrew(t, `${lang} ${c.key}`);
        assert.ok(t.includes('{name}') && t.includes('{link}'), t);
        assert.ok(!/[\u2013\u2014]/.test(t), 'no long dashes');
      }
      assert.equal(Boolean(l.offline), Boolean(c.offline), `${lang} ${c.key}: an offline twin exactly where Hebrew has one`);
      if (!c.offline) assert.ok(!/online|أونلاين/i.test(l.text), 'a text without an offline twin promises no online payment');
    }
    noHebrew(mod.VOUCHER_COPY_LANG[lang].me, 'name fallback');
  }
}

// ── The skin report and its follow-up ──
{
  // The Hebrew report exactly as app/api/skin-scan/send built it before (origin/main ad1c6044).
  function oldReport(report: any, businessName: string) {
    const lines: string[] = [];
    lines.push(`✨ *דוח העור שלך* ✨`);
    if (businessName) lines.push(`מ-${businessName}`);
    lines.push('');
    lines.push(`💯 *ציון העור:* ${report.score}/100`);
    lines.push(`🧴 *סוג עור:* ${report.skin_type}`);
    if (report.summary) { lines.push(''); lines.push(`💗 ${report.summary}`); }
    if (report.concerns?.length) { lines.push(''); lines.push(`🔍 *מה שזיהינו:*`); report.concerns.forEach((c: string) => lines.push(`• ${c}`)); }
    if (report.routine_morning?.length) { lines.push(''); lines.push(`☀️ *שגרת בוקר:*`); report.routine_morning.forEach((t: string, i: number) => lines.push(`${i + 1}. ${t}`)); }
    if (report.routine_evening?.length) { lines.push(''); lines.push(`🌙 *שגרת ערב:*`); report.routine_evening.forEach((t: string, i: number) => lines.push(`${i + 1}. ${t}`)); }
    if (report.clinical_treatment) { lines.push(''); lines.push(`💉 *הטיפול המומלץ:* ${report.clinical_treatment}`); if (report.matched_service) lines.push(`   (אצלנו: ${report.matched_service})`); }
    lines.push(''); lines.push(`⚠️ הערכה קוסמטית כללית בלבד, אינה תחליף לייעוץ מקצועי.`);
    return lines.join('\n');
  }
  const full = { score: 74, skin_type: 'מעורב', summary: 'עור טוב', concerns: ['נקבוביות'], routine_morning: ['ניקוי', 'קרם'], routine_evening: ['ניקוי'], clinical_treatment: 'פילינג', matched_service: 'טיפול פנים' };
  const bare = { score: 60, skin_type: 'יבש' };
  for (const [r, biz] of [[full, 'סטודיו נועה'], [bare, ''], [{ ...full, matched_service: null }, 'X']] as const) {
    assert.equal(skinReportMessage(r as any, biz), oldReport(r, biz));
    assert.equal(skinReportMessage(r as any, biz, 'he'), oldReport(r, biz));
  }
  for (const lang of ['ar', 'en'] as const) {
    const m = skinReportMessage({ score: 74, skin_type: 'combination', concerns: ['pores'], routine_morning: ['cleanse'], routine_evening: ['cleanse'], clinical_treatment: 'peel', matched_service: 'facial' }, 'Studio', lang);
    noHebrew(m, `${lang} skin report`); assert.ok(m.includes('74/100') && m.includes('Studio'));
  }

  const reasons = ['regressing', 'no_progress', 'due_reassessment', 'maintenance_due', 'other'];
  const he: Record<string, string> = {
    regressing: 'היי דנה, לפי ההתקדמות האחרונה בעור, ייתכן שזה זמן טוב להערכת המשך. שאבדוק עבורך תורים פנויים?',
    no_progress: 'היי דנה, נראה שההתקדמות בעור התייצבה לאחרונה. אשמח לקבוע הערכת המשך כדי לחדד את התוכנית. שאבדוק תורים פנויים?',
    due_reassessment: 'היי דנה, עבר זמן מהבדיקה האחרונה של העור, אולי כדאי הערכת המשך. שאבדוק עבורך תורים פנויים?',
    maintenance_due: 'היי דנה, מזמן לא נפגשנו לטיפול תחזוקה. שאבדוק עבורך תורים פנויים להמשך?',
    other: 'היי דנה, אשמח לקבוע לך הערכת המשך. שאבדוק תורים פנויים?',
  };
  for (const r of reasons) {
    assert.equal(skinFollowupMessage(r, 'דנה כהן'), he[r]);
    assert.equal(skinFollowupMessage(r, 'דנה כהן', 'he'), he[r]);
    for (const lang of ['ar', 'en']) { const m = skinFollowupMessage(r, 'Dana Cohen', lang); noHebrew(m, `${lang} ${r}`); assert.ok(m.includes('Dana') && !m.includes('Cohen')); }
  }
  assert.equal(skinFollowupMessage('regressing', ''), 'היי, לפי ההתקדמות האחרונה בעור, ייתכן שזה זמן טוב להערכת המשך. שאבדוק עבורך תורים פנויים?');
  const q = buildSkinFollowupSuggestions({ clients: [{ id: 1, name: 'Dana', phone: '050' }], scans: [{ client_id: 1, score: 80, created_at: '2026-01-01' }, { client_id: 1, score: 60, created_at: '2026-02-01' }] }, { todayStr: '2026-12-15', lang: 'en' });
  if (q.length) noHebrew(q[0].message, 'the queue uses lang');
}

// ── Intake form, loyalty, referral, review, the first link ──
{
  const p = { name: 'דנה כהן', businessName: 'סטודיו נועה', service: 'טיפול פנים', when: 'ביום שבת, 5 בספטמבר', url: 'https://k.test/form?id=1' };
  const intakeHe = 'היי דנה 🌸\nלקראת הטיפול פנים ביום שבת, 5 בספטמבר, אשמח שתמלאי טופס קצר לפני שמגיעים. זה לוקח כמה דקות, ומאפשר לי להתאים את הטיפול בדיוק אלייך:\nhttps://k.test/form?id=1\nתודה, סטודיו נועה';
  assert.equal(intakeFormMessage(p), intakeHe);
  assert.equal(intakeFormMessage({ ...p, lang: 'he' }), intakeHe);
  assert.equal(intakeFormMessage({ url: 'u' }), 'היי 🌸\nלקראת הטיפול, אשמח שתמלאי טופס קצר לפני שמגיעים. זה לוקח כמה דקות, ומאפשר לי להתאים את הטיפול בדיוק אלייך:\nu\nתודה, מחכה לראותך');
  for (const lang of ['ar', 'en'] as const) {
    const m = intakeFormMessage({ name: 'Dana Cohen', businessName: 'Studio', service: 'Facial', when: dateFor('2026-12-19', lang), url: 'https://k.test/form?id=1', lang });
    noHebrew(m, `${lang} intake`); assert.ok(m.includes('https://k.test/form?id=1') && !EASTERN_DIGITS.test(m));
    noHebrew(intakeFormMessage({ url: 'u', lang }), `${lang} intake bare`);
  }

  const ready = { enabled: true, ready: true, remaining: 0, reward: 'טיפול מתנה' };
  const oneAway = { enabled: true, ready: false, remaining: 1, reward: 'טיפול מתנה' };
  assert.equal(loyaltyMessage(ready, { clientName: 'רונית כהן', businessName: 'סטודיו נועה' }), 'היי רונית! 🎁 מילאת את כרטיסיית הנאמנות שלך, ובביקור הבא מחכה לך: טיפול מתנה. מחכה לראות אותך, סטודיו נועה 🌸');
  assert.equal(loyaltyMessage(oneAway, { clientName: '', businessName: '', lang: 'he' }), 'היי! 🌸 עוד ביקור אחד וכרטיסיית הנאמנות שלך מלאה, ואז מגיעה לך מתנה: טיפול מתנה. מחכה לך');
  for (const lang of ['ar', 'en']) for (const st of [ready, oneAway]) {
    const m = loyaltyMessage({ ...st, reward: 'a free facial' }, { clientName: 'Ronit Cohen', businessName: 'Studio', lang });
    noHebrew(m, `${lang} loyalty`); assert.ok(m.includes('a free facial') && m.includes('Ronit'));
  }
  assert.equal(loyaltyMessage({ enabled: true, ready: false, remaining: 3, reward: 'x' }, { lang: 'en' }), '');

  const r = { clientName: 'דנה כהן', businessName: 'סטודיו נועה', link: 'https://k.test/noa?src=referral' };
  assert.equal(referralMessage(r), referralMessageHe(r));
  assert.equal(referralMessage({ ...r, lang: 'he' }), 'היי דנה 🌸\nתודה שאת איתי בסטודיו נועה! אם יש לך חברה שתשמח לטיפול, זה הקישור האישי שלך לשלוח לה:\nhttps://k.test/noa?src=referral\nכשהיא קובעת דרכו, אני יודעת שהיא הגיעה ממך 💛');
  for (const lang of ['ar', 'en']) noHebrew(referralMessage({ clientName: 'Dana', businessName: 'Studio', link: 'l', lang }), `${lang} referral`);

  assert.equal(reviewMessage({ name: 'דנה כהן', businessName: 'סטודיו נועה', link: 'https://k.test/review' }), 'היי דנה! 🌸\nתודה שהגעת לסטודיו נועה, היה לי כיף לפגוש אותך.\nאם יש לך דקה, אשמח מאוד שתכתבי כמה מילים על הטיפול:\nhttps://k.test/review\nתודה! 💛');
  assert.equal(reviewMessage({ name: '', businessName: 'העסק שלי', lang: 'he' }), 'היי! 🌸\nתודה שהגעת, היה לי כיף לפגוש אותך.\nאם יש לך דקה, אשמח מאוד לשמוע איך היה לך.\nתודה! 💛');
  for (const lang of ['ar', 'en']) {
    const m = reviewMessage({ name: 'Dana', businessName: 'Studio', googleUrl: 'https://g.test/r', lang });
    noHebrew(m, `${lang} review`); assert.ok(m.includes('https://g.test/r'));
    assert.ok(!reviewMessage({ name: 'Dana', businessName: 'העסק שלי', lang }).includes('העסק שלי'), 'the signup placeholder is never put in her message');
  }

  assert.equal(firstLinkMessage('https://k.test/noa', 'סטודיו נועה'), 'היי! אפשר לקבוע אצלי תור בסטודיו נועה כאן, בכמה לחיצות:\nhttps://k.test/noa');
  assert.equal(firstLinkMessage('u', 'העסק שלי', 'he'), 'היי! אפשר לקבוע אצלי תור כאן, בכמה לחיצות:\nu');
  for (const lang of ['ar', 'en']) {
    noHebrew(firstLinkMessage('https://k.test/noa', 'Studio', lang), `${lang} first link`);
    noHebrew(firstLinkMessage('u', 'העסק שלי', lang), `${lang} first link placeholder`);
  }
}

// ── Public refusals: every Hebrew error these routes return is listed, translated, and translated on the page ──
{
  const raw = (f: string) => readFileSync(f, { encoding: 'utf8', raw: true } as any).toString();
  const HEB_LIT = /(?:error: |fail\(|message: |error\s*=\s*|STUCK = |UNAVAILABLE = )(['"])([^'"\n]*[֐-׿][^'"\n]*)\1/g;
  const sources: Record<string, (s: string) => string> = {
    'app/api/waitlist/join/route.js': (s) => s,
    'app/api/vouchers/buy/route.ts': (s) => s,
    'app/api/reviews/route.js': (s) => s,
    'app/api/reviews/feedback/route.js': (s) => s,
    'lib/reviewVisit.js': (s) => s,
    'app/api/grow/deposit/pay/route.ts': (s) => s,
    'app/api/grow/wallet/route.ts': (s) => s,
    // Only the client's side of cancelFees: the fresh deposit / card links (the owner's request has its own screen).
    'lib/grow/cancelFees.ts': (s) => s.slice(s.indexOf('export async function freshDepositLink'), s.indexOf('}\n', s.indexOf('export async function freshCardLink') + 10) + 400),
    'lib/grow/wallet.ts': (s) => s.slice(s.indexOf('export async function startWalletSession'), s.indexOf('export const DEPOSIT_HOLD_OVER_HE')),
    'app/api/confirm/route.ts': (s) => s,
    'app/api/confirm/reschedule/route.ts': (s) => s,
  };
  let seen = 0;
  for (const [f, part] of Object.entries(sources)) {
    const src = part(raw(f).replace(/\r\n/g, '\n'));
    assert.ok(src.length > 100, `${f}: the part to scan was found`);
    for (const m of src.matchAll(HEB_LIT)) {
      if (/tr\($/.test(src.slice(0, m.index! + m[0].indexOf(m[1])))) continue; // translated on the server already
      seen++;
      assert.ok(PUBLIC_ERRORS_HE.includes(m[2]), `${f}: not in lib/publicErrors.ts: ${m[2]}`);
    }
  }
  assert.ok(seen >= 30, `the routes still return their messages (${seen})`);
  const ar = JSON.parse(readFileSync('lib/i18n/strings/public.ar.json', 'utf8'));
  const en = JSON.parse(readFileSync('lib/i18n/strings/public.en.json', 'utf8'));
  for (const k of PUBLIC_ERRORS_HE) {
    assert.ok(ar[k] && !HEB.test(ar[k].replace('Grow', '')), `no Arabic for: ${k}`);
    assert.ok(en[k] && !HEB.test(en[k]), `no English for: ${k}`);
    assert.equal(trFor('he')(k), k, 'Hebrew: the text as the route sent it');
  }
  const wiredOn: Record<string, RegExp> = {
    'app/WaitlistJoin.jsx': /setErr\(r\.error \? tr\(r\.error\)/,
    'app/[slug]/gift/GiftPurchase.tsx': /setErr\(j\?\.error \? tr\(j\.error\)/,
    'app/review/page.jsx': /setErrorMsg\(d\?\.error \? tr\(d\.error\)/,
    'app/pay/[token]/PayClient.jsx': /setMsg\(j\?\.error \? tr\(j\.error\)/,
    'app/BookingPage.jsx': /setPayErr\(\(j\?\.error && tr\(j\.error\)\)/,
    'app/confirm/page.jsx': /setMessage\(data\.error \? tr\(data\.error\)/,
    'app/confirm/RescheduleFlow.jsx': /setError\(d\.error \? tr\(d\.error\)/,
  };
  for (const [f, re] of Object.entries(wiredOn)) assert.match(raw(f), re, f);
  assert.match(raw('app/review/page.jsx'), /return d\?\.success \? "ok" : \(d\?\.error \? tr\(d\.error\)/);
  const confirm = raw('app/api/confirm/route.ts');
  assert.match(confirm, /error: tr\('לא הצלחנו לעדכן את התור'\)/);
  assert.match(confirm, /error: trOut\('שגיאה בשרת'\)/);
  assert.match(raw('app/api/confirm/reschedule/route.ts'), /error: trOut\('שגיאה בשרת'\)/);
  // The booking page's WhatsApp button: the client's opener in the business's language.
  assert.match(raw('app/BookingPage.jsx'), /encodeURIComponent\(tr\("היי, אשמח לקבוע תור"\)\)/);
  assert.ok(ar['היי, אשמח לקבוע תור'] && en['היי, אשמח לקבוע תור']);
}

console.log('client-lang-rest: ok');
