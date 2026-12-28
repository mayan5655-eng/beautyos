// lib/planCopyOwner.ts
//
// lib/planCopy.ts in HER language: the trial banner, the closed-account screen and the billing notices of the owner's app.
//
// lib/planCopy.ts stays the Hebrew source (the API guard, her public booking page and the tests read it). Its sentences are
// built with dates and prices, so translating the finished sentence never matches a table key. These are the same sentences as tr()
// templates with {0} placeholders; in Hebrew they return exactly what planCopy returns (test-i18n.ts checks that, so the two
// cannot drift), and in Arabic or English they come from lib/i18n/strings/owner.{ar,en}.json.
//
// Kept apart from planCopy on purpose: planCopy is also a lookup of the PUBLIC tables (scripts/i18n-extract.mjs), and these
// owner-only templates do not belong there.
import type { PlanStatus } from './planState.ts';
import { PLAN_PRICES, ANNUAL_MONTHS_PAID, annualPriceOf, priceHe } from './pricing.ts';
import {
  trialEndDateHe, BLOCKED_CLIENTS_NOTE_HE, PLAN_PAY_HINT_HE, READ_ONLY_BADGE_HE, UPGRADE_HINT_HE, WRITE_BLOCKED_TOAST_HE,
  DISABLED_REASON_HE, CTA_WHATSAPP_HE, CTA_RENEW_HINT_HE,
} from './planCopy.ts';
import { tr } from './i18n/tr.ts';

export function daysText(n: number): string {
  if (n === 1) return tr('יום אחד');
  if (n === 2) return tr('יומיים');
  return tr('{0} ימים', [n]);
}

export const priceLineText = (): string => tr('מחיר השקה {0} לחודש.', [priceHe(PLAN_PRICES.launch)]);

export function trialGentleText(days: number, endsAt?: Date | null): string {
  const date = trialEndDateHe(endsAt);
  return date
    ? tr('תקופת ההתנסות שלך פעילה, נשארו עוד {0}, עד {1}', [daysText(days), date])
    : tr('תקופת ההתנסות שלך פעילה, נשארו עוד {0}', [daysText(days)]);
}

export function trialUrgentTitleText(days: number): string {
  return days === 1 ? tr('תקופת ההתנסות מסתיימת בקרוב') : tr('תקופת ההתנסות מסתיימת בעוד {0}', [daysText(days)]);
}

const urgentBody = () =>
  tr('בסוף ההתנסות המערכת נסגרת עד לחידוש המנוי. {0} כתבי לי ונסגור את זה בקלות, בלי הפסקה בעבודה. כל מה שיצרת נשמר אצלנו, גם אם תרצי לעצור.', [priceLineText()]);

export function trialUrgentBodyText(endsAt?: Date | null, graceDays = 0): string {
  const date = trialEndDateHe(endsAt);
  const grace = date && graceDays > 0 ? ' ' + tr('דף ההזמנות שלך יישאר פתוח ללקוחות עוד {0} אחרי זה.', [daysText(graceDays)]) : '';
  return date ? `${tr('תקופת ההתנסות מסתיימת בתאריך {0}.', [date])}${grace} ${urgentBody()}` : urgentBody();
}

export function blockedNoticeText(status: PlanStatus, endedAt?: Date | null): { title: string; body: string } {
  if (status === 'paused') {
    return {
      title: tr('החשבון בהשהיה'),
      body: tr('המערכת סגורה בזמן ההשהיה. היומן, הלקוחות וכל מה שיצרת שמורים במלואם, ויחזרו בדיוק כמו שהיו. כשתרצי לחזור, אני כאן.'),
    };
  }
  const date = trialEndDateHe(endedAt);
  return {
    title: tr('תקופת ההתנסות הסתיימה'),
    body: (date ? tr('ההתנסות הסתיימה בתאריך {0}.', [date]) + ' ' : '')
      + tr('המערכת סגורה עד לחידוש המנוי. היומן, הלקוחות וכל מה שיצרת שמורים במלואם, ויחזרו בדיוק כמו שהיו ברגע שתחדשי.'),
  };
}

export function blockedClientsNoteText(graceEndsAt?: Date | null, now: Date = new Date()): string {
  if (!graceEndsAt || graceEndsAt.getTime() <= now.getTime()) return tr('עד החידוש לא נשלחות תזכורות ללקוחות שכבר קבעו תור, ודף ההזמנות שלך לא מקבל תורים חדשים. הכול חוזר לפעול ברגע שתחדשי.');
  return tr('דף ההזמנות שלך עדיין פתוח ללקוחות עד {0}, כדי שאף לקוחה לא תיתקע. תורים חדשים נשמרים ביומן ומחכים לך כשתחדשי. עד אז גם הלקוחות שכבר קבעו תור ממשיכות לקבל תזכורות. אחרי התאריך הזה הדף מפסיק לקבל תורים חדשים והתזכורות נעצרות, עד החידוש.', [trialEndDateHe(graceEndsAt)]);
}

export const planPayCtaText = (price: number): string => tr('לתשלום המנוי, {0} לחודש', [priceHe(price)]);
export const upgradeCtaText = (price: number): string => tr('הצטרפות למנוי, {0} לחודש', [priceHe(price)]);
export const payToContinueText = (price: number): string => tr('תשלום וחזרה לעבודה, {0} לחודש', [priceHe(price)]);

export function annualOfferText(monthly: number): string {
  const free = 12 - ANNUAL_MONTHS_PAID;
  return free === 2
    ? tr('תשלום שנתי: {0} לשנה, חודשיים מתנה', [priceHe(annualPriceOf(monthly))])
    : tr('תשלום שנתי: {0} לשנה, {1} חודשים מתנה', [priceHe(annualPriceOf(monthly)), free]);
}

// The fixed lines, in her language (each is the planCopy constant, word for word, as a tr() key).
export const planPayHintText = () => tr('אחרי התשלום אני פותחת לך את החשבון, בדרך כלל באותו יום. שילמת? אפשר לשלוח לי צילום של האישור בוואטסאפ ואפתח מיד.');
export const readOnlyBadgeText = () => tr('המערכת סגורה עד לחידוש המנוי');
export const upgradeHintText = () => tr('החיוב הראשון רק כשתקופת ההתנסות מסתיימת.');
export const writeBlockedToastText = () => tr('המערכת סגורה עד לחידוש המנוי, אז לא ניתן להוסיף או לעדכן כרגע. כל הנתונים שלך שמורים.');
export const disabledReasonText = () => tr('לא זמין עד לחידוש המנוי.');
export const ctaWhatsappText = () => tr('דברי איתי בוואטסאפ');
export const ctaRenewHintText = () => tr('לחידוש המנוי או לכל שאלה, אני זמינה בוואטסאפ.');

/** For test-i18n.ts: each fixed line above next to the planCopy constant it must equal in Hebrew. */
export const FIXED_LINES: ReadonlyArray<[() => string, string]> = [
  [planPayHintText, PLAN_PAY_HINT_HE], [readOnlyBadgeText, READ_ONLY_BADGE_HE], [upgradeHintText, UPGRADE_HINT_HE],
  [writeBlockedToastText, WRITE_BLOCKED_TOAST_HE], [disabledReasonText, DISABLED_REASON_HE], [ctaWhatsappText, CTA_WHATSAPP_HE],
  [ctaRenewHintText, CTA_RENEW_HINT_HE], [() => blockedClientsNoteText(null), BLOCKED_CLIENTS_NOTE_HE],
];
