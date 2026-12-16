// lib/billing/consent.ts
//
// The required tick before she saves a card for her Kalmea subscription. Plain, warm, and exact about what she agrees to: a monthly charge
// of her price on this card until she cancels, through Grow, with a receipt each month. The exact words and the version are stored with the
// time she agreed (billing_card_consents), so what she saw is what we can show later.

// v3 (2026-10-25, Grow's review): no longer says the card is kept at Grow; Grow's wording "for future charges".
export const BILLING_CONSENT_VERSION = 'billing-card-v3';

/** The closing sentence of the consent; the card shows its last words as a link to /terms. */
export const BILLING_TERMS_SENTENCE_HE = 'קראתי ואני מסכימה לתנאי השימוש של קלמיה.';

export function billingConsentTextHe(price: number): string {
  const p = `₪${Math.round(Number(price) * 100) / 100}`;
  return `אני מאשרת לשמור את פרטי האשראי שלי עבור חיובים עתידיים: חיוב של ${p} בכל חודש דרך חברת הסליקה Grow עבור המנוי שלי בקלמיה, עד שאבטל. על כל חיוב תישלח קבלה. אפשר לבטל בכל רגע בהגדרות. ${BILLING_TERMS_SENTENCE_HE}`;
}

// The annual plan (lib/pricing.ts, behind NEXT_PUBLIC_ANNUAL_PLAN). Asked when she switches to yearly, stored like the card consent.
export const BILLING_ANNUAL_CONSENT_VERSION = 'billing-annual-v1';

export function billingAnnualConsentTextHe(yearly: number, fromDateHe: string): string {
  const p = `₪${Math.round(Number(yearly) * 100) / 100}`;
  return `אני מאשרת לעבור לתשלום שנתי: חיוב אחד של ${p} לשנה בכרטיס השמור, דרך חברת הסליקה Grow, החל מהחידוש הבא${fromDateHe ? ` (${fromDateHe})` : ''} ובכל שנה אחריו, עד שאבטל. עד אז לא משתנה דבר. אפשר לבטל בכל רגע בהגדרות, והמנוי ממשיך עד סוף השנה ששולמה. ${BILLING_TERMS_SENTENCE_HE}`;
}

/** Back to monthly: no charge now, the monthly price from the end of the paid period. */
export function billingMonthlyConsentTextHe(monthly: number, fromDateHe: string): string {
  return `${billingConsentTextHe(monthly).replace(' עד שאבטל.', `, החל מסוף התקופה ששולמה${fromDateHe ? ` (${fromDateHe})` : ''}, עד שאבטל.`)}`;
}

// ── The same consents in Arabic and English (owner approval 2026-12-16) ─────────────────────────────────────────────────────────
// She ticks the consent in the language her app is in; the text stored in billing_card_consents is the one she saw, in that language
// (the routes take `lang` from the screen and build the text on the server from the server's price). Hebrew stays exactly as above.
export type ConsentLang = 'he' | 'ar' | 'en';
export const consentLang = (v: unknown): ConsentLang => (v === 'ar' || v === 'en' ? v : 'he');

/** The closing sentence as the card shows it: the words before the link, the link text, the words after (all three joined = the stored sentence). */
export const BILLING_TERMS_PARTS: Record<ConsentLang, [string, string, string]> = {
  he: ['קראתי ואני מסכימה ל', 'תנאי השימוש', ' של קלמיה.'],
  ar: ['قرأتُ وأوافق على ', 'شروط الاستخدام', ' الخاصة بـ Kalmea.'],
  en: ['I have read and agree to the ', 'terms of use', ' of Kalmea.'],
};
export const billingTermsSentence = (l: ConsentLang): string => BILLING_TERMS_PARTS[l].join('');

const shekel = (n: number) => `₪${Math.round(Number(n) * 100) / 100}`;

/** The consent body, without the closing sentence (the card draws that with a link). */
export function billingConsentBody(price: number, l: ConsentLang): string {
  if (l === 'he') return billingConsentTextHe(price).replace(BILLING_TERMS_SENTENCE_HE, '').trim();
  const p = shekel(price);
  return l === 'ar'
    ? `أوافق على حفظ بيانات بطاقتي الائتمانية لعمليات خصم مستقبلية: خصم ${p} كل شهر عبر شركة المقاصّة Grow مقابل اشتراكي في Kalmea، إلى أن ألغيه. يُرسَل إيصال عن كل خصم. يمكن الإلغاء في أي وقت من الإعدادات.`
    : `I authorise saving my card details for future charges: a charge of ${p} every month through the payment company Grow for my Kalmea subscription, until I cancel. A receipt is sent for every charge. I can cancel at any time in Settings.`;
}

export function billingAnnualConsentBody(yearly: number, fromDate: string, l: ConsentLang): string {
  if (l === 'he') return billingAnnualConsentTextHe(yearly, fromDate).replace(BILLING_TERMS_SENTENCE_HE, '').trim();
  const p = shekel(yearly);
  const d = fromDate ? ` (${fromDate})` : '';
  return l === 'ar'
    ? `أوافق على الانتقال إلى الدفع السنوي: خصم واحد بقيمة ${p} في السنة من البطاقة المحفوظة، عبر شركة المقاصّة Grow، ابتداءً من التجديد القادم${d} وفي كل سنة بعده، إلى أن ألغيه. حتى ذلك الحين لا يتغيّر شيء. يمكن الإلغاء في أي وقت من الإعدادات، ويستمر الاشتراك حتى نهاية السنة المدفوعة.`
    : `I agree to switch to yearly payment: one charge of ${p} a year on the saved card, through the payment company Grow, from the next renewal${d} and every year after, until I cancel. Until then nothing changes. I can cancel at any time in Settings, and the subscription continues until the end of the paid year.`;
}

export function billingMonthlyConsentBody(monthly: number, fromDate: string, l: ConsentLang): string {
  if (l === 'he') return billingMonthlyConsentTextHe(monthly, fromDate).replace(BILLING_TERMS_SENTENCE_HE, '').trim();
  const d = fromDate ? ` (${fromDate})` : '';
  return l === 'ar'
    ? billingConsentBody(monthly, 'ar').replace('، إلى أن ألغيه.', `، ابتداءً من نهاية الفترة المدفوعة${d}، إلى أن ألغيه.`)
    : billingConsentBody(monthly, 'en').replace(', until I cancel.', `, from the end of the paid period${d}, until I cancel.`);
}

/** What is stored: the body and the closing sentence, exactly as the card shows them. */
export const withTerms = (body: string, l: ConsentLang): string => `${body} ${billingTermsSentence(l)}`;
