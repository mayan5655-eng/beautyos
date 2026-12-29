// lib/gapAutopilot.ts
//
// Smart Gap & Drop-off Autopilot, the engine. It joins what already exists (the free-time rules, her clients' own rhythm, the claim
// link, the consent and sending gates) into three steps, and NOTHING is ever sent without her pressing "שלחי":
//
//   1. scanTenant (cron, app/api/gap-autopilot/scan, daily at 10:00 Israel): her gaps 24 hours to 7 days ahead (lib/gapFinder.ts),
//      up to 3 clients per gap within her daily cap (lib/gapCandidates.ts), each written to gap_offer_queue as 'pending' with the
//      exact message she will approve (message_preview). It sends nothing.
//   2. loadQueue (app/api/gap-autopilot/queue): her pending rows, grouped by gap, for the card (app/GapAutopilotCard.jsx).
//   3. sendOffers (app/api/gap-autopilot/send, her session, the ids she approved): each row is claimed pending -> approved (so two
//      taps never send twice), then checked AGAIN (the gap is still free, she is still eligible, the daily cap still has room, it is
//      not Shabbat or night), then a slot_offers row with its own token and expiry, then sendWhatsApp (type 'gap_offer', every gate
//      of lib/whatsapp.js; a demo business sends nothing). The row's status says what really happened: 'sent' only when the provider
//      accepted it, 'queued' when it waits in her "הודעות מוכנות לשליחה", 'failed' otherwise (and the link is cancelled).
//   skip: app/api/gap-autopilot/skip calls the decide_gap_offer RPC with her session (the database checks she owns the row).
//
// OFF unless both switches are on (lib/gapAutopilotFlag.js). Off = scan, queue and send all do nothing.
// All database access is through GapRepo (lib/gapAutopilotRepo.ts is the real one), so test-gap-queue.ts runs this on fakes.

import { randomBytes } from 'node:crypto';
import { gapAutopilotOn } from './gapAutopilotFlag.js';
import { findGaps, slotStillFree, israelNow, type Gap, type GapAppt, type GapOffer, type GapService } from './gapFinder.ts';
import { pickCandidates, exclusionOf, RECENT_OFFER_DAYS, type CandClient, type HistAppt, type MenuRow, type WaitEntry, type Exclusions } from './gapCandidates.ts';
import { gapOfferMessage, withLink } from './gapOfferText.js';
import { clinicName } from './clinicName.ts';
import { langOfSettings } from './i18n/core.ts';
import { businessBufferDefault } from './serviceBuffer.ts';
import { defaultRebookDays } from './reminders/rebook.js';
import { offerQuietReason, phoneKey } from './waitlistMatch.js';
import { classifySend, OFFER_TYPE as WAITLIST_OFFER_TYPE } from './waitlistOffers.js';
import { DEFAULT_DAILY_CAP } from './waitlistFlag.js';
import { isYomTov } from './greetings/calendar.ts';
import { isDemoTenantId } from './demoTenants.ts';
import type { Staff } from './team.ts';
import { GAP_TOKEN_PREFIX } from './claimHold.ts';

export { GAP_TOKEN_PREFIX };

export const GAP_OFFER_TYPE = 'gap_offer';
// Gap offers' claim tokens start with GAP_TOKEN_PREFIX ('ga'): the claim route gives them the 10-minute hold (lib/claimHold.ts).
/** A link lives a day, and never past two hours before the slot. */
export const GAP_OFFER_TTL_MINUTES = 24 * 60;
export const GAP_OFFER_CUTOFF_MINUTES = 120;
/** A pending row whose slot is closer than this is expired by the next scan or refused by the send. */
export const MIN_SEND_LEAD_MINUTES = GAP_OFFER_CUTOFF_MINUTES + 30;

export type QueueStatus = 'pending' | 'approved' | 'skipped' | 'sent' | 'queued' | 'expired' | 'failed';
export type QueueRow = {
  id: string; tenant_id: string; gap_date: string; start_minute: number; end_minute: number; staff_id: string | null;
  client_id: string; client_name: string | null; service: string; duration: number; reason: string;
  reason_detail: Record<string, unknown> | null; score: number; message_preview: string; status: QueueStatus; created_at?: string;
};
export type NewQueueRow = Omit<QueueRow, 'id' | 'status' | 'created_at'> & { status: 'pending' };

export type SettingsRow = {
  tenant_id: string; business_name?: string | null; business_hours?: unknown; working_hours_start?: unknown; working_hours_end?: unknown;
  working_days?: unknown; branding?: unknown; automations?: unknown; feature_flags?: unknown; business_fields?: unknown;
};

export type SendResult = { ok?: boolean; queued?: boolean; demoBlocked?: boolean; messageId?: string | null; error?: unknown };

/** Everything the engine reads and writes. Every method throws on a database error (the caller decides what that means). */
export interface GapRepo {
  settings(tenantId: string): Promise<SettingsRow | null>;
  /** Settings rows whose automations.gap_autopilot is true (the flag check is repeated in code). */
  enabledTenants(): Promise<SettingsRow[]>;
  /** The ACTIVE staff when the team calendar is on for her; null = one practitioner. */
  team(tenantId: string): Promise<Staff[] | null>;
  services(tenantId: string): Promise<MenuRow[]>;
  appointmentsBetween(tenantId: string, fromDate: string, toDate: string): Promise<GapAppt[]>;
  /** Every appointment's client_id, date, start, service, status and kind: her clients' history and future bookings. */
  history(tenantId: string): Promise<HistAppt[]>;
  clients(tenantId: string): Promise<CandClient[]>;
  client(tenantId: string, clientId: string): Promise<CandClient | null>;
  clientAppointments(tenantId: string, clientId: string): Promise<HistAppt[]>;
  waitlist(tenantId: string): Promise<WaitEntry[]>;
  /** slot_offers still 'sent' and not expired: their slots are not free to offer again. */
  liveOffers(tenantId: string, nowIso: string): Promise<Array<GapOffer & { token?: string }>>;
  /** client_id / phone of every slot offer made since `sinceIso`. */
  recentOffers(tenantId: string, sinceIso: string, clientId?: string): Promise<Array<{ client_id?: unknown; phone?: unknown }>>;
  /** Queue rows that block another offer to the same client: pending/approved (any age) and sent/queued since `sinceIso`. */
  queueBlocking(tenantId: string, sinceIso: string): Promise<Array<{ client_id: string; status: string }>>;
  /** phoneKey of her clients who asked for no automatic messages (wa_auto_optouts, marketing_suppressions). */
  optedOutPhones(tenantId: string, clients: CandClient[]): Promise<Set<string>>;
  /** phoneKey of numbers at the per-recipient daily ceiling (lib/outboundCap.js). */
  cappedPhones(tenantId: string, phones: string[]): Promise<Set<string>>;
  /** Offers (gap + waiting list) logged in the message log since `sinceIso`, failed ones not counted. */
  offersSince(tenantId: string, sinceIso: string): Promise<number>;
  pendingQueue(tenantId: string): Promise<QueueRow[]>;
  queueByIds(tenantId: string, ids: string[]): Promise<QueueRow[]>;
  insertQueue(rows: NewQueueRow[]): Promise<number>;
  /** Moves one row from `from` to the patch's status. true = this call moved it. */
  moveQueue(tenantId: string, id: string, from: QueueStatus, patch: Partial<QueueRow> & { status: QueueStatus } & Record<string, unknown>): Promise<boolean>;
  insertOffer(row: Record<string, unknown>): Promise<{ id: string }>;
  cancelOffer(tenantId: string, token: string): Promise<void>;
}

const asObj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const dayNum = (d: string) => Math.floor(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86_400_000);
const dayFromNum = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);

/** Minutes from `now` to (date, minute) in Israel. */
export function leadMinutes(now: Date, date: string, minute: number): number {
  const { day, minute: m } = israelNow(now);
  return (dayNum(date) - dayNum(day)) * 1440 + minute - m;
}

/** Her daily cap on offers (the waiting list's, automations.waitlist_daily_cap, default 6), shared by both kinds of offer. */
export function dailyCap(settings: SettingsRow | null): number {
  const n = Number(asObj(settings?.automations).waitlist_daily_cap);
  return Number.isFinite(n) && n >= 1 && n <= 30 ? Math.floor(n) : DEFAULT_DAILY_CAP;
}

function blocked(settings: SettingsRow | null): string | null {
  if (!settings || !gapAutopilotOn(settings)) return 'off';
  const a = asObj(settings.automations);
  if (a.paused === true) return 'paused';
  if (a.quiet === true) return 'break';
  return null;
}

function businessFields(settings: SettingsRow | null): string[] {
  const f = settings?.business_fields;
  return Array.isArray(f) ? f.map(String) : [];
}

// ── 1. scan ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export type ScanResult = { status: string; gaps?: number; inserted?: number; expired?: number; skipped?: Record<string, number> };

/** One business: expire stale rows, find gaps and candidates, write pending rows. Sends nothing. Never throws. */
export async function scanTenant({ repo, tenantId, now = new Date() }: { repo: GapRepo; tenantId: string; now?: Date }): Promise<ScanResult> {
  try {
    const settings = await repo.settings(tenantId);
    const stop = blocked(settings);
    if (stop) return { status: stop };

    // Yesterday's rows whose slot is now too close are over.
    let expired = 0;
    for (const r of await repo.pendingQueue(tenantId)) {
      if (leadMinutes(now, r.gap_date, r.start_minute) < MIN_SEND_LEAD_MINUTES && await repo.moveQueue(tenantId, r.id, 'pending', { status: 'expired', error_detail: 'too_close' })) expired++;
    }

    const { day: today } = israelNow(now);
    const services = await repo.services(tenantId);
    const team = await repo.team(tenantId);
    const t0 = dayNum(today);
    const [appts, offers] = await Promise.all([repo.appointmentsBetween(tenantId, today, dayFromNum(t0 + 9)), repo.liveOffers(tenantId, now.toISOString())]);
    const gaps = findGaps({ settings: settings as never, practitioners: team && team.length ? team : [null], appointments: appts, services: services as GapService[], offered: offers, now });
    if (!gaps.length) return { status: 'no_gaps', gaps: 0, inserted: 0, expired };

    const cap = dailyCap(settings);
    const since24 = new Date(now.getTime() - 24 * 3600_000).toISOString();
    const pending = await repo.pendingQueue(tenantId);
    const room = cap - (await repo.offersSince(tenantId, since24)) - pending.length;
    if (room <= 0) return { status: 'daily_cap', gaps: gaps.length, inserted: 0, expired };

    const sinceRecent = new Date(now.getTime() - RECENT_OFFER_DAYS * 86_400_000).toISOString();
    const [clients, history, waitlist, recent, blocking] = await Promise.all([
      repo.clients(tenantId), repo.history(tenantId), repo.waitlist(tenantId), repo.recentOffers(tenantId, sinceRecent), repo.queueBlocking(tenantId, sinceRecent),
    ]);
    const exclusions: Exclusions = {
      recentClientIds: new Set([...recent.map((r) => String(r.client_id ?? '')), ...blocking.map((r) => String(r.client_id))].filter(Boolean)),
      recentPhones: new Set(recent.map((r) => phoneKey(r.phone)).filter(Boolean)),
      reminderOptOutPhones: await repo.optedOutPhones(tenantId, clients),
      cappedPhones: await repo.cappedPhones(tenantId, clients.map((c) => String(c.phone || '')).filter(Boolean)),
    };
    const staffById = new Map((team || []).map((s) => [s.id, s] as [string, Staff]));
    const { picks, skipped } = pickCandidates({
      gaps, clients, appointments: history, services, waitlist, staffById, today, exclusions, room,
      businessDefaultDays: defaultRebookDays(businessFields(settings)), bufferDefault: businessBufferDefault(settings?.branding),
    });
    if (!picks.length) return { status: 'no_candidates', gaps: gaps.length, inserted: 0, expired, skipped };

    const clinic = clinicName(settings);
    const lang = langOfSettings(settings);
    const rows: NewQueueRow[] = picks.map((p) => ({
      tenant_id: tenantId, gap_date: p.gap.date, start_minute: p.gap.startMinute, end_minute: p.gap.endMinute, staff_id: p.gap.staffId,
      client_id: p.clientId, client_name: p.name || null, service: p.service, duration: p.duration, reason: p.reason,
      reason_detail: p.detail, score: Math.round(p.score), status: 'pending',
      message_preview: gapOfferMessage({ name: p.name, clinic, service: p.service, date: p.gap.date, minute: p.gap.startMinute, reason: p.reason, daysSince: p.detail.daysSince, lang }),
    }));
    const inserted = await repo.insertQueue(rows);
    return { status: 'queued_for_review', gaps: gaps.length, inserted, expired, skipped };
  } catch (e) {
    const msg = (e as Error)?.message || String(e);
    if (/gap_offer_queue|does not exist|schema cache/i.test(msg)) return { status: 'needs_migration' };
    console.error('[gapAutopilot] scan failed for', tenantId, msg);
    return { status: 'error' };
  }
}

// ── 2. queue ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export type QueueGap = {
  key: string; date: string; startMinute: number; endMinute: number; staffId: string | null;
  candidates: Array<{ id: string; clientId: string; name: string; service: string; duration: number; reason: string; detail: Record<string, unknown>; preview: string; score: number }>;
};

/** Her pending rows, one entry per gap (soonest first), candidates by score. Off = nothing, whatever the table holds. */
export async function loadQueue({ repo, tenantId }: { repo: GapRepo; tenantId: string }): Promise<{ on: boolean; demo: boolean; gaps: QueueGap[] }> {
  const settings = await repo.settings(tenantId);
  const demo = isDemoTenantId(tenantId);
  if (!settings || !gapAutopilotOn(settings)) return { on: false, demo, gaps: [] };
  const rows = await repo.pendingQueue(tenantId);
  const byKey = new Map<string, QueueGap>();
  for (const r of rows) {
    const key = `${r.gap_date}|${r.start_minute}|${r.staff_id || ''}`;
    if (!byKey.has(key)) byKey.set(key, { key, date: r.gap_date, startMinute: r.start_minute, endMinute: r.end_minute, staffId: r.staff_id || null, candidates: [] });
    byKey.get(key)!.candidates.push({ id: r.id, clientId: r.client_id, name: r.client_name || '', service: r.service, duration: r.duration, reason: r.reason, detail: asObj(r.reason_detail), preview: r.message_preview, score: r.score });
  }
  const gaps = [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date) || a.startMinute - b.startMinute);
  for (const g of gaps) g.candidates.sort((a, b) => b.score - a.score);
  return { on: true, demo, gaps };
}

// ── 3. send ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export type SendOutcome = { id: string; status: QueueStatus | 'not_pending' | 'daily_cap'; reason?: string };
export type SendSummary = { status: string; demo?: boolean; sent: number; queued: number; failed: number; expired: number; results: SendOutcome[] };

/**
 * Send the rows she approved. `ids` come from her request and are read back WITH her tenant id, so another business's row is never
 * touched. Only 'pending' rows go. Never throws.
 */
export async function sendOffers({ repo, send, tenantId, userId, ids, baseUrl, now = new Date(), newToken = () => GAP_TOKEN_PREFIX + randomBytes(16).toString('hex'), quietReason = (d: Date) => offerQuietReason(d, { isYomTov }), claimable = async () => true }: {
  repo: GapRepo; send: (phone: string, text: string, opts: Record<string, unknown>) => Promise<SendResult>; tenantId: string; userId: string | null;
  ids: string[]; baseUrl: string; now?: Date; newToken?: () => string; quietReason?: (d: Date) => string | null;
  /** May this service be booked through the claim link (lib/claimGuard.ts claimAllowed: no deposit, no cancellation policy)? */
  claimable?: (service: string) => Promise<boolean>;
}): Promise<SendSummary> {
  const sum: SendSummary = { status: 'done', sent: 0, queued: 0, failed: 0, expired: 0, results: [] };
  // A demo business never sends and never writes: the card says "בדמו לא נשלחות הודעות".
  if (isDemoTenantId(tenantId)) return { ...sum, status: 'demo', demo: true };
  try {
    const settings = await repo.settings(tenantId);
    const stop = blocked(settings);
    if (stop) return { ...sum, status: stop };
    const quiet = quietReason(now);
    if (quiet) return { ...sum, status: 'quiet_hours' };

    const wanted = [...new Set((ids || []).map(String))].slice(0, 30);
    const rows = (await repo.queueByIds(tenantId, wanted)).filter((r) => r.tenant_id === tenantId).sort((a, b) => b.score - a.score);
    let room = dailyCap(settings) - (await repo.offersSince(tenantId, new Date(now.getTime() - 24 * 3600_000).toISOString()));
    const services = await repo.services(tenantId);
    const team = await repo.team(tenantId);
    const sinceRecent = new Date(now.getTime() - RECENT_OFFER_DAYS * 86_400_000).toISOString();
    const offersNow = await repo.liveOffers(tenantId, now.toISOString());

    for (const r of rows) {
      if (r.status !== 'pending') { sum.results.push({ id: r.id, status: 'not_pending' }); continue; }
      if (room <= 0) { sum.results.push({ id: r.id, status: 'daily_cap' }); continue; }
      // Claimed by this call only: a second tap, or a second tab, finds it 'approved' and does nothing.
      if (!(await repo.moveQueue(tenantId, r.id, 'pending', { status: 'approved', decided_by: userId, decided_at: now.toISOString() }))) { sum.results.push({ id: r.id, status: 'not_pending' }); continue; }
      const expire = async (why: string) => {
        await repo.moveQueue(tenantId, r.id, 'approved', { status: 'expired', error_detail: why });
        sum.expired++; sum.results.push({ id: r.id, status: 'expired', reason: why });
      };

      // ── the re-check: hours may have passed since the scan ──
      if (leadMinutes(now, r.gap_date, r.start_minute) < MIN_SEND_LEAD_MINUTES) { await expire('too_close'); continue; }
      const p = r.staff_id ? (team || []).find((s) => s.id === r.staff_id) || null : (team && team.length ? team.find((s) => s.is_owner) || null : null);
      if (r.staff_id && !p) { await expire('staff_unavailable'); continue; }
      const day = await repo.appointmentsBetween(tenantId, r.gap_date, r.gap_date);
      // Offers of this same slot (her other candidates for this gap) are siblings, not a clash: first to claim wins.
      const otherOffers = offersNow.filter((o) => !(String(o.slot_date) === r.gap_date && Number(o.slot_start_minute) === r.start_minute && String(o.staff_id ?? '') === String(r.staff_id ?? '')));
      if (!slotStillFree({ settings: settings as never, p, appointments: day, offers: otherOffers, services: services as GapService[], date: r.gap_date, start: r.start_minute, duration: r.duration, service: r.service })) { await expire('slot_taken'); continue; }
      // A treatment her booking page takes only with a deposit or her policy is never offered through the one-link claim (PR #39).
      if (!(await claimable(r.service).catch(() => false))) { await expire('needs_booking'); continue; }
      const client = await repo.client(tenantId, r.client_id);
      if (!client) { await expire('client_gone'); continue; }
      const [mine, recent] = await Promise.all([repo.clientAppointments(tenantId, r.client_id), repo.recentOffers(tenantId, sinceRecent, r.client_id)]);
      const exclusions: Exclusions = {
        recentClientIds: new Set(recent.map((x) => String(x.client_id ?? '')).filter(Boolean)),
        recentPhones: new Set(recent.map((x) => phoneKey(x.phone)).filter(Boolean)),
        reminderOptOutPhones: await repo.optedOutPhones(tenantId, [client]),
        cappedPhones: await repo.cappedPhones(tenantId, [String(client.phone || '')]),
      };
      const ex = exclusionOf(client, { today: israelNow(now).day, appointments: mine, exclusions, waitlist: r.reason === 'waitlist' });
      if (ex) { await expire(`not_eligible:${ex}`); continue; }

      // ── the offer and the message ──
      const minutesLeft = leadMinutes(now, r.gap_date, r.start_minute);
      const expiresAt = new Date(now.getTime() + Math.min(GAP_OFFER_TTL_MINUTES, minutesLeft - GAP_OFFER_CUTOFF_MINUTES) * 60_000).toISOString();
      const token = newToken();
      let offerId: string;
      try {
        const o = await repo.insertOffer({
          tenant_id: tenantId, slot_date: r.gap_date, slot_start_minute: r.start_minute, slot_hour: Math.floor(r.start_minute / 60),
          service: r.service, duration: r.duration, client_id: r.client_id, client_name: client.name || r.client_name || null, phone: client.phone,
          token, status: 'sent', expires_at: expiresAt, ...(r.staff_id ? { staff_id: r.staff_id } : {}),
        });
        offerId = o.id;
      } catch (e) {
        console.error('[gapAutopilot] offer row failed:', (e as Error)?.message);
        await repo.moveQueue(tenantId, r.id, 'approved', { status: 'failed', error_detail: 'offer_insert_failed' });
        sum.failed++; sum.results.push({ id: r.id, status: 'failed', reason: 'offer_insert_failed' });
        continue;
      }
      const text = withLink(r.message_preview, `${baseUrl}/claim/${token}`);
      let res: SendResult;
      try { res = await send(String(client.phone), text, { name: client.name || null, type: GAP_OFFER_TYPE, tenantId }); } catch (e) { res = { ok: false, error: String((e as Error)?.message || e) }; }
      const kind = classifySend(res) as 'sent' | 'queued' | 'blocked' | 'failed';
      if (kind === 'sent' || kind === 'queued') {
        await repo.moveQueue(tenantId, r.id, 'approved', { status: kind, slot_offer_id: offerId, message_log_id: kind === 'queued' ? res.messageId || null : null });
        sum[kind]++; room--;
        sum.results.push({ id: r.id, status: kind });
      } else {
        // A link nobody received must not stay live.
        await repo.cancelOffer(tenantId, token);
        await repo.moveQueue(tenantId, r.id, 'approved', { status: 'failed', slot_offer_id: offerId, error_detail: kind });
        sum.failed++; sum.results.push({ id: r.id, status: 'failed', reason: kind });
      }
    }
    return sum;
  } catch (e) {
    const msg = (e as Error)?.message || String(e);
    if (/gap_offer_queue|does not exist|schema cache/i.test(msg)) return { ...sum, status: 'needs_migration' };
    console.error('[gapAutopilot] send failed:', msg);
    return { ...sum, status: 'error' };
  }
}

// ── skip ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Skip through the decide_gap_offer RPC (her session; the database checks she is the owner). */
export async function skipOffers({ decide, ids }: { decide: (id: string) => Promise<string>; ids: string[] }): Promise<{ skipped: number; results: Array<{ id: string; status: string }> }> {
  const out = { skipped: 0, results: [] as Array<{ id: string; status: string }> };
  for (const id of [...new Set((ids || []).map(String))].slice(0, 30)) {
    let status: string;
    try { status = await decide(id); } catch { status = 'error'; }
    if (status === 'skipped') out.skipped++;
    out.results.push({ id, status });
  }
  return out;
}

export { WAITLIST_OFFER_TYPE };
