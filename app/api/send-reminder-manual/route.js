// app/api/send-reminder-manual/route.js
// Sends a ONE-OFF appointment reminder to a client via WhatsApp (GreenAPI),
// on demand from the dashboard. Mirrors the automatic cron reminder message
// (app/api/send-reminders) and the send-receipt route's per-tenant pattern.
// Multi-tenant: sends from the tenant's own GreenAPI instance (lib/whatsapp.js),
// and the appointment is loaded scoped to the caller's tenantId so a reminder
// can't be sent for another business's appointment.
//
// SECURITY: tenant comes from the AUTHENTICATED session (get_user_tenant_id),
// never the request body. This route runs on the service-role key, which
// bypasses RLS entirely, so a body-supplied tenantId would have made the
// `.eq("tenant_id", tenantId)` scoping below meaningless — any logged in user
// could pass another business's id and read that business's appointment, then
// message its client from its own GreenAPI instance. Mirrors the pattern in
// app/api/slots/offer/route.js. The client still posts a `tenantId` field; it
// is deliberately ignored.

import { createClient } from "@supabase/supabase-js";
import { createClient as createServerClient } from "../../../lib/supabase/server";
import { requireActiveTenant } from "../../../lib/planGuard";
import { sendWhatsApp } from "../../../lib/whatsapp";
import { confirmLinks } from "../../../lib/confirmToken";
import { startMinute } from "../../../lib/apptTime";
import { greet, lines, hebrewDate, timeRange, durationHe, mapsLink, moveLine } from "../../../lib/messages.js";
import { langOfSettings } from "../../../lib/i18n/core.ts";
import { say, greetFor, dateFor, durationFor, moveLineFor } from "../../../lib/clientMessages.ts";
import { isPersonal } from "../../../lib/calendarKind";
import { isMissingColumnError } from "../../../lib/pgError";
import { markReminderHandled } from "../../../lib/reminders/handled.js";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://beautyos-theta.vercel.app";

export async function POST(request) {
  try {
    // Identify the caller and resolve THEIR tenant. Anything the body claims
    // about which business this is, is ignored.
    const session = await createServerClient();
    const { data: { user } } = await session.auth.getUser();
    if (!user) {
      return Response.json({ success: false, error: "לא מחובר" }, { status: 401 });
    }
    const { data: tenantId } = await session.rpc("get_user_tenant_id");
    if (!tenantId) {
      return Response.json({ success: false, error: "לא זוהה עסק" }, { status: 400 });
    }

    // Plan gate: an expired or paused tenant cannot send real messages. Placed
    // before any sending work, so nothing goes out and no GreenAPI call is made.
    // Fails open, so it can never lock out a paying user.
    const guard = await requireActiveTenant(session);
    if (!guard.ok) return guard.response;

    const { appointmentId } = await request.json().catch(() => ({}));

    if (!appointmentId) {
      return Response.json({ success: false, error: "חסר מזהה תור" }, { status: 400 });
    }

    // Load the appointment scoped to THIS tenant (never cross-tenant).
    // kind is optional for the same reason as in the cron: the column may not
    // exist yet, and a manual reminder must not start failing because of it.
    const COLS = "id, name, service, date, hour, start_minute, duration, client_id, client_phone, tenant_id, confirmation_status";
    const loadAppt = (cols) => supabase
      .from("appointments")
      .select(cols)
      .eq("id", appointmentId)
      .eq("tenant_id", tenantId)
      .limit(1);

    let { data: apptRows, error: apptErr } = await loadAppt(COLS + ", kind");
    if (isMissingColumnError(apptErr)) {
      ({ data: apptRows, error: apptErr } = await loadAppt(COLS));
    }
    if (apptErr) {
      return Response.json({ success: false, error: apptErr.message }, { status: 500 });
    }
    const appt = apptRows && apptRows[0];
    if (!appt) {
      return Response.json({ success: false, error: "התור לא נמצא" }, { status: 404 });
    }

    // Same rule as the nightly cron, enforced here rather than in the UI that
    // calls it: a cancelled appointment is not happening, so a reminder for it
    // is a message no client should receive. The calendar still renders
    // cancelled rows (with their own colour and a ✕), so the button that
    // reaches this route is reachable on one.
    // Her own time has no client on the other end of it.
    if (isPersonal(appt)) {
      return Response.json(
        { success: false, error: "אירוע אישי — אין למי לשלוח תזכורת" },
        { status: 400 }
      );
    }

    if (appt.confirmation_status === "cancelled") {
      return Response.json(
        { success: false, error: "התור בוטל — לא נשלחת תזכורת" },
        { status: 400 }
      );
    }

    // Resolve the phone: prefer the appointment's own, else the client's row.
    let phone = (appt.client_phone || "").trim();
    if (!phone && appt.client_id) {
      const { data: cl } = await supabase
        .from("clients")
        .select("phone")
        .eq("id", appt.client_id)
        // Her own business only (2026-12-27 audit): an appointment pointing at another business's client id gets no phone from it.
        .eq("tenant_id", tenantId)
        .limit(1);
      phone = (cl && cl[0]?.phone ? String(cl[0].phone) : "").trim();
    }
    if (!phone) {
      return Response.json({ success: false, error: "אין ללקוחה מספר טלפון" }, { status: 400 });
    }

    // No connection gate. A reminder is a utility message and goes out from
    // the platform number, exactly as the nightly cron sends the same message.
    // This route used to check isWhatsAppConnected, which asked for a tenant-
    // owned instance after those were retired - so it refused every call, and
    // the dashboard's reminder button always fell through to the wa.me path
    // behind an error toast.

    // Settings from THIS tenant (never trust the client).
    const { data: settingsRows } = await supabase
      .from("settings")
      .select("business_name, branding")
      .eq("tenant_id", tenantId)
      .limit(1);
    const settingsRow = settingsRows && settingsRows[0];
    const businessName = settingsRow?.business_name || "העסק";
    const brandJson = settingsRow?.branding && typeof settingsRow.branding === "object" ? settingsRow.branding : {};
    const address = String(brandJson.public_address || brandJson.address || "").trim();
    const arrivalNote = String(brandJson.arrival_note || "").trim();
    const durationText = durationHe(appt.duration);

    // Same message as the automatic cron reminder, including confirm/cancel
    // links. Signed: /api/confirm now requires a token binding the id to
    // the action.
    const { confirmUrl: confirmLink, cancelUrl: cancelLink, rescheduleUrl: moveLink } = confirmLinks(APP_URL, appt.id, { date: appt.date });
    // Character-for-character the cron's message. They were two hand-written
    // copies that had already drifted apart in wording; now they drift only if
    // someone edits lib/messages, which changes both.
    // She can send this one for any day, so the day word comes from the date (it always said "מחר", 2026-10-20 audit).
    const todayIL = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());
    const dayDiff = Math.round((Date.parse(String(appt.date).slice(0, 10)) - Date.parse(todayIL)) / 86_400_000);
    const dayWord = dayDiff === 0 ? " היום" : dayDiff === 1 ? " מחר" : "";
    // A business that chose Arabic (or English) sends this in its language, built like the cron's (lib/clientMessages.ts). Hebrew
    // is the message below, unchanged.
    const lang = langOfSettings(settingsRow);
    const bizName = settingsRow?.business_name || say("business", lang);
    const durationClient = durationFor(appt.duration, lang);
    const message = lang !== "he" ? lines(
      greetFor(appt.name, lang, "✦"),
      say(dayDiff === 0 ? "reminderIsToday" : dayDiff === 1 ? "reminderIsTomorrow" : "reminder", lang, { biz: bizName }),
      "",
      durationClient ? `${appt.service} · ${durationClient}` : appt.service,
      `${dateFor(appt.date, lang)}, ${timeRange(startMinute(appt), appt.duration)}`,
      address ? "" : null,
      address ? `📍 ${address}` : null,
      address ? mapsLink(address) : null,
      arrivalNote ? "" : null,
      arrivalNote || null,
      "",
      say("toConfirm", lang, { url: confirmLink }),
      moveLineFor(moveLink, brandJson, lang),
      say("cancelHere", lang, { url: cancelLink })
    ) : lines(
      greet(appt.name),
      `תזכורת לתור שלך ב${businessName}${dayWord}.`,
      "",
      durationText ? `${appt.service} · ${durationText}` : appt.service,
      `${hebrewDate(appt.date)}, ${timeRange(startMinute(appt), appt.duration)}`,
      address ? "" : null,
      address ? `📍 ${address}` : null,
      address ? mapsLink(address) : null,
      arrivalNote ? "" : null,
      arrivalNote || null,
      "",
      `לאישור: ${confirmLink}`,
      moveLine(moveLink, brandJson),
      `אם צריך לבטל, אפשר כאן: ${cancelLink}`
    );

    const result = await sendWhatsApp(phone, message, {
      name: appt.name,
      type: "reminder",
      tenantId,
      appointmentId: appt.id,
    });

    // queued (manual mode, or the central number fell back) is not a
    // failure: this is a single, user-initiated send, so instead of making
    // her go find it in a queue later, hand the caller the wa.me link to
    // open immediately - the one tap replaces the automatic send right now.
    // One reminder per appointment and day, whichever button sent it: the cron will not queue this one again, and an older copy
    // still waiting in her queue is dismissed (lib/reminders/handled.js, 2026-11-02 audit).
    if (result.queued || result.ok) await markReminderHandled(supabase, { tenantId, appointmentId: appt.id, date: appt.date, keepMessageId: result.messageId || null });
    if (result.queued) {
      return Response.json({ success: true, queued: true, waLink: result.waLink, messageId: result.messageId || null });
    }
    if (!result.ok) {
      return Response.json({ success: false, error: result.demoBlocked ? result.error : "WhatsApp send failed" }, { status: result.demoBlocked ? 403 : 502 });
    }

    return Response.json({ success: true });
  } catch (err) {
    return (console.error("[send-reminder-manual] failed:", err?.message), Response.json({ success: false, error: "משהו נתקע אצלנו, אפשר לנסות שוב בעוד רגע" }, { status: 500 }));
  }
}
