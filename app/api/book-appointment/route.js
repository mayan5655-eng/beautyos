// app/api/book-appointment/route.js
// Handles public self-booking: saves the appointment,
// notifies the business owner AND confirms to the client (WhatsApp)
// Multi-tenant: tenant is resolved from the `tenantId` sent by the /book page
// (which reads it from the ?t= URL param). Owner phone + business name are
// looked up per-tenant from settings.

import { ACTIVE_OR_NULL } from "../../../lib/serviceActive";
import { bookedAppointmentColor } from "../../../lib/serviceColors";
import { cleanSource, cleanRef } from "../../../lib/bookingSource";
import { createClient } from "@supabase/supabase-js";
import { after } from "next/server";

import { toMinutes, clashesWith, startFields, fmtTime } from "../../../lib/apptTime";
import { isTooSoonForSelfBooking, isTooFarAhead, resolveBookingRules, bookingTermsRequired } from "../../../lib/bookingPolicy";
import { dayHoursFrom } from "../../../lib/businessHours";
import { resolveLunch, overlapsLunch } from "../../../lib/lunchBreak";
import { bufferLookup, businessBufferDefault, serviceBufferMinutes, bufferedRange, clashesWithBuffer } from "../../../lib/serviceBuffer";
import { startMinute as apptStart, endMinute as apptEnd } from "../../../lib/apptTime";
import { isMissingColumnError, missingColumnName } from "../../../lib/pgError";
import { apptBufferField, writeWithApptBuffer } from "../../../lib/apptBuffer";

// The same-day rows the clash check needs. Optional columns are dropped one at a time, and only the one a missing-column
// error names: never a column the check cannot do without.
const SAME_DAY_BASE = ["start_minute", "hour", "duration", "confirmation_status", "service"];
const SAME_DAY_OPTIONAL = ["kind", "buffer_minutes"];
// withStaff: the team calendar (lib/team.ts) also needs whose appointment each one is. Asked for only then, and optional like the
// others: `staffRead` says whether it came back, and without it the booking is checked as one practitioner, as before.
async function readSameDayAppointments(supabase, tenantId, date, withStaff = false) {
  const all = withStaff ? [...SAME_DAY_OPTIONAL, "staff_id"] : SAME_DAY_OPTIONAL;
  let optional = [...all];
  const read = () => supabase.from("appointments").select([...SAME_DAY_BASE, ...optional].join(", ")).eq("tenant_id", tenantId).eq("date", date);
  let res = await read();
  for (let i = 0; i < all.length && res.error && isMissingColumnError(res.error); i++) {
    const col = missingColumnName(res.error);
    if (col && !optional.includes(col)) break; // a column the check needs: the error stands
    // Unnamed: drop the optional ones together rather than lose the clash check over them.
    optional = col ? optional.filter((c) => c !== col) : [];
    res = await read();
  }
  return { ...res, staffRead: optional.includes("staff_id") };
}



import { sendBookingNotifications } from "../../../lib/bookingNotify";
import { normalizeIsraeliMobile, PHONE_ERROR_HE } from "../../../lib/phone";
import { readAllRows } from "../../../lib/pagedRead";
import { closedForHoliday, HOLIDAY_CLOSED_HE } from "../../../lib/holidayClosure";
import { LEAD_HOURS_HE, LEAD_MINUTES_HE, MAX_AHEAD_HE, OUTSIDE_HOURS_HE, fillHe } from "../../../lib/bookingErrors";
import { checkIpLimit, checkTenantBudget, recordTenantHit, checkPhoneLimit, maskPhone } from "../../../lib/rateLimit";
import { raiseOpsAlert } from "../../../lib/opsAlert";
import { consentFields } from "../../../lib/marketingConsent.js";
import { suppressionHash } from "../../../lib/clientData";
import { APP_URL } from "../../../lib/appUrl";
import { confirmLinks } from "../../../lib/confirmToken";
import { tenantPublicClosed } from "../../../lib/tenantActive";
import { growUiEnabled } from "../../../lib/grow/adapter";
import { activePolicy, recordConsentAndStart, releaseExpiredHolds, freshDepositLink, freshCardLink } from "../../../lib/grow/cancelFees";
// The booking page's request id (2026-12-27 audit MD-02): a retry after a lost answer gets the booking the first request made.
import { cleanRequestId, findByRequestId, insertWithRequestId } from "../../../lib/bookingRequestId";
// A released hold is a freed slot: offered to the waiting list after this booking is in (its own after(); the offer re-checks the slot is free).
import { offerFreedHold } from "../../../lib/waitlistRuntime.js";
import { CARD_CONSENT_TEXT_HE } from "../../../lib/grow/tokenFlow";
import { feeAmount, policyAppliesToService } from "../../../lib/cancellationPolicy";
import { cancelDeps } from "../grow/_cancel";
// The pre-visit intake gate (lib/intakeGate.ts): off unless she turned it on for this service.
import { resolveIntake } from "../../../lib/intakeGate";
import { intakePublicAnswer } from "../../../lib/intakeCopy";
import { ensureIntakeForm, queueIntakeMessage } from "../../../lib/intakeQueue.js";
import { sendWhatsApp } from "../../../lib/whatsapp.js";
import { hebrewDate } from "../../../lib/messages.js";
import { langOfSettings } from "../../../lib/i18n/core.ts";
import { dateFor as cmDateFor } from "../../../lib/clientMessages.ts";
// The team calendar (NEXT_PUBLIC_TEAM_CALENDAR): who the booking is with, per staff member. Off, or fewer than two active staff, or
// the migration not run = none of it runs and this route is exactly the single-practitioner route it was.
import { teamCalendarEnabled } from "../../../lib/teamFlag";
import { readTeamSafe } from "../../../lib/teamRepo";
import { teamOn, eligibleFor, activeStaff, pickStaff, staffIdForWrite } from "../../../lib/team";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// A blocked booking is written to ops_events, ONCE per key per window (event.first), after the response has gone. No WhatsApp: there is
// no operator number/send here, so the row is the whole alert. The phone is masked; a flood must not become a flood of writes.
const logBlock = (tenantId) => (e) => {
  if (!e.first) return;
  after(() =>
    raiseOpsAlert({
      db: supabase,
      source: "rate-limit:book-appointment",
      severity: "warning",
      message: `public booking blocked: ${e.scope} over ${e.policy}`,
      details: { scope: e.scope, policy: e.policy, key: e.scope === "phone" ? maskPhone(e.key) : e.key, tenantId: tenantId || null, retryAfterSec: e.retryAfterSec },
    }).catch(() => {})
  );
};

// The answer to a repeated request (MD-02): the booking the first request made, in the same shape as a new one. A payment step still
// open gets a fresh page (Grow's link of the first answer is not stored); a deposit already paid or a card already saved needs none.
async function replayAnswer({ prior, policy, policyDeps, tenantId, svcRow, manualDeposit }) {
  let policyStep = null;
  if (policy && policyDeps) {
    const returnUrl = `${APP_URL}/book?t=${tenantId}`;
    try {
      const r = policy.mode === "deposit"
        ? await freshDepositLink(policyDeps, { tenantId, appointmentId: String(prior.id), returnUrl })
        : await freshCardLink(policyDeps, { tenantId, appointmentId: String(prior.id), returnUrl });
      if (r.ok) policyStep = { kind: policy.mode, url: r.url };
      else if (r.code !== "paid" && r.code !== "saved" && r.code !== "none") policyStep = { kind: policy.mode, url: null, error: r.code };
    } catch (e) {
      console.warn("[book-appointment] replay payment step failed:", e?.message || String(e));
      policyStep = { kind: policy.mode, url: null, error: "failed" };
    }
  }
  const stands = prior.confirmation_status === "confirmed";
  return {
    success: true,
    appointmentId: prior.id,
    policyStep,
    manageUrl: stands ? confirmLinks(APP_URL, String(prior.id), { date: prior.date }).cancelUrl : null,
    intake: intakePublicAnswer(resolveIntake(svcRow)),
    deposit: manualDeposit,
    replay: true,
  };
}

export async function POST(request) {
  try {
    // Abuse cap, per-IP, BEFORE the body is read - a flood should not get as
    // far as parsing JSON. This route is unauthenticated and runs on the
    // service-role key, so "how often" is the only lever there is.
    // See lib/rateLimit.ts for the numbers and why they are what they are.
    // This first one is the address itself, across every business, and loose: carriers put many unrelated clients behind one address.
    const ipGlobal = checkIpLimit(request, "book-appointment-ip-global", logBlock(null));
    if (ipGlobal) return ipGlobal;

    const { name: rawName, phone, service, date, hour, startMinute, duration, price, color, tenantId, marketingConsent, acceptedTerms, acceptedPolicy, acceptedCardSave, src: rawSrc, ref: rawRef, staffId: requestedStaff, requestId: rawRequestId } =
      await request.json();
    const requestId = cleanRequestId(rawRequestId);

    // The tight per-address caps are per address AND business (scopeId): two clients behind one carrier address booking at two
    // different businesses do not share a bucket.
    const ipLimited = checkIpLimit(request, "book-appointment", logBlock(tenantId || null), tenantId ? String(tenantId) : null);
    if (ipLimited) return ipLimited;
    // The same caller over an hour: stops a slow script that stays under the ten-minute cap all day.
    const ipHourly = checkIpLimit(request, "book-appointment-hourly", logBlock(tenantId || null), tenantId ? String(tenantId) : null);
    if (ipHourly) return ipHourly;
    // The page trims, but this route is reachable directly: collapse whitespace and cap the length so a megabyte
    // name cannot be stored or pasted into the owner's WhatsApp text.
    const name = String(rawName ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);

    // Basic validation
    if (!name || !phone || !service || !date || (hour === undefined && startMinute === undefined)) {
      return Response.json(
        { success: false, error: "חסרים פרטים" },
        { status: 400 }
      );
    }

    // A real calendar day only: "2026-02-30" used to pass the day arithmetic and fail inside Postgres as a raw 500.
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date + "T12:00:00Z").toISOString().slice(0, 10) !== date) {
      return Response.json({ success: false, error: "התאריך לא תקין, אפשר לבחור שוב?" }, { status: 400 });
    }

    // The phone is the whole point of the booking: it is how she confirms it,
    // how the reminder reaches her, and how the cosmetician contacts her if
    // anything changes. Validated HERE and not only in the page, because the
    // page is a browser form and this route is reachable directly.
    //
    // Strict Israeli-mobile — the same rule the leads importer uses, and the
    // same sentence the page shows. A caller who gets past the client should
    // not receive a different explanation from the server.
    const phoneCheck = normalizeIsraeliMobile(phone);
    if (!phoneCheck.ok) {
      return Response.json(
        { success: false, error: PHONE_ERROR_HE[phoneCheck.reason] },
        { status: 400 }
      );
    }

    const phoneLocal = "0" + phoneCheck.e164.slice(3);

    // Per PHONE NUMBER, a few attempts an hour: the number is validated above, so this key cannot be varied by typos.
    const phoneLimited = checkPhoneLimit(phoneCheck.e164, "book-appointment-hourly", logBlock(tenantId));
    if (phoneLimited) return phoneLimited;

    // Tenant must be explicit. We never fall back to a default business -
    // a booking with no tenant must fail rather than land in someone else's
    // account. The /book page passes ?t=<tenantId> through to here.
    if (!tenantId) {
      return Response.json(
        { success: false, error: "קישור ההזמנה אינו תקין (חסר מזהה עסק)" },
        { status: 400 }
      );
    }
    const activeTenantId = tenantId;

    // The second cap, keyed on the business rather than the caller. This is the
    // one that holds when the requests come from many addresses, and it is what
    // stops a stranger filling one cosmetician's day. It counts SUCCESSFUL bookings only: checked here without spending
    // (checkTenantBudget), spent by recordTenantHit once the appointment is saved, so a client who lost the slot race and
    // tries another time never uses up the business's allowance during a busy promo.
    const tenantLimited = checkTenantBudget(activeTenantId, "book-appointment", logBlock(activeTenantId));
    if (tenantLimited) return tenantLimited;

    // A business whose trial ended (or that is paused) takes no NEW bookings from strangers: she cannot manage, move or cancel them
    // in the app while blocked, and the waitlist already refuses (app/api/waitlist/join). Appointments already booked keep their
    // reminders. Fails open like every plan check (lib/tenantActive.ts): an unreadable plan never turns a client away.
    // A trial that ended in the last few days keeps taking bookings (lib/planState publicGraceDays, 2026-11-12): her clients are
    // not turned away the morning it ends, and what they book waits in her calendar for when she renews.
    if (await tenantPublicClosed(supabase, activeTenantId)) {
      return Response.json(
        { success: false, code: "business_paused", error: "ההזמנות אונליין סגורות כרגע. אפשר לפנות לעסק ישירות בוואטסאפ או בטלפון." },
        { status: 403 }
      );
    }

    // The service must be a real, ACTIVE row on this tenant's menu. Enforced
    // here and not only by which services the page renders, for the same
    // reason as business hours below: the page filters archived services out,
    // but this endpoint is reachable directly, so an old deep link (or a
    // crafted POST) could book a service she archived - archived means
    // archived everywhere. The row's own price and duration also override
    // whatever the client sent: the menu is hers, not the caller's.
    //
    // Fired together, not one after another: none of these four reads
    // depends on another's RESULT, only on activeTenantId/date/service,
    // which are already known. The original code awaited them one at a
    // time - service, then settings, then same-day appointments, then the
    // full client list - which was four sequential Supabase round trips a
    // booking had to pay for before it could even start validating. Checked
    // below in the same order and with the same error precedence the
    // sequential version had, so behaviour is unchanged - only the waiting
    // is parallel now.
    // Her cancellation policy on top of Grow (lib/grow/cancelFees.ts). Read HERE, before the calendar is, because a deposit hold that ran out must be released
    // first: otherwise a slot whose 30 minutes are over would still look taken. Any failure (Grow screens off, no table yet, not connected) means "no policy":
    // the booking then works exactly as it always did. Never blocked by plan.
    // 2026-12-27 audit MD-05: a policy that could not be READ (a passing database error) is not "no policy". A service that requires a
    // deposit is then refused with "try again" below (fail closed), so it is never booked without its deposit; any other service books as
    // before. A missing table is "no policy" (the migration has not run, so there can be none). The hold release is its own step: its
    // failure never changes what the policy is.
    let policy = null;
    let policyDeps = null;
    let policyUnreadable = false;
    try {
      policyDeps = growUiEnabled(process.env, activeTenantId) ? cancelDeps() : null;
    } catch (depsErr) {
      console.warn("[book-appointment] Grow settings unreadable, booking without a policy:", depsErr?.message || String(depsErr));
      policyDeps = null;
    }
    if (policyDeps) {
      try {
        await releaseExpiredHolds(policyDeps, activeTenantId, offerFreedHold);
      } catch (holdErr) {
        console.warn("[book-appointment] releasing expired holds failed:", holdErr?.message || String(holdErr));
      }
      try {
        policy = await activePolicy(policyDeps, activeTenantId);
      } catch (policyErr) {
        const msg = policyErr?.message || String(policyErr);
        policyUnreadable = !/does not exist|schema cache/i.test(msg);
        console.warn("[book-appointment] cancellation policy unreadable:", msg);
        policy = null;
      }
    }

    // Her team, only with the flag on and two or more ACTIVE people of THIS business (lib/teamRepo.ts reads by this tenant only, so a
    // staff id from another business is simply not in the list). A failed read is "one practitioner": never a refused booking.
    let team = [];
    if (teamCalendarEnabled()) {
      const t = await readTeamSafe(supabase, activeTenantId);
      if (t.available && teamOn(t.staff)) team = t.staff;
    }

    const [
      { data: svcRows, error: svcError },
      { data: settingsRows, error: settingsErr },
      { data: sameDay, staffRead },
      { data: existing },
      { data: bufferRows },
    ] = await Promise.all([
      supabase
        .from("service_prices")
        .select("*")
        .eq("tenant_id", activeTenantId)
        .eq("name", service)
        // Active rows only: an archived row with the same name used to come back first and refuse a service the page shows.
        .or(ACTIVE_OR_NULL)
        .limit(1),
      supabase
        .from("settings")
        .select("business_name, business_phone, business_hours, working_hours_start, working_hours_end, working_days, therapist_name, primary_color, branding, automations")
        .eq("tenant_id", activeTenantId)
        .limit(1),
      // service, kind and buffer_minutes are read for the buffer after each treatment (lib/serviceBuffer.ts); kind
      // (add_appointment_kind.sql) and buffer_minutes (add_service_buffer_2026-11-05.sql) are dropped one at a time, only
      // the one the database names, when their migration has not run, so a missing column can never switch the clash check off.
      readSameDayAppointments(supabase, activeTenantId, date, team.length > 0),
      // Every client, paged: a plain select stops at 1,000 rows without saying so, and a returning client past that row got
      // a second card (competitor audit 2026-11-16). On a failed read `existing` is null and the booking still goes through.
      readAllRows(supabase, "clients", { columns: "id, phone", filter: (q) => q.eq("tenant_id", activeTenantId) }),
      // Per-service buffers (service_prices.buffer_minutes, add_service_buffer_2026-11-05.sql). Before that migration
      // this read errors and every service falls back to the business default (0 unless she set one).
      supabase
        .from("service_prices")
        .select("name, buffer_minutes, active")
        .eq("tenant_id", activeTenantId),
    ]);
    if (svcError) {
      console.error("[book-appointment] service lookup failed:", svcError.message);
      return Response.json(
        { success: false, error: "לא הצלחנו לבדוק את השירות, נסי שוב" },
        { status: 500 }
      );
    }
    const svcRow = svcRows && svcRows[0];
    if (!svcRow || svcRow.active === false) {
      return Response.json(
        { success: false, error: "השירות הזה כבר לא זמין להזמנה. רעננו את העמוד לרשימה העדכנית." },
        { status: 409 }
      );
    }
    // Fail closed (MD-05): this treatment takes a deposit and her policy could not be read just now.
    if (policyUnreadable && svcRow.requires_deposit === true) {
      return Response.json(
        { success: false, code: "policy_unavailable", error: "לא הצלחנו לבדוק את תנאי המקדמה כרגע. אפשר לנסות שוב בעוד רגע?" },
        { status: 503 }
      );
    }
    // Server-side truth for the booking's numbers. The client's values are
    // used only where the row is silent (a legacy row with null duration).
    const svcDuration = Number(svcRow.duration) > 0 ? Number(svcRow.duration) : Number(duration) > 0 ? Number(duration) : 60;
    const svcPrice = Number.isFinite(Number(svcRow.price)) ? Number(svcRow.price) : Number(price) || 0;
    // A real hex only (lib/serviceColors.ts): the page once sent "var(--pc)", which was stored as the appointment's colour.
    const svcColor = bookedAppointmentColor(svcRow.color, color, settingsRows && settingsRows[0] ? settingsRows[0].primary_color : null);

    // Team mode: the people who do this treatment (lib/team.ts eligibleFor). Nobody listed for it (a renamed treatment her lists do
    // not know yet) = everyone active, so a stale list never turns a client away. Without staff_id in the read: one practitioner.
    if (team.length && !staffRead) team = [];
    const teamMode = team.length > 0;
    const candidates = teamMode ? (eligibleFor(team, service).length ? eligibleFor(team, service) : activeStaff(team)) : [];

    // Wire format, explicit on BOTH sides - never one field carrying two
    // meanings:
    //   startMinute : minutes from midnight (870 = 14:30)   <- preferred
    //   hour        : a WHOLE hour (14), the legacy field
    //
    // A bare number in `hour` is HOURS. Passing it straight through toMinutes()
    // read it as minutes instead, which silently turned every 09:00 public
    // booking into 00:09. Declared out here because the insert below needs it.
    let newStart = null;
    if (startMinute !== undefined && startMinute !== null) {
      newStart = toMinutes(startMinute);
    } else if (typeof hour === "string" && hour.includes(":")) {
      newStart = toMinutes(hour);
    } else if (hour !== undefined && hour !== null && hour !== "") {
      const asHour = Number(hour);
      newStart = Number.isFinite(asHour) && asHour >= 0 && asHour <= 23 ? asHour * 60 : null;
    }
    if (newStart === null) {
      return Response.json(
        { success: false, error: "שעה לא תקינה" },
        { status: 400 }
      );
    }

    // 0a. Minimum notice. Enforced HERE, not only by hiding slots in the page:
    //     hiding is a display filter and anyone can post to this endpoint
    //     directly. Same shape and same failure direction as the overlap check
    //     below - unparseable input is refused rather than waved through.
    //
    //     Scoped to public self-booking only. The in-app modal does not come
    //     through this route, so she can still add a walk-in starting now, and
    //     gap-fill has its own lead rule in app/api/slots/offer.
    // Her own rules (Settings > calendar and services); the defaults are what this route enforced before they
    // existed. The same function the public page uses, so the two never disagree.
    const rules = resolveBookingRules(settingsRows && settingsRows[0] ? settingsRows[0].branding : null);
    // A deposit or a cancellation window is a condition of the booking: the page shows it and asks for a tick, and
    // the server refuses a booking that did not accept it (the route is reachable without the page).
    if (bookingTermsRequired(rules) && acceptedTerms !== true) {
      return Response.json(
        { success: false, error: "כדי לקבוע תור צריך לאשר את תנאי ההזמנה" },
        { status: 400 }
      );
    }
    // Her cancellation policy (read above, before the calendar was looked at). It was read there so that expired deposit holds were released first.
    // Deposit mode covers only the services she marked "requires deposit": any other service books exactly as it always did (no consent, no deposit, no hold).
    if (policy && !policyAppliesToService(policy.mode, svcRow)) policy = null;
    if (policy && acceptedPolicy !== true) {
      return Response.json(
        { success: false, error: "כדי לקבוע תור צריך לאשר את מדיניות הביטולים" },
        { status: 400 }
      );
    }
    // Saving the card is its own required tick (Grow's rule): the policy tick is not enough. Refused here, whatever the page sent.
    // A deposit paid on the wallet page keeps no card (no GROW_PAGE_CODE: lib/grow/wallet.ts depositsOnWallet), so there is no card to agree to.
    const depositKeepsCard = !(policyDeps && policyDeps.depositWallet === true);
    if (policy && (policy.mode === "saved_card" || (policy.mode === "deposit" && depositKeepsCard)) && acceptedCardSave !== true) {
      return Response.json(
        { success: false, error: "כדי לשמור את הכרטיס צריך לאשר את שמירת פרטי האשראי" },
        { status: 400 }
      );
    }
    if (isTooSoonForSelfBooking(date, newStart, new Date(), rules.minLeadMinutes)) {
      // i18n: the same message as a key and its number, so the booking page can show it in the client's language (lib/bookingErrors.ts).
      const i18n = rules.minLeadMinutes <= 0 ? null : rules.minLeadMinutes >= 60
        ? { key: LEAD_HOURS_HE, args: [Math.round(rules.minLeadMinutes / 60)] }
        : { key: LEAD_MINUTES_HE, args: [rules.minLeadMinutes] };
      return Response.json(
        i18n
          ? { success: false, error: fillHe(i18n.key, i18n.args), i18n }
          : { success: false, error: "המועד הזה כבר עבר. אפשר לבחור מועד קצת יותר מאוחר?" },
        { status: 409 }
      );
    }
    if (isTooFarAhead(date, rules.maxDaysAhead)) {
      return Response.json(
        { success: false, error: fillHe(MAX_AHEAD_HE, [rules.maxDaysAhead]), i18n: { key: MAX_AHEAD_HE, args: [rules.maxDaysAhead] } },
        { status: 409 }
      );
    }

    // 0b. HER HOURS ARE HERS. The in-app picker now offers a margin either side
    //     of the working day so she can take one late client without editing
    //     her whole schedule. That is HER override, and it stops at this route:
    //     a stranger with the booking link gets the hours she published and
    //     nothing around them.
    //
    //     Enforced here and not only by which chips the page renders, for the
    //     same reason the minimum-notice rule above is: the page is a browser
    //     form and this endpoint is reachable directly. Until now nothing on
    //     the server looked at business hours at all, so a crafted POST could
    //     book 03:00, or a day she is closed - the page simply never offered
    //     it. That mattered less when an out-of-hours row could only have come
    //     from a hand-written request; now that she can legitimately create one
    //     herself, a client-created 03:00 would be indistinguishable from her
    //     own deliberate override.
    //
    //     Fetched above, alongside the service row; reused for the
    //     notification messages below.
    const settingsRow =
      settingsRows && settingsRows.length > 0 ? settingsRows[0] : null;
    // Her hours, lunch and booking rules come from this row. A failed read must not fall back to the defaults (9-18, no lunch,
    // default rules), which would accept bookings her real settings refuse (2026-10-20 audit).
    if (settingsErr) {
      console.error("[book-appointment] settings read failed:", settingsErr.message);
      return Response.json({ success: false, error: "משהו נתקע אצלנו, אפשר לנסות שוב בעוד רגע?" }, { status: 503 });
    }

    // The same request again (MD-02): the page sends the same request id when it retries after a lost answer. Checked before the slot is,
    // because the slot is now taken by HER OWN booking: she gets that booking back, not "taken" and not a second one.
    const manualDeposit = (rules.depositAmount > 0 && !(policy && policy.mode === "deposit")) ? { amount: rules.depositAmount, note: rules.depositNote } : null;
    const replay = (prior) => replayAnswer({ prior, policy, policyDeps, tenantId: activeTenantId, svcRow, manualDeposit });
    const prior = await findByRequestId(supabase, activeTenantId, requestId, phoneLocal);
    if (prior) return Response.json(await replay(prior));

    // Yom tov is closed to self-booking unless she opens on chag (lib/holidayClosure.ts), for one person or a team.
    if (closedForHoliday(settingsRow?.branding, String(date))) {
      return Response.json({ success: false, code: "slot_taken", error: HOLIDAY_CLOSED_HE }, { status: 409 });
    }

    if (!teamMode) {
      // Midday, not midnight: the weekday of a plain date is what is wanted,
      // and noon cannot be pushed across a day boundary by an offset.
      const weekday = new Date(String(date) + "T12:00:00").getDay();
      // With no settings row at all, dayHoursFrom falls back to its own legacy
      // defaults rather than returning null - so a missing row degrades to a
      // rule, never to no rule.
      const dh = dayHoursFrom(settingsRow, weekday);
      const bookedEnd = newStart + svcDuration;
      if (!dh) {
        return Response.json(
          { success: false, error: "העסק סגור בתאריך הזה, אפשר לבחור יום אחר?" },
          { status: 409 }
        );
      }
      if (newStart < dh.open * 60 || bookedEnd > dh.close * 60) {
        return Response.json(
          {
            success: false,
            error: fillHe(OUTSIDE_HOURS_HE, [fmtTime(dh.open*60), fmtTime(dh.close*60)]),
            i18n: { key: OUTSIDE_HOURS_HE, args: [fmtTime(dh.open*60), fmtTime(dh.close*60)] },
          },
          { status: 409 }
        );
      }
    }

    // 0b2. HER BREAK IS HERS. A protected window she set once (lib/lunchBreak) that
    //      self-booking cannot take. Enforced here and not only by the busy slots the
    //      page shows, for the same reason as the hours check above. The message does
    //      not say why: a visitor does not need to know it is lunch.
    // Her buffer after THIS treatment (lib/serviceBuffer.ts): it may run past closing (checked above without it),
    // but not into her break or another appointment.
    const bufferDefault = businessBufferDefault(settingsRow?.branding);
    const svcBuffer = serviceBufferMinutes(svcRow, bufferDefault);
    if (!teamMode && overlapsLunch(resolveLunch(settingsRow?.branding), newStart, svcDuration + svcBuffer)) {
      return Response.json(
        { success: false, code: "slot_taken", error: "השעה הזו כבר לא פנויה, אפשר לבחור שעה אחרת?" },
        { status: 409 }
      );
    }

    // 0. Reject double-booking: if a non-cancelled appointment already overlaps
    //    this slot on the same date for this tenant, fail with a friendly message
    //    instead of silently stacking a second appointment on top of it. Mirrors
    //    the in-app overlap guard (cancelled appointments free their slot).
    if (!teamMode) {
      // Fetched above, alongside the service/settings rows.
      // start_minute is the truth; hour*60 is the fallback for rows written
      // before the migration or by an older deployment mid-rollout. Doing this
      // arithmetic by hand here was what let a half-hour booking look free
      // against a full-hour one.
      const live = (sameDay || []).filter((a) => a.confirmation_status !== "cancelled");
      // Each existing appointment is busy until its end PLUS its buffer, and this booking brings its own buffer.
      // With no buffers anywhere this is exactly clashesWith, which stays as the first test.
      const bufferOf = bufferLookup(bufferRows || [], bufferDefault);
      const buffered = live.flatMap((a) => {
        const s = apptStart(a), e = apptEnd(a);
        return s === null || e === null ? [] : [bufferedRange(s, e, bufferOf(a))];
      });
      const clash = clashesWith(newStart, svcDuration, live) || clashesWithBuffer(newStart, svcDuration, svcBuffer, buffered);
      if (clash) {
        return Response.json(
          { success: false, code: "slot_taken", error: "השעה הזו כבר נתפסה, אפשר לבחור שעה אחרת?" },
          { status: 409 }
        );
      }
    }

    // 0b-team. The same three rules (her hours, the break, no double booking), PER PERSON (lib/team.ts pickStaff): the one she
    //    chose, who must be active, of this business and doing this treatment; or for "לא משנה לי" whoever is free, the one with
    //    the fewest clients that day first. Her own hours replace the business hours; the break is the owner's only.
    let chosenStaff = null;
    if (teamMode) {
      const bufferOfTeam = bufferLookup(bufferRows || [], bufferDefault);
      const pick = pickStaff(candidates, requestedStaff, {
        settings: settingsRow, date, start: newStart, duration: svcDuration, buffer: svcBuffer,
        appointments: sameDay || [], bufferOf: bufferOfTeam, lunch: resolveLunch(settingsRow?.branding),
      });
      if (!pick.ok) {
        if (pick.reason === "unknown_staff") {
          return Response.json({ success: false, code: "staff_unavailable", error: "המטפלת שבחרת לא זמינה לטיפול הזה, אפשר לבחור שוב?" }, { status: 409 });
        }
        // Back to the times on the page (slot_taken), with the reason that helps her choose again.
        const why = pick.reason === "closed" ? "אין טיפולים בתאריך הזה, אפשר לבחור יום אחר?"
          : pick.reason === "outside" ? "השעה הזו מחוץ לשעות העבודה. אפשר לבחור מועד אחר."
          : "השעה הזו כבר נתפסה, אפשר לבחור שעה אחרת?";
        return Response.json({ success: false, code: "slot_taken", error: why }, { status: 409 });
      }
      chosenStaff = pick.staff;
    }

    // 0c. THE CLIENT THIS BOOKING BELONGS TO.
    //
    // Until now this route wrote name and client_phone onto the appointment and
    // NO client_id, and never looked one up. Every online booking was therefore
    // an orphan: it did not appear on the client's card, did not count towards
    // her last visit, did not feed the lapsed-client queue, and did not join
    // anything the cosmetician sees when she opens that woman's history.
    //
    // The quiet consequence was worse than the visible one. smartReminders
    // resolves a client from appt.client_id and skips the row when there is
    // none - so the review request never fired for a single self-booked visit.
    // The reviews feature was structurally blind to exactly the people most
    // likely to leave one: the ones who found her online.
    //
    // Matching is done on the NORMALISED number, not the stored string, because
    // clients.phone is a mix by history: rows converted from leads hold e164
    // ("972521234567") while rows she typed by hand hold whatever she typed
    // ("052-123-4567"). Comparing raw would create a second client for a woman
    // who is already in her book, which is worse than not matching at all.
    let clientId = null;
    // Set only when THIS booking created the client card: only a new client is credited to a source or a referrer.
    let createdClient = false;
    let isReturningClient = false;
    try {
      // Fetched above, alongside the service/settings/same-day rows.
      const match = (existing || []).find((c) => {
        const n = normalizeIsraeliMobile(c.phone);
        return n.ok && n.e164 === phoneCheck.e164;
      });

      if (match) {
        clientId = match.id;
        isReturningClient = true;
        // Her name is NOT overwritten from this form. The record is hers, and a
        // booking is not the place to rename a woman because she typed her name
        // differently this time.
        // The "updates and offers" checkbox changes NOTHING for a client who already has a card. Anyone can type any phone number into this public
        // form, so ticking the box here would let a stranger write a consent record for someone else's number (and, before, clear her opt-out).
        // Consent is recorded only when the form creates a NEW card (below); an existing client gives it on her card or in the consent form.
      } else {
        // A number that asked to stop messages before her card was erased stays suppressed: no consent is recorded from a booking form for it.
        let consentAllowed = marketingConsent === true;
        if (consentAllowed) {
          try {
            const { data: sup } = await supabase.from("marketing_suppressions").select("phone_hash").eq("tenant_id", activeTenantId).eq("phone_hash", suppressionHash(activeTenantId, phoneCheck.e164)).limit(1);
            if (sup && sup.length) consentAllowed = false;
          } catch { /* table not created yet: nothing is suppressed */ }
        }
        const baseRow = {
          tenant_id: activeTenantId,
          name,
          // Stored normalised, so the next booking matches on the first try.
          phone: phoneCheck.e164,
          status: "active",
        };
        let { data: created, error: createErr } = await supabase
          .from("clients")
          .insert(consentAllowed ? { ...baseRow, ...consentFields("booking_page") } : baseRow)
          .select("id")
          .single();
        if (createErr && consentAllowed) {
          // Most likely the consent columns do not exist yet (migration pending): keep the booking, drop only the consent.
          console.error("[book-appointment] client create with consent failed, retrying without it:", createErr.message);
          ({ data: created, error: createErr } = await supabase.from("clients").insert(baseRow).select("id").single());
        }
        if (createErr) {
          // Not fatal. A booking that lands without a client card is the old
          // behaviour, and refusing the booking over it would be trading a
          // paying client for a tidy database.
          console.error("[book-appointment] client create failed:", createErr.message);
        } else {
          clientId = created?.id || null;
          createdClient = !!clientId;
        }
      }
    } catch (linkErr) {
      console.error("[book-appointment] client link threw:", linkErr?.message || String(linkErr));
    }

    // 1. Save the appointment to Supabase
    const heldForDeposit = !!(policy && policy.mode === "deposit" && feeAmount(policy.deposit, svcPrice) > 0);
    // buffer_minutes is the buffer this booking was just checked with (svcBuffer), so appointments_no_overlap can refuse
    // a concurrent booking that eats it (lib/apptBuffer.ts). Before add_service_buffer_2026-11-05.sql runs the insert is
    // retried once without that one column. The request id (MD-02), when the page sent one, goes in through insertWithRequestId, which
    // drops it once if its column (appointments_client_request_id_2026-12-27.sql) is not there yet.
    const { data: appt, error } = await writeWithApptBuffer({
        tenant_id: activeTenantId,
        name: name,
        // The validated number in local shape (05X...), never the raw typing: "+972 052..." or "521234567" stored raw sent
        // every confirmation and reminder to a dead number (competitor audit 2026-11-16).
        client_phone: phoneLocal,
        // The link that was missing. Null only if the lookup and the create
        // both failed, which leaves exactly today's behaviour.
        client_id: clientId,
        service: service,
        date: date,
        // Both written during the transition: start_minute is what the app now
        // reads, hour keeps a deployment running the previous build correct.
        ...startFields(newStart),
        duration: svcDuration,
        price: svcPrice,
        color: svcColor,
        self_booked: true,
        // Deposit mode with a real deposit: held as PENDING for 30 minutes (the slot stays blocked); a paid deposit confirms it, an unpaid one releases it.
        confirmation_status: heldForDeposit ? "pending" : "confirmed",
        // True only after the WhatsApp message really went out (lib/bookingNotify.js sets it).
        confirmation_sent: false,
        ...apptBufferField(svcBuffer),
        // NULL for the owner, always (lib/team.ts staffIdForWrite). Only in team mode, where the column was just read.
        ...(chosenStaff ? { staff_id: staffIdForWrite(chosenStaff) } : {}),
      }, (row) => insertWithRequestId(row, requestId, (r) => supabase.from("appointments").insert(r).select().single()));

    if (error) {
      // A concurrent booking race → "slot taken", not a raw 500. Two codes,
      // two guarantees:
      //   23505 uniq_appt_slot_active  - someone took the same START MINUTE.
      //   23P01 appointments_no_overlap - someone took an OVERLAPPING range,
      //         e.g. her 14:30+30 landed inside an existing 14:00+60. This is
      //         the case the overlap check above cannot win against a parallel
      //         writer: both requests can read "free" before either inserts.
      if (error.code === "23505" || error.code === "23P01") {
        // Two copies of the same request at once (a double tap, a retry while the first was still running): the unique request id lost
        // the race, so the other copy's booking is hers. Otherwise it is a real slot race.
        const twin = error.code === "23505" ? await findByRequestId(supabase, activeTenantId, requestId, phoneLocal) : null;
        if (twin) return Response.json(await replay(twin));
        return Response.json(
          { success: false, code: "slot_taken", error: "השעה הזו כבר נתפסה, אפשר לבחור שעה אחרת?" },
          { status: 409 }
        );
      }
      console.error("[book-appointment] appointment insert failed:", error.message);
      return Response.json({ success: false, error: "משהו נתקע אצלנו, אפשר לנסות שוב בעוד רגע?" }, { status: 500 });
    }
    // The booking is saved: only now does it count toward the business's ten-minute cap (checkTenantBudget above).
    recordTenantHit(activeTenantId, "book-appointment");

    // Where this booking came from (lib/bookingSource.ts): the link's ?src= and, for a "bring a friend" link, the referring client.
    // A label only, written AFTER the booking is saved and best-effort: a missing column (add_booking_source.sql not run yet) or any
    // failure here never touches the booking. The referrer must be a client of THIS business and not the booker herself.
    const bookingSrc = cleanSource(rawSrc);
    const bookingRef = cleanRef(rawRef);
    if (bookingSrc || bookingRef) {
      after(async () => {
        try {
          let referrer = null;
          if (bookingRef && bookingRef !== String(clientId || "")) {
            const { data: rc } = await supabase.from("clients").select("id, phone").eq("tenant_id", activeTenantId).eq("id", bookingRef).maybeSingle();
            if (rc && String(rc.phone || "") !== phoneCheck.e164) referrer = String(rc.id);
          }
          const tag = { source: bookingSrc || (referrer ? "referral" : null), referred_by: referrer };
          const a = await supabase.from("appointments").update(tag).eq("id", appt.id).eq("tenant_id", activeTenantId);
          if (a.error) console.warn("[book-appointment] source not stored:", a.error.message);
          if (createdClient && clientId) {
            const cu = await supabase.from("clients").update(tag).eq("id", clientId).eq("tenant_id", activeTenantId);
            if (cu.error) console.warn("[book-appointment] client source not stored:", cu.error.message);
          }
        } catch (e) {
          console.warn("[book-appointment] source tagging threw:", e?.message || String(e));
        }
      });
    }

    // 2. THIS tenant's business name + owner phone, from the row already read
    //    above for the hours check.
    const businessName = settingsRow?.business_name || "העסק";
    const ownerPhone = settingsRow?.business_phone || "";

    // 3+4. Client confirmation + owner alert, via the ONE shared template
    //      (lib/bookingNotify) - the same messages the gap-fill claim sends,
    //      so the two flows cannot drift. The long rationale for the message
    //      shape lives there.
    //
    //      Scheduled with next/server's after(), not awaited, on purpose.
    //      The appointment above is already committed - this must never be
    //      able to delay, let alone fail, the response the browser is
    //      waiting on. It used to be awaited here, which meant a slow
    //      WhatsApp attempt (or, after the open-launch redesign, the extra
    //      owner_notifications/push_subscriptions round-trips) sat directly
    //      in the booking critical path - on a cold start or a real network
    //      hiccup, long enough to hit a serverless timeout and hand the
    //      browser a 502/504 for a booking that had already succeeded.
    //      after() (not a bare un-awaited promise) is what actually keeps
    //      this running past the response on Vercel - a plain fire-and-
    //      forget promise can get frozen/dropped the instant the response is
    //      sent, which would make it a coin flip whether either message ever
    //      goes out at all. sendBookingNotifications already catches both
    //      its own halves internally (see that file); this .catch is only
    //      for a throw that somehow escapes both.
    // A held booking is not confirmed yet: its confirmation goes out when the deposit is paid (app/api/grow/_cancel.ts afterPaidHook).
    if (!heldForDeposit) after(() =>
      sendBookingNotifications({
        settingsRow,
        tenantId: activeTenantId,
        appointmentId: appt.id,
        name,
        phone: phoneLocal,
        service,
        date,
        startMinute: newStart,
        duration: svcDuration,
        isReturningClient,
        underCancelPolicy: !!policy,
      }).catch((notifyErr) => {
        console.error("[book-appointment] notifications failed:", notifyErr?.message || String(notifyErr));
      })
    );

    // What she agreed to is stored, and the next step opens on Grow's hosted page (save a card, or pay the deposit). The booking stands whatever
    // happens here: a step that could not start is reported to the page and stays visible to her.
    let policyStep = null;
    // A deposit policy whose deposit comes to nothing (a percent of a treatment with no price) has nothing to pay: the booking was saved
    // confirmed, so no payment step starts. Before 2026-12-26 the step failed on "deposit amount is zero" and the page told her the
    // confirmed visit would be released, and a retry said it already was.
    const nothingToPay = !!(policy && policy.mode === "deposit" && !heldForDeposit);
    if (policy && policyDeps && !nothingToPay) {
      try {
        const r = await recordConsentAndStart(policyDeps, {
          tenantId: activeTenantId, appointmentId: String(appt.id), clientId: clientId ? String(clientId) : null, clientName: name, phone: phoneLocal,
          servicePrice: svcPrice, serviceName: service, policy, returnUrl: `${APP_URL}/book?t=${activeTenantId}`, cardConsentText: CARD_CONSENT_TEXT_HE,
        });
        policyStep = r.step;
      } catch (stepErr) {
        console.error("[book-appointment] policy consent failed:", stepErr?.message || String(stepErr));
        policyStep = { kind: policy.mode, url: null, error: "failed" };
      }
    }

    // The intake gate, for a service she turned it on for (off by default, lib/intakeGate.ts). Best-effort and after the booking is
    // saved: nothing here can fail or undo it. The "send the form" message waits in HER manual queue, addressed to the number on the
    // client card (type intake_form is never sent by the system, lib/intakeQueue.js). A held deposit booking is not queued: it may
    // still be released, and its confirmation goes out when it is paid.
    //  - The gate is the one of svcRow: the ACTIVE row of this name (the lookup above filters ACTIVE_OR_NULL and refuses an archived
    //    one), off included. An archived namesake's setting never applies (same rule as intakeByServiceName in lib/intakeGate.ts).
    //  - What the RESPONSE says comes from the gate alone (intakePublicAnswer): the same bytes for a new number and for one of her
    //    clients, no form link, nothing about a card or a signed form. This form is public and takes any phone number.
    const intake = resolveIntake(svcRow);
    const intakeOut = intakePublicAnswer(intake);
    if (intake && intake.form && clientId) {
      try {
        const f = await ensureIntakeForm({ db: supabase, tenantId: activeTenantId, clientId, clientName: name, formType: intake.formType });
        if (f.state === "pending" && !heldForDeposit) {
          const formId = f.formId;
          const intakeLang = langOfSettings(settingsRow);
          after(() => queueIntakeMessage({
            db: supabase, send: sendWhatsApp, tenantId: activeTenantId, phone: phoneCheck.e164, name, businessName: settingsRow?.business_name || "",
            service, when: intakeLang === "he" ? `ב${hebrewDate(date)}` : cmDateFor(date, intakeLang), formId, baseUrl: APP_URL, lang: intakeLang,
          }).then(() => undefined));
        }
      } catch (intakeErr) {
        console.warn("[book-appointment] intake step failed:", intakeErr?.message || String(intakeErr));
      }
    }

    return Response.json({
      success: true,
      appointmentId: appt.id,
      policyStep,
      // Her own link to see, move or cancel this appointment (the page her reminder opens; signed, dies 3 days after the visit). Only
      // for a booking that stands: a held deposit gets it once paid, with the confirmation. This response goes to the browser that
      // just booked, which already knows every detail on that page.
      manageUrl: heldForDeposit ? null : confirmLinks(APP_URL, String(appt.id), { date }).cancelUrl,
      intake: intakeOut,
      // What she asked for up front, so the confirmation screen can say how to pay it. Not when the Grow deposit applies to this booking
      // (2026-12-27 audit MD-04): two deposits on one screen and the client could pay twice.
      deposit: manualDeposit,
      // Team mode only: who she is booked with, for the confirmation screen.
      ...(chosenStaff ? { staff: { name: chosenStaff.name } } : {}),
    });
  } catch (err) {
    console.error("[book-appointment] failed:", err?.message);
    return Response.json({ success: false, error: "משהו נתקע אצלנו, אפשר לנסות שוב בעוד רגע?" }, { status: 500 });
  }
}
