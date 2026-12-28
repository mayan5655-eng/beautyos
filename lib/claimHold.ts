// lib/claimHold.ts
//
// The 10-minute hold on a Smart Gap Autopilot offer (lib/gapAutopilot.ts). The client taps "אני רוצה את התור" on the claim page
// (app/claim/[token]): the slot is HELD for her for 10 minutes, so nobody else (another recipient, the public booking page, a booking
// she adds by hand) can take it while she confirms. "אישור" turns the hold into her appointment.
//
// ── The representation: the deposit hold's own ─────────────────────────────────────────────────────────────────────────────────
// A deposit hold (lib/grow/cancelFees.ts) is an appointments row with confirmation_status 'pending'; appointments_no_overlap (checked
// live 2026-12-28: EXCLUDE ... WHERE coalesce(confirmation_status,'') <> 'cancelled') and uniq_appt_slot_active already treat it as
// busy, and its release is confirmation_status 'cancelled' with cancelled_by 'system_hold'. A claim hold is exactly that row, plus
// appointments.hold_expires_at (add_gap_autopilot_2026-12-28.sql): a deposit hold keeps its expiry on its consent row, which a claim
// does not have, and the expiry on the row itself is what lets the confirm be ONE guarded update. slot_offers.hold_appointment_id says
// which offer holds it.
//
//   hold     INSERT the pending row. 23P01 (an overlapping range) or 23505 (the same start) = the slot is not free: SLOT_GONE_HE.
//   confirm  UPDATE appointments SET confirmation_status='confirmed', hold_expires_at=NULL
//            WHERE id = <her hold> AND confirmation_status = 'pending' AND hold_expires_at > now()      -- one statement, atomic
//   release  the 5-minute cron (app/api/grow/release-holds), and the claim route for its own business: every pending row whose
//            hold_expires_at has passed is cancelled by 'system_hold' (the same audit pair as a deposit hold), and its offer forgets it,
//            so the offer can be claimed again while it is still valid.
//
// Only offers whose token starts with GAP_TOKEN_PREFIX take this path; every other claim link keeps its one-tap claim, unchanged.
// All database access is through HoldRepo (supabaseHoldRepo below is the real one), so test-gap-hold.ts runs it on fakes.

import { SLOT_GONE_HE } from './teamGuard.ts';
import { writeWithApptBuffer } from './apptBuffer.ts';

export const CLAIM_HOLD_MINUTES = 10;
export const GAP_TOKEN_PREFIX = 'ga';
export { SLOT_GONE_HE };

/** Does this claim link take the hold-then-confirm path? */
export const isHoldToken = (token: unknown): boolean => typeof token === 'string' && token.startsWith(GAP_TOKEN_PREFIX);

export type HoldOffer = {
  id: string; tenant_id: string; slot_date: string; slot_hour: number | null; slot_start_minute: number | null; service: string | null;
  duration: number | null; client_id: string | null; client_name: string | null; phone: string | null; status: string; expires_at: string;
  staff_id?: string | null; hold_appointment_id?: string | null;
};
export type HoldRow = { id: string; confirmation_status: string | null; hold_expires_at: string | null };
export type InsertResult = { ok: true; id: string } | { ok: false; taken: true } | { ok: false; error: unknown };

export interface HoldRepo {
  offer(token: string): Promise<HoldOffer | null>;
  hold(tenantId: string, appointmentId: string): Promise<HoldRow | null>;
  insertHold(row: Record<string, unknown>): Promise<InsertResult>;
  /** slot_offers.hold_appointment_id = id, only while the offer is 'sent' and still points at `prev` (null = no hold yet). */
  attachHold(token: string, id: string, prev: string | null): Promise<boolean>;
  /** Cancel one pending hold now (cancelled_by 'system_hold'). */
  releaseHold(tenantId: string, id: string, nowIso: string): Promise<boolean>;
  /** The one guarded update: pending and not expired -> confirmed. */
  confirmHold(tenantId: string, id: string, nowIso: string): Promise<boolean>;
  /** The offer -> 'claimed'. 'conflict' = the unique index refused it (another claimed offer of the slot). */
  markClaimed(token: string, nowIso: string): Promise<'ok' | 'conflict' | 'gone'>;
  /** Cancel every pending hold whose expiry passed; the ids released. */
  releaseExpired(nowIso: string, tenantId?: string): Promise<string[]>;
  /** The offers that held these appointments forget them. */
  detachHolds(ids: string[]): Promise<void>;
}

export type Booking = { price: number; buffer: number; staffId: string | null };
export type HoldResult =
  | { state: 'held'; holdExpiresAt: string }
  | { state: 'taken'; message: string }
  | { state: 'expired' | 'invalid' | 'error' | 'unavailable' };

const iso = (d: Date) => d.toISOString();
const startOf = (o: HoldOffer) => (o.slot_start_minute != null ? Number(o.slot_start_minute) : o.slot_hour != null ? Number(o.slot_hour) * 60 : null);

/** "אני רוצה": hold the slot for her for 10 minutes. The offer has already passed the claim route's gates (claimGate, the team). */
export async function placeHold({ repo, token, booking, now = new Date() }: { repo: HoldRepo; token: string; booking: Booking; now?: Date }): Promise<HoldResult> {
  const offer = await repo.offer(token);
  if (!offer) return { state: 'invalid' };
  if (offer.status !== 'sent') return { state: 'unavailable' };
  if (new Date(offer.expires_at).getTime() <= now.getTime()) return { state: 'expired' };
  const start = startOf(offer);
  if (start === null) return { state: 'error' };

  // Already holding it (a second tap, a reload): the same hold, never a second one.
  let prev: string | null = null;
  if (offer.hold_appointment_id) {
    const h = await repo.hold(offer.tenant_id, offer.hold_appointment_id);
    if (h && h.confirmation_status === 'pending' && h.hold_expires_at && new Date(h.hold_expires_at).getTime() > now.getTime()) return { state: 'held', holdExpiresAt: h.hold_expires_at };
    prev = offer.hold_appointment_id;
  }

  const holdExpiresAt = iso(new Date(now.getTime() + CLAIM_HOLD_MINUTES * 60_000));
  const ins = await repo.insertHold({
    tenant_id: offer.tenant_id, date: offer.slot_date, start_minute: start, hour: Math.floor(start / 60),
    service: offer.service || 'תור', duration: Number(offer.duration) > 0 ? Number(offer.duration) : 60, price: booking.price,
    client_id: offer.client_id, name: offer.client_name || 'לקוחה', client_phone: offer.phone,
    confirmation_status: 'pending', confirmation_sent: false, buffer_minutes: booking.buffer, hold_expires_at: holdExpiresAt,
    ...(booking.staffId ? { staff_id: booking.staffId } : {}),
  });
  if (!ins.ok) {
    if ('taken' in ins) {
      // Her own double tap can land here (her first hold is the overlap): if the offer now holds a live hold, it is hers.
      const again = await repo.offer(token);
      if (again?.hold_appointment_id && again.hold_appointment_id !== prev) {
        const h = await repo.hold(again.tenant_id, again.hold_appointment_id);
        if (h && h.confirmation_status === 'pending' && h.hold_expires_at && new Date(h.hold_expires_at).getTime() > now.getTime()) return { state: 'held', holdExpiresAt: h.hold_expires_at };
      }
      return { state: 'taken', message: SLOT_GONE_HE };
    }
    console.error('[claimHold] hold insert failed:', JSON.stringify((ins as { error: unknown }).error));
    return { state: 'error' };
  }
  if (!(await repo.attachHold(token, ins.id, prev))) {
    // The offer moved under us (claimed, cancelled, or another tap attached first): this hold must not keep the slot.
    await repo.releaseHold(offer.tenant_id, ins.id, iso(now));
    const again = await repo.offer(token);
    if (again?.hold_appointment_id) {
      const h = await repo.hold(again.tenant_id, again.hold_appointment_id);
      if (h && h.confirmation_status === 'pending' && h.hold_expires_at && new Date(h.hold_expires_at).getTime() > now.getTime()) return { state: 'held', holdExpiresAt: h.hold_expires_at };
    }
    return { state: 'unavailable' };
  }
  return { state: 'held', holdExpiresAt };
}

export type ConfirmResult =
  | { state: 'won'; appointmentId: string; offer: HoldOffer; already: boolean }
  | { state: 'hold_expired' | 'invalid' | 'unavailable' };

/** "אישור": her hold becomes her appointment, in one guarded update. */
export async function confirmHold({ repo, token, now = new Date() }: { repo: HoldRepo; token: string; now?: Date }): Promise<ConfirmResult> {
  const offer = await repo.offer(token);
  if (!offer) return { state: 'invalid' };
  const id = offer.hold_appointment_id || null;
  if (offer.status === 'claimed' && id) {
    const h = await repo.hold(offer.tenant_id, id);
    if (h && h.confirmation_status === 'confirmed') return { state: 'won', appointmentId: id, offer, already: true };
  }
  if (offer.status !== 'sent') return { state: 'unavailable' };
  if (!id) return { state: 'hold_expired' };
  if (!(await repo.confirmHold(offer.tenant_id, id, iso(now)))) return { state: 'hold_expired' };
  const m = await repo.markClaimed(token, iso(now));
  if (m !== 'ok') console.warn('[claimHold] the offer could not be marked claimed after the confirm:', m);
  return { state: 'won', appointmentId: id, offer, already: false };
}

/** The cron's (and the claim route's) release: expired holds are cancelled and their offers forget them. Never throws. */
export async function releaseExpiredClaimHolds({ repo, now = new Date(), tenantId }: { repo: HoldRepo; now?: Date; tenantId?: string }): Promise<{ released: number; error?: boolean; skipped?: string }> {
  try {
    const ids = await repo.releaseExpired(iso(now), tenantId);
    if (ids.length) await repo.detachHolds(ids);
    return { released: ids.length };
  } catch (e) {
    const msg = (e as Error)?.message || String(e);
    if (/hold_expires_at|hold_appointment_id|does not exist|schema cache/i.test(msg)) return { released: 0, skipped: 'needs_migration' };
    console.error('[claimHold] release failed:', msg);
    return { released: 0, error: true };
  }
}

// ── the real repository ───────────────────────────────────────────────────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the supabase client and the test fakes share only this shape
type Db = { from: (t: string) => any };
const fail = (e: { message?: string } | null, where: string) => { throw new Error(`${where}: ${e?.message || 'failed'}`); };

export function supabaseHoldRepo(db: Db): HoldRepo {
  return {
    async offer(token) {
      const { data, error } = await db.from('slot_offers')
        .select('id, tenant_id, slot_date, slot_hour, slot_start_minute, service, duration, client_id, client_name, phone, status, expires_at, staff_id, hold_appointment_id')
        .eq('token', token).maybeSingle();
      if (error) fail(error, 'offer');
      return (data || null) as HoldOffer | null;
    },
    async hold(tenantId, id) {
      const { data, error } = await db.from('appointments').select('id, confirmation_status, hold_expires_at').eq('id', id).eq('tenant_id', tenantId).maybeSingle();
      if (error) fail(error, 'hold');
      return (data || null) as HoldRow | null;
    },
    async insertHold(row) {
      // The buffer it was checked with is stored, like every appointment writer (lib/apptBuffer.ts, appointments_no_overlap).
      const { data, error } = await writeWithApptBuffer(row, (r) => db.from('appointments').insert(r).select('id').maybeSingle() as PromiseLike<{ data: unknown; error?: { code?: string; message?: string } | null }>);
      if (error) {
        const code = (error as { code?: string }).code;
        if (code === '23P01' || code === '23505') return { ok: false, taken: true };
        return { ok: false, error };
      }
      return { ok: true, id: String((data as { id: string }).id) };
    },
    async attachHold(token, id, prev) {
      let q = db.from('slot_offers').update({ hold_appointment_id: id }).eq('token', token).eq('status', 'sent');
      q = prev ? q.eq('hold_appointment_id', prev) : q.is('hold_appointment_id', null);
      const { data, error } = await q.select('id');
      if (error) fail(error, 'attachHold');
      return Array.isArray(data) && data.length > 0;
    },
    async releaseHold(tenantId, id, nowIso) {
      const { data, error } = await db.from('appointments')
        .update({ confirmation_status: 'cancelled', cancelled_at: nowIso, cancelled_by: 'system_hold', hold_expires_at: null })
        .eq('id', id).eq('tenant_id', tenantId).eq('confirmation_status', 'pending').select('id');
      if (error) fail(error, 'releaseHold');
      return Array.isArray(data) && data.length > 0;
    },
    async confirmHold(tenantId, id, nowIso) {
      const { data, error } = await db.from('appointments')
        .update({ confirmation_status: 'confirmed', confirmation_sent: true, hold_expires_at: null })
        .eq('id', id).eq('tenant_id', tenantId).eq('confirmation_status', 'pending').gt('hold_expires_at', nowIso).select('id');
      if (error) fail(error, 'confirmHold');
      return Array.isArray(data) && data.length > 0;
    },
    async markClaimed(token, nowIso) {
      const { data, error } = await db.from('slot_offers').update({ status: 'claimed', claimed_at: nowIso }).eq('token', token).eq('status', 'sent').select('id');
      if (error) return (error as { code?: string }).code === '23505' ? 'conflict' : fail(error, 'markClaimed');
      return Array.isArray(data) && data.length > 0 ? 'ok' : 'gone';
    },
    async releaseExpired(nowIso, tenantId) {
      let q = db.from('appointments')
        .update({ confirmation_status: 'cancelled', cancelled_at: nowIso, cancelled_by: 'system_hold', hold_expires_at: null })
        .eq('confirmation_status', 'pending').not('hold_expires_at', 'is', null).lt('hold_expires_at', nowIso);
      if (tenantId) q = q.eq('tenant_id', tenantId);
      const { data, error } = await q.select('id');
      if (error) fail(error, 'releaseExpired');
      return (data || []).map((r: { id: string }) => String(r.id));
    },
    async detachHolds(ids) {
      if (!ids.length) return;
      const { error } = await db.from('slot_offers').update({ hold_appointment_id: null }).in('hold_appointment_id', ids).eq('status', 'sent');
      if (error) fail(error, 'detachHolds');
    },
  };
}
