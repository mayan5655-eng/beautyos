// app/api/messages/supersede/route.js
// She cancelled, moved or deleted an appointment in the app: the reminder / booking confirmation for it that is still waiting
// in "הודעות מוכנות לשליחה" leaves the list (kept in the log as dismissed). Audit 2026-12-15, bugs-booking #1.
//
// POST { appointmentId, reason?: "cancelled" | "moved" | "deleted" | "no_show",
//        before?: { date, start_minute, hour, duration, client_phone } }
//   `before` is the appointment as it was BEFORE her change (the old day and time, the client's phone). It is only needed for
//   a confirmation that carries no link (booked inside her cancellation window) written before the appointment_id column
//   existed; everything else is matched by the appointment id. Optional.
// Answers { success, dismissed }.
//
// The queue read (GET /api/messages?status=pending_manual) re-checks every row against the appointment anyway, so a call that
// never arrives is not a stale message sent; this route makes the list right at once.
//
// SECURITY: the tenant comes from the session (get_user_tenant_id), never the body. Every write is filtered by that tenant, so
// an id or a `before` from another business matches nothing.

import { createClient } from "@supabase/supabase-js";
import { createClient as createServerClient } from "../../../../lib/supabase/server";
import { supersedeQueuedForAppointment, isUuid } from "../../../../lib/queueSupersede.js";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

const REASONS = { cancelled: "cancelled by the business", moved: "moved by the business", deleted: "appointment deleted", no_show: "marked no-show" };

/** Only the fields the matcher reads, each of the right shape. */
function cleanBefore(b) {
  if (!b || typeof b !== "object") return null;
  const date = typeof b.date === "string" && /^\d{4}-\d{2}-\d{2}/.test(b.date) ? b.date.slice(0, 10) : null;
  if (!date) return null;
  const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  return {
    date,
    start_minute: num(b.start_minute),
    hour: num(b.hour),
    duration: num(b.duration),
    client_phone: typeof b.client_phone === "string" ? b.client_phone.slice(0, 32) : null,
  };
}

export async function POST(request) {
  try {
    const session = await createServerClient();
    const { data: { user } } = await session.auth.getUser();
    if (!user) return Response.json({ success: false, error: "לא מחובר" }, { status: 401 });
    const { data: tenantId } = await session.rpc("get_user_tenant_id");
    if (!tenantId) return Response.json({ success: false, error: "לא זוהה עסק" }, { status: 400 });

    const body = await request.json().catch(() => ({}));
    const appointmentId = String(body?.appointmentId || "");
    if (!isUuid(appointmentId)) return Response.json({ success: false, error: "תור לא תקין" }, { status: 400 });
    const reason = REASONS[String(body?.reason || "")] || "changed by the business";

    const r = await supersedeQueuedForAppointment(admin, { tenantId, appointmentId, reason, before: cleanBefore(body?.before) });
    return Response.json({ success: true, dismissed: r.dismissed });
  } catch (err) {
    console.error("[messages/supersede] failed:", err?.message || String(err));
    return Response.json({ success: false, error: "משהו נתקע אצלנו, אפשר לנסות שוב בעוד רגע" }, { status: 500 });
  }
}
