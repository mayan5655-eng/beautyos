// lib/smartGaps.ts
//
// Smart Gap (stage 4, 2026-12-28): the empty time in her coming week that NOBODY freed - not a cancellation (those are
// offered at once by the gap-fill, app/api/slots/offer), just hours that were never booked. Pure: no React, no database,
// so every rule is proven by test-smart-gaps.ts.
//
// What counts as busy: every active row of the calendar (client appointments AND her personal blocks, all-day ones
// included), each with its buffer after it, plus her lunch break. Cancelled rows are not busy, but a free window that
// touches the time of a cancelled appointment is left OUT: that window is a cancellation gap, the gap-fill's job, and
// offering it twice would send the same client two messages for one slot.
//
// Who is suggested for a gap: clients she may market to (lib/marketingConsent.js canMarket - consent given, never
// opted out), with a phone, with no booking ahead, last seen 21 to 180 days ago, longest-away first. Nothing here sends
// anything: the advisor shows a card, she taps, and her own WhatsApp opens with the message ready (manual approval).

import { canMarket } from './marketingConsent.js';
import { dayHoursFrom, type HoursSettings } from './businessHours.ts';
import { startMinute } from './apptTime.ts';

export type GapAppt = {
  date?: string | null;
  start_minute?: number | null;
  hour?: number | null;
  duration?: number | string | null;
  buffer_minutes?: number | string | null;
  confirmation_status?: string | null;
  client_id?: string | number | null;
};
export type Lunch = { startMinute: number; minutes: number } | null;
export type SmartGap = { date: string; start: number; end: number; minutes: number };

export const GAP_DAYS_AHEAD = 7;
export const MIN_GAP_MINUTES = 30;
export const MAX_GAPS = 5;
export const SUGGEST_MIN_DAYS = 21;
export const SUGGEST_MAX_DAYS = 180;
export const SUGGEST_PER_GAP = 3;

const pad = (n: number) => String(n).padStart(2, '0');
export const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

/** Free windows inside [open, close) once the busy intervals are taken out. Busy may overlap and be unsorted. */
export function freeWindows(open: number, close: number, busy: Array<[number, number]>): Array<[number, number]> {
  const sorted = busy.filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0]);
  const out: Array<[number, number]> = [];
  let cur = open;
  for (const [s, e] of sorted) {
    if (e <= cur) continue;
    if (s >= close) break;
    if (s > cur) out.push([cur, Math.min(s, close)]);
    cur = Math.max(cur, e);
    if (cur >= close) break;
  }
  if (cur < close) out.push([cur, close]);
  return out;
}

/**
 * The never-booked gaps of the coming days, nearest first.
 * `now` decides where today starts (the rest of today only, from the next quarter hour). `minMinutes` is the shortest
 * treatment worth offering (her shortest active service, at least MIN_GAP_MINUTES).
 */
export function findSmartGaps(
  appts: readonly GapAppt[],
  settings: HoursSettings | null | undefined,
  now: Date,
  { lunch = null, minMinutes = MIN_GAP_MINUTES, daysAhead = GAP_DAYS_AHEAD, max = MAX_GAPS }: { lunch?: Lunch; minMinutes?: number; daysAhead?: number; max?: number } = {},
): SmartGap[] {
  const need = Math.max(MIN_GAP_MINUTES, Math.round(num(minMinutes)) || MIN_GAP_MINUTES);
  const byDay = new Map<string, GapAppt[]>();
  for (const a of appts || []) {
    if (!a || !a.date) continue;
    const k = String(a.date).slice(0, 10);
    const list = byDay.get(k);
    if (list) list.push(a); else byDay.set(k, [a]);
  }
  const out: SmartGap[] = [];
  for (let i = 0; i < daysAhead && out.length < max; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const hours = dayHoursFrom(settings, d.getDay());
    if (!hours) continue;
    let open = Math.round(hours.open * 60);
    const close = Math.round(hours.close * 60);
    if (i === 0) open = Math.max(open, Math.ceil((now.getHours() * 60 + now.getMinutes()) / 15) * 15);
    if (close - open < need) continue;
    const key = isoDay(d);
    const rows = byDay.get(key) || [];
    const busy: Array<[number, number]> = [];
    const cancelled: Array<[number, number]> = [];
    for (const a of rows) {
      const s = startMinute(a);
      if (s === null) continue;
      const e = s + Math.max(0, num(a.duration));
      if (a.confirmation_status === 'cancelled') { cancelled.push([s, e]); continue; }
      busy.push([s, e + Math.max(0, num(a.buffer_minutes))]);
    }
    if (lunch) busy.push([lunch.startMinute, lunch.startMinute + lunch.minutes]);
    for (const [s, e] of freeWindows(open, close, busy)) {
      if (e - s < need) continue;
      if (cancelled.some(([cs, ce]) => cs < e && ce > s)) continue; // a cancellation gap: the gap-fill offers it
      out.push({ date: key, start: s, end: e, minutes: e - s });
      if (out.length >= max) break;
    }
  }
  return out;
}

export type GapClient = { id: string | number; name?: string | null; phone?: string | null; marketing_consent?: boolean | null; marketing_opted_out_at?: string | null };

/**
 * Up to SUGGEST_PER_GAP clients to offer a gap to. `lastVisit` maps client id -> "YYYY-MM-DD" of the last visit;
 * `bookedAhead` holds the ids with an active appointment from today on (they are coming anyway).
 */
export function gapSuggestions(
  clients: readonly GapClient[],
  lastVisit: ReadonlyMap<string, string>,
  bookedAhead: ReadonlySet<string>,
  now: Date,
  limit = SUGGEST_PER_GAP,
): Array<GapClient & { daysAway: number }> {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const out: Array<GapClient & { daysAway: number }> = [];
  for (const c of clients || []) {
    if (!c || c.id == null || !c.phone || !canMarket(c)) continue;
    const id = String(c.id);
    if (bookedAhead.has(id)) continue;
    const last = lastVisit.get(id);
    const m = last && /^(\d{4})-(\d{2})-(\d{2})/.exec(last);
    if (!m) continue;
    const days = Math.round((today - Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) / 86_400_000);
    if (days < SUGGEST_MIN_DAYS || days > SUGGEST_MAX_DAYS) continue;
    out.push({ ...c, daysAway: days });
  }
  return out.sort((a, b) => b.daysAway - a.daysAway).slice(0, limit);
}

const HE_DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const hhmm = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

/** "יום שלישי 14:00-16:30" for the card. Times are LTR digits inside RTL text: the caller wraps them in <bdi>. */
export function gapLabelHe(g: SmartGap, now: Date): string {
  const [y, mo, d] = g.date.split('-').map(Number);
  const day = new Date(y, mo - 1, d);
  const todayKey = isoDay(now);
  const tomorrowKey = isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const when = g.date === todayKey ? 'היום' : g.date === tomorrowKey ? 'מחר' : `יום ${HE_DAYS[day.getDay()]}`;
  return `${when} ${hhmm(g.start)}-${hhmm(g.end)}`;
}

/**
 * The message she sends from her own WhatsApp. Warm, in her voice, first name only, no price and no promise of a
 * discount. The caller adds the marketing footer (withMarketingFooter): this is a promotional message.
 */
export function gapMessageHe(firstName: string, businessName: string, g: SmartGap, now: Date): string {
  const name = String(firstName || '').trim();
  const biz = String(businessName || '').trim();
  const when = gapLabelHe(g, now).replace(/ \d{2}:\d{2}-\d{2}:\d{2}$/, '');
  return `${name ? `היי ${name}! 🌸` : 'היי! 🌸'}\nיש לי מקום פנוי ${when} בשעה ${hhmm(g.start)}, וחשבתי עלייך.\nרוצה שאשמור לך?${biz ? `\n${biz}` : ''}`;
}
