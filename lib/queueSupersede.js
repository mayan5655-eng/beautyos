// lib/queueSupersede.js
//
// The one-tap queue ("הודעות מוכנות לשליחה") must never offer a message about a visit that no longer stands.
//
// With automatic sending off, every reminder, booking confirmation and waiting-list offer waits as a `pending_manual` row in
// whatsapp_messages, with the date and time baked into the text at queue time. Before 2026-12-15 nothing took such a row off
// the list when the visit changed: a client moved Tuesday 10:00 to Thursday 14:00 from her link, and the next morning the owner
// tapped "שליחה" on a reminder for Tuesday 10:00 (or for a visit the client had cancelled). Audit 2026-12-15, bugs-booking #1.
//
// Two layers, so that either alone is enough:
//   1. supersedeQueuedForAppointment(): called the moment a visit is cancelled or moved (client link, client move, a deposit hold
//      that ran out, her own cancel through /api/cancel-notice, her own move/delete through /api/messages/supersede). It marks
//      the waiting rows for that appointment "dismissed" (kept in the log, error_detail says why), never deletes them.
//   2. pruneStaleQueue(): the queue read itself (GET /api/messages?status=pending_manual) re-checks every reminder / booking
//      confirmation against the appointment as it is NOW, and every waiting-list offer against its slot_offers row, and takes
//      off what no longer matches. So a path that forgot to call (1), or a move made straight from the browser, still never
//      reaches the client.
//
// How a row is tied to its appointment, best first:
//   - whatsapp_messages.appointment_id (supabase/migrations/pending/whatsapp-messages-appointment-id.sql). Written by
//     lib/whatsapp.js when the caller passes options.appointmentId; until the column exists the insert simply leaves it out.
//   - the appointment's own signed link in the text: every reminder and almost every booking confirmation carries
//     `/confirm?id=<appointment id>&action=...` (lib/confirmToken.confirmLinks). The id is a UUID, so this is exact.
//   - only for a confirmation booked inside her cancellation window (no link at all) and written before the column exists:
//     the same client phone + the old slot text exactly as the messages print it ("<day and date>, <10:00–11:00>").
// Best effort everywhere: a failure here never blocks a cancel, a move or the queue read.

import { hebrewDate, timeRange } from "./messages.js";
import { dateFor } from "./clientMessages.ts";
import { startMinute } from "./apptTime.ts";
import { phoneVariants } from "./clientData.ts";
import { isMissingColumnError } from "./pgError.ts";

/** The message types that describe one appointment's date and time. */
export const APPOINTMENT_TYPES = ["reminder", "booking_confirm"];
export const OFFER_TYPE = "waitlist_offer";

/** The text every appointment link carries (confirm, cancel and move alike). */
export const appointmentMarker = (appointmentId) => `/confirm?id=${appointmentId}&action=`;

const MARKER_RE = /\/confirm\?id=([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})&action=/i;
const CLAIM_RE = /\/claim\/(wl[0-9a-f]{8,})/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (v) => UUID_RE.test(String(v || ""));

/** The appointment a queued row is about: its column, else the id inside its link. */
export function appointmentIdOf(row) {
  if (row && isUuid(row.appointment_id)) return String(row.appointment_id);
  const m = MARKER_RE.exec(String(row?.message_body || ""));
  return m ? m[1] : null;
}

/** A waiting-list offer's claim token (lib/waitlistOffers.js `${baseUrl}/claim/${token}`, tokens start with "wl"). */
export function offerTokenOf(row) {
  const m = CLAIM_RE.exec(String(row?.message_body || ""));
  return m ? m[1] : null;
}

/**
 * Every way the messages print this appointment's day and START time: "<date>, <start>" (the messages print "<date>, <start–end>",
 * lib/messages.js timeRange) with the date in Hebrew (hebrewDate, also what the Cloud fallback texts use), Arabic and English
 * (lib/clientMessages.ts dateFor). Just the dates when there is no time. The end is left out on purpose: a longer treatment
 * she set afterwards is not a moved visit, and the client should still get her reminder.
 */
export function slotTexts(appt) {
  if (!appt || !appt.date) return [];
  const date = String(appt.date).slice(0, 10);
  const dates = [...new Set([hebrewDate(date), dateFor(date, "ar"), dateFor(date, "en")].filter(Boolean))];
  const sm = startMinute(appt);
  if (sm === null) return dates;
  const start = timeRange(sm, null);
  return dates.map((d) => `${d}, ${start}`);
}

/** Does this text still describe the appointment as it is now? */
export function bodyMatchesSlot(body, appt) {
  const text = String(body || "");
  return slotTexts(appt).some((s) => text.includes(s));
}

/** Why a queued reminder / confirmation no longer stands, or null when it still does. */
export function staleReason(row, appt) {
  if (!appt) return "appointment removed";
  if (appt.confirmation_status === "cancelled") return "appointment cancelled";
  if (!bodyMatchesSlot(row?.message_body, appt)) return "appointment moved";
  return null;
}

let appointmentColumnMissing = false;

async function dismissWhere(build, reason) {
  try {
    const { data, error } = await build().select("id");
    if (error) return { ids: [], error };
    return { ids: (data || []).map((r) => r.id) };
  } catch (e) {
    return { ids: [], error: e };
  }
}

/**
 * Take the waiting reminder / booking confirmation of one appointment off her queue, because the appointment was cancelled or moved.
 * @param {any} db service-role client
 * @param {{ tenantId: string, appointmentId: string, reason?: string,
 *           before?: { date?: string, start_minute?: number|null, hour?: number|null, duration?: number|null, client_phone?: string|null } | null,
 *           types?: string[] }} i
 *   `before`: the appointment as it was (date, time, phone), for the rows that carry no link and no appointment_id.
 * @returns {Promise<{ dismissed: number }>}
 */
export async function supersedeQueuedForAppointment(db, i) {
  const out = { dismissed: 0 };
  const tenantId = i?.tenantId;
  const id = String(i?.appointmentId || "");
  if (!db || !tenantId || !isUuid(id)) return out;
  const types = Array.isArray(i.types) && i.types.length ? i.types : APPOINTMENT_TYPES;
  const patch = { status: "dismissed", error_detail: `superseded: ${i.reason || "appointment changed"}` };
  const base = () => db.from("whatsapp_messages").update(patch).eq("tenant_id", tenantId).eq("status", "pending_manual").in("message_type", types);
  const seen = new Set();
  const add = (ids) => { for (const x of ids) if (!seen.has(x)) { seen.add(x); out.dismissed++; } };

  // 1. The column, once the pending SQL ran.
  if (!appointmentColumnMissing) {
    const r = await dismissWhere(() => base().eq("appointment_id", id));
    if (r.error && isMissingColumnError(r.error)) appointmentColumnMissing = true;
    add(r.ids);
  }
  // 2. The appointment's own link in the text.
  add((await dismissWhere(() => base().like("message_body", `%${appointmentMarker(id)}%`))).ids);

  // 3. No link, no column: same client, the old slot exactly as it was printed.
  const before = i.before;
  const phone = before?.client_phone ? String(before.client_phone) : "";
  const texts = before ? slotTexts(before).filter((t) => /\d{1,2}:\d{2}/.test(t)) : [];
  if (phone && texts.length) {
    try {
      const variants = phoneVariants(phone);
      const phones = variants.length ? variants : [phone];
      const { data, error } = await db.from("whatsapp_messages").select("id, message_body")
        .eq("tenant_id", tenantId).eq("status", "pending_manual").in("message_type", types).in("recipient_phone", phones);
      if (!error) {
        const ids = (data || [])
          .filter((r) => !seen.has(r.id) && !MARKER_RE.test(String(r.message_body || "")) && texts.some((t) => String(r.message_body || "").includes(t)))
          .map((r) => r.id);
        if (ids.length) add((await dismissWhere(() => db.from("whatsapp_messages").update(patch).eq("tenant_id", tenantId).eq("status", "pending_manual").in("id", ids))).ids);
      }
    } catch { /* best effort */ }
  }
  return out;
}

/**
 * Her queue as it should be shown: rows whose appointment was cancelled, removed or moved, and waiting-list offers whose slot was
 * taken / withdrawn / expired, are left out and marked dismissed (best effort). Anything that cannot be checked stays visible.
 * @param {any} db service-role client
 * @param {string} tenantId
 * @param {any[]} rows pending_manual rows of this tenant
 * @returns {Promise<{ rows: any[], removed: number }>}
 */
export async function pruneStaleQueue(db, tenantId, rows, now = new Date()) {
  const list = Array.isArray(rows) ? rows : [];
  if (!db || !tenantId || !list.length) return { rows: list, removed: 0 };
  const stale = new Map(); // row id -> reason

  // Reminders and booking confirmations: against the appointment as it is now.
  const apptRows = list.filter((r) => APPOINTMENT_TYPES.includes(String(r.message_type)) && appointmentIdOf(r));
  const ids = [...new Set(apptRows.map(appointmentIdOf))];
  if (ids.length) {
    try {
      const { data, error } = await db.from("appointments").select("*").eq("tenant_id", tenantId).in("id", ids);
      if (!error && Array.isArray(data)) {
        const byId = new Map(data.map((a) => [String(a.id), a]));
        for (const r of apptRows) {
          const why = staleReason(r, byId.get(appointmentIdOf(r)));
          if (why) stale.set(r.id, why);
        }
      }
    } catch { /* unreadable: show everything */ }
  }

  // Waiting-list offers: only while the offer itself is still open.
  const offerRows = list.filter((r) => String(r.message_type) === OFFER_TYPE && offerTokenOf(r));
  const tokens = [...new Set(offerRows.map(offerTokenOf))];
  if (tokens.length) {
    try {
      const { data, error } = await db.from("slot_offers").select("token, status, expires_at").eq("tenant_id", tenantId).in("token", tokens);
      if (!error && Array.isArray(data)) {
        const byToken = new Map(data.map((o) => [String(o.token), o]));
        for (const r of offerRows) {
          const o = byToken.get(offerTokenOf(r));
          if (!o) stale.set(r.id, "offer withdrawn");
          else if (o.status !== "sent") stale.set(r.id, o.status === "claimed" ? "slot taken" : "offer closed");
          else if (o.expires_at && new Date(o.expires_at).getTime() <= now.getTime()) stale.set(r.id, "offer expired");
        }
      }
    } catch { /* unreadable: show everything */ }
  }

  if (!stale.size) return { rows: list, removed: 0 };
  const byReason = new Map();
  for (const [id, why] of stale) (byReason.get(why) || byReason.set(why, []).get(why)).push(id);
  for (const [why, idsFor] of byReason) {
    try {
      await db.from("whatsapp_messages").update({ status: "dismissed", error_detail: `superseded: ${why}` })
        .eq("tenant_id", tenantId).eq("status", "pending_manual").in("id", idsFor).select("id");
    } catch { /* hidden from the list either way; the next read tries again */ }
  }
  return { rows: list.filter((r) => !stale.has(r.id)), removed: stale.size };
}

/** For tests: forget that the column was missing. */
export function _resetColumnProbe() { appointmentColumnMissing = false; }
