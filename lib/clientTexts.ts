// lib/clientTexts.ts
//
// Short texts that go TO A CLIENT and were Hebrew whatever the business chose: the payment confirmation, the wa.me payment
// and deposit links, the skin report, the booking page's WhatsApp opener. In the business's language
// (settings.branding.language), the same rule as lib/clientMessages.ts: for 'he' every builder returns EXACTLY the text it
// replaced (test-client-lang-rest.ts pins each one), Arabic addresses the client in the feminine like the Hebrew and keeps
// Western digits, English is neutral.
//
// Kept out of the app's components on purpose: a Hebrew literal inside an owner screen is an owner-UI string to translate
// (scripts/i18n-extract.mjs), and these are not hers to read, they are her client's.

import { pick, localeOf, type Lang } from './i18n/core.ts';
import { greetFor, dateFor } from './clientMessages.ts';
import { greet, lines, hebrewDate } from './messages.js';
import { docNameHe, PAYMENT_NOTICE_HE } from './legalReceipts/policy.js';

type NotHe = Exclude<Lang, 'he'>;

// ── Payment method and document names ─────────────────────────────────────
// The method is stored in Hebrew; the usual ones are named in her language, anything else is shown as she typed it.
const METHOD_NAMES: Record<string, Record<NotHe, string>> = {
  'מזומן': { ar: 'نقدًا', en: 'Cash' },
  'אשראי': { ar: 'بطاقة ائتمان', en: 'Credit card' },
  'כרטיס אשראי': { ar: 'بطاقة ائتمان', en: 'Credit card' },
  'ביט': { ar: 'Bit', en: 'Bit' },
  'פייבוקס': { ar: 'PayBox', en: 'PayBox' },
  'העברה': { ar: 'تحويل بنكي', en: 'Bank transfer' },
  'העברה בנקאית': { ar: 'تحويل بنكي', en: 'Bank transfer' },
  'חבילה': { ar: 'باقة', en: 'Package' },
  "צ'ק": { ar: 'شيك', en: 'Cheque' },
  'שובר מתנה': { ar: 'قسيمة هدية', en: 'Gift voucher' },
};
export const methodFor = (method: string, lang: Lang): string => (lang === 'he' ? method : METHOD_NAMES[method]?.[lang] || method);

const DOC_NAMES: Record<string, Record<NotHe, string>> = {
  receipt: { ar: 'إيصال', en: 'Receipt' },
  tax_invoice_receipt: { ar: 'فاتورة ضريبية وإيصال', en: 'Tax invoice and receipt' },
};
export const docNameFor = (key: unknown, lang: Lang): string =>
  lang === 'he' ? docNameHe(key) : (DOC_NAMES[String(key)] || DOC_NAMES.receipt)[lang];

// ── The payment confirmation (app/api/send-receipt) ───────────────────────

export type LegalDoc = { legal_doc_type?: string | null; legal_doc_number?: string | number | null; legal_doc_url: string };

/** The WhatsApp payment confirmation. `legal`: the provider's issued document, or null for a plain payment confirmation. */
export function paymentConfirmMessage(p: {
  lang: Lang; clientName?: string | null; businessName?: string | null; legal: LegalDoc | null;
  amount: unknown; method?: string | null; paymentsText?: unknown; tip?: unknown; date?: string | null;
}): string {
  const { lang, legal } = p;
  const method = p.method || 'מזומן';
  const pt = p.paymentsText ? ` (${String(p.paymentsText).slice(0, 120)})` : '';
  const tip = Number(p.tip) > 0 ? Number(p.tip) : 0;
  const num = legal?.legal_doc_number;
  if (lang === 'he') {
    const businessName = p.businessName || 'העסק';
    const title = legal
      ? `${docNameHe(legal.legal_doc_type)}${num ? ' מספר ' + num : ''} מ${businessName}`
      : `${PAYMENT_NOTICE_HE} מ${businessName}`;
    return lines(
      greet(p.clientName),
      title,
      '',
      `סכום: ₪${p.amount}`,
      `תשלום: ${method}${pt}`,
      tip ? `טיפ: ₪${tip}` : null,
      p.date ? hebrewDate(p.date) : null,
      '',
      legal ? 'המסמך:' : null,
      legal ? legal.legal_doc_url : null,
      legal ? '' : '(אישור תשלום, לא מסמך מס)',
      '',
      'תודה, ונתראה בקרוב.',
    );
  }
  const biz = p.businessName || pick({ he: '', ar: 'المصلحة', en: 'the business' }, lang);
  const w = (ar: string, en: string) => pick({ he: en, ar, en }, lang);
  return lines(
    greetFor(p.clientName, lang),
    legal
      ? `${docNameFor(legal.legal_doc_type, lang)}${num ? w(' رقم ', ' no. ') + num : ''} ${w('من', 'from')} ${biz}`
      : `${w('تأكيد دفع من', 'Payment confirmation from')} ${biz}`,
    '',
    `${w('المبلغ', 'Amount')}: ₪${p.amount}`,
    `${w('الدفع', 'Payment')}: ${methodFor(method, lang)}${pt}`,
    tip ? `${w('إكرامية', 'Tip')}: ₪${tip}` : null,
    p.date ? dateFor(p.date, lang) : null,
    '',
    legal ? w('المستند:', 'The document:') : null,
    legal ? legal.legal_doc_url : null,
    legal ? '' : w('(تأكيد دفع، وليس مستندًا ضريبيًا)', '(A payment confirmation, not a tax document)'),
    '',
    w('شكرًا، ونراك قريبًا.', 'Thank you, see you soon.'),
  );
}

/**
 * The wa.me twin of the payment confirmation (app/beautyos.jsx receiptShareText), for a business that chose Arabic or English.
 * The Hebrew stays in the app, unchanged. `method` is receiptMethodLabel's answer, `dateKey` the local YYYY-MM-DD.
 */
export function receiptShareTextFor(p: { lang: NotHe; clientName?: string | null; businessName?: string | null; docType?: string | null; issuedUrl?: string | null; amount: unknown; method: string; dateKey: string }): string {
  const w = (ar: string, en: string) => pick({ he: en, ar, en }, p.lang);
  const biz = String(p.businessName || '').trim() || w('المصلحة', 'the business');
  const doc = p.issuedUrl ? docNameFor(p.docType, p.lang) : w('تأكيد دفع', 'Payment confirmation');
  const name = String(p.clientName || '').trim();
  return `${w('مرحبا', 'Hi')}${name ? ` ${name}` : ''}!\n` +
    `${doc} ${w('من', 'from')} ${biz}\n\n` +
    `💰 ${w('المبلغ', 'Amount')}: ₪${p.amount}\n` +
    `${w('طريقة الدفع', 'Payment method')}: ${methodFor(p.method, p.lang)}\n` +
    `📅 ${w('التاريخ', 'Date')}: ${dateFor(p.dateKey, p.lang)}\n\n` +
    (p.issuedUrl ? `${w('المستند', 'The document')}: ${p.issuedUrl}\n\n` : `${w('(تأكيد دفع، وليس مستندًا ضريبيًا)', '(A payment confirmation, not a tax document)')}\n\n`) +
    `${w('شكرًا ونراك قريبًا!', 'Thank you, see you soon!')} 😊`;
}

// ── Payment links she sends from her own WhatsApp ─────────────────────────

/** "Your appointment is held, pay the deposit here" (app/DepositLinkSheet.jsx). */
export function depositHoldMessage(p: { lang: Lang; clientName?: string | null; minutes: unknown; amount: unknown; url: string }): string {
  const n = p.clientName ? ' ' + p.clientName : '';
  return pick({
    he: `שלום${n}, התור שלך שמור למשך ${p.minutes} דקות. כדי לאשר אותו משלמים מקדמה של ₪${p.amount} בדף תשלום מאובטח: ${p.url}`,
    ar: `مرحبا${n}، موعدك محجوز لك لمدة ${p.minutes} دقيقة. لتأكيده، ادفعي عربونًا بقيمة ₪${p.amount} في صفحة دفع آمنة: ${p.url}`,
    en: `Hi${n}, your appointment is held for ${p.minutes} minutes. To confirm it, pay a ₪${p.amount} deposit on a secure payment page: ${p.url}`,
  }, p.lang);
}

/** ₪ and a whole amount, grouped the way her language writes it (Arabic with Western digits). Hebrew as GrowChargePanel always did. */
export const wholeMoneyFor = (n: unknown, lang: Lang) => `₪${Math.round(Number(n) || 0).toLocaleString(localeOf(lang))}`;

/** "Here is a secure link to pay ₪X" (app/GrowChargePanel.jsx). */
export function chargeLinkMessage(p: { lang: Lang; clientName?: string | null; amount: unknown; url: string }): string {
  const n = p.clientName ? ' ' + p.clientName : '';
  const m = wholeMoneyFor(p.amount, p.lang);
  return pick({
    he: `שלום${n}, הנה קישור מאובטח לתשלום ${m}: ${p.url}`,
    ar: `مرحبا${n}، هذا رابط آمن لدفع ${m}: ${p.url}`,
    en: `Hi${n}, here is a secure link to pay ${m}: ${p.url}`,
  }, p.lang);
}

/**
 * A Grow payment's stored description, as the pay page (app/pay/[token]) shows it to her client. The description itself stays
 * Hebrew on purpose: "מקדמה ל..." / "בקשת תשלום" / "שובר מתנה" are the markers the deposit, refund, wallet and loyalty code
 * recognise a payment by (lib/grow/wallet.ts isBookingDeposit, lib/grow/voidRefund.ts, lib/loyalty.js...). So it is translated
 * where it is shown, not where it is stored. Hebrew, and anything unrecognised, is returned as is.
 */
export function paymentDescriptionFor(description: unknown, lang: Lang | null | undefined): string {
  const d = String(description ?? '');
  if (!lang || lang === 'he' || !d) return d;
  const w = (ar: string, en: string) => pick({ he: en, ar, en }, lang);
  const flat = d.replace(/[^\p{L}\p{N}\s₪]/gu, ' ').replace(/\s+/g, ' ').trim();
  const tail = (rest: string) => (rest.trim() ? ` · ${rest.trim()}` : '');
  let m: RegExpMatchArray | null;
  if ((m = flat.match(/^מקדמה בקשת תשלום(.*)$/))) return w('عربون · طلب دفع', 'Deposit · Payment request') + tail(m[1]);
  if ((m = flat.match(/^בקשת תשלום(.*)$/))) return w('طلب دفع', 'Payment request') + tail(m[1]);
  if ((m = flat.match(/^מקדמה ל(.*)$/))) return m[1].trim() === 'טיפול' || !m[1].trim() ? w('عربون', 'Deposit') : `${w('عربون', 'Deposit')}: ${m[1].trim()}`;
  if ((m = flat.match(/^שובר מתנה(.*)$/))) return w('قسيمة هدية', 'Gift voucher') + tail(m[1]);
  return d;
}
