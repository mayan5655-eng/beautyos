// lib/gapFinder.ts
//
// Smart Gap & Drop-off Autopilot, part 1: the FREE time in her calendar worth offering. Pure: no database, no clock of its own (the
// caller passes `now`), so test-gap-finder.ts proves every rule with plain arrays.
//
// A gap is a free stretch inside her working hours that is long enough for her SHORTEST active treatment (its duration plus its own
// buffer, lib/serviceBuffer.ts), starting between 24 hours and 7 days from now (Israel time).
//
// What takes time away, the same rules the booking page and the claim route use:
//   - every appointment that is not cancelled, busy until its end PLUS its buffer (bufferLookup, the stored buffer_minutes wins when
//     larger). That includes her personal blocks (kind 'personal', buffer 0) and the pending holds: a deposit hold and a claim hold
//     are both a 'pending' appointment (lib/grow/cancelFees.ts, lib/claimHold.ts), so they are busy like any booking;
//   - `offered`: slots already out in a live offer (slot_offers 'sent' and not expired), so the same time is not offered twice;
//   - her lunch break (lib/lunchBreak.js), for the owner only, as the claim route applies it (lib/teamGuard.ts claimSlotOk);
//   - yom tov, unless she opens on chag (lib/holidayClosure.ts), and every day her hours say she is closed.
// Staff: with the team calendar on, each active person is judged by her own hours (lib/team.ts staffDayHours) and only her own
// appointments (belongsTo). `practitioners: [null]` is the single-practitioner path: business hours and the whole calendar.

import { startMinute } from './apptTime.ts';
import { dayHoursFrom, type HoursSettings } from './businessHours.ts';
import { bufferLookup, businessBufferDefault, bufferedRange, serviceBufferMinutes } from './serviceBuffer.ts';
import { staffDayHours, belongsTo, staffIdForWrite, type Staff } from './team.ts';
import { resolveLunch } from './lunchBreak.js';
import { closedForHoliday } from './holidayClosure.ts';

export const MIN_LEAD_MINUTES = 24 * 60;
export const MAX_LEAD_MINUTES = 7 * 24 * 60;
/** A gap's start is rounded up to this, so an offer says 10:45 and never 10:43. */
export const START_STEP = 5;

export type GapAppt = {
  date?: unknown; start_minute?: number | null; hour?: number | null; duration?: number | string | null;
  confirmation_status?: unknown; kind?: unknown; service?: unknown; buffer_minutes?: unknown; staff_id?: unknown;
};
export type GapService = { name?: unknown; duration?: unknown; buffer_minutes?: unknown; active?: unknown };
export type GapOffer = { slot_date?: unknown; slot_start_minute?: number | null; slot_hour?: number | null; duration?: unknown; service?: unknown; staff_id?: unknown };
export type Gap = { date: string; startMinute: number; endMinute: number; staffId: string | null; length: number };

export type GapFinderInput = {
  settings: (HoursSettings & { branding?: unknown }) | null | undefined;
  /** [null] = one practitioner (business hours, every appointment). Otherwise the ACTIVE staff, each judged on her own. */
  practitioners: Array<Staff | null>;
  appointments: GapAppt[];
  services: GapService[];
  offered?: GapOffer[];
  now: Date;
  minLeadMinutes?: number;
  maxLeadMinutes?: number;
  /** Override for tests; defaults to her own rule (closedForHoliday). */
  closedOn?: (day: string) => boolean;
};

const dayNum = (d: string) => Math.floor(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86_400_000);
const dayFromNum = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);
const weekdayOf = (d: string) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), 12)).getUTCDay();

/** Israel's calendar day and minute of the day for a moment. */
export function israelNow(now: Date): { day: string; minute: number } {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(now).filter((x) => x.type !== 'literal').map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, minute: (Number(p.hour) % 24) * 60 + Number(p.minute) };
}

/** The shortest active treatment, buffer included, in minutes; null when she has no active treatment with a length. */
export function shortestService(services: GapService[] | null | undefined, businessDefault = 0): number | null {
  let best: number | null = null;
  for (const s of services || []) {
    if (!s || s.active === false) continue;
    const d = Number(s.duration);
    if (!(d > 0)) continue;
    const total = d + serviceBufferMinutes(s as { buffer_minutes?: unknown }, businessDefault);
    if (best === null || total < best) best = total;
  }
  return best;
}

/** [open, close) minus the busy ranges, as free [start, end) ranges. */
export function freeRanges(open: number, close: number, busy: Array<[number, number]>): Array<[number, number]> {
  const sorted = busy.filter(([s, e]) => e > open && s < close).sort((a, b) => a[0] - b[0]);
  const out: Array<[number, number]> = [];
  let cur = open;
  for (const [s, e] of sorted) {
    if (s > cur) out.push([cur, Math.min(s, close)]);
    if (e > cur) cur = e;
    if (cur >= close) break;
  }
  if (cur < close) out.push([cur, close]);
  return out;
}


type BufferOf = (a: { service?: unknown; kind?: unknown; buffer_minutes?: unknown }) => number;

/**
 * One person's busy ranges on one day, buffers included: her appointments (all of them on the single-practitioner path), the live
 * offers of her time, and the owner's lunch break. `appointments` and `offers` are that day's, cancelled ones already left out.
 */
export function busyFor({ p, appointments, offers = [], bufferOf, lunch }: {
  p: Staff | null; appointments: GapAppt[]; offers?: GapOffer[]; bufferOf: BufferOf; lunch: { startMinute: number; minutes: number } | null;
}): Array<[number, number]> {
  const busy: Array<[number, number]> = [];
  for (const a of appointments) {
    if (a.confirmation_status === 'cancelled') continue;
    if (p && !belongsTo(a, p)) continue;
    const st = startMinute(a);
    if (st === null) continue;
    const dur = Number(a.duration) > 0 ? Number(a.duration) : 0;
    busy.push(bufferedRange(st, st + dur, bufferOf(a as { service?: unknown; kind?: unknown; buffer_minutes?: unknown })));
  }
  for (const o of offers) {
    if (p && !belongsTo(o, p)) continue;
    const st = startMinute({ start_minute: o.slot_start_minute, hour: o.slot_hour });
    if (st === null) continue;
    const dur = Number(o.duration) > 0 ? Number(o.duration) : 60;
    busy.push(bufferedRange(st, st + dur, bufferOf({ service: o.service })));
  }
  if (lunch && (!p || p.is_owner)) busy.push([lunch.startMinute, lunch.startMinute + lunch.minutes]);
  return busy;
}

/**
 * Is [start, start + duration + its buffer) still inside her hours and free, right now? The send route's re-check (lib/gapAutopilot.ts):
 * hours may have passed since the scan. `p` null = the single-practitioner path. A day she is closed (hours, yom tov) is not free.
 */
export function slotStillFree(i: {
  settings: (HoursSettings & { branding?: unknown }) | null | undefined; p: Staff | null; appointments: GapAppt[]; offers?: GapOffer[];
  services: GapService[]; date: string; start: number; duration: number; service: string; closedOn?: (day: string) => boolean;
}): boolean {
  const branding = i.settings?.branding;
  if ((i.closedOn || ((d: string) => closedForHoliday(branding, d)))(i.date)) return false;
  const hours = i.p ? staffDayHours(i.p, i.settings, weekdayOf(i.date)) : dayHoursFrom(i.settings, weekdayOf(i.date));
  if (!hours) return false;
  const bufferDefault = businessBufferDefault(branding);
  const bufferOf = bufferLookup((i.services || []) as Array<{ name?: unknown; buffer_minutes?: unknown }>, bufferDefault);
  const own = bufferOf({ service: i.service });
  const end = i.start + i.duration + own;
  if (i.start < Math.round(Number(hours.open) * 60) || end > Math.round(Number(hours.close) * 60)) return false;
  const busy = busyFor({ p: i.p, appointments: (i.appointments || []).filter((a) => String(a?.date ?? '').slice(0, 10) === i.date), offers: (i.offers || []).filter((o) => String(o?.slot_date ?? '').slice(0, 10) === i.date), bufferOf, lunch: resolveLunch(branding) });
  return !busy.some(([s, e]) => i.start < e && s < end);
}

const roundUp = (m: number, step: number) => Math.ceil(m / step) * step;

/** Every gap worth offering, soonest first. */
export function findGaps(i: GapFinderInput): Gap[] {
  const branding = i.settings?.branding;
  const bufferDefault = businessBufferDefault(branding);
  const minLen = shortestService(i.services, bufferDefault);
  if (minLen === null) return [];
  const bufferOf = bufferLookup((i.services || []) as Array<{ name?: unknown; buffer_minutes?: unknown }>, bufferDefault);
  const lunch = resolveLunch(branding);
  const closedOn = i.closedOn || ((day: string) => closedForHoliday(branding, day));
  const minLead = i.minLeadMinutes ?? MIN_LEAD_MINUTES;
  const maxLead = i.maxLeadMinutes ?? MAX_LEAD_MINUTES;
  const { day: today, minute: nowMinute } = israelNow(i.now);
  const t0 = dayNum(today);
  const lead = (date: string, minute: number) => (dayNum(date) - t0) * 1440 + minute - nowMinute;

  const out: Gap[] = [];
  const lastDay = Math.ceil((maxLead + nowMinute) / 1440);
  for (let k = 0; k <= lastDay; k++) {
    const date = dayFromNum(t0 + k);
    if (closedOn(date)) continue;
    const weekday = weekdayOf(date);
    const dayAppts = (i.appointments || []).filter((a) => String(a?.date ?? '').slice(0, 10) === date && a.confirmation_status !== 'cancelled');
    const dayOffers = (i.offered || []).filter((o) => String(o?.slot_date ?? '').slice(0, 10) === date);
    for (const p of i.practitioners.length ? i.practitioners : [null]) {
      const hours = p ? staffDayHours(p, i.settings, weekday) : dayHoursFrom(i.settings, weekday);
      if (!hours) continue;
      const open = Math.round(Number(hours.open) * 60);
      const close = Math.round(Number(hours.close) * 60);
      if (!(close > open)) continue;
      const busy = busyFor({ p, appointments: dayAppts, offers: dayOffers, bufferOf, lunch });
      for (const [fs, fe] of freeRanges(open, close, busy)) {
        // The earliest start the 24-hour lead allows, on a 15-minute step when it had to move.
        const earliest = minLead - lead(date, 0);
        let start = roundUp(fs, START_STEP);
        if (start < earliest) start = roundUp(earliest, 15);
        if (lead(date, start) > maxLead) continue;
        const length = fe - start;
        if (length < minLen) continue;
        out.push({ date, startMinute: start, endMinute: fe, staffId: p ? staffIdForWrite(p) : null, length });
      }
    }
  }
  out.sort((a, b) => a.date.localeCompare(b.date) || a.startMinute - b.startMinute || String(a.staffId ?? '').localeCompare(String(b.staffId ?? '')));
  return out;
}
