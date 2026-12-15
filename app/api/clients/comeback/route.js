// app/api/clients/comeback/route.js
// The comeback message: after a business break (quiet mode), send a warm
// "we're back" WhatsApp to the clients who lapsed during it - the ones whose
// last visit was before the break started.
//
// Fired only by an explicit YES on the comeback owner-question; there is no
// automatic path into this route. Mirrors app/api/slots/offer: tenant from the
// AUTHENTICATED session, candidate selection entirely server-side, dryRun
// returns who-and-what without sending.

import { readAllRows } from "../../../../lib/pagedRead.js";
import { withSource } from "../../../../lib/bookingSource";
import { createClient } from "@supabase/supabase-js";
import { createClient as createServerClient } from "../../../../lib/supabase/server";
import { requireActiveTenant } from "../../../../lib/planGuard";
import { sendWhatsApp } from "../../../../lib/whatsapp";
import { clinicName } from "../../../../lib/clinicName";
import { APP_URL } from "../../../../lib/appUrl";
import { checkTenantLimit } from "../../../../lib/rateLimit";
import { canMarket, MARKETING_FOOTER } from "../../../../lib/marketingConsent.js";
import { langOfSettings } from "../../../../lib/i18n/core";
import { promo } from "../../../../lib/promoText";

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// Caps: a comeback is one message per client, once per break, to people seen
// RECENTLY-ish before it - not the whole historical book.
const MAX_RECIPIENTS = 30;
const SEEN_WITHIN_DAYS_BEFORE_QUIET = 240;

export async function POST(request) {
  try {
    const supabase = await createServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return Response.json({ success: false, error: "לא מחוברת" }, { status: 401 });
    const { data: tenantId } = await supabase.rpc("get_user_tenant_id");
    if (!tenantId) return Response.json({ success: false, error: "לא זוהה עסק" }, { status: 400 });

    const guard = await requireActiveTenant(supabase);
    if (!guard.ok) return guard.response;

    const tenantLimited = checkTenantLimit(tenantId, "comeback");
    if (tenantLimited) return tenantLimited;

    const body = await request.json().catch(() => ({}));
    // The last appointment date BEFORE the break, from the owner question's
    // payload. Clients seen after it were not lost to the break.
    const quietStart = typeof body.quietStart === "string" ? body.quietStart : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(quietStart)) {
      return Response.json({ success: false, error: "חסר תאריך תחילת ההפסקה" }, { status: 400 });
    }

    const { data: settingsRows } = await admin
      .from("settings")
      .select("business_name, therapist_name, branding, automations, green_api_instance, green_api_token_encrypted")
      .eq("tenant_id", tenantId)
      .maybeSingle();
    const autos = settingsRows?.automations;
    if (autos && typeof autos === "object" && autos.paused === true) {
      return Response.json({ success: true, skipped: true, reason: "automations_paused", sent: 0 });
    }
    const clinic = clinicName(settingsRows);

    // Paged (lib/pagedRead.js): a plain select stops at 1,000 rows, so "last visit" came from a fragment of the history (2026-10-20 audit).
    const [cl, ap] = await Promise.all([
      readAllRows(admin, "clients", { columns: "*", filter: (q) => q.eq("tenant_id", tenantId) }),
      readAllRows(admin, "appointments", { columns: "client_id, date, confirmation_status", filter: (q) => q.eq("tenant_id", tenantId) }),
    ]);
    if (cl.error || ap.error || !cl.complete || !ap.complete) {
      return Response.json({ success: false, error: "לא הצלחנו לקרוא את כל ההיסטוריה, נסי שוב בעוד רגע" }, { status: 503 });
    }
    const clients = cl.data;
    const appts = (ap.data || []).filter((a) => a.confirmation_status !== "cancelled");

    // Last visit per client, from appointments up to today.
    const today = new Date().toISOString().slice(0, 10);
    const lastVisit = new Map();
    for (const a of appts || []) {
      if (!a.client_id || !a.date || a.date > today) continue;
      const k = String(a.client_id);
      if (!lastVisit.has(k) || a.date > lastVisit.get(k)) lastVisit.set(k, a.date);
    }

    const floorMs = new Date(`${quietStart}T00:00:00`).getTime() - SEEN_WITHIN_DAYS_BEFORE_QUIET * 86400000;
    const seenPhone = new Set();
    const candidates = [];
    for (const c of clients || []) {
      if (candidates.length >= MAX_RECIPIENTS) break;
      if (c.status === "archived") continue;
      if (!canMarket(c)) continue;                         // promotional: consent required, opt-out respected
      const ph = (c.phone || "").trim();
      if (!ph || seenPhone.has(ph)) continue;
      const lv = lastVisit.get(String(c.id));
      if (!lv) continue;                                   // never visited: not "lost to the break"
      if (lv > quietStart) continue;                        // already back, or seen during/after
      if (new Date(`${lv}T00:00:00`).getTime() < floorMs) continue; // gone long before the break
      seenPhone.add(ph);
      candidates.push({ id: String(c.id), name: c.name || null, phone: ph });
    }

    const bookingUrl = withSource(`${APP_URL}/book?t=${tenantId}`, 'whatsapp');
    // The business's language (Arabic pilot); Hebrew is the message as it always was.
    const lang = langOfSettings(settingsRows);
    const other = lang === "ar" || lang === "en";
    const messageFor = (name) => other
      ? `${promo.hello(lang, name || "")}\n${promo.comeback(lang, clinic)}\n${promo.comebackBook(lang)}\n${bookingUrl}\n\n${MARKETING_FOOTER}`
      : `שלום${name ? ` ${name}` : ""}! ✦\n` +
      `כאן ${clinic} — חזרנו לפעילות והתגעגענו 💫\n` +
      `אפשר לקבוע תור כאן:\n${bookingUrl}\n\n${MARKETING_FOOTER}`;

    // PREPARE mode: hand back the recipients and the message for her to send
    // herself over wa.me - the default yes-path; see slots/offer for why.
    if (body.mode === "prepare") {
      return Response.json({
        success: true,
        mode: "prepare",
        messageTemplate: other ? `${promo.comeback(lang, clinic)}\n${promo.comebackBook(lang)}` :
          `כאן ${clinic} — חזרנו לפעילות והתגעגענו 💫
` +
          `אפשר לקבוע תור כאן:`,
        footer: MARKETING_FOOTER, // the composer puts it at the very end, after the link
        candidates: candidates.map((c) => ({ name: c.name, phone: c.phone, claimUrl: bookingUrl })),
      });
    }

    if (body.dryRun === true) {
      return Response.json({
        success: true,
        dryRun: true,
        candidates: candidates.map((c) => ({
          name: c.name || "(ללא שם)",
          phone: c.phone.slice(0, 3) + "****" + c.phone.slice(-3),
          lastVisit: lastVisit.get(c.id) || null,
        })),
        message: messageFor(candidates[0]?.name || ""),
      });
    }

    if (candidates.length === 0) {
      return Response.json({ success: true, sent: 0, reason: "no_candidates" });
    }

    let sent = 0, failedCount = 0;
    for (const cand of candidates) {
      const res = await sendWhatsApp(cand.phone, messageFor(cand.name), {
        name: cand.name, type: "comeback", tenantId, lang,
      });
      if (res.ok) sent++; else failedCount++;
    }

    return Response.json({ success: true, sent, failed: failedCount, candidates: candidates.length });
  } catch (err) {
    return (console.error("[clients/comeback] failed:", err?.message), Response.json({ success: false, error: "משהו נתקע אצלנו, אפשר לנסות שוב בעוד רגע" }, { status: 500 }));
  }
}
