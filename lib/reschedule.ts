// lib/reschedule.ts
//
// "להזיז את התור": the client moves her own appointment from the link in her confirmation or reminder
// (app/api/confirm/reschedule, app/confirm/page.jsx).
//
// Pure: no database, no clock of its own (every function takes `now`), so test-reschedule.ts runs it with node alone.
//
// The free times are decided by the SAME rules the public booking page and /api/book-appointment use, from the same
// helpers: her hours (lib/businessHours), her notice and how far ahead (lib/bookingPolicy resolveBookingRules), her break
// (lib/lunchBreak), the buffer after each treatment (lib/serviceBuffer), half-hour starts that end by closing
// (lib/apptTime slotsBetween). The one difference: the appointment being moved does not block itself, so she can move
// it half an hour later inside its own old time.
//
// The move itself is ONE update of the same row (date + start), so the old time is freed and the new one held in the
// same statement; the database's uniq_appt_slot_active (23505) and appointments_no_overlap (23P01) refuse a time a
// parallel booking took, exactly as they do for a new booking. The row keeps its id, so a paid deposit, a saved card
// and her cancellation-policy consent (all keyed by appointment id) carry over with it.

import { dayHoursFrom, type HoursSettings } from './businessHours.ts';
import { slotsBetween, overlaps } from './apptTime.ts';
import { closedForHoliday } from './holidayClosure.ts';
import { isTooSoonForSelfBooking, isTooFarAhead, wallClockNow, type BookingRules } from './bookingPolicy.ts';

/** How many times one appointment can be moved from the client's link. Her own moves in the app are not counted. */
export const MAX_MOVES_DEFAULT = 2;
export const MAX_MOVES_LIMIT = 5;
/** How many open days the move screen offers. */
export const RESCHEDULE_DAYS_SHOWN = 14;
export const RESCHEDULE_SLOT_STEP = 30;

const asObj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/** branding.booking_rules.max_reschedules (0..5); missing or malformed = 2. 0 turns moving off for her clients. */
export function maxMovesFrom(branding: unknown): number {
  const raw = asObj(asObj(branding).booking_rules).max_reschedules;
  if (raw === undefined || raw === null || raw === '') return MAX_MOVES_DEFAULT;
  const n = Number(raw);
  if (!Number.isFinite(n)) return MAX_MOVES_DEFAULT;
  return Math.min(MAX_MOVES_LIMIT, Math.max(0, Math.round(n)));
}

/** A stored move count as a whole number >= 0 (null, garbage, negative = 0). */
export function cleanMoveCount(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** Busy time on one day, each range already including its own buffer: [start, end). */
export type BusyRange = [number, number];

export type SlotRules = Pick<BookingRules, 'minLeadMinutes' | 'maxDaysAhead'>;

export type SlotQuery = {
  hours: HoursSettings | null | undefined;
  /** Her settings.branding, for the yom tov rule (lib/holidayClosure.ts). */
  branding?: unknown;
  rules: SlotRules;
  /** the treatment's own length and the buffer after it */
  duration: number;
  buffer: number;
  /** her break on every working day, as lib/lunchBreak resolveLunch returns it, or null */
  lunch?: { startMinute: number; minutes: number } | null;
  /** busy ranges by date, WITHOUT the appointment being moved */
  busyByDate: Record<string, BusyRange[]>;
  now?: Date;
};

/** Is this exact start bookable for the move? The same checks /api/book-appointment makes, in the same order. */
export function moveSlotProblem(q: SlotQuery & { date: string; start: number }): null | 'bad' | 'too_soon' | 'too_far' | 'closed' | 'hours' | 'taken' {
  const now = q.now ?? new Date();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(q.date) || !Number.isFinite(q.start) || q.start < 0 || q.start >= 1440 || q.start % 5 !== 0) return 'bad';
  // Month 13 or day 32 is an Invalid Date, whose toISOString() throws: refuse it as 'bad', never a 500.
  const asDate = new Date(q.date + 'T12:00:00Z');
  if (Number.isNaN(asDate.getTime()) || asDate.toISOString().slice(0, 10) !== q.date) return 'bad';
  if (isTooSoonForSelfBooking(q.date, q.start, now, q.rules.minLeadMinutes)) return 'too_soon';
  if (isTooFarAhead(q.date, q.rules.maxDaysAhead, now)) return 'too_far';
  // Yom tov, unless she opens on chag (lib/holidayClosure.ts). Without q.branding the day is judged as before.
  if (q.branding !== undefined && closedForHoliday(q.branding, q.date)) return 'closed';
  const dh = dayHoursFrom(q.hours, new Date(q.date + 'T12:00:00Z').getUTCDay());
  if (!dh) return 'closed';
  const duration = Number(q.duration) > 0 ? Number(q.duration) : 60;
  const buffer = Number(q.buffer) > 0 ? Number(q.buffer) : 0;
  if (q.start < dh.open * 60 || q.start + duration > dh.close * 60) return 'hours';
  const lunch = q.lunch;
  if (lunch && Number(lunch.minutes) > 0 && overlaps(q.start, q.start + duration + buffer, Number(lunch.startMinute), Number(lunch.startMinute) + Number(lunch.minutes))) return 'taken';
  const busy = q.busyByDate[q.date] || [];
  if (busy.some(([bs, be]) => overlaps(q.start, q.start + duration + buffer, bs, be))) return 'taken';
  return null;
}

/** "YYYY-MM-DD" plus n calendar days. */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/**
 * The open days and their free starts, from her Israel "today" on, up to RESCHEDULE_DAYS_SHOWN days that have at
 * least one free start, within her "how far ahead". `skip` is the appointment's current date + start, which is not offered
 * (moving to where it already is changes nothing).
 */
export function rescheduleDays(q: SlotQuery & { skip?: { date: string; start: number } | null; maxDays?: number }): Array<{ date: string; slots: number[] }> {
  const now = q.now ?? new Date();
  const today = wallClockNow(now).date;
  const out: Array<{ date: string; slots: number[] }> = [];
  const want = q.maxDays ?? RESCHEDULE_DAYS_SHOWN;
  const duration = Number(q.duration) > 0 ? Number(q.duration) : 60;
  for (let i = 0; i <= q.rules.maxDaysAhead && out.length < want; i++) {
    const date = addDays(today, i);
    const dh = dayHoursFrom(q.hours, new Date(date + 'T12:00:00Z').getUTCDay());
    if (!dh) continue;
    const slots = slotsBetween(dh.open, dh.close, RESCHEDULE_SLOT_STEP, duration).filter((start) =>
      !(q.skip && q.skip.date === date && q.skip.start === start) && moveSlotProblem({ ...q, now, date, start }) === null);
    if (slots.length) out.push({ date, slots });
  }
  return out;
}

// ── Copy (Hebrew, warm, feminine, no em dashes) ────────────────────────────────────────────────────────────────

export const RESCHEDULE_COPY = {
  title: 'להזיז את התור',
  pickDay: 'באיזה יום נוח לך?',
  pickTime: 'ובאיזו שעה?',
  confirmBtn: 'להזיז לשעה הזו',
  moving: 'מזיזה את התור שלך',
  doneTitle: 'התור הוזז!',
  noSlots: 'כרגע אין שעות פנויות לטיפול הזה בימים הקרובים. אפשר לכתוב לעסק ישירות, ונמצא יחד זמן שמתאים לך.',
  taken: 'השעה הזו נתפסה ממש עכשיו. אפשר לבחור שעה אחרת?',
  offerFromCancel: 'רוצה להזיז במקום לבטל?',
  keep: 'השארת התור כמו שהוא',
} as const;

/** The refusal once she has used her moves. Same calm shape as the other link refusals (lib/bookingPolicy clientLinkRefusal). */
export function movesUsedHe(max: number, businessName?: string): string {
  const who = String(businessName || '').trim() || 'העסק';
  if (max <= 0) return `אצל ${who} מזיזים תור ישירות מולה. אפשר לכתוב לה, והיא תשמח למצוא לך זמן אחר.`;
  const times = max === 1 ? 'פעם אחת' : max === 2 ? 'פעמיים' : `${max} פעמים`;
  return `את התור הזה כבר הזזת ${times} דרך הקישור. לשינוי נוסף אפשר ליצור קשר ישירות עם ${who}.`;
}

/** A deposit hold still waiting for payment is moved only after it is paid (or by her). */
// ── The Grow policy the client agreed to (appointment_policy_consents) ───────────────────────────────────────
//
// A late cancel or no-show under her Grow policy is judged against the window in the consent SNAPSHOT (lib/grow/cancelFees.ts
// detect(): classify(event, minutes, snap.window_hours)), not against branding's cancel_window_hours. If a move only looked at
// branding, a visit an hour away could be moved to next week and then cancelled "on time": no late fee on the saved card, a
// deposit returned that should have been kept (Vercel Security Review, PR #52). So a move is refused inside the LARGER of the two.

/** What the route read: the consent row, nothing (no policy on this appointment), or a read that failed. */
export type ConsentRead = { state: 'row'; row: { status?: unknown; snapshot?: unknown } } | { state: 'none' } | { state: 'unreadable' };

/** Postgres / PostgREST "that table is not there" (the Grow migration has not run): no appointment can have a consent yet. */
export function isTableMissingError(e: { code?: unknown; message?: unknown } | null | undefined): boolean {
  if (!e) return false;
  const code = String(e.code ?? '');
  if (code === '42P01' || code === 'PGRST205') return true;
  const msg = String(e.message ?? '');
  return /relation .* does not exist|Could not find the table/i.test(msg) && !/column/i.test(msg);
}

/** The read result as a ConsentRead. Any error except a missing table is 'unreadable': the move then fails closed. */
export function consentReadFrom(res: { data: unknown; error: unknown }): ConsentRead {
  if (res.error) return isTableMissingError(res.error as { code?: unknown; message?: unknown }) ? { state: 'none' } : { state: 'unreadable' };
  if (res.data && typeof res.data === 'object') return { state: 'row', row: res.data as { status?: unknown; snapshot?: unknown } };
  return { state: 'none' };
}

/** The consent snapshot's window in hours, or 0 when there is none. A snapshot window that is not a clean number is treated as unknown (null). */
export function snapshotWindowHours(row: { snapshot?: unknown } | null | undefined): number | null {
  const snap = row && row.snapshot && typeof row.snapshot === 'object' ? (row.snapshot as Record<string, unknown>) : null;
  if (!snap || snap.window_hours == null) return 0;
  const n = Number(snap.window_hours);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * The window a self-service move is judged by: max(branding cancel window, the agreed snapshot window), or null when it cannot
 * be known (the consent could not be read, or its window is garbage). null means refuse: a move never gets the benefit of a doubt
 * that the cancel-fee rules would not give.
 */
export function moveWindowHours(brandingHours: number, consent: ConsentRead): number | null {
  const b = Number.isFinite(Number(brandingHours)) && Number(brandingHours) > 0 ? Number(brandingHours) : 0;
  if (consent.state === 'unreadable') return null;
  if (consent.state === 'none') return b;
  const s = snapshotWindowHours(consent.row);
  return s === null ? null : Math.max(b, s);
}

/** Refused because the policy could not be read: the same "contact the business" ending as every other refusal. */
export function moveConsentUnreadableHe(businessName?: string | null): string {
  const who = String(businessName || '').trim() || 'העסק';
  return `לא הצלחנו לבדוק את מדיניות הביטול של התור הזה, אז אי אפשר להזיז אותו מהקישור כרגע. אפשר לנסות שוב בעוד רגע, או ליצור קשר ישירות עם ${who}.`;
}

export const MOVE_HELD_HE = 'התור שמור עבורך עד שהמקדמה משולמת. אחרי התשלום אפשר יהיה להזיז אותו מכאן.';

/** The owner's notification: who, from when to when, and that the old time is free again. */
export function ownerMoveMessage(p: { name?: string | null; service?: string | null; fromWhen: string; toWhen: string }): string {
  const who = String(p.name || '').trim() || 'לקוחה';
  const svc = String(p.service || '').trim();
  return [
    `${who} הזיזה את התור${svc ? ` ל${svc}` : ''} מ${p.fromWhen} ל${p.toWhen}.`,
    'השעה הקודמת התפנתה ביומן.',
  ].join(' ');
}

type TrFn = (he: string, args?: ReadonlyArray<unknown>) => string;
const whoIn = (tr: TrFn, businessName?: string | null) => String(businessName || '').trim() || tr('העסק');
/** movesUsedHe in the client's language (2026-12-26 audit). For Hebrew it is the same text. */
export function movesUsedIn(tr: TrFn, max: number, businessName?: string | null): string {
  const who = whoIn(tr, businessName);
  if (max <= 0) return tr('אצל {0} מזיזים תור ישירות מולה. אפשר לכתוב לה, והיא תשמח למצוא לך זמן אחר.', [who]);
  const times = max === 1 ? tr('פעם אחת') : max === 2 ? tr('פעמיים') : tr('{0} פעמים', [max]);
  return tr('את התור הזה כבר הזזת {0} דרך הקישור. לשינוי נוסף אפשר ליצור קשר ישירות עם {1}.', [times, who]);
}
/** moveConsentUnreadableHe in the client's language. */
export function moveConsentUnreadableIn(tr: TrFn, businessName?: string | null): string {
  return tr('לא הצלחנו לבדוק את מדיניות הביטול של התור הזה, אז אי אפשר להזיז אותו מהקישור כרגע. אפשר לנסות שוב בעוד רגע, או ליצור קשר ישירות עם {0}.', [whoIn(tr, businessName)]);
}
