// lib/whatsapp.js
// Sends WhatsApp messages via GreenAPI (or Meta's official Cloud API, behind WA_CLOUD_ENABLED - see lib/waCloud/)

import { createClient } from "@supabase/supabase-js";
// readCredentials import removed: per-tenant instances are no longer used for sending.
import { toWhatsAppNumber, waLink, isReservedTestNumber } from "./phone.ts";
import { enforcePublicCap, isPublicType, enforceRecipientCap, isRecipientCappedType } from "./outboundCap.js";
import { isDemoTenantId } from "./demoTenants.ts";
import { withAdLabel, MARKETING_FOOTER } from "./marketingConsent.js";
import { langOfSettings } from "./i18n/core.ts";
import { isUtilityAutoSendEnabled } from "./platformSettings.js";
import { waCloudEnabled, waCloudMode } from "./waCloud/config.ts";
import { routeThroughCloud } from "./waCloud/send.ts";
import { readCredentials } from "./greenApi/credentials.ts";

// The instance's own login state, asked at most once a minute per instance (one cheap GET). true ONLY for a definite
// logged-out / blocked answer; a timeout, an error or any other state is false, so a slow GreenAPI never stops a send.
const SESSION_STATE_TTL_MS = 60_000;
const LOGGED_OUT_STATES = new Set(["notAuthorized", "blocked", "sleepMode", "yellowCard"]);
const sessionStateCache = new Map();
export async function sessionLoggedOut(cred, now = Date.now(), fetchImpl = fetch) {
  if (!cred?.idInstance || !cred?.apiToken || !cred?.apiUrl) return false;
  const hit = sessionStateCache.get(cred.idInstance);
  if (hit && now - hit.at < SESSION_STATE_TTL_MS) return hit.out;
  let out = false;
  try {
    const r = await fetchImpl(`${cred.apiUrl}/waInstance${cred.idInstance}/getStateInstance/${cred.apiToken}`, { method: "GET", signal: AbortSignal.timeout(4000) });
    if (r.ok) out = LOGGED_OUT_STATES.has(String((await r.json())?.stateInstance || ""));
  } catch { out = false; }
  sessionStateCache.set(cred.idInstance, { at: now, out });
  return out;
}
export function _resetSessionStateCache() { sessionStateCache.clear(); }

// ── UTILITY vs OUTREACH, per message type ───────────────────────────────────
// Open-launch decision: nothing sends itself automatically EXCEPT the few
// types a client is actively expecting as part of the appointment she
// already booked - and even those fall back to the manual queue the instant
// the central number fails, rather than disappearing into a "failed" log
// row nobody is looking at. Everything else (win-back, gap-fill offers,
// birthday/package/review nudges, lead bulk-sends) is outreach and is ALWAYS
// manual, with no flag that can turn it automatic - that distinction is the
// whole safety design, not a launch-day default to relax later.
//
// "owner_alert" is here too, but it is NOT a blanket client-outreach type:
// lib/ownerNotify.js only ever calls sendWhatsApp with this type when the
// TENANT has opted in (settings.automations.owner_alert_whatsapp === true,
// off by default - Settings → automations). One message to one fixed
// number she already expects to hear from is a different risk shape than
// fan-out to many different client numbers, which is why it's allowed to
// be utility-eligible at all; the opt-in gate lives one layer up, not here.
//
// "marketing_optout_ack" is the one-line "you were removed" answer to a client who just wrote "הסר". She is waiting for it, it
// goes to one person once (the webhook never repeats it to someone already removed, and rate-limits the sender), and it only
// ever confirms that messages will STOP. As outreach it sat in the manual queue and the client never heard back (2026-10-21
// audit, item ד; owner's decision 2026-10-23).
//
// "waitlist_offer" and "waitlist_taken" are here for the same reason as the others: the client ASKED to be told when a slot frees (she
// put herself on the waiting list), so the offer and the kind "it went" note are the answer to her own request, not outreach. They only
// exist behind the business's own switch (automations.waitlist_offers, off by default, lib/waitlistOffers.js), they still wait in the manual
// queue whenever the platform's automatic sending is off, and waitlist_offer counts against the per-recipient daily ceiling.
const UTILITY_TYPES = new Set(["reminder", "booking_confirm", "receipt", "skin_report", "owner_alert", "marketing_optout_ack", "cancel_notice", "waitlist_offer", "waitlist_taken"]);

// Messages to Kalmea's OPERATOR, never to a client: the public-send ceiling
// (cap_alert) and every monitoring message the crons and the nightly invariants
// job send (invariants). These are sent for real. They used to be limited to
// cap_alert, so everything sent as "invariants" fell into the manual-only rule
// below - queued as a tenant-less pending_manual row, shown nowhere, delivered to
// nobody - while its callers assumed the operator had been told. See
// test-ops-alert.js.
const PLATFORM_OPS_TYPES = new Set(["cap_alert", "invariants"]);

/** How long one GreenAPI send may take before it is given up (and marked "maybe sent"). */
export const SEND_TIMEOUT_MS = 15_000;

/** The marker error_detail starts with when a send may have gone out although we got no clear answer (lib/waStatusLabel.js reads it). */
export const MAYBE_SENT_MARK = "maybe_sent:";

/**
 * GreenAPI's apiToken travels in the URL path; any URL or token copied into an error must not reach the database (2026-12-27 audit
 * LO-06). The token itself, and anything shaped like a GreenAPI method URL, are cut out.
 */
export function redactGreenApi(text, apiToken) {
  let out = String(text ?? "");
  if (apiToken && String(apiToken).length >= 6) out = out.split(String(apiToken)).join("[token]");
  return out
    .replace(/(waInstance\d+\/[A-Za-z]+\/)[^\s"'\\/?#]+/g, "$1[token]")
    .replace(/https?:\/\/[^\s"'\\]*waInstance[^\s"'\\]*/g, (u) => u.replace(/\/[^\/]*$/, "/[token]"));
}

/** error_detail for a failed GreenAPI send: redacted, and opened with MAYBE_SENT_MARK when the message may have gone out anyway. */
export function sendErrorDetail(result, apiToken) {
  const { maybeSent, ...rest } = result || {};
  const json = redactGreenApi(JSON.stringify(rest), apiToken);
  return maybeSent ? `${MAYBE_SENT_MARK} ${json}` : json;
}

// "missed_call_reply" (lib/followUps.ts, behind automations.feature_flags.followups AND her automations.followups, both off by
// default): the short "ראיתי שהתקשרת, אפשר לקבוע כאן" answer to a client whose WhatsApp CALL to the business went unanswered. She
// contacted the business first, so, like a booking confirmation, it may go out by itself (owner's decision 2026-12-29), at most once
// per number per 12 hours (checked by the caller), never to someone who asked to stop. It is NOT a utility type for the central
// number: the call came to HER number, so the answer leaves from her own connected instance (ownInstanceCredentials), exactly like
// a bot reply cleared to go by itself, and falls back to her manual queue on anything that goes wrong.
const OWN_NUMBER_AUTO_TYPES = new Set(["missed_call_reply"]);
export const isOwnNumberAutoType = (type) => OWN_NUMBER_AUTO_TYPES.has(String(type || ""));

function isUtilityType(type) {
  return UTILITY_TYPES.has(String(type || ""));
}

// Global fallback credentials (used when a tenant hasn't connected her own).
const ENV_ID_INSTANCE = process.env.GREENAPI_ID_INSTANCE;
const ENV_API_TOKEN = process.env.GREENAPI_API_TOKEN;
const ENV_API_URL = process.env.GREENAPI_API_URL;
const DEFAULT_API_URL = "https://api.green-api.com";

// Supabase client for logging messages + reading per-tenant credentials.
const supabaseLog = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// Resolve the GreenAPI credentials to send WITH.
//
// ── ONE INSTANCE: THE CENTRAL KALMEA NUMBER ────────────────────────────────
// Per-tenant GreenAPI instances are DEAD, by decision, after a cosmetician's
// personal WhatsApp number was restricted for being connected to the API.
// Connecting a personal number to an automation API is a ban risk no tenant
// should carry, so the product no longer offers it: every automated message
// (reminders, confirmations, receipts - utility only) goes out from the
// platform's own number, attributed in the message body to her business.
// Marketing never goes through GreenAPI at all - it is sent by the
// cosmetician herself, from her own WhatsApp app, via wa.me compose links.
//
// A previous iteration held the opposite rule ("the env instance is never
// used on a tenant's behalf") to avoid messages arriving from an unfamiliar
// number. That trade lost: an unfamiliar sender is explainable in the message
// text; a banned personal number is not recoverable at all.
//
// Tenant credentials still stored in settings are deliberately ignored here.
// The whatsapp-webhook inbound path still matches on green_api_instance for
// legacy tenants; nothing new writes those columns.
async function resolveCredentials(_tenantId) {
  return {
    idInstance: ENV_ID_INSTANCE,
    apiToken: ENV_API_TOKEN,
    apiUrl: ENV_API_URL || DEFAULT_API_URL,
    source: "env",
    connected: !!(ENV_ID_INSTANCE && ENV_API_TOKEN),
  };
}

// The business's OWN instance, for a bot reply that goes out by itself (lib/botAuto.ts): the client wrote to her number, so the
// answer must come from her number, never from the central one. Fails closed: no readable credential = not connected = her queue.
async function ownInstanceCredentials(tenantId) {
  const c = tenantId ? await readCredentials(String(tenantId)).catch(() => null) : null;
  if (!c || !c.idInstance || !c.apiToken) return { connected: false, source: "own" };
  return { idInstance: c.idInstance, apiToken: c.apiToken, apiUrl: c.apiUrl || DEFAULT_API_URL, source: "own", connected: true };
}

// Saves a sent message to the whatsapp_messages table
// Returns the new row id (or null): a queued message she opens right away is then marked sent by that id.
// appointmentId: the appointment the message is about (reminders, booking confirmations), so a cancel or a move can take it off
// her queue (lib/queueSupersede.js). The column is live (supabase/migrations/whatsapp-messages-appointment-id.sql).
const isUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ""));
async function logMessage({ name, phone, body, type, status, greenApiId, errorDetail, tenantId, appointmentId }) {
  try {
    const row = {
      tenant_id: tenantId || null,
      recipient_name: name || null,
      recipient_phone: phone,
      message_body: body,
      message_type: type || "general",
      status: status,
      green_api_id: greenApiId || null,
      error_detail: errorDetail || null,
    };
    const withAppt = appointmentId && isUuid(appointmentId);
    const { data } = await supabaseLog.from("whatsapp_messages").insert(withAppt ? { ...row, appointment_id: String(appointmentId) } : row).select("id").maybeSingle();
    return data?.id || null;
  } catch (e) {
    // Logging failure should not break message sending
    console.error("Failed to log message:", e.message);
    return null;
  }
}

// Digits for a GreenAPI chat id, or null when the value cannot be a phone.
//
// This used to strip separators, swap a leading 0 for 972, and return whatever
// was left. "abc" became "abc@c.us", which GreenAPI rejects — so a booking made
// with a junk number saved fine, sent nothing, and told nobody. The client
// believed she had an appointment; the cosmetician had one she could not
// contact; neither of them learned anything was wrong.
//
// Returning null is what lets sendWhatsApp refuse deliberately, log the reason
// against the message row, and hand the caller a result it can act on, instead
// of firing a request that was never going to arrive.
//
// LENIENT on purpose — see the two-function split in lib/phone.ts. This runs
// against numbers ALREADY on file, in every shape a year of imports has
// produced ("0542845655" typed in the app, "972527778899" from an export) plus
// the occasional genuinely foreign number GreenAPI can deliver to. The strict
// Israeli-mobile rule belongs at the point of entry, not here: applying it to
// sends would silently stop messaging real clients whose numbers have worked
// all along.
function formatPhone(phone) {
  return toWhatsAppNumber(phone);
}

// isWhatsAppConnected() used to live here: "true only when THIS tenant has
// connected her OWN instance". Once resolveCredentials stopped ever answering
// "tenant", it could only return false - and three routes (send-receipt,
// send-reminder-manual, the lapsed send) were gated on it, so each refused
// every call with "WhatsApp is not connected". Removed in the truth pass:
// utility messages go from the platform number with no gate, marketing goes
// through wa.me from her own phone, and nothing asks the question any more.

// Main function: sends a WhatsApp text message and logs it
export async function sendWhatsApp(phone, message, options = {}) {
  // A promotional message (it carries the removal footer) opens with "פרסומת", whoever composed it (lib/marketingConsent.js). For a
  // business that chose Arabic the removal line and the label are added in Arabic too: only promotional messages pay for the lookup.
  let promoLang = options.lang;
  if (!promoLang && options.tenantId && String(message ?? "").includes(MARKETING_FOOTER) && !isDemoTenantId(options.tenantId)) {
    try {
      const { data } = await supabaseLog.from("settings").select("branding").eq("tenant_id", options.tenantId).limit(1).maybeSingle();
      promoLang = langOfSettings(data);
    } catch { promoLang = undefined; }
  }
  message = withAdLabel(message, promoLang);
  // First check, before even the phone format: a demo tenant (lib/demoTenants.ts)
  // must never send a real WhatsApp message. No logMessage() either - a fake
  // tenant gets no fabricated entry in a real message log.
  if (isDemoTenantId(options.tenantId)) {
    console.log(`[whatsapp] BLOCKED send for demo tenant ${options.tenantId} (type=${options.type || "?"})`);
    return { ok: false, demoBlocked: true, error: "זו תצוגה - במערכת שלך זה באמת יישלח" };
  }

  // An unusable number is refused here, before any credential lookup or network
  // call. It is still LOGGED, with the reason, because the whole point is that
  // this used to fail invisibly: a booking with a junk phone saved, sent
  // nothing, and appeared nowhere. Now it appears in her message log as a
  // failure she can see and fix.
  const digits = formatPhone(phone);
  if (!digits) {
    const refused = {
      ok: false,
      invalidPhone: true,
      error: "Phone number is not usable",
    };
    console.error(
      `[whatsapp] REFUSED to send for tenant ${options.tenantId || "(none)"}: ` +
      // Masked: the log is not a place for clients' numbers.
      `phone ${JSON.stringify(String(phone ?? "").replace(/\d(?=\d{2})/g, "*"))} is not a usable number.`
    );
    await logMessage({
      name: options.name,
      phone,
      body: message,
      type: options.type,
      status: "failed",
      errorDetail: "invalid phone number",
      tenantId: options.tenantId,
      appointmentId: options.appointmentId,
    });
    return refused;
  }
  const chatId = digits + "@c.us";

  // ── Manual vs automatic, decided per message TYPE, not globally ──────────
  // 'cap_alert' bypasses this entirely: it is Kalmea's own operator being
  // told a tenant hit her public-send ceiling, never a tenant-facing
  // message, and was never part of what "no automated outreach" meant.
  const isPlatformOpsAlert = PLATFORM_OPS_TYPES.has(String(options.type || ""));
  // A bot reply that lib/botAuto.ts cleared to go out by itself (her switch, the pilot list, a simple answer, nothing sensitive).
  // It is then treated like a utility message: still only while the platform's automatic sending is on, still under the daily
  // ceilings, still falling back to her manual queue on any failure.
  const botAutoReply = String(options.type || "") === "ai_agent_reply" && options.botAuto === true;
  // The missed-call reply (OWN_NUMBER_AUTO_TYPES above): the same path as a cleared bot reply, from her own number.
  const ownAuto = botAutoReply || isOwnNumberAutoType(options.type);
  // options.forceManual: the caller checked GreenAPI just now and its session is NOT logged in (app/api/send-reminders). GreenAPI
  // answers 200 even then, so an "automatic" send would be logged as sent and reach nobody; the manual queue is the honest place.
  const manualOnly =
    !isPlatformOpsAlert &&
    (options.forceManual === true || isReservedTestNumber(phone) || (!isUtilityType(options.type) && !ownAuto) || !(await isUtilityAutoSendEnabled(supabaseLog)));

  if (manualOnly) {
    const link = waLink(phone, message);
    const queued = {
      ok: false,
      queued: true,
      waLink: link,
      reason: options.forceManual === true ? "session_down" : isReservedTestNumber(phone) ? "test_number" : (isUtilityType(options.type) || ownAuto) ? "auto_disabled" : "manual_type",
    };
    queued.messageId = await logMessage({
      name: options.name,
      phone,
      body: message,
      type: options.type,
      status: "pending_manual",
      tenantId: options.tenantId,
      appointmentId: options.appointmentId,
    });
    return queued;
  }

  // From here down: a utility type, with the admin toggle on (or a platform
  // ops alert) - attempt the real send, and fall back to the SAME manual
  // queue on anything that goes wrong, rather than a dead-end "failed" row.
  // This is the whole safety net: automatic never means "or silently lost".
  const fallbackToQueue = async (reason, errorDetail) => {
    const link = waLink(phone, message);
    const messageId = await logMessage({
      name: options.name,
      phone,
      body: message,
      type: options.type,
      status: "pending_manual",
      errorDetail,
      tenantId: options.tenantId,
      appointmentId: options.appointmentId,
    });
    return { ok: false, queued: true, waLink: link, reason, fellBackFromAuto: true, messageId };
  };

  // The daily ceiling on what a stranger can make this number send. Only the
  // message types the public routes produce are counted (lib/outboundCap.js);
  // a reminder never passes through here (not a PUBLIC_TYPE). A tenant hitting
  // this falls back to her manual queue rather than vanishing - the ceiling
  // protects the number, not the client who's still owed a confirmation.
  // (A function so the Cloud route below applies the same two ceilings; the
  // GreenAPI path calls it at the same point it always checked them.)
  const publicCapsRefusal = async () => {
    if (isPublicType(options.type) && options.tenantId) {
      const verdict = await enforcePublicCap({
        db: supabaseLog,
        tenantId: options.tenantId,
        type: options.type,
        send: sendWhatsApp,
        operatorPhone: process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP,
      });
      if (!verdict.allowed) {
        return fallbackToQueue("capped", `daily public-send ceiling (${verdict.count}/${verdict.cap})`);
      }
    }

    // The recipient side of the same idea: a phone a STRANGER chose can only be sent a few of these in a
    // day, across every tenant (lib/outboundCap.js). Goes to her manual queue, not nowhere.
    if (isRecipientCappedType(options.type)) {
      const rv = await enforceRecipientCap({ db: supabaseLog, digits, type: options.type, tenantId: options.tenantId || null });
      if (!rv.allowed) {
        return fallbackToQueue("recipient_capped", `per-recipient daily ceiling (${rv.count}/${rv.cap})`);
      }
    }
    return null;
  };

  // ── Official WhatsApp Cloud API (Meta), behind WA_CLOUD_ENABLED - default OFF ──
  // Only for the types that have an approved template (lib/waCloud/templates.ts) and only when the caller passed the
  // template's parameters (options.cloudParams). Off, or no template, or no parameters: nothing below runs and the
  // GreenAPI path is exactly what it was. In WA_CLOUD_MODE=mock (the default) the Cloud verdict is only LOGGED
  // (wa_cloud_messages) and GreenAPI still sends. In live mode Meta sends it, and every refusal (quiet hours, the
  // per-business daily cap, Meta's error) lands in her manual queue - never silently re-sent through GreenAPI.
  if (!isPlatformOpsAlert && waCloudEnabled() && Array.isArray(options.cloudParams) && waCloudMode() === "live") {
    const capped = await publicCapsRefusal();
    if (capped) return capped;
    const cloud = await routeThroughCloud({ db: supabaseLog, tenantId: options.tenantId, type: options.type, digits, params: options.cloudParams });
    if (cloud.route === "cloud") {
      if (!cloud.ok) return fallbackToQueue(`cloud_${cloud.reason}`, cloud.detail);
      // "sent" here means what it means for GreenAPI: handed over and accepted, with an id. Delivery arrives on
      // /api/wa-cloud/webhook, which writes delivery_status on this row through the same provider-id column.
      await logMessage({
        name: options.name,
        phone,
        body: cloud.preview,
        type: options.type,
        status: "sent",
        greenApiId: cloud.messageId,
        tenantId: options.tenantId,
        appointmentId: options.appointmentId,
      });
      return { ok: true, provider: "wa_cloud", data: { idMessage: cloud.messageId } };
    }
  } else if (!isPlatformOpsAlert && waCloudEnabled() && Array.isArray(options.cloudParams)) {
    // Mock: a shadow verdict for the cost log, then the unchanged GreenAPI path. Never blocks the real send.
    try {
      await routeThroughCloud({ db: supabaseLog, tenantId: options.tenantId, type: options.type, digits, params: options.cloudParams });
    } catch (e) {
      console.error("[whatsapp] Cloud shadow run failed (GreenAPI send continues):", e?.message || String(e));
    }
  }

  // Her own instance, or nothing. Never another business's number. A bot reply sending by itself uses the number the client
  // wrote to (ownInstanceCredentials); everything else the central number, as before.
  const cred = ownAuto ? await ownInstanceCredentials(options.tenantId) : await resolveCredentials(options.tenantId);
  if (!cred.connected && ownAuto) return fallbackToQueue("not_connected", "her own WhatsApp number is not connected");
  if (!cred.connected && isPlatformOpsAlert) {
    // An alert to Kalmea's own operator has no queue to wait in: a tenant-less pending_manual row is shown to nobody (2026-12-27
    // audit LO-05). Logged as failed, with the reason; raiseOpsAlert records the outcome next to the alert itself.
    console.error(`[whatsapp] central number not connected; operator alert (${options.type}) not sent.`);
    await logMessage({ name: options.name, phone, body: message, type: options.type, status: "failed", errorDetail: "central WhatsApp number not connected", tenantId: options.tenantId });
    return { ok: false, notConnected: true, error: "central WhatsApp number not connected" };
  }
  if (!cred.connected) {
    console.error(`[whatsapp] central number not connected for tenant ${options.tenantId || "(none)"}; queueing for manual send instead.`);
    return fallbackToQueue("not_connected", "central WhatsApp number not connected");
  }

  const capped = await publicCapsRefusal();
  if (capped) return capped;

  // GreenAPI answers 200 to /sendMessage even when the WhatsApp session is logged out, and the message then never leaves
  // (2026-12-28 dashboard audit): it used to be logged "sent". A definite "not logged in" from the instance's own state sends
  // it to her queue instead, where she sees it and can send it herself. An unclear answer never blocks a send.
  if (!isPlatformOpsAlert && await sessionLoggedOut(cred)) {
    return fallbackToQueue("session_logged_out", "greenapi session not authorized");
  }

  const url = `${cred.apiUrl}/waInstance${cred.idInstance}/sendMessage/${cred.apiToken}`;

  // Bounded (2026-12-27 audit HI-14): a GreenAPI call that never answered held the reminder's claim for the whole cron run, and
  // the run's budget with it. 15 seconds is far above a normal answer.
  let result;
  let answered = false;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chatId, message }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    answered = true;

    const rawText = await response.text();

    if (!response.ok) {
      result = { ok: false, httpStatus: response.status, greenApiResponse: rawText };
    } else {
      try {
        const data = JSON.parse(rawText);
        result = { ok: true, data };
      } catch {
        // 200 with a body we could not read: GreenAPI most likely took it.
        result = { ok: false, parseError: true, rawText, maybeSent: true };
      }
    }
  } catch (err) {
    const timedOut = err?.name === "TimeoutError" || err?.name === "AbortError";
    // No answer, or the answer was lost on the way back (audit MD-10): the request may well have reached GreenAPI and the message
    // her client. Marked, so her queue warns "ייתכן שכבר נשלחה" instead of inviting a second copy.
    result = { ok: false, error: timedOut ? `no answer within ${SEND_TIMEOUT_MS / 1000}s` : err?.message, maybeSent: true, ...(answered ? { lostResponse: true } : {}) };
  }

  // Whatever the caller does with a failure (lib/opsAlert.js stores it in ops_events), it carries no token (audit LO-06).
  if (!result.ok) for (const k of ["error", "greenApiResponse", "rawText"]) if (typeof result[k] === "string") result[k] = redactGreenApi(result[k], cred.apiToken);

  if (!result.ok && !isPlatformOpsAlert) {
    // The live send failed - fall back rather than log a dead "failed" row.
    // Platform ops alerts (cap_alert) are the one exception: there is no
    // "manual queue" for Kalmea's own operator to tap through, so those keep
    // the old log-and-report behaviour.
    return fallbackToQueue("send_failed", sendErrorDetail(result, cred.apiToken));
  }

  // Log the message to Supabase (does not block sending)
  await logMessage({
    name: options.name,
    phone: phone,
    body: message,
    type: options.type,
    status: result.ok ? "sent" : "failed",
    greenApiId: result.ok ? result.data?.idMessage : null,
    errorDetail: result.ok ? null : sendErrorDetail(result, cred.apiToken),
    tenantId: options.tenantId,
    appointmentId: options.appointmentId,
  });

  return result;
}