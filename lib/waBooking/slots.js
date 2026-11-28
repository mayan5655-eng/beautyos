// lib/waBooking/slots.js
//
// The times the WhatsApp bot may OFFER a client in the conversation (lib/waBooking/agent.js).
//
// Pure: no clock, no database. Everything comes in, so the answer can be tested for any business on any day.
//
// What "free" means here is what the booking page means by it, from the same pieces:
//   - her hours for that weekday (lib/businessHours.ts), the whole treatment before closing;
//   - the public busy list (/api/availability: every appointment up to its end plus its buffer, and her lunch break);
//   - this treatment's own buffer after it (lib/serviceBuffer.ts);
//   - not sooner than the self-booking notice, not further ahead than she allows (lib/bookingPolicy.ts);
//   - not on a holiday she is closed on (lib/holidayClosure).
// The half-hour grid is the booking page's (SLOT_STEP in app/BookingPage.jsx).
//
// An offer is never a promise. The booking itself goes through /api/book-appointment, which checks every one of these
// again at the moment of booking and refuses a slot that was taken in between; this list only has to be honest enough
// that what the bot says is almost always still true a few minutes later.
import { freeStartsOn, rebookInterval } from '../rebookNext.js';
import { dayHoursFrom } from '../businessHours.ts';
import { isTooSoonForSelfBooking, isTooFarAhead, resolveBookingRules } from '../bookingPolicy.ts';
import { closedForHoliday } from '../holidayClosure.ts';
import { serviceBufferMinutes, businessBufferDefault } from '../serviceBuffer.ts';
import { hebrewDateShort } from '../messages.js';

export const CHAT_SLOT_STEP = 30;
export const PARTS_OF_DAY = ['any', 'morning', 'afternoon', 'evening'];
const PART_RANGE = { morning: [0, 12 * 60], afternoon: [12 * 60, 16 * 60], evening: [16 * 60, 24 * 60] };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const dayNum = (iso) => Math.floor(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000);
const addDays = (iso, n) => new Date((dayNum(iso) + n) * 86400000).toISOString().slice(0, 10);
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** "16:00" | "16" | "4:30" -> minutes from midnight, or null. Twenty-four hour clock only: the offer list is the source of times. */
export function parseTime(value) {
  const m = /^\s*(\d{1,2})(?::(\d{2}))?\s*$/.exec(String(value ?? ''));
  if (!m) return null;
  const h = Number(m[1]), min = m[2] ? Number(m[2]) : 0;
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** "שלישי 2.12 בשעה 16:00": how an offered time is written to the model, and so to the client. */
export function slotLabel(date, minute) {
  return `יום ${hebrewDateShort(date)} בשעה ${hhmm(minute)}`;
}

/**
 * Up to `limit` free times for one treatment, spread over days so the client gets a real choice.
 *
 * @param {object} p
 * @param {object} p.settings    her settings row (hours, branding with the booking rules)
 * @param {{name: string, duration?: number, buffer_minutes?: number} | null} p.service   null (a treatment she does not offer) gives []
 * @param {Array<{date: string, start: number, end: number}>} p.busy   the public busy list
 * @param {Date} p.now
 * @param {string} p.today       YYYY-MM-DD, her local day
 * @param {string} [p.from]      first day to look at (default: today)
 * @param {number} [p.days=14]   how many days to look at from `from`
 * @param {'any'|'morning'|'afternoon'|'evening'} [p.part='any']
 * @param {number|null} [p.preferMinute]  the time of day she usually comes; times nearest to it are offered first
 * @param {number} [p.limit=4]
 * @param {number} [p.perDay=2]
 * @returns {Array<{date: string, minute: number, time: string, label: string}>}
 */
export function chatSlots({ settings, service, busy, now, today, from, days = 14, part = 'any', preferMinute = null, limit = 4, perDay = 2 }) {
  if (!service || !ISO.test(String(today || ''))) return [];
  const rules = resolveBookingRules(settings?.branding ?? null);
  const duration = Number(service.duration) > 0 ? Number(service.duration) : 60;
  const bufferAfter = serviceBufferMinutes(service, businessBufferDefault(settings?.branding ?? null));
  const hoursFor = (weekday) => dayHoursFrom(settings, weekday);
  const start = ISO.test(String(from || '')) && from > today ? from : today;
  const range = PART_RANGE[part] || null;
  const out = [];
  for (let i = 0; i < days && out.length < limit; i++) {
    const date = addDays(start, i);
    if (isTooFarAhead(date, rules.maxDaysAhead, now)) break;
    if (closedForHoliday(settings?.branding ?? null, date)) continue;
    let starts = freeStartsOn({ date, duration, hoursFor, busy, step: CHAT_SLOT_STEP, bufferAfter })
      .filter((m) => !isTooSoonForSelfBooking(date, m, now))
      .filter((m) => !range || (m >= range[0] && m < range[1]));
    if (!starts.length) continue;
    // Nearest to her usual time first; with no usual time, the day's earliest and one later in the day, not two neighbours.
    if (Number.isFinite(preferMinute)) starts = [...starts].sort((a, b) => Math.abs(a - preferMinute) - Math.abs(b - preferMinute) || a - b);
    else if (starts.length > perDay) starts = [starts[0], starts[Math.floor(starts.length / 2)], ...starts.slice(1)];
    const picked = [];
    for (const m of starts) { if (picked.length >= perDay || out.length + picked.length >= limit) break; if (!picked.includes(m)) picked.push(m); }
    for (const m of picked.sort((a, b) => a - b)) out.push({ date, minute: m, time: hhmm(m), label: slotLabel(date, m) });
  }
  return out;
}

/**
 * What the bot knows about a returning client, from her own past visits: the treatment she takes, the time of day she comes,
 * and the day her rhythm says she is due. Null for someone with no past visit (a new client is asked, never guessed).
 *
 * @param {Array<{date?: string, service?: string, start_minute?: number|null, hour?: number|null, confirmation_status?: string, kind?: string}>} appts
 * @param {string} today  YYYY-MM-DD
 * @param {string[]} [businessFields]
 * @returns {{service: string, usualMinute: number|null, lastDate: string, intervalDays: number, basis: string, dueDate: string} | null}
 */
export function regularOf(appts, today, businessFields) {
  const visits = (appts || [])
    .filter((a) => a && typeof a.date === 'string' && ISO.test(a.date.slice(0, 10)) && a.date.slice(0, 10) <= today)
    .filter((a) => a.confirmation_status !== 'cancelled' && a.confirmation_status !== 'no_show' && a.kind !== 'personal' && a.service)
    .map((a) => ({ date: a.date.slice(0, 10), service: String(a.service), minute: Number.isFinite(a.start_minute) ? Number(a.start_minute) : Number.isFinite(a.hour) ? Number(a.hour) * 60 : null }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (!visits.length) return null;
  const count = new Map();
  for (const v of visits) count.set(v.service, (count.get(v.service) || 0) + 1);
  // Her most frequent treatment; on a tie, the most recent of them.
  const top = Math.max(...count.values());
  const service = [...visits].reverse().find((v) => count.get(v.service) === top).service;
  const minutes = visits.filter((v) => v.service === service && v.minute !== null).map((v) => v.minute).sort((a, b) => a - b);
  const usualMinute = minutes.length ? minutes[Math.floor((minutes.length - 1) / 2)] : null;
  const lastDate = visits[visits.length - 1].date;
  const { days, basis } = rebookInterval({ visits, service, businessFields });
  return { service, usualMinute, lastDate, intervalDays: days, basis, dueDate: addDays(lastDate, days) };
}
