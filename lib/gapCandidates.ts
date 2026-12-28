// lib/gapCandidates.ts
//
// Smart Gap & Drop-off Autopilot, part 2: WHO to offer each gap to. Pure: no database, no clock (the caller passes `today` and the
// sets it read), so test-gap-candidates.ts proves every filter alone, the order and the cap.
//
// ── Hard filters (any one rules her out, and the reason is counted) ─────────────────────────────────────────────────────────────
//   archived       she put the card away (clients.status 'archived')
//   no_phone       no number WhatsApp can reach (lib/phone.ts toWhatsAppNumber)
//   no_consent     canMarket() is false (lib/marketingConsent.js): no explicit yes, or she asked to be removed. A waiting-list entry
//                  asked for exactly this offer, so for her only the opt-out counts (opted_out), as in lib/waitlistOffers.js
//   opted_out      a waiting-list entry whose card says she asked to be removed
//   reminder_opt_out  she asked for no automatic messages (wa_auto_optouts, or the marketing_suppressions record: lib/waCloud/auto.ts)
//   future_appointment  she already has a booking that is not cancelled, today or later
//   recent_offer   an offer went to her in the last 7 days (slot_offers, or this queue sent/queued), or she is pending in another gap
//   capped         the per-recipient daily ceiling (lib/outboundCap.js) is already reached for her number
//
// ── Score (highest first) ─────────────────────────────────────────────────────────────────────────────────────────────────────
//   waitlist        on her waiting list and the slot fits what she asked for (lib/waitlistMatch.js entryFitsSlot): always first
//   overdue         past her OWN rhythm for that treatment (lib/reminders/rebookPlan.js intervalFor), more overdue = higher
//   winback         over 90 days since her last visit: still offered, after the overdue ones
//   preferred_time  nearly due (80% of her rhythm) and the gap is at the time of day / weekday she usually comes
// A client who is not due is not offered anything: a gap is not a reason to message someone who was here last week.
// The treatment offered is her last one (or her most frequent active one when the last was archived); it must fit the gap with its
// buffer, and on a team slot the person must do it (lib/team.ts performs).
//
// ── How many ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// At most `maxPerGap` (3) per gap, one gap per client per run, and `room` in total (her daily cap minus what already went).

import { startMinute } from './apptTime.ts';
import { canMarket } from './marketingConsent.js';
import { intervalFor } from './reminders/rebookPlan.js';
import { entryFitsSlot, phoneKey } from './waitlistMatch.js';
import { toWhatsAppNumber } from './phone.ts';
import { serviceBufferMinutes } from './serviceBuffer.ts';
import { performs, type Staff } from './team.ts';
import type { Gap } from './gapFinder.ts';

export const MAX_PER_GAP = 3;
export const RECENT_OFFER_DAYS = 7;
export const WINBACK_DAYS = 90;
export const NEARLY_DUE = 0.8;

export type GapReason = 'waitlist' | 'overdue' | 'winback' | 'preferred_time';
export type Exclusion = 'archived' | 'no_phone' | 'no_consent' | 'opted_out' | 'reminder_opt_out' | 'future_appointment' | 'recent_offer' | 'capped';

export type CandClient = {
  id: string; name?: string | null; phone?: string | null; status?: string | null;
  marketing_consent?: boolean | null; marketing_opted_out_at?: string | null;
};
export type HistAppt = {
  client_id?: unknown; date?: unknown; start_minute?: number | null; hour?: number | null; service?: unknown;
  confirmation_status?: unknown; kind?: unknown;
};
export type MenuRow = { name?: unknown; duration?: unknown; buffer_minutes?: unknown; active?: unknown; rebook_days?: unknown; field?: unknown };
export type WaitEntry = {
  id?: unknown; client_id?: unknown; client_name?: unknown; phone?: unknown; service?: unknown; status?: unknown; created_at?: unknown;
  preferred_date?: unknown; pref_days?: unknown; pref_from_minute?: unknown; pref_to_minute?: unknown;
};

export type Exclusions = {
  /** Clients offered anything in the last RECENT_OFFER_DAYS days, or pending in this queue for another gap. */
  recentClientIds?: Set<string>;
  /** The same by phone (phoneKey), for offers that carry no client id. */
  recentPhones?: Set<string>;
  /** phoneKey of numbers that asked for no automatic messages. */
  reminderOptOutPhones?: Set<string>;
  /** phoneKey of numbers at the per-recipient daily ceiling. */
  cappedPhones?: Set<string>;
};

export type CandidateInput = {
  gaps: Gap[];
  clients: CandClient[];
  appointments: HistAppt[];
  services: MenuRow[];
  waitlist?: WaitEntry[];
  /** Active staff by id, for a team slot. A gap with staffId null is the owner's (or the single practitioner's). */
  staffById?: Map<string, Staff>;
  today: string;
  businessDefaultDays: number;
  bufferDefault?: number;
  exclusions?: Exclusions;
  room: number;
  maxPerGap?: number;
};

export type Pick = {
  gap: Gap;
  clientId: string;
  name: string;
  phone: string;
  service: string;
  duration: number;
  reason: GapReason;
  score: number;
  detail: { daysSince: number | null; interval: number | null; lastService: string | null; timeMatch: boolean };
};

const dayNum = (d: string) => Math.floor(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86_400_000);
const weekdayOf = (d: string) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10), 12)).getUTCDay();
const svc = (s: unknown) => (typeof s === 'string' ? s.trim() : '');
export const bucketOf = (m: number): 'morning' | 'noon' | 'evening' => (m < 12 * 60 ? 'morning' : m < 16 * 60 ? 'noon' : 'evening');

/** Her own hard filters, in a fixed order; null = she may be offered. `waitlist` = she asked to be offered (only the opt-out counts). */
export function exclusionOf(c: CandClient, ctx: { today: string; appointments: HistAppt[]; exclusions?: Exclusions; waitlist?: boolean }): Exclusion | null {
  if (c.status === 'archived') return 'archived';
  const digits = toWhatsAppNumber(c.phone ?? '');
  if (!digits) return 'no_phone';
  const key = phoneKey(c.phone);
  if (ctx.waitlist) { if (c.marketing_opted_out_at) return 'opted_out'; } else if (!canMarket(c)) return 'no_consent';
  if (ctx.exclusions?.reminderOptOutPhones?.has(key)) return 'reminder_opt_out';
  const mine = ctx.appointments.filter((a) => String(a.client_id ?? '') === c.id && a.confirmation_status !== 'cancelled' && a.kind !== 'personal');
  if (mine.some((a) => String(a.date ?? '').slice(0, 10) >= ctx.today)) return 'future_appointment';
  if (ctx.exclusions?.recentClientIds?.has(c.id) || ctx.exclusions?.recentPhones?.has(key)) return 'recent_offer';
  if (ctx.exclusions?.cappedPhones?.has(key)) return 'capped';
  return null;
}

type Profile = {
  lastService: string | null; lastDate: string | null; serviceDates: Map<string, string[]>;
  bucket: string | null; weekday: number | null;
};

/** Her history: the last treatment and when, each treatment's visit dates, the time of day and weekday she usually comes. */
export function profileOf(clientId: string, appointments: HistAppt[], today: string): Profile {
  const past = appointments
    .filter((a) => String(a.client_id ?? '') === clientId && a.confirmation_status !== 'cancelled' && a.kind !== 'personal' && String(a.date ?? '').slice(0, 10) < today)
    .map((a) => ({ date: String(a.date).slice(0, 10), service: svc(a.service), start: startMinute(a) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const serviceDates = new Map<string, string[]>();
  for (const a of past) if (a.service) { if (!serviceDates.has(a.service)) serviceDates.set(a.service, []); serviceDates.get(a.service)!.push(a.date); }
  const last = [...past].reverse().find((a) => a.service) || null;
  const mode = <T,>(xs: T[]): T | null => {
    if (xs.length < 2) return null;
    const n = new Map<T, number>();
    for (const x of xs) n.set(x, (n.get(x) || 0) + 1);
    let best: T | null = null; let bc = 0;
    for (const [k, v] of n) if (v > bc) { best = k; bc = v; }
    return bc * 2 >= xs.length && bc >= 2 ? best : null;
  };
  return {
    lastService: last?.service || null,
    lastDate: past.length ? past[past.length - 1].date : null,
    serviceDates,
    bucket: mode(past.filter((a) => a.start !== null).map((a) => bucketOf(a.start as number))),
    weekday: mode(past.map((a) => weekdayOf(a.date))),
  };
}

function menuMap(services: MenuRow[]): Map<string, MenuRow> {
  const m = new Map<string, MenuRow>();
  for (const r of services || []) {
    const k = svc(r?.name);
    if (!k) continue;
    if (!m.has(k) || (m.get(k)!.active === false && r.active !== false)) m.set(k, r);
  }
  return m;
}

/** The treatment to offer her: her last one while it is on the menu, else her most frequent active one. null = nothing to offer. */
export function serviceFor(p: Profile, menu: Map<string, MenuRow>): string | null {
  const active = (s: string | null) => !!s && !!menu.get(s) && menu.get(s)!.active !== false && Number(menu.get(s)!.duration) > 0;
  if (active(p.lastService)) return p.lastService;
  let best: string | null = null; let n = 0;
  for (const [s, dates] of p.serviceDates) if (active(s) && dates.length > n) { best = s; n = dates.length; }
  return best;
}

/** Does this treatment fit the gap (duration + its buffer), and does the gap's person do it? */
export function fitsGap(gap: Gap, row: MenuRow | undefined, bufferDefault: number, staffById?: Map<string, Staff>): boolean {
  if (!row || row.active === false) return false;
  const d = Number(row.duration);
  if (!(d > 0)) return false;
  if (d + serviceBufferMinutes(row as { buffer_minutes?: unknown }, bufferDefault) > gap.length) return false;
  if (gap.staffId) {
    const s = staffById?.get(gap.staffId);
    if (!s || !performs(s, svc(row.name))) return false;
  }
  return true;
}

/** Score one client for one gap, or null when she is not due or nothing of hers fits. */
export function scoreFor(gap: Gap, p: Profile, menu: Map<string, MenuRow>, i: Pick_<CandidateInput, 'today' | 'businessDefaultDays' | 'bufferDefault' | 'staffById'>):
  { service: string; duration: number; reason: GapReason; score: number; detail: Pick['detail'] } | null {
  const service = serviceFor(p, menu);
  if (!service) return null;
  const row = menu.get(service);
  if (!fitsGap(gap, row, i.bufferDefault ?? 0, i.staffById)) return null;
  const dates = p.serviceDates.get(service) || [];
  const last = dates.length ? dates[dates.length - 1] : p.lastDate;
  if (!last) return null;
  const daysSince = dayNum(i.today) - dayNum(last);
  const { days } = intervalFor({ row: row || { name: service }, visitDates: dates, businessDefault: i.businessDefaultDays });
  if (!days) return null; // a treatment she marked "never nudge"
  const timeMatch = (p.bucket !== null && p.bucket === bucketOf(gap.startMinute)) || (p.weekday !== null && p.weekday === weekdayOf(gap.date));
  const timeBonus = (p.bucket !== null && p.bucket === bucketOf(gap.startMinute) ? 60 : 0) + (p.weekday !== null && p.weekday === weekdayOf(gap.date) ? 40 : 0);
  const detail = { daysSince, interval: days, lastService: service, timeMatch };
  const duration = Number(row!.duration);
  if (daysSince > WINBACK_DAYS) return { service, duration, reason: 'winback', score: 300 + timeBonus + Math.min(daysSince - WINBACK_DAYS, 90), detail };
  if (daysSince >= days) return { service, duration, reason: 'overdue', score: 500 + timeBonus + Math.min(daysSince - days, 120), detail };
  if (daysSince >= Math.floor(days * NEARLY_DUE) && timeMatch) return { service, duration, reason: 'preferred_time', score: 100 + timeBonus, detail };
  return null;
}
type Pick_<T, K extends keyof T> = { [P in K]: T[P] };

/** The waiting-list entry this gap fits, with the treatment it would book; null when none of hers fits. */
function waitlistFit(gap: Gap, entries: WaitEntry[], menu: Map<string, MenuRow>, bufferDefault: number, staffById?: Map<string, Staff>, fallback?: string | null) {
  for (const e of entries) {
    const service = svc(e.service) || fallback || '';
    if (!service) continue;
    const row = menu.get(service);
    if (!fitsGap(gap, row, bufferDefault, staffById)) continue;
    if (!entryFitsSlot(e, { date: gap.date, startMinute: gap.startMinute, service })) continue;
    return { service, duration: Number(row!.duration) };
  }
  return null;
}

/** Up to `maxPerGap` clients per gap, `room` in all, one gap per client. Waiting-list first, then by score. */
export function pickCandidates(i: CandidateInput): { picks: Pick[]; skipped: Record<string, number> } {
  const skipped: Record<string, number> = {};
  const count = (k: string) => { skipped[k] = (skipped[k] || 0) + 1; };
  const menu = menuMap(i.services);
  const bufferDefault = i.bufferDefault ?? 0;
  const maxPerGap = Math.max(0, Math.min(i.maxPerGap ?? MAX_PER_GAP, MAX_PER_GAP));
  let room = Math.max(0, Math.floor(i.room));
  const picks: Pick[] = [];
  if (!room || !i.gaps.length) return { picks, skipped };

  // Waiting-list entries by client (an entry without a client id is matched to her card by phone).
  const waiting = (i.waitlist || []).filter((w) => !w.status || w.status === 'waiting');
  const byPhone = new Map<string, CandClient>();
  for (const c of i.clients) { const k = phoneKey(c.phone); if (k && !byPhone.has(k)) byPhone.set(k, c); }
  const wlByClient = new Map<string, WaitEntry[]>();
  for (const w of waiting) {
    const c = w.client_id ? i.clients.find((x) => x.id === String(w.client_id)) : byPhone.get(phoneKey(w.phone));
    if (!c) { count('waitlist_no_client'); continue; }
    if (!wlByClient.has(c.id)) wlByClient.set(c.id, []);
    wlByClient.get(c.id)!.push(w);
  }

  // Each client's filters and history, once.
  const eligible: Array<{ c: CandClient; p: Profile; wl: WaitEntry[] }> = [];
  for (const c of i.clients) {
    const wl = wlByClient.get(c.id) || [];
    const ex = exclusionOf(c, { today: i.today, appointments: i.appointments, exclusions: i.exclusions, waitlist: wl.length > 0 });
    if (ex) { count(ex); continue; }
    eligible.push({ c, p: profileOf(c.id, i.appointments, i.today), wl });
  }

  const taken = new Set<string>();
  for (const gap of i.gaps) {
    if (!room) break;
    const ranked: Pick[] = [];
    for (const { c, p, wl } of eligible) {
      if (taken.has(c.id)) continue;
      const base = { gap, clientId: c.id, name: String(c.name || ''), phone: String(c.phone || '') };
      const w = wl.length ? waitlistFit(gap, wl, menu, bufferDefault, i.staffById, p.lastService) : null;
      if (w) { ranked.push({ ...base, ...w, reason: 'waitlist', score: 1000, detail: { daysSince: null, interval: null, lastService: p.lastService, timeMatch: true } }); continue; }
      const s = scoreFor(gap, p, menu, { today: i.today, businessDefaultDays: i.businessDefaultDays, bufferDefault, staffById: i.staffById });
      if (s) ranked.push({ ...base, ...s });
    }
    ranked.sort((a, b) => b.score - a.score || a.clientId.localeCompare(b.clientId));
    for (const r of ranked.slice(0, Math.min(maxPerGap, room))) { picks.push(r); taken.add(r.clientId); room--; }
  }
  return { picks, skipped };
}
