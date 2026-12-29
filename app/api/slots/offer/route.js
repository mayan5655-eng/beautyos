// app/api/slots/offer/route.js
// Gap-fill: when a slot frees up, offer it to the best-matching clients at once
// via a WhatsApp claim link. First valid click wins (enforced by the DB — see
// slot-offers.sql). Sends REAL WhatsApp, so it only runs when the tenant has
// explicitly enabled gap-fill in settings (checked here, server-side, too).
//
// SECURITY: tenant comes from the AUTHENTICATED session (get_user_tenant_id),
// never the request body. Candidate selection + token generation + sending all
// happen here, so the client only says "this slot freed up" — it can't inject
// recipients. Reads/inserts use the service-role key but are always filtered by
// the session-derived tenant_id. Mirrors app/api/leads/send-bulk/route.js.

import { createClient } from "@supabase/supabase-js";
import { createClient as createServerClient } from "../../../../lib/supabase/server";
import { requireActiveTenant } from "../../../../lib/planGuard";
import { sendWhatsApp } from "../../../../lib/whatsapp";
import { clinicName } from "../../../../lib/clinicName";
import { canMarket, MARKETING_FOOTER } from "../../../../lib/marketingConsent.js";
import { langOfSettings } from "../../../../lib/i18n/core";
import { promo } from "../../../../lib/promoText";
import { toMinutes, fmtTime, startMinute as apptStart, overlaps } from "../../../../lib/apptTime";
import { readAllRows } from "../../../../lib/pagedRead.js";
import { phoneKey } from "../../../../lib/waitlistMatch.js";
import { suppressedPhoneKeys } from "../../../../lib/suppressedPhones";
// The team calendar: a staff member's freed slot is offered as hers (slot_offers.staff_id), never as the owner's (lib/teamGuard.ts).
import { resolveScope, SLOT_GONE_HE } from "../../../../lib/teamGuard";
import { isMissingColumnError } from "../../../../lib/pgError";

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const MAX_CANDIDATES = 6;      // cap on how many clients get an offer
const OFFER_TTL_HOURS = 4;     // how long a claim link stays valid
const LAPSED_DAYS = 30;        // "lapsed" = not seen in this many days (or never)

// Whole days between an "YYYY-MM-DD" date and now; Infinity if never visited.
function daysSince(dateStr) {
  if (!dateStr) return Infinity;
  const t = new Date(`${dateStr}T00:00:00`).getTime();
  if (isNaN(t)) return Infinity;
  return Math.floor((Date.now() - t) / 86400000);
}

export async function POST(request) {
  try {
    // 1. Identify the caller and resolve THEIR tenant.
    const supabase = await createServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return Response.json({ success: false, error: "לא מחובר" }, { status: 401 });
    const { data: tenantId } = await supabase.rpc("get_user_tenant_id");
    if (!tenantId) return Response.json({ success: false, error: "לא זוהה עסק" }, { status: 400 });

    // Plan gate: a lapsed or paused tenant cannot send real messages. Placed
    // before any sending work. Fails open, so it cannot lock out a paying user.
    const guard = await requireActiveTenant(supabase);
    if (!guard.ok) return guard.response;

    // 2. Validate the freed slot.
    const body = await request.json().catch(() => ({}));
    const service = typeof body.service === "string" ? body.service.trim() : "";
    const slotDate = typeof body.date === "string" ? body.date : "";
    // Accepts minutes-from-midnight, a whole hour, or "14:30". parseInt alone
    // silently truncated "14:30" to 14, quietly moving the offered slot.
    const slotStartMinute = toMinutes(body.startMinute != null ? body.startMinute : body.hour);
    const duration = body.duration != null ? Number(body.duration) : null;
    const excludeClientId = body.cancelledClientId ? String(body.cancelledClientId) : null;
    if (!slotDate || slotStartMinute === null) {
      return Response.json({ success: false, error: "פרטי תור חסרים" }, { status: 400 });
    }
    // Whose slot (the team calendar): only one of HER active staff, checked here against her own business; nothing = the owner.
    const staffId = body.staffId == null || body.staffId === "" ? null : String(body.staffId);
    if (staffId) {
      const scope = await resolveScope(admin, tenantId, staffId, service || null);
      if (scope.kind !== "staff") return Response.json({ success: false, error: SLOT_GONE_HE }, { status: 409 });
    }
    // An offer row for that person; before the migration a staff slot is not offered at all (never as the owner's).
    const staffField = staffId ? { staff_id: staffId } : {};
    const staffColumnMissing = (e) => !!staffId && isMissingColumnError(e);

    // A slot that has already passed - or is about to - cannot be filled.
    // Deleting an old appointment for bookkeeping must never send an offer, and
    // a client realistically needs a couple of hours' notice to take one.
    //
    // Compared in the CLINIC's timezone, not the server's: appointments store a
    // local "YYYY-MM-DD" plus an integer hour, while the server runs UTC, so a
    // naive Date() parse would treat a slot as future for hours after it passed.
    // Asia/Jerusalem is hardcoded because settings has no timezone column and
    // every tenant is Israeli; this is the one place to change if that changes.
    const nowParts = Object.fromEntries(
      new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jerusalem",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
        .formatToParts(new Date())
        .filter((p) => p.type !== "literal")
        .map((p) => [p.type, p.value])
    );
    // Both sides are Jerusalem wall-clock, so Date.UTC is used purely as a
    // consistent minute scale for the subtraction - never as a real instant.
    const wallMinutes = (dateStr, hour, minute = 0) => {
      const [y, m, d] = String(dateStr).split("-").map(Number);
      return Date.UTC(y, m - 1, d, hour, minute) / 60000;
    };
    const MIN_LEAD_MINUTES = 120;
    const leadMinutes =
      wallMinutes(slotDate, Math.floor(slotStartMinute / 60), slotStartMinute % 60) -
      wallMinutes(
        `${nowParts.year}-${nowParts.month}-${nowParts.day}`,
        Number(nowParts.hour),
        Number(nowParts.minute)
      );

    if (!Number.isFinite(leadMinutes) || leadMinutes < MIN_LEAD_MINUTES) {
      console.log(
        `[slots/offer] skipped: slot ${slotDate} ${fmtTime(slotStartMinute)} is ${Math.round(leadMinutes)} min away (min ${MIN_LEAD_MINUTES})`
      );
      return Response.json({
        success: true,
        skipped: true,
        reason: "past_or_too_soon",
        sent: 0,
      });
    }

    // 3. Server-side toggle check (defense in depth — nothing sends when off).
    const { data: settingsRow } = await admin
      .from("settings").select("gap_fill_enabled, business_name, branding, automations, green_api_instance, green_api_token_encrypted").eq("tenant_id", tenantId).maybeSingle();

    // Master switch: "השהיית כל האוטומציות" (settings.automations.paused).
    // Gap-fill fires automatically 6.5s after a delete with no further input,
    // so it belongs under the master pause exactly like the reminder crons.
    // Fails open: only a literal true pauses.
    const autos = settingsRow?.automations;
    // The business's language for the offer text (Arabic pilot); Hebrew stays exactly as it was.
    const lang = langOfSettings(settingsRow);
    const other = lang === "ar" || lang === "en";
    if (autos && typeof autos === "object" && autos.paused === true) {
      console.log(`[slots/offer] skipped: automations paused for tenant ${tenantId}`);
      return Response.json({ success: true, skipped: true, reason: "automations_paused", sent: 0 });
    }

    // Two ways in: the auto toggle, or an explicit yes. explicitConfirm is the
    // "one question" card's answer - an authenticated human tapping "כן, שלחי"
    // IS consent, and requiring the standing toggle on top of it would make
    // the question pointless. The caller is the session's own tenant (resolved
    // above, never from the body), and the automations master pause has
    // already had its say - an explicit yes does not override a paused system.
    const explicitConfirm = body.explicitConfirm === true;
    if (!settingsRow || (settingsRow.gap_fill_enabled !== true && !explicitConfirm)) {
      return Response.json({ success: true, skipped: true, reason: "disabled", sent: 0 });
    }

    // THE SLOT MUST STILL BE FREE. Between the cancellation that created the
    // question and the yes that reaches here, anyone can book the slot - the
    // booking page, a walk-in typed into the calendar, a previous offer's
    // claim. Offering a slot that no longer exists sends real people a link
    // to disappointment, so this is checked at the moment of action, on the
    // server, where the calendar is current.
    {
      const { data: dayAppts, error: dayErr } = await admin
        .from("appointments")
        .select("start_minute, hour, duration, confirmation_status")
        .eq("tenant_id", tenantId)
        .eq("date", slotDate);
      if (dayErr) {
        console.error("[slots/offer] slot-free check FAILED:", dayErr.message);
        return Response.json({ success: false, error: "לא הצלחנו לבדוק את היומן, נסי שוב" }, { status: 500 });
      }
      const slotDur = Number(duration) > 0 ? Number(duration) : 60;
      const taken = (dayAppts || []).some((a) => {
        if (a.confirmation_status === "cancelled") return false;
        const st = apptStart(a);
        if (st === null) return false;
        const dur = Number(a.duration) > 0 ? Number(a.duration) : 60;
        return overlaps(st, st + dur, slotStartMinute, slotStartMinute + slotDur);
      });
      if (taken) {
        console.log(`[slots/offer] slot already booked - question went stale: ${slotDate} ${fmtTime(slotStartMinute)} tenant ${tenantId}`);
        return Response.json({ success: true, slotTaken: true, sent: 0 });
      }
    }

    // The slot is free again (checked just above), so any earlier offer of it that was CLAIMED belongs to a booking that no longer
    // stands. Left as 'claimed' it held the unique index forever, and every new claim of this slot answered "taken" (2026-10-20
    // audit). Released here, before the new offers go out.
    {
      const { error: relErr } = await admin.from("slot_offers").update({ status: "cancelled" })
        .eq("tenant_id", tenantId).eq("slot_date", slotDate).eq("status", "claimed")
        .or(`slot_start_minute.eq.${slotStartMinute},and(slot_start_minute.is.null,slot_hour.eq.${Math.floor(slotStartMinute / 60)})`);
      if (relErr) console.warn("[slots/offer] could not release earlier claims:", relErr.message);
    }

    // Attribution: a lapsed client receiving an unattributed link from an
    // unknown number cannot tell this apart from spam. Falls back to a neutral
    // word rather than leaking the product name on an unconfigured tenant.
    const clinic = clinicName(settingsRow);

    // 4. Load this tenant's clients, appointment history, and active waitlist.
    // Paged (lib/pagedRead.js): a plain select stops at 1,000 rows, and "last visit" from a fragment offered the slot to the wrong
    // people. A read that could not be finished sends nothing, the same rule as the question that led here (lib/ownerQuestions.js).
    const [cl, ap, { data: waitlistRows }] = await Promise.all([
      readAllRows(admin, "clients", { columns: "*", filter: (q) => q.eq("tenant_id", tenantId) }),
      readAllRows(admin, "appointments", { columns: "client_id, service, date, confirmation_status", filter: (q) => q.eq("tenant_id", tenantId) }),
      admin.from("waitlist").select("client_id, client_name, phone, service").eq("tenant_id", tenantId).eq("status", "waiting"),
    ]);
    if (cl.error || ap.error || !cl.complete || !ap.complete) {
      return Response.json({ success: false, error: "לא הצלחנו לקרוא את כל ההיסטוריה, נסי שוב בעוד רגע" }, { status: 503 });
    }
    const clients = cl.data;
    const appts = (ap.data || []).filter((a) => a.confirmation_status !== "cancelled");
    const clientById = new Map((clients || []).map((c) => [String(c.id), c]));

    // Last visit per client + who has had the freed service before.
    const lastVisit = new Map();
    const hadService = new Set();
    for (const a of appts || []) {
      if (!a.client_id) continue;
      const k = String(a.client_id);
      if (a.date && (!lastVisit.has(k) || a.date > lastVisit.get(k))) lastVisit.set(k, a.date);
      if (service && a.service === service) hadService.add(k);
    }

    // Build candidates in the required priority order, deduped by client + phone.
    const seenClient = new Set();
    const seenPhone = new Set();
    const candidates = [];
    // Smart waitlist (lib/waitlistOffers.js): someone who already holds an offer for this exact slot is not offered it a second time,
    // and a client who asked to be removed from messages is never offered anything, waiting list or not.
    const { data: heldOffers } = await admin.from("slot_offers").select("phone").eq("tenant_id", tenantId).eq("slot_date", slotDate)
      .eq("slot_start_minute", slotStartMinute).in("status", ["sent", "claimed"]);
    const heldKeys = new Set((heldOffers || []).map((o) => phoneKey(o.phone)).filter(Boolean));
    const optedOutKeys = new Set((clients || []).filter((c) => c.marketing_opted_out_at).map((c) => phoneKey(c.phone)).filter(Boolean));
    // The hashed "הסר" that outlives an erased client card counts too (map 2026-12-28 round 2). Unreadable: offer nobody.
    const supKeys = await suppressedPhoneKeys(admin, tenantId, [...(clients || []).map((c) => c.phone), ...(waitlistRows || []).map((w) => w.phone)]);
    if (!supKeys) return Response.json({ success: false, error: "משהו נתקע אצלנו, אפשר לנסות שוב בעוד רגע" }, { status: 503 });
    for (const k of supKeys) optedOutKeys.add(k);
    const add = (clientId, name, phone) => {
      if (candidates.length >= MAX_CANDIDATES) return;
      const cid = clientId ? String(clientId) : null;
      const ph = (phone || "").trim();
      if (!ph) return;                                   // no phone -> can't reach
      if (heldKeys.has(phoneKey(ph)) || optedOutKeys.has(phoneKey(ph))) return;
      if (cid && cid === excludeClientId) return;        // skip who just cancelled
      if (cid && seenClient.has(cid)) return;
      if (seenPhone.has(ph)) return;
      if (cid) seenClient.add(cid);
      seenPhone.add(ph);
      candidates.push({ clientId: cid, name: name || null, phone: ph });
    };
    // Furthest-lapsed first.
    const byLapsed = (ids) =>
      [...ids].sort((a, b) => daysSince(lastVisit.get(b)) - daysSince(lastVisit.get(a)));

    // (a) Waitlist entries matching the freed service — the strongest signal.
    for (const w of waitlistRows || []) {
      if (service && w.service && w.service !== service) continue;
      const c = w.client_id ? clientById.get(String(w.client_id)) : null;
      add(w.client_id, w.client_name || c?.name, w.phone || c?.phone);
    }
    // (b) Lapsed clients (not seen in LAPSED_DAYS+), furthest back first. (b) and (c) are promotional: consent required.
    const lapsedIds = byLapsed((clients || [])
      .filter((c) => canMarket(c))
      .map((c) => String(c.id))
      .filter((cid) => daysSince(lastVisit.get(cid)) >= LAPSED_DAYS));
    for (const cid of lapsedIds) { const c = clientById.get(cid); if (c) add(cid, c.name, c.phone); }
    // (c) Clients who had this service before, furthest back first.
    for (const cid of byLapsed([...hadService])) { const c = clientById.get(cid); if (c && canMarket(c)) add(cid, c.name, c.phone); }

    if (candidates.length === 0) {
      return Response.json({ success: true, sent: 0, reason: "no_candidates" });
    }

    // Dry run: show exactly what a yes would do - the slot, the recipients in
    // priority order, and the message text - without inserting an offer row or
    // sending a single WhatsApp. Session-authenticated like everything above;
    // phones are masked because the preview travels back to a browser and the
    // point is WHO, not their numbers.
    if (body.dryRun === true) {
      const hhPreview = fmtTime(slotStartMinute);
      const [, mmP, ddP] = slotDate.split("-");
      const nicePreview = ddP && mmP ? `${ddP}/${mmP}` : slotDate;
      const sampleName = candidates[0]?.name || "";
      return Response.json({
        success: true,
        dryRun: true,
        slot: { date: slotDate, time: hhPreview, service: service || null, duration },
        candidates: candidates.map((c) => ({
          name: c.name || "(ללא שם)",
          phone: c.phone ? c.phone.slice(0, 3) + "****" + c.phone.slice(-3) : "",
        })),
        message: other
          ? `${promo.hello(lang, sampleName || "")}\n${promo.slotOffer(lang, clinic, service, nicePreview, hhPreview)}\n${promo.slotOfferTake(lang)}\n<link>\n\n${MARKETING_FOOTER}`
          : `שלום${sampleName ? ` ${sampleName}` : ""}! ✦
` +
          `כאן ${clinic} — התפנה תור${service ? ` ל${service}` : ""} ב-${nicePreview} בשעה ${hhPreview}.
` +
          `רוצה אותו? לחצי כאן לתפוס — הראשונה שתלחץ, התור שלה:
<קישור אישי לכל לקוחה>\n\n${MARKETING_FOOTER}`,
      });
    }

    // 5 + 6. One offer row per candidate (DB generates the unique token), then a
    //        WhatsApp with that candidate's claim link.
    const origin =
      request.headers.get("origin") ||
      (request.headers.get("host") ? `https://${request.headers.get("host")}` : "");
    // Never later than 30 minutes before the slot (competitor audit 2026-11-16): a link tapped at 13:58 for a 14:00 slot
    // used to confirm a booking nobody could make. leadMinutes is the Israel wall-clock distance to the slot, read above.
    const expiresAt = new Date(Date.now() + Math.min(OFFER_TTL_HOURS * 60, Math.max(0, leadMinutes - 30)) * 60000).toISOString();
    const hh = fmtTime(slotStartMinute);
    const [yy, mm, dd] = slotDate.split("-");
    const niceDate = dd && mm ? `${dd}/${mm}` : slotDate;

    // PREPARE mode: do everything except the send. Offer rows are created so
    // the claim links are real and first-click-wins still holds - but the
    // messages leave from HER WhatsApp via wa.me, one tap per client. This is
    // the default yes-path in the UI: it works with no GreenAPI connected,
    // and a message from her own number is one a client recognises.
    if (body.mode === "prepare") {
      const prepared = [];
      for (const cand of candidates) {
        const { data: offer, error: insErr } = await admin
          .from("slot_offers")
          .insert({
            tenant_id: tenantId,
            slot_date: slotDate,
            slot_start_minute: slotStartMinute,
            slot_hour: Math.floor(slotStartMinute / 60),
            service: service || null,
            duration,
            client_id: cand.clientId,
            client_name: cand.name,
            phone: cand.phone,
            status: "sent",
            expires_at: expiresAt,
            ...staffField,
          })
          .select("token")
          .single();
        if (staffColumnMissing(insErr)) return Response.json({ success: true, skipped: true, reason: "staff_offer_needs_migration", sent: 0 });
        if (insErr || !offer?.token) continue;
        prepared.push({ name: cand.name, phone: cand.phone, claimUrl: `${origin}/claim/${offer.token}` });
      }
      return Response.json({
        success: true,
        mode: "prepare",
        slot: { date: slotDate, time: hh, service: service || null },
        // The body without the link; each candidate's claim link is appended
        // per client at send time so edits keep every link personal.
        messageTemplate: other ? `${promo.slotOffer(lang, clinic, service, niceDate, hh)}\n${promo.slotOfferTake(lang)}` :
          `כאן ${clinic} — התפנה תור${service ? ` ל${service}` : ""} ב-${niceDate} בשעה ${hh}.
` +
          `רוצה אותו? לחצי כאן לתפוס — הראשונה שתלחץ, התור שלה:`,
        footer: MARKETING_FOOTER, // the composer puts it at the very end, after the link
        candidates: prepared,
      });
    }

    let sent = 0, failed = 0;
    for (const cand of candidates) {
      const { data: offer, error: insErr } = await admin
        .from("slot_offers")
        .insert({
          tenant_id: tenantId,
          slot_date: slotDate,
          slot_start_minute: slotStartMinute,
          slot_hour: Math.floor(slotStartMinute / 60),
          service: service || null,
          duration,
          client_id: cand.clientId,
          client_name: cand.name,
          phone: cand.phone,
          status: "sent",
          expires_at: expiresAt,
          ...staffField,
        })
        .select("token")
        .single();
      if (staffColumnMissing(insErr)) return Response.json({ success: true, skipped: true, reason: "staff_offer_needs_migration", sent, failed });
      if (insErr || !offer?.token) { failed++; continue; }

      const claimUrl = `${origin}/claim/${offer.token}`;
      const message = other
        ? `${promo.hello(lang, cand.name || "")}\n${promo.slotOffer(lang, clinic, service, niceDate, hh)}\n${promo.slotOfferTake(lang)}\n${claimUrl}\n\n${MARKETING_FOOTER}`
        :
        `שלום${cand.name ? ` ${cand.name}` : ""}! ✦\n` +
        `כאן ${clinic} — התפנה תור${service ? ` ל${service}` : ""} ב-${niceDate} בשעה ${hh}.\n` +
        `רוצה אותו? לחצי כאן לתפוס — הראשונה שתלחץ, התור שלה:\n${claimUrl}\n\n${MARKETING_FOOTER}`;

      const res = await sendWhatsApp(cand.phone, message, {
        name: cand.name, type: "slot_offer", tenantId, lang,
      });
      // "slot_offer" is outreach, never a utility type, so this is always
      // `queued` today - counted as a success here (the offer is real, the
      // claim link is live, it is waiting in her WhatsApp queue), not a
      // failure. Kept distinct from `sent` so a future utility reclassing
      // isn't needed to tell the two apart later.
      if (res.ok || res.queued) sent++; else failed++;
    }

    return Response.json({ success: true, sent, failed, candidates: candidates.length });
  } catch (err) {
    return (console.error("[slots/offer] failed:", err?.message), Response.json({ success: false, error: "משהו נתקע אצלנו, אפשר לנסות שוב בעוד רגע" }, { status: 500 }));
  }
}
