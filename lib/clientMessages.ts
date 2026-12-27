// lib/clientMessages.ts
//
// The pieces every message TO A CLIENT is built from, in the business's own language (settings.branding.language, 'he' | 'ar' |
// 'en'; owner, 2026-12-02: "כל ההודעות יצאו בשפה שבוחרים במערכת"). Until now every client message was Hebrew whatever she chose.
//
// The rule that keeps this safe: for 'he' every function returns EXACTLY what the Hebrew helpers it wraps return (hebrewDate,
// durationHe, moveLine, cancelLinesHe, ...), so a Hebrew business sees no change at all, character for character. Arabic and
// English are written here, next to the Hebrew, with pick({he, ar, en}). Arabic uses Western digits (localeOf), like the
// public pages.

import { pick, localeOf, normalizeLang, type Lang } from './i18n/core.ts';
import { hebrewDate, durationHe, moveLine as moveLineHe } from './messages.js';
import { cancelLinesHe, isInsideCancelWindow, type BookingRules } from './bookingPolicy.ts';
import { toWhatsAppNumber } from './phone.ts';

export type { Lang };
export const langOr = (lang: unknown): Lang => normalizeLang(lang);

/** "יום שבת, 5 בספטמבר" / "السبت، 5 سبتمبر" / "Saturday 5 September". */
export function dateFor(dateStr: string, lang: Lang): string {
  if (lang === 'he') return hebrewDate(dateStr);
  const d = new Date(String(dateStr || '') + 'T12:00:00');
  if (Number.isNaN(+d)) return String(dateStr || '');
  return new Intl.DateTimeFormat(localeOf(lang), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Jerusalem' }).format(d);
}

/** "45 דקות" / "45 دقيقة" / "45 minutes", and the round hours the way people say them. */
export function durationFor(min: unknown, lang: Lang): string {
  if (lang === 'he') return durationHe(min as number);
  const d = Number(min);
  if (!Number.isFinite(d) || d <= 0) return '';
  if (lang === 'ar') {
    if (d === 60) return 'ساعة';
    if (d === 90) return 'ساعة ونصف';
    if (d === 120) return 'ساعتان';
    if (d % 60 === 0) return `${d / 60} ساعات`;
    return `${d} دقيقة`;
  }
  if (d === 60) return '1 hour';
  if (d === 90) return '1.5 hours';
  if (d % 60 === 0) return `${d / 60} hours`;
  return `${d} minutes`;
}

/** "24 שעות" / "24 ساعة" / "24 hours". */
export function hoursFor(h: number, lang: Lang): string {
  if (lang === 'he') return h === 1 ? 'שעה' : h === 2 ? 'שעתיים' : `${h} שעות`;
  if (lang === 'ar') return h === 1 ? 'ساعة' : h === 2 ? 'ساعتين' : `${h} ساعة`;
  return h === 1 ? '1 hour' : `${h} hours`;
}

/** The opening line: "שלום דנה! 🌸" / "مرحبا دانة! 🌸" / "Hi Dana! 🌸". */
export function greetFor(name: unknown, lang: Lang, mark = '🌸'): string {
  const n = String(name ?? '').trim();
  return n ? pick({ he: `שלום {n}! ${mark}`, ar: `مرحبا {n}! ${mark}`, en: `Hi {n}! ${mark}` }, lang, { n }) : pick({ he: `שלום! ${mark}`, ar: `مرحبا! ${mark}`, en: `Hi! ${mark}` }, lang);
}

/** The "move it" line, null in the same cases as lib/messages.js moveLine. */
export function moveLineFor(url: string | null | undefined, branding: unknown, lang: Lang): string | null {
  const he = moveLineHe(url, branding);
  if (lang === 'he' || he === null) return he;
  return pick({ he, ar: 'تحتاجين إلى تغيير الموعد؟ يمكنك اختيار موعد آخر هنا: {url}', en: 'Need to move it? You can pick another time here: {url}' }, lang, { url: String(url) });
}

/** The cancel lines of the booking confirmation, same decisions as cancelLinesHe (lib/bookingPolicy.ts), in her language. */
export function cancelLinesFor(
  rules: Pick<BookingRules, 'cancelWindowHours'>,
  opts: { underPolicy?: boolean; businessName?: string; slot?: { date: string; startMinute: number }; now?: Date },
  lang: Lang,
): { before: string; after: string | null; showLink: boolean } {
  if (lang === 'he') return cancelLinesHe(rules, opts);
  const looking = pick({ he: '', ar: 'ننتظر رؤيتك!', en: 'Looking forward to seeing you!' }, lang);
  if (opts.underPolicy) return { before: `${looking} ${pick({ he: '', ar: 'إذا تغيّر شيء، يمكنك الإلغاء من الرابط وفق شروط الإلغاء التي وافقتِ عليها:', en: 'If anything changes, you can cancel with the link, under the cancellation terms you accepted:' }, lang)}`, after: null, showLink: true };
  const h = rules.cancelWindowHours;
  if (!(h > 0)) return { before: `${looking} ${pick({ he: '', ar: 'إذا تغيّر شيء، يمكنك الإلغاء بنقرة واحدة دون الحاجة إلى شرح:', en: 'If anything changes, you can cancel in one tap, no explanation needed:' }, lang)}`, after: null, showLink: true };
  const who = String(opts.businessName || '').trim() || pick({ he: 'העסק', ar: 'المصلحة', en: 'the business' }, lang);
  if (opts.slot && isInsideCancelWindow(opts.slot.date, Number(opts.slot.startMinute), h, opts.now ?? new Date())) {
    return { before: `${looking} ${pick({ he: '', ar: 'إذا تغيّر شيء، الإلغاء فقط مباشرة مع {who}.', en: 'If anything changes, please cancel directly with {who}.' }, lang, { who })}`, after: null, showLink: false };
  }
  return {
    before: `${looking} ${pick({ he: '', ar: 'إذا تغيّر شيء، يمكنك الإلغاء من الرابط حتى {h} قبل الموعد:', en: 'If anything changes, you can cancel with the link up to {h} before the appointment:' }, lang, { h: hoursFor(h, lang) })}`,
    after: pick({ he: '', ar: 'أقل من {h} قبل الموعد، الإلغاء فقط مباشرة مع {who}.', en: 'Less than {h} before, please cancel directly with {who}.' }, lang, { h: hoursFor(h, lang), who }),
    showLink: true,
  };
}

/** Short lines shared by the booking confirmation and the reminders. */
export const CM = {
  booked: { he: 'התור שלך ב{biz} נקבע.', ar: 'تم تحديد موعدك في {biz}.', en: 'Your appointment at {biz} is booked.' },
  therapist: { he: 'מטפלת: {t}', ar: 'المعالِجة: {t}', en: 'With: {t}' },
  bye: { he: 'להתראות,\n{biz}', ar: 'إلى اللقاء،\n{biz}', en: 'See you soon,\n{biz}' },
  dear: { he: 'יקרה', ar: 'عزيزتي', en: 'there' },
  business: { he: 'העסק', ar: 'المصلحة', en: 'the business' },
  reminder: { he: 'תזכורת לתור שלך ב{biz}.', ar: 'تذكير بموعدك في {biz}.', en: 'A reminder of your appointment at {biz}.' },
  toConfirm: { he: 'לאישור: {url}', ar: 'للتأكيد: {url}', en: 'To confirm: {url}' },
  writeDirect: { he: 'אם משהו משתנה, אפשר לכתוב ישירות ל{biz}.', ar: 'إذا تغيّر شيء، يمكنك الكتابة مباشرة إلى {biz}.', en: 'If anything changes, you can message {biz} directly.' },
  // The same line with her own WhatsApp (settings.business_phone), so the client reaches HER, not the shared sending number.
  writeDirectLink: { he: 'אם משהו משתנה, אפשר לכתוב ישירות ל{biz} כאן: {url}', ar: 'إذا تغيّر شيء، يمكنك الكتابة مباشرة إلى {biz} هنا: {url}', en: 'If anything changes, you can message {biz} directly here: {url}' },
  askDirect: { he: 'לכל שאלה, אפשר לכתוב ישירות ל{biz}: {url}', ar: 'لأي سؤال، يمكنك الكتابة مباشرة إلى {biz}: {url}', en: 'Any questions? You can message {biz} directly: {url}' },
  cancelHere: { he: 'אם צריך לבטל, אפשר כאן: {url}', ar: 'إذا احتجتِ إلى الإلغاء، يمكنك ذلك هنا: {url}', en: 'If you need to cancel, you can do it here: {url}' },
  reminderTomorrow: { he: 'תזכורת לתור שלך מחר ב{biz}:', ar: 'تذكير بموعدك غدًا في {biz}:', en: 'A reminder of your appointment tomorrow at {biz}:' },
  reminderToday: { he: 'תזכורת לתור שלך היום ב{biz}:', ar: 'تذكير بموعدك اليوم في {biz}:', en: 'A reminder of your appointment today at {biz}:' },
  reminderOn: { he: 'תזכורת לתור שלך ב{biz}:', ar: 'تذكير بموعدك في {biz}:', en: 'A reminder of your appointment at {biz}:' },
  confirmAsk: { he: 'מגיעה? אפשר לאשר כאן:', ar: 'هل ستأتين؟ يمكنك التأكيد هنا:', en: 'Coming? You can confirm here:' },
  cancelAsk: { he: 'צריכה לבטל? כאן:', ar: 'تحتاجين إلى الإلغاء؟ هنا:', en: 'Need to cancel? Here:' },
  reminderIsToday: { he: 'תזכורת לתור שלך ב{biz} היום.', ar: 'تذكير بموعدك اليوم في {biz}.', en: 'A reminder of your appointment today at {biz}.' },
  reminderIsTomorrow: { he: 'תזכורת לתור שלך ב{biz} מחר.', ar: 'تذكير بموعدك غدًا في {biz}.', en: 'A reminder of your appointment tomorrow at {biz}.' },
} as const;

export const say = (key: keyof typeof CM, lang: Lang, vars?: Record<string, string | number>): string => pick(CM[key], lang, vars);

/**
 * Her own WhatsApp, as a wa.me link, from settings.business_phone; null when there is no usable number. Every automatic message
 * goes out from the ONE central number, so without this the client has no way to answer the business itself (2026-12-27 audit
 * BL-01: "אפשר לכתוב ישירות ל{biz}" with no number).
 */
export function businessWaLink(phone: unknown): string | null {
  const digits = toWhatsAppNumber(typeof phone === 'string' ? phone : phone == null ? '' : String(phone));
  return digits ? `https://wa.me/${digits}` : null;
}

/** "If anything changes, write to {biz}" - with her own wa.me link when she has a business phone, the plain line otherwise. */
export function writeDirectFor(biz: string, businessPhone: unknown, lang: Lang): string {
  const url = businessWaLink(businessPhone);
  return url ? say('writeDirectLink', lang, { biz, url }) : say('writeDirect', lang, { biz });
}

/** "Any questions? write to {biz}: wa.me/..." - null when she has no business phone (nothing is said then). */
export function askDirectFor(biz: string, businessPhone: unknown, lang: Lang): string | null {
  const url = businessWaLink(businessPhone);
  return url ? say('askDirect', lang, { biz, url }) : null;
}
