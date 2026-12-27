// lib/bookingErrors.ts
//
// Every message the booking route (app/api/book-appointment) and the client's phone check can show a client, in one list, so the
// booking page can show it in her language (Arab-sector pilot, Dec 2026: a client reading Arabic used to get the refusal in Hebrew).
// The route still answers in Hebrew (the WhatsApp side and old pages read it); the page passes it through tr(), and the three messages
// with a number in them also come with { i18n: { key, args } } so the number survives translation. test-booking-errors.ts checks that
// every Hebrew message the route returns is listed here, and the i18n extractor (scripts/i18n-extract.mjs) asks for each translation.
import { PHONE_ERROR_HE } from './phone.ts';
import { HOLIDAY_CLOSED_HE } from './holidayClosure.ts';

export const LEAD_HOURS_HE = 'ניתן לקבוע תור לפחות {0} שעות מראש. אפשר לבחור מועד קצת יותר מאוחר?';
export const LEAD_MINUTES_HE = 'ניתן לקבוע תור לפחות {0} דקות מראש. אפשר לבחור מועד קצת יותר מאוחר?';
export const MAX_AHEAD_HE = 'ניתן לקבוע תור עד {0} ימים מראש. אפשר לבחור מועד קרוב יותר?';
export const OUTSIDE_HOURS_HE = 'השעה הזו מחוץ לשעות הפעילות ({0}–{1}). אפשר לבחור מועד אחר.';

export const BOOKING_ERRORS_HE: readonly string[] = [
  'משהו נתקע אצלנו, אפשר לנסות שוב בעוד רגע?',
  'השעה הזו כבר נתפסה, אפשר לבחור שעה אחרת?',
  'שעה לא תקינה',
  'קישור ההזמנה אינו תקין (חסר מזהה עסק)',
  'לא הצלחנו לבדוק את השירות, נסי שוב',
  'כדי לשמור את הכרטיס צריך לאשר את שמירת פרטי האשראי',
  'כדי לקבוע תור צריך לאשר את תנאי ההזמנה',
  'כדי לקבוע תור צריך לאשר את מדיניות הביטולים',
  'חסרים פרטים',
  'התאריך לא תקין, אפשר לבחור שוב?',
  'השעה הזו כבר לא פנויה, אפשר לבחור שעה אחרת?',
  'השירות הזה כבר לא זמין להזמנה. רעננו את העמוד לרשימה העדכנית.',
  'העסק סגור בתאריך הזה, אפשר לבחור יום אחר?',
  'המטפלת שבחרת לא זמינה לטיפול הזה, אפשר לבחור שוב?',
  'ההזמנות אונליין סגורות כרגע. אפשר לפנות לעסק ישירות בוואטסאפ או בטלפון.',
  'המועד הזה כבר עבר. אפשר לבחור מועד קצת יותר מאוחר?',
  'אין טיפולים בתאריך הזה, אפשר לבחור יום אחר?',
  'השעה הזו מחוץ לשעות העבודה. אפשר לבחור מועד אחר.',
  'משהו נתקע אצלנו, לא אצלך. נסי שוב בעוד רגע.',
  'לא הצלחנו לבדוק את תנאי המקדמה כרגע. אפשר לנסות שוב בעוד רגע?',
  HOLIDAY_CLOSED_HE,
  ...Object.values(PHONE_ERROR_HE),
  LEAD_HOURS_HE, LEAD_MINUTES_HE, MAX_AHEAD_HE, OUTSIDE_HOURS_HE,
];

/** The Hebrew text with {0}, {1} filled in: what the route has always returned. */
export function fillHe(key: string, args: readonly (string | number)[]): string {
  return key.replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)] ?? ''));
}

type Tr = (s: string, args?: (string | number)[]) => string;
/** What the booking page shows for a refusal: the numbered message translated with its numbers, else the text translated. */
export function bookingErrorText(tr: Tr, r: { error?: unknown; i18n?: { key?: unknown; args?: unknown } } | null | undefined, fallback: string): string {
  const k = r?.i18n?.key;
  if (typeof k === 'string' && BOOKING_ERRORS_HE.includes(k)) {
    const args = Array.isArray(r?.i18n?.args) ? (r!.i18n!.args as unknown[]).map((a) => (typeof a === 'number' ? a : String(a))) : [];
    return tr(k, args);
  }
  // A rate limit's sentence carries the wait in Hebrew words, so its full text is never in the ar/en tables (2026-12-26 audit). A client
  // of an Arabic or English business gets the general sentence in her language; Hebrew keeps the exact one with the wait.
  if ((r as { rateLimited?: unknown } | null | undefined)?.rateLimited === true && typeof r?.error === 'string') {
    const exact = tr(r.error);
    if (exact !== r.error) return exact;
    const general = tr(RATE_LIMITED_HE);
    return general !== RATE_LIMITED_HE ? general : r.error;
  }
  return typeof r?.error === 'string' && r.error ? tr(r.error) : fallback;
}

export const RATE_LIMITED_HE = 'נשלחו יותר מדי בקשות. אפשר לנסות שוב בעוד כמה דקות.';
