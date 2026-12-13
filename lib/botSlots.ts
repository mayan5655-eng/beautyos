// lib/botSlots.ts
//
// The WhatsApp bot offers REAL free times from her diary (stage 1 of the AI receptionist, Dec 2026).
//
// The bot used to answer "I want an appointment" with the general booking link. Now, when the client names a treatment,
// the bot is handed the next few free times for it, each with a link that opens /book on that treatment, day and time,
// so the client only confirms. The times come from the SAME rules /book applies and /api/book-appointment enforces:
// her hours per day, yom tov closures, her break, every appointment plus its buffer, the treatment's own buffer, her
// minimum notice and how far ahead she lets clients book. The booking route checks everything again on submit, so a time
// taken in between is refused there, never double-booked.
//
// Off unless BOT_BOOKING_ENABLED=1 AND the business is listed in BOT_BOOKING_TENANTS (comma separated ids). With it off
// the bot's prompt is byte for byte what it was. A business on the team calendar (two or more staff) gets no times yet:
// whose diary a time belongs to is a question this stage does not answer, so the bot keeps sending the general link.
//
// Pure: no database, no clock of its own. lib/botSlotsServer.ts reads the diary; this file decides.

import { slotsBetween, overlaps } from './apptTime.ts';
import { dayHoursFrom, type HoursSettings } from './businessHours.ts';
import { closedForHoliday } from './holidayClosure.ts';
import { isTooSoonForSelfBooking, wallClockNow, resolveBookingRules } from './bookingPolicy.ts';
import { serviceBufferMinutes, businessBufferDefault } from './serviceBuffer.ts';

export type BusyRange = { date: string; start: number; end: number };
export type BotService = { name?: string | null; duration?: number | string | null; buffer_minutes?: unknown; active?: unknown };
export type BotSlot = { date: string; start: number };

/** Same step as the booking page (app/BookingPage.jsx SLOT_STEP). */
export const BOT_SLOT_STEP = 30;
/** How many times the bot offers at once: enough to choose, short enough for WhatsApp. */
export const BOT_SLOT_COUNT = 3;

export function botBookingEnabled(env: Record<string, string | undefined>, tenantId: string): boolean {
  if (String(env.BOT_BOOKING_ENABLED || '').trim() !== '1') return false;
  const list = String(env.BOT_BOOKING_TENANTS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return !!tenantId && list.includes(String(tenantId).trim().toLowerCase());
}

/** "YYYY-MM-DD" plus n days, calendar arithmetic only (no time zone can move it). */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** 0 = Sunday ... 6 = Saturday, for a "YYYY-MM-DD" (the business's own calendar day). */
export function weekday(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * Which treatment the client means: an active service whose name appears in her message, or failing that in her
 * recent messages (newest first). Longest name wins, so "פילינג כימי עמוק" beats "פילינג". None or a tie of two
 * different services of the same length = null, and the bot asks which treatment.
 */
export function pickService(services: BotService[], texts: string[]): BotService | null {
  const active = (services || []).filter((s) => s && s.active !== false && String(s.name || '').trim());
  const norm = (s: string) => s.replace(/[֑-ׇ"'״׳]/g, '').replace(/\s+/g, ' ').trim();
  for (const raw of texts) {
    const text = norm(String(raw || ''));
    if (!text) continue;
    const hits = active.filter((s) => text.includes(norm(String(s.name))));
    if (!hits.length) continue;
    const longest = Math.max(...hits.map((s) => norm(String(s.name)).length));
    const top = hits.filter((s) => norm(String(s.name)).length === longest);
    if (new Set(top.map((s) => norm(String(s.name)))).size === 1) return top[0];
    return null;
  }
  return null;
}

/**
 * The next free start times for one treatment, at most one per day so she gets a real choice of days, earliest first.
 * Mirrors app/BookingPage.jsx (dayWindow, freeAt, tooSoon, availableDays) for a business with one practitioner.
 */
export function nextFreeSlots({
  settings, branding, busy, service, now = new Date(), count = BOT_SLOT_COUNT,
}: {
  settings: HoursSettings | null | undefined;
  branding: unknown;
  busy: BusyRange[];
  service: BotService;
  now?: Date;
  count?: number;
}): BotSlot[] {
  const rules = resolveBookingRules(branding);
  const duration = Number(service?.duration) || 60;
  const buffer = serviceBufferMinutes(service as never, businessBufferDefault(branding));
  const today = wallClockNow(now).date;
  const out: BotSlot[] = [];
  for (let i = 0; i <= rules.maxDaysAhead && out.length < count; i++) {
    const ds = addDays(today, i);
    if (closedForHoliday(branding, ds)) continue;
    const dh = dayHoursFrom(settings, weekday(ds));
    if (!dh) continue;
    const dayBusy = (busy || []).filter((b) => b.date === ds);
    const m = slotsBetween(dh.open, dh.close, BOT_SLOT_STEP, duration).find((start) =>
      !isTooSoonForSelfBooking(ds, start, now, rules.minLeadMinutes)
      && !dayBusy.some((b) => overlaps(start, start + duration + buffer, Number(b.start), Number(b.end))));
    if (m !== undefined) out.push({ date: ds, start: m });
  }
  return out;
}

const DAY_HE = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** "יום שלישי 16.12 בשעה 14:30" */
export function slotLabelHe(s: BotSlot): string {
  const [, mo, d] = s.date.split('-').map(Number);
  return `יום ${DAY_HE[weekday(s.date)]} ${d}.${mo} בשעה ${hhmm(s.start)}`;
}

/** /book opened on this treatment, day and time (app/BookingPage.jsx reads service, date, time). */
export function slotLink(appUrl: string, tenantId: string, serviceName: string, s: BotSlot): string {
  // src=bot: the booking it leads to is labelled as the bot's (lib/bookingSource.ts), so her home card can count it honestly.
  const q = new URLSearchParams({ t: tenantId, service: serviceName, date: s.date, time: hhmm(s.start), src: 'bot' });
  return `${appUrl.replace(/\/$/, '')}/book?${q.toString()}`;
}

/**
 * The block added to the bot's system prompt. With times: the exact list and the rule to offer only these. With a
 * treatment but no free time in her window: say so and send the general link. Without a treatment: ask which one.
 */
export function slotsBlockHe({ appUrl, tenantId, service, slots }: { appUrl: string; tenantId: string; service: BotService | null; slots: BotSlot[] }): string {
  if (!service) {
    return `קביעת תור: אם הלקוחה רוצה לקבוע תור ולא אמרה לאיזה טיפול, שאלי אותה לאיזה טיפול, כדי שתוכלי להציע לה שעות פנויות.`;
  }
  const name = String(service.name);
  if (!slots.length) {
    return `קביעת תור ל"${name}": אין כרגע שעה פנויה ביומן בטווח שהמטפלת פתחה לקביעה. אם הלקוחה רוצה תור, אמרי לה את זה בעדינות והפני לקישור הקביעה הכללי.`;
  }
  const lines = slots.map((s, i) => `${i + 1}. ${slotLabelHe(s)}: ${slotLink(appUrl, tenantId, name, s)}`).join('\n');
  return `שעות פנויות אמיתיות מהיומן ל"${name}" (נבדקו עכשיו):
${lines}
כשהלקוחה רוצה לקבוע תור ל"${name}", הציעי לה את השעות האלה בדיוק, כל אחת עם הקישור שלה, וכתבי שבלחיצה על הקישור היא רק מאשרת. אל תציעי שום שעה אחרת ואל תכתבי שהתור נקבע: הוא נקבע רק כשהיא מאשרת בקישור. אם אף שעה לא מתאימה לה, הפני לקישור הקביעה הכללי.`;
}
