// app/api/claim/route.ts
// Backs the public slot-claim page (app/claim/[token]). The client here is NOT a
// logged-in user, and slot_offers has no anonymous RLS policy on purpose, so all
// access uses the service-role key and is keyed only by the secret token — the
// same trust model as app/api/confirm/route.ts.
//
// GET  /api/claim?token=...  -> details + this recipient's current outcome
// POST /api/claim { token }  -> race-safe claim ("first valid click wins")
//
// Smart Gap Autopilot offers (token prefix 'ga', lib/claimHold.ts) take two steps instead of one:
// POST { token }                    -> "אני רוצה": the slot is HELD for her for 10 minutes (a pending appointment, the deposit hold's
//                                      own representation, so the database refuses any clashing booking: 23P01 = SLOT_GONE_HE)
// POST { token, action: "confirm" } -> "אישור": the hold becomes her appointment in one guarded update (pending and not expired)
// Every other claim link (the waiting list, the "offer it?" card) keeps the one-tap claim below, unchanged.

import { minutesUntilIsrael } from "@/lib/ownerQuestions";
import { NextRequest, NextResponse, after } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { bookAppointmentSlot } from "@/lib/booking";
import { bufferLookup, businessBufferDefault } from "@/lib/serviceBuffer";
import { sendBookingNotifications } from "@/lib/bookingNotify";
import { startMinute, fmtTime } from "@/lib/apptTime";
import { publicAccent } from "@/lib/branding";
import { langOfSettings } from "@/lib/i18n/core";
import { runWaitlistWin } from "@/lib/waitlistRuntime";
import { publicContactFor } from "@/lib/publicContact";
import { claimGate, NEEDS_BOOKING_HE, TRY_AGAIN_HE } from "@/lib/claimGuard";
import { publicBookingPolicy } from "../grow/_claimPolicy";
import { resolveScope, claimSlotOk, SLOT_GONE_HE } from "@/lib/teamGuard";
import { isMissingColumnError } from "@/lib/pgError";
import type { Staff } from "@/lib/team";
import { isHoldToken, placeHold, confirmHold, releaseExpiredClaimHolds, supabaseHoldRepo, CLAIM_HOLD_MINUTES } from "@/lib/claimHold";

// PR #39 security review: the claim books CONFIRMED in one tap, so a service the public booking page would book only with her
// cancellation policy or a deposit (lib/claimGuard.ts, the booking route's own predicate) is refused here (claimGate), whoever
// sent the link and whenever. Otherwise an expired, unpaid deposit hold could be claimed as a free confirmed booking. Fails closed:
// a menu or a policy that cannot be read refuses too. The client is sent to her booking link, which takes the consent and deposit.

// Service-role client (bypasses RLS; every query is constrained by the token).
function admin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

// Map an offer row to the outcome for THIS recipient. Because each recipient
// claims their own row by token, and a partial unique index allows only one
// 'claimed' row per (tenant, date, hour), the token's own status is decisive:
//   claimed             -> this person won
//   superseded/cancelled-> someone else took it
//   sent + expired      -> the offer window closed
//   sent + live         -> still available to claim
function stateOf(offer: { status: string; expires_at: string }): string {
  if (offer.status === "claimed") return "won";
  if (offer.status === "superseded" || offer.status === "cancelled") return "taken";
  const expired = new Date(offer.expires_at).getTime() <= Date.now();
  if (offer.status === "sent" && expired) return "expired";
  if (offer.status === "expired") return "expired";
  if (offer.status === "sent") return "available";
  return "taken";
}

// The price and the buffer for a claimed slot, from HER menu at claim time: slot_offers carries no price, and the client controls
// nothing here. Best-effort: an unfindable service books at 0 rather than failing the claim.
// Her buffer after this treatment (lib/serviceBuffer.ts) is stored on the row so appointments_no_overlap keeps it free
// (lib/apptBuffer.ts). select("*") so the read works before and after add_service_buffer_2026-11-05.sql; a failed
// read means the business default, and a failed settings read means 0, which is today's behaviour.
async function serviceTerms(supabase: ReturnType<typeof admin>, tenantId: string, service: string | null): Promise<{ price: number; buffer: number }> {
  let claimPrice = 0;
  let claimBufferDefault = 0;
  try {
    const { data: st } = await supabase.from("settings").select("branding").eq("tenant_id", tenantId).maybeSingle();
    claimBufferDefault = businessBufferDefault(st?.branding);
  } catch { /* 0: the booking is not refused over a buffer it could not read */ }
  let claimBuffer = claimBufferDefault;
  if (service) {
    // Every row of that name, not maybeSingle(): an archived namesake next to the active service made maybeSingle() error and
    // return null, so the claim stored the business default instead of the active service's buffer (Vercel review 2026-11-08).
    // The active row wins for the price, and bufferLookup already prefers active rows for the buffer.
    const { data: svcRows } = await supabase
      .from("service_prices")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("name", service);
    const rows = Array.isArray(svcRows) ? svcRows : [];
    const svc = rows.find((r) => r && r.active !== false) || rows[0] || null;
    if (svc && Number.isFinite(Number(svc.price))) claimPrice = Number(svc.price);
    claimBuffer = bufferLookup(rows, claimBufferDefault)({ service });
  }
  return { price: claimPrice, buffer: claimBuffer };
}

// Look up the offer + the tenant's business name for display.
async function loadOffer(supabase: ReturnType<typeof admin>, token: string) {
  const { data: offer } = await supabase
    .from("slot_offers")
    .select("tenant_id, slot_date, slot_hour, slot_start_minute, service, client_name, status, expires_at")
    .eq("token", token)
    .maybeSingle();
  if (!offer) return null;

  const { data: settings } = await supabase
    .from("settings")
    .select("business_name, primary_color, business_phone, branding")
    .eq("tenant_id", offer.tenant_id)
    .maybeSingle();

  // Her booking link and WhatsApp, for a slot that was taken or ran out (lib/publicContact.ts): only after the token matched an offer.
  const contact = await publicContactFor(supabase, offer.tenant_id, settings);
  // The language of her public pages (branding.language), so the claim page speaks it too.
  return { offer, businessName: settings?.business_name || "העסק", primaryColor: publicAccent(settings), contact, language: langOfSettings(settings) };
}

export async function GET(request: NextRequest) {
  const token = new URL(request.url).searchParams.get("token");
  if (!token) return NextResponse.json({ state: "invalid" });

  const supabase = admin();
  const loaded = await loadOffer(supabase, token);
  if (!loaded) return NextResponse.json({ state: "invalid" });

  const { offer, businessName, primaryColor, contact, language } = loaded;
  // A gap offer she is holding right now (lib/claimHold.ts): the page shows "אישור" and the time left, not "אני רוצה" again.
  const held = isHoldToken(token) && stateOf(offer) === "available" ? await liveHoldOf(supabase, token) : null;
  return NextResponse.json({
    language,
    state: held ? "held" : stateOf(offer),
    holdExpiresAt: held,
    holdMinutes: isHoldToken(token) ? CLAIM_HOLD_MINUTES : undefined,
    service: offer.service,
    slotDate: offer.slot_date,
    slotHour: offer.slot_hour,   // kept for older clients
    slotTime: fmtTime(startMinute({ start_minute: offer.slot_start_minute, hour: offer.slot_hour })),
    clientName: offer.client_name,
    businessName,
    primaryColor,
    bookUrl: contact.bookUrl,
    whatsapp: contact.whatsapp,
  });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const token = typeof body.token === "string" ? body.token : "";
  if (!token) return NextResponse.json({ state: "invalid" });

  const supabase = admin();
  const nowIso = new Date().toISOString();
  // The team calendar (lib/teamGuard.ts): the person this slot is booked with. null = the owner (the column default).
  let claimStaff: Staff | null = null;

  // A link lives 4 hours but a slot does not wait: once its start has passed it cannot be claimed (2026-10-20 audit: a 14:00 slot
  // offered at 11:30 was still bookable at 14:40).
  // The gate (lib/claimGuard.ts claimGate) runs FIRST and on every path: an offer read that errors is "try again" with nothing
  // written, and the deposit / policy guard runs on every existing offer. Nothing below is reached unless it says "proceed".
  {
    const gate = await claimGate({ db: supabase, token, policyFor: publicBookingPolicy });
    if (gate.kind === "error") return NextResponse.json({ state: "error", message: TRY_AGAIN_HE }, { status: 503 });
    if (gate.kind === "invalid") return NextResponse.json({ state: "invalid" });
    if (gate.kind === "needs_booking") {
      const loaded = await loadOffer(supabase, token).catch(() => null);
      return NextResponse.json({ state: "needs_booking", message: NEEDS_BOOKING_HE, service: gate.offer.service, businessName: loaded?.businessName || null, bookUrl: loaded?.contact.bookUrl || null, whatsapp: loaded?.contact.whatsapp || null });
    }
    const pre = { offer: gate.offer };
    if (pre.offer.status === "sent") {
      const sm = startMinute({ start_minute: pre.offer.slot_start_minute, hour: pre.offer.slot_hour });
      if (sm !== null && minutesUntilIsrael(String(pre.offer.slot_date), Number(sm)) <= 0) {
        await supabase.from("slot_offers").update({ status: "expired" }).eq("token", token).eq("status", "sent");
        return NextResponse.json({ state: "expired" });
      }
    }
    // The team calendar (Vercel Security Review, PR #67). An offer of a staff member's freed slot carries her (slot_offers.staff_id)
    // and is booked with HER or not at all: she must still be of this business, active, doing the treatment, working then and free.
    // It is never turned into an owner booking. With the team on, an owner offer is checked against the owner's own hours and
    // calendar the same way. Flag off and one practitioner: nothing here runs beyond one read, and the claim is what it was.
    if (pre.offer.status === "sent") {
      let so = await supabase.from("slot_offers").select("staff_id, duration").eq("token", token).maybeSingle();
      if (so.error && isMissingColumnError(so.error)) so = await supabase.from("slot_offers").select("duration").eq("token", token).maybeSingle();
      if (so.error || !so.data) return NextResponse.json({ state: "error", message: TRY_AGAIN_HE }, { status: 503 });
      const offerStaffId = (so.data as { staff_id?: unknown }).staff_id ? String((so.data as { staff_id?: unknown }).staff_id) : null;
      const scope = await resolveScope(supabase, String(pre.offer.tenant_id), offerStaffId, pre.offer.service || null);
      const gone = async () => {
        await supabase.from("slot_offers").update({ status: "cancelled" }).eq("token", token).eq("status", "sent");
        return NextResponse.json({ state: "taken", message: SLOT_GONE_HE });
      };
      if (scope.kind === "refuse") return gone();
      if (scope.kind === "staff") {
        const sm = startMinute({ start_minute: pre.offer.slot_start_minute, hour: pre.offer.slot_hour });
        const dur = Number((so.data as { duration?: unknown }).duration) > 0 ? Number((so.data as { duration?: unknown }).duration) : 60;
        // A gap offer she already holds (lib/claimHold.ts): her own hold fills that slot, so the free-slot check is skipped for a second
        // tap or the confirm. The hold was checked by the database when it was made.
        const ownHold = isHoldToken(token) ? await liveHoldOf(supabase, token) : null;
        // An expired hold (anyone's) is freed first, so it never reads as busy here.
        if (!ownHold && isHoldToken(token)) await releaseExpiredClaimHolds({ repo: supabaseHoldRepo(supabase), tenantId: String(pre.offer.tenant_id) });
        if (!ownHold) {
          if (sm === null || !(await claimSlotOk(supabase, String(pre.offer.tenant_id), scope.staff, { date: String(pre.offer.slot_date), start: sm, duration: dur, service: pre.offer.service || null }))) return gone();
        }
        claimStaff = scope.staff;
      }
    }
  }

  // A Smart Gap Autopilot offer: hold for 10 minutes, then confirm (lib/claimHold.ts). Only these tokens; nothing below runs for them.
  if (isHoldToken(token)) return holdOrConfirm(supabase, token, body?.action === "confirm" ? "confirm" : "hold", claimStaff);

  // Race-safe claim: only a still-'sent', not-yet-expired row flips to 'claimed'.
  // If two recipients of the SAME slot click together, both pass this WHERE (they
  // are different rows), but the partial unique index uniq_slot_offer_claimed lets
  // only one COMMIT — the loser gets a 23505 unique violation, i.e. "taken".
  const { data: claimed, error: claimErr } = await supabase
    .from("slot_offers")
    .update({ status: "claimed", claimed_at: nowIso })
    .eq("token", token)
    .eq("status", "sent")
    .gt("expires_at", nowIso)
    .select("tenant_id, slot_date, slot_hour, slot_start_minute, service, duration, client_id, client_name, phone")
    .maybeSingle();

  // Lost the race (another sibling committed 'claimed' for this slot first).
  if (claimErr && (claimErr as { code?: string }).code === "23505") {
    await supabase.from("slot_offers")
      .update({ status: "superseded" })
      .eq("token", token).eq("status", "sent");
    return NextResponse.json({ state: "taken" });
  }
  if (claimErr) {
    console.error("[claim] claim update FAILED:", (claimErr as { code?: string }).code || "", claimErr.message);
    return NextResponse.json({ state: "error" }, { status: 500 });
  }

  // WHERE matched nothing -> this row was already taken or expired. Re-read to
  // tell the client which.
  if (!claimed) {
    const loaded = await loadOffer(supabase, token);
    return NextResponse.json({ state: loaded ? stateOf(loaded.offer) : "invalid" });
  }

  // Won. Book the appointment for this client via the shared, DB-guarded booking
  // path (also used by the concierge). The partial unique index
  // uniq_appt_slot_active guards against a parallel manual/online booking of the
  // same slot; if that fires, the slot was really taken -> undo our claim.
  // slot_start_minute is the truth; slot_hour*60 covers offers written before
  // the migration or by an older deployment.
  const claimedStart = startMinute({
    start_minute: claimed.slot_start_minute,
    hour: claimed.slot_hour,
  });
  if (claimedStart === null) {
    console.error("[claim] no start minute - slot_start_minute and slot_hour both null");
    return NextResponse.json({ state: "error" }, { status: 500 });
  }

  const { price: claimPrice, buffer: claimBuffer } = await serviceTerms(supabase, claimed.tenant_id, claimed.service);

  const booked = await bookAppointmentSlot(supabase, {
    tenant_id: claimed.tenant_id,
    date: claimed.slot_date,
    startMinute: claimedStart,
    service: claimed.service,
    duration: claimed.duration,
    client_id: claimed.client_id,
    name: claimed.client_name,
    client_phone: claimed.phone,
    price: claimPrice,
    buffer_minutes: claimBuffer,
    // Her, as checked above; the owner is NULL (staffIdForWrite), the column default.
    staff_id: claimStaff && !claimStaff.is_owner ? claimStaff.id : null,
  });

  if (!booked.ok) {
    if ("taken" in booked) {
      await supabase.from("slot_offers")
        .update({ status: "superseded" })
        .eq("token", token);
      return NextResponse.json({ state: "taken" });
    }
    // A non-race failure - a missing column, a NOT NULL, a constraint. This
    // was previously returned as a generic error with no trace: the exact
    // silent shape that hid a mismatched table for days.
    console.error("[claim] booking insert FAILED:", JSON.stringify("error" in booked ? booked.error : booked));
    // No appointment was made, so the offer is not hers yet (2026-11-18 audit): left 'claimed', a reload said "התור שלך!" with nothing
    // booked, and the unique index kept everyone else out. Back to 'sent', so "נסי שוב" really tries again.
    await supabase.from("slot_offers").update({ status: "sent" }).eq("token", token).eq("status", "claimed")
      .then(({ error }) => { if (error) console.warn("[claim] could not reopen the offer:", error.message); }, () => {});
    return NextResponse.json({ state: "error" }, { status: 500 });
  }

  // Same confirmation a regular booking sends - business name, tappable
  // address, service, date/time, duration, cancel link - plus the owner
  // alert, marked as a filled gap. One shared template (lib/bookingNotify),
  // deliberately not a third copy. Best-effort: the slot is booked either way.
  //
  // The settings read is awaited (it's one fast indexed lookup and the
  // message needs it), but sendBookingNotifications itself runs in after() -
  // same reasoning as /api/book-appointment: the slot above is already
  // claimed/booked, and nothing past this point may delay or fail the
  // response. A bare un-awaited promise can get frozen the instant the
  // response is sent on Vercel; after() is what actually keeps it running.
  try {
    const { data: settingsRow } = await supabase
      .from("settings")
      .select("business_name, business_phone, therapist_name, branding, automations")
      .eq("tenant_id", claimed.tenant_id)
      .maybeSingle();
    if (booked.id && claimed.phone) {
      // Captured into locals before the closure: TypeScript narrows a
      // property access (booked.id) only within this block, not inside a
      // nested function passed to after() - a plain const does narrow there.
      const bookedId = booked.id;
      const claimedPhone = claimed.phone;
      after(() =>
        sendBookingNotifications({
          settingsRow,
          tenantId: claimed.tenant_id,
          appointmentId: bookedId,
          name: claimed.client_name || "לקוחה",
          phone: claimedPhone,
          service: claimed.service || "תור",
          date: claimed.slot_date,
          startMinute: claimedStart,
          duration: Number(claimed.duration) > 0 ? Number(claimed.duration) : 60,
          source: "gap_fill_claim",
        }).catch((notifyErr) => {
          console.error("[claim] notifications failed:", notifyErr instanceof Error ? notifyErr.message : String(notifyErr));
        })
      );
    }
  } catch (notifyErr) {
    console.error("[claim] notifications failed:", notifyErr instanceof Error ? notifyErr.message : String(notifyErr));
  }

  // Retire the other recipients' offers for this slot (best effort).
  // Keyed on the exact start rather than the hour: once slots can be half past,
  // two different offers can share an hour, and retiring by hour would cancel a
  // 14:30 offer because someone claimed 14:00.
  await supabase.from("slot_offers")
    .update({ status: "superseded" })
    .eq("tenant_id", claimed.tenant_id)
    .eq("slot_date", claimed.slot_date)
    .eq("slot_start_minute", claimedStart)
    .eq("status", "sent");

  // A smart-waitlist offer (token starts with "wl"): take her off the list, tell the others kindly it went, and tell the owner in one line.
  // Nothing past this point may delay or fail the response: she already has the slot.
  after(() => runWaitlistWin({ tenantId: claimed.tenant_id, token, claimed }).then(() => undefined).catch((e) => {
    console.error("[claim] waitlist follow-up failed:", e instanceof Error ? e.message : String(e));
  }));

  return NextResponse.json({
    state: "won",
    service: claimed.service,
    slotDate: claimed.slot_date,
    slotHour: claimed.slot_hour,      // kept for older clients
    slotTime: fmtTime(claimedStart),  // "14:30"
    clientName: claimed.client_name,
  });
}


// ── the gap offer's hold (lib/claimHold.ts) ─────────────────────────────────────────────────────────────────────────────────────

/** The expiry of the live hold this gap offer has, or null. Never throws: an unreadable hold reads as none. */
async function liveHoldOf(supabase: ReturnType<typeof admin>, token: string): Promise<string | null> {
  try {
    const repo = supabaseHoldRepo(supabase);
    const o = await repo.offer(token);
    if (!o?.hold_appointment_id) return null;
    const h = await repo.hold(o.tenant_id, o.hold_appointment_id);
    return h && h.confirmation_status === "pending" && h.hold_expires_at && new Date(h.hold_expires_at).getTime() > Date.now() ? h.hold_expires_at : null;
  } catch { return null; }
}

async function holdOrConfirm(supabase: ReturnType<typeof admin>, token: string, action: "hold" | "confirm", claimStaff: Staff | null) {
  const repo = supabaseHoldRepo(supabase);
  try {
    if (action === "hold") {
      const offer = await repo.offer(token);
      if (!offer) return NextResponse.json({ state: "invalid" });
      // An expired hold of this business frees its slot first, so it never blocks a claim (the 5-minute cron does the rest).
      await releaseExpiredClaimHolds({ repo, tenantId: offer.tenant_id });
      const terms = await serviceTerms(supabase, offer.tenant_id, offer.service);
      const r = await placeHold({ repo, token, booking: { price: terms.price, buffer: terms.buffer, staffId: claimStaff && !claimStaff.is_owner ? claimStaff.id : null } });
      if (r.state === "held") return NextResponse.json({ state: "held", holdExpiresAt: r.holdExpiresAt, holdMinutes: CLAIM_HOLD_MINUTES });
      if (r.state === "taken") return NextResponse.json({ state: "taken", message: r.message });
      if (r.state === "error") return NextResponse.json({ state: "error", message: TRY_AGAIN_HE }, { status: 503 });
      const loaded = await loadOffer(supabase, token);
      return NextResponse.json({ state: loaded ? stateOf(loaded.offer) : "invalid" });
    }

    const r = await confirmHold({ repo, token });
    if (r.state === "hold_expired") {
      // The 10 minutes ran out (or she never held it): the offer may still be open, so the page offers "אני רוצה" again.
      const loaded = await loadOffer(supabase, token);
      return NextResponse.json({ state: loaded ? stateOf(loaded.offer) : "invalid", holdExpired: true });
    }
    if (r.state !== "won") {
      const loaded = await loadOffer(supabase, token);
      return NextResponse.json({ state: loaded ? stateOf(loaded.offer) : "invalid" });
    }
    const o = r.offer;
    const start = startMinute({ start_minute: o.slot_start_minute, hour: o.slot_hour });
    if (!r.already && start !== null) {
      // The same confirmation and owner alert as the one-tap claim (lib/bookingNotify), after the response.
      try {
        const { data: settingsRow } = await supabase.from("settings").select("business_name, business_phone, therapist_name, branding, automations").eq("tenant_id", o.tenant_id).maybeSingle();
        if (o.phone) {
          const phone = o.phone;
          after(() => sendBookingNotifications({
            settingsRow, tenantId: o.tenant_id, appointmentId: r.appointmentId, name: o.client_name || "לקוחה", phone,
            service: o.service || "תור", date: o.slot_date, startMinute: start, duration: Number(o.duration) > 0 ? Number(o.duration) : 60, source: "gap_fill_claim",
          }).catch((e) => console.error("[claim] gap notifications failed:", e instanceof Error ? e.message : String(e))));
        }
      } catch (e) {
        console.error("[claim] gap notifications failed:", e instanceof Error ? e.message : String(e));
      }
      // Her other candidates' links for this slot are retired (best effort).
      await supabase.from("slot_offers").update({ status: "superseded" })
        .eq("tenant_id", o.tenant_id).eq("slot_date", o.slot_date).eq("slot_start_minute", start).eq("status", "sent");
    }
    return NextResponse.json({ state: "won", service: o.service, slotDate: o.slot_date, slotHour: o.slot_hour, slotTime: fmtTime(start), clientName: o.client_name });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("[claim] gap hold failed:", msg);
    return NextResponse.json({ state: "error", message: TRY_AGAIN_HE }, { status: 503 });
  }
}
