// lib/ownerNotify.js
//
// Replaces WhatsApp-to-herself for the three owner-facing pings that used to
// go through sendWhatsApp (type: "owner_alert" for a new booking and a
// cancellation, "skin_lead_alert" for a hot skin-scan lead): she is not a
// client, and texting a human from an automated number for something she'll
// see the moment she opens the app is exactly the kind of message that made
// the shared number a ban risk in the first place, for zero benefit over an
// in-app notification she's already looking at.
//
// Two channels, both best-effort:
//   1. owner_notifications row - always written. This is the source of
//      truth; the dashboard reads it whether or not push is set up.
//   2. Web push - to every browser she's granted permission in
//      (push_subscriptions). Best-effort: a dead/expired subscription is
//      removed, never thrown over.
//
// `reportReminderFailures` (lib/reminders/failureReport.js) is NOT folded in
// here. It was retired outright, not converted - a failed utility send now
// falls back into the same manual WhatsApp queue she already opens the app
// to work through, so there is nothing left for a separate failure report to
// say that the queue itself doesn't already say.

import { createClient } from "@supabase/supabase-js";
import webpush from "web-push";
import { isDemoTenantId } from "./demoTenants.ts";
import { sendWhatsApp } from "./whatsapp.js";
import { insertOwnerNotification } from "./ownerNotifyInsert.js";
import { ownerTrFor, ownerTrvFor } from "./i18n/ownerServerTr.ts";
import { langOfSettings, normalizeLang } from "./i18n/core.ts";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const VAPID_PUBLIC = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY;
let vapidConfigured = false;
if (VAPID_PUBLIC && VAPID_PRIVATE) {
  // A malformed key made this throw at IMPORT, taking down every route that imports this file (bookings included) and the
  // build's test run with it (2026-10-23, a bad key in Vercel's Preview environment). A bad key now means no push, said in the log.
  try {
    webpush.setVapidDetails("mailto:support@kalmea.app", VAPID_PUBLIC, VAPID_PRIVATE);
    vapidConfigured = true;
  } catch (e) {
    console.error("[ownerNotify] VAPID keys rejected, push is off:", e?.message || String(e));
  }
}

/**
 * @param {object} p
 * @param {string} p.tenantId
 * @param {"new_booking"|"cancellation"|"skin_hot_lead"|"evening_summary"|"weekly_report"|"reminders_ready"|"waitlist"|"content_today"|"content_published"|"low_stock"|"visit_feedback"|"monthly_report"|"reschedule"|"membership"|"bot_billing"|"followup_unanswered"|"followup_callback"} p.kind
 *   Free text in the database (owner_notifications.kind has no CHECK); this list is every kind a caller sends today.
 * @param {string} p.title   short, shown as the push/notification title
 * @param {string} p.body    one or two lines, shown under the title
 * @param {string} [p.appointmentId]  so tapping the notification can open
 *   that appointment directly - the point of new_booking/cancellation.
 *   Omitted for kinds with no single appointment (skin_hot_lead,
 *   evening_summary, weekly_report).
 * @param {object|null} [p.settingsRow]  the tenant's settings row, if the
 *   caller already has one loaded (every caller does). Read for exactly two
 *   things: business_phone and automations.owner_alert_whatsapp. In-app +
 *   push happen regardless of this - WhatsApp is the OPT-IN extra channel
 *   (Settings → automations, off by default), never the only one, because
 *   some cosmeticians won't have the app open and would otherwise miss it
 *   entirely.
 * @param {string} [p.url]  a same-site path the push opens when tapped (public/sw.js checks it starts with "/"). The weekly
 *   digest opens /dashboard/digest. Omitted: the dashboard, as before.
 * @param {boolean} [p.whatsapp=true]  false = in-app and push only, never the opt-in WhatsApp copy (the weekly digest).
 * @param {"he"|"ar"|"en"} [p.lang]  her app's language (settings.branding.language). Omitted: read from settingsRow.branding, else
 *   from her settings row. The title, and every body line that is one of the product's Hebrew strings word for word, go out in it.
 * @param {(t: (he: string, args?: unknown[]) => string) => {title: string, body: string}} [p.build]  builds title and body with an
 *   owner tr() in her language (lib/i18n/ownerServerTr.ts), for texts with names, dates or numbers in them. Wins over title/body.
 * @param {boolean} [p.onceForAppointment=false]  true = when the database refuses the row as a duplicate (a unique index on
 *   appointment_id + kind, e.g. visit_feedback), nothing else is sent: no push, no WhatsApp. Without such an index it changes nothing.
 */
export async function notifyOwner({ tenantId, kind, title, body, appointmentId, settingsRow, url, whatsapp = true, onceForAppointment = false, lang, build }) {
  if (!tenantId) return;
  // Same rule as sendWhatsApp: a demo tenant gets no fabricated row and no
  // real push attempt. Missed before today - a demo booking was writing a
  // real owner_notifications row (once the migration runs) for a tenant
  // nobody owns.
  if (isDemoTenantId(tenantId)) return;

  // Her language (i18n audit 2026-12-15: every owner push went out in Hebrew).
  const ownLang = await ownerLangForNotify(tenantId, settingsRow, lang);
  if (typeof build === "function") {
    try { ({ title, body } = build(ownerTrFor(ownLang))); } catch (e) { console.error("[ownerNotify] build failed:", e?.message || String(e)); }
  }
  if (ownLang !== "he") {
    const trv = ownerTrvFor(ownLang);
    title = trv(title);
    body = String(body ?? "").split("\n").map((l) => trv(l)).join("\n");
  }

  // Already told about this visit (the unique index refused a second row AND her own row is there): say nothing twice.
  // A refusal without her own row never silences the alert (lib/ownerNotifyInsert.js).
  const { row, duplicate, error } = await insertOwnerNotification(supabase, { tenantId, kind, title, body, appointmentId }, { onceForAppointment });
  if (duplicate) return;
  if (error) {
    // The table may not exist yet if the migration hasn't been run - fail
    // silently rather than throw, same "best-effort" rule bookingNotify.js
    // and cancelNotify.js already followed for the WhatsApp sends this
    // replaces. Logged, not thrown: nothing here may ever block the booking
    // or cancellation it's reporting on.
    console.error("[ownerNotify] insert failed:", error.message);
  }

  await sendPushToTenant(tenantId, { title, body, notificationId: row?.id, ...(typeof url === "string" && url.startsWith("/") && !url.startsWith("//") ? { url } : {}) });
  if (whatsapp === false) return;

  // The opt-in WhatsApp copy. Goes through the same sendWhatsApp() chokepoint
  // as everything else - "owner_alert" is utility-eligible there specifically
  // because this is gated here, per-tenant, off by default - so it still
  // queues (rather than silently vanishing) if the central number isn't
  // connected, and the admin's global toggle still decides whether "connected"
  // is true right now.
  const automations = settingsRow?.automations && typeof settingsRow.automations === "object" ? settingsRow.automations : {};
  const wantsWhatsApp = automations.owner_alert_whatsapp === true;
  // Her own number for alerts (Settings > business) wins; without it the business number is used, as before.
  // 2026-12-26 audit: the typed number is free text, so the alert could be pointed at anyone. The number she verified by SMS wins when
  // there is one, and the alert never carries a link: a client name like "click bit.ly/x" goes out as plain words.
  let ownerPhone = String(automations.owner_phone || settingsRow?.business_phone || "").trim();
  if (wantsWhatsApp) {
    try {
      const { data } = await supabase.from("owner_phones").select("phone_e164").eq("tenant_id", tenantId).limit(1);
      if (data?.[0]?.phone_e164) ownerPhone = String(data[0].phone_e164);
    } catch { /* no verification table: the typed number, as before */ }
  }
  if (wantsWhatsApp && ownerPhone) {
    try {
      await sendWhatsApp(ownerPhone, stripLinks(`${title}\n${body}`), { name: "בעלת העסק", type: "owner_alert", tenantId });
    } catch (err) {
      console.error("[ownerNotify] owner WhatsApp copy failed:", err?.message || String(err));
    }
  }
}

/** The language for her notification: given, or from the settings row the caller has, or read once. Any failure is Hebrew. */
async function ownerLangForNotify(tenantId, settingsRow, lang) {
  if (lang) return normalizeLang(lang);
  if (settingsRow && typeof settingsRow === "object" && "branding" in settingsRow) return langOfSettings(settingsRow);
  try {
    const { data } = await supabase.from("settings").select("branding").eq("tenant_id", tenantId).maybeSingle();
    return langOfSettings(data);
  } catch {
    return "he";
  }
}

async function sendPushToTenant(tenantId, payload) {
  if (!vapidConfigured) return; // VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY not set yet
  const { data: subs, error } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("tenant_id", tenantId);
  if (error || !subs || subs.length === 0) return;

  const json = JSON.stringify(payload);
  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          json
        );
      } catch (err) {
        // 404/410 = the browser revoked or the subscription expired. Any
        // other code is logged but the row is left alone - a transient
        // failure (e.g. a push service hiccup) is not evidence the
        // subscription is dead.
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          await supabase.from("push_subscriptions").delete().eq("id", sub.id);
        } else {
          console.error("[ownerNotify] push failed:", err?.statusCode, err?.message || String(err));
        }
      }
    })
  );
}

/** Links out of an owner alert: anything that looks like a URL or a bare domain loses its dots, so WhatsApp shows no tappable link. */
export function stripLinks(text) {
  return String(text || "")
    .replace(/\bhttps?:\/\/\S+/gi, "[קישור הוסר]")
    .replace(/\b(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|ly|io|co|il|me|app|info|xyz|link|site|online|club|top|biz|ru|cn|tk)(?:\/\S*)?/gi, "[קישור הוסר]");
}
