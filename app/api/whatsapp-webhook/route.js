// app/api/whatsapp-webhook/route.js
// Receives incoming WhatsApp messages from GreenAPI, generates a smart Hebrew
// reply with the AI (scoped to the correct tenant), and sends it back.
//
// MULTI-TENANT: each cosmetician connects her own GreenAPI instance.
// We resolve the tenant from instanceData.idInstance (settings.green_api_instance);
// until she connects her own, we fall back to the default tenant.
//
// AUTHENTICATED. Every delivery must carry the token of the instance its body
// names: HMAC(GREENAPI_WEBHOOK_SECRET, idInstance), or for the central
// instance only the raw secret (lib/webhookAuth.js). Checked right after the
// JSON is parsed and before anything else, so a forged delivery costs one
// parse and reveals nothing. Before this gate the
// route trusted the instance id, the sender and the text from the JSON body,
// which made the platform's WhatsApp number an open relay: post a payload
// naming a tenant's instance id, and a Claude-written reply went from our
// number to any phone you named, billed to her.

import { createClient } from "@supabase/supabase-js";
import Anthropic from "@anthropic-ai/sdk";
import { trackedCreate } from "@/lib/ai/usage";
import { MODELS, EFFORT } from "@/lib/ai/models";
import { buildBotMessages, loadRecentTurns, recordInbound } from "../../../lib/waConversation";
import { sendWhatsApp } from "../../../lib/whatsapp";
import { dayHoursFrom } from "@/lib/businessHours";
import { buildSystemPrompt } from "@/lib/botPrompt";
import { botSlotsBlock } from "@/lib/botSlotsServer";
import { botAutoEnabled, botAutoOn, parseVerdict, decideBotAutoSend } from "@/lib/botAuto";
import { ACTIVE_OR_NULL } from "@/lib/serviceActive";
import { hit } from "@/lib/rateLimit";
import { isAuthorizedWebhook, webhookUnauthorized } from "../../../lib/webhookAuth";
import { chatKind } from "../../../lib/greenApi/chatKind.js";
import { optOutFields, isOptOutReply, optOutAckText } from "../../../lib/marketingConsent";
import { phoneVariants } from "../../../lib/clientData";
import { langOfSettings } from "@/lib/i18n/core";
import { mapGreenApiDeliveryStatus, deliveryStatusesBelow } from "../../../lib/greenApi/deliveryStatus.ts";
import { seenWebhook, routeCentralReply, forwardCentralReply, keepUnroutedReply, CENTRAL_LOOKBACK_MS } from "../../../lib/waInbound.js";
import { notifyOwner } from "../../../lib/ownerNotify.js";
import { raiseOpsAlert } from "../../../lib/opsAlert.js";
import { readBotAddonRow } from "@/lib/botAccess";
import { botAddonExpired, israelDate } from "@/lib/botAddon";
import { followUpsOn } from "../../../lib/followUpsFlag.js";
import { handleIncomingCall, noteInboundMessage, noteOwnerReply } from "@/lib/followUps";
import { supabaseFollowUpRepo } from "@/lib/followUpsRepo";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

import { APP_URL } from "@/lib/appUrl";

// Extract the text body from a GreenAPI message payload
function extractText(messageData) {
  if (!messageData) return "";
  const t = messageData.typeMessage;
  if (t === "textMessage") return messageData.textMessageData?.textMessage || "";
  if (t === "extendedTextMessage" || t === "quotedMessage")
    return messageData.extendedTextMessageData?.text || "";
  return "";
}

// Records what GreenAPI's outgoingMessageStatus webhook actually says about
// a message already logged "sent" - the piece that used to be discarded by
// the typeWebhook filter below, which is exactly why "sent" never meant
// "arrived" (see supabase/migrations/whatsapp-delivery-status.sql).
// Looked up by green_api_id (GreenAPI's idMessage).
//
// 2026-12-27 audit MD-09:
//   * RANK-MONOTONIC. Callbacks arrive out of order; a late "delivered" used to overwrite "read". The update only touches a row
//     whose status is still lower (undelivered < sent < delivered < read), in the same statement, so two callbacks racing each
//     other cannot move it down either.
//   * SCOPED. A business's OWN connected instance updates only that business's rows. The central instance updates the rows sent
//     from it (every business's automatic messages; whatsapp_messages has no instance column, and GreenAPI's ids are unique per
//     instance). An instance that is neither updates nothing.
async function recordDeliveryStatus(body) {
  const idMessage = body.idMessage;
  if (!idMessage) return;
  const mapped = mapGreenApiDeliveryStatus(body.status);
  if (!mapped) {
    console.log(`[whatsapp-webhook] outgoingMessageStatus ${idMessage}: status "${body.status}" not recorded`);
    return;
  }
  const idInstance = String(body.instanceData?.idInstance || "").trim();
  const centralId = String(process.env.GREENAPI_ID_INSTANCE || "").trim();
  let tenantScope = null;
  if (!centralId || idInstance !== centralId) {
    tenantScope = await tenantOfInstance(idInstance);
    if (!tenantScope) {
      console.warn(`[whatsapp-webhook] outgoingMessageStatus from an instance that is neither central nor a connected business; not recorded`);
      return;
    }
  }
  const patch = { delivery_status: mapped };
  if (mapped === "delivered") patch.delivered_at = new Date().toISOString();
  if (mapped === "read") patch.read_at = new Date().toISOString();
  if (mapped === "undelivered") patch.undelivered_at = new Date().toISOString();

  const below = deliveryStatusesBelow(mapped);
  let q = supabase
    .from("whatsapp_messages")
    .update(patch)
    .eq("green_api_id", idMessage)
    .or(below.length ? `delivery_status.is.null,delivery_status.in.(${below.join(",")})` : "delivery_status.is.null");
  if (tenantScope) q = q.eq("tenant_id", tenantScope);
  const { data, error } = await q.select("id");
  if (error) {
    console.error(`[whatsapp-webhook] delivery status update failed for ${idMessage}:`, error.message);
    return;
  }
  if (!data || data.length === 0) {
    console.log(`[whatsapp-webhook] outgoingMessageStatus ${idMessage} (status=${mapped}): no row moved (unknown id, or already at this status or higher)`);
  }
}

// Convert a GreenAPI chatId back to an Israeli phone number
function senderToPhone(chatId) {
  const digits = (chatId || "").replace(/@c\.us$/, "").replace(/\D/g, "");
  if (digits.startsWith("972")) return "0" + digits.slice(3);
  return digits;
}

// Decide whether the bot should reply right now, based on the tenant's
// settings: bot_active (master switch) and bot_mode ("always" or "after_hours").
async function shouldBotReply(tenantId) {
  let s = {};
  try {
    const { data, error } = await supabase
      .from("settings")
      .select("bot_active, bot_mode, working_hours_start, working_hours_end, working_days, business_hours")
      .eq("tenant_id", tenantId)
      .limit(1);
    if (error) console.log("BOT_SETTINGS_ERROR", error.message);
    if (data && data.length > 0) s = data[0];
  } catch (e) {
    console.log("BOT_SETTINGS_EXCEPTION", e.message);
  }

  // Master switch: ON only when she turned it on (2026-10-21). Its replies cannot go out automatically (ai_agent_reply is not a
  // utility type, so it waits in her manual queue), yet every client "תודה" cost a Claude call and dropped a draft there. A new
  // business starts with it off (lib/tenantTemplate.ts); one whose row says true keeps it.
  if (s.bot_active !== true && s.bot_active !== "true") return false;

  // Always-on mode (default) -> reply
  if (!s.bot_mode || s.bot_mode === "always") return true;

  // after_hours mode -> reply only OUTSIDE working hours/days (Israel time),
  // now respecting each day's own open/close (per-day business_hours).
  if (s.bot_mode === "after_hours") {
    const now = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Jerusalem" }));
    const day = now.getDay(); // 0=Sunday ... 6=Saturday
    const hour = now.getHours();

    const dh = dayHoursFrom(s, day); // {open,close} for today, or null if closed
    const isWorkingNow = !!dh && hour >= dh.open && hour < dh.close;

    // During a working day AND working hour -> she answers; bot stays quiet.
    if (isWorkingNow) return false;
    return true;
  }

  return true;
}
// Generate the AI reply directly (no network hop) - faster and more reliable
async function generateReply({ message, clientName, tenantId, history = [] }) {
  const [settingsRes, servicesRes] = await Promise.all([
    supabase.from("settings").select("*").eq("tenant_id", tenantId).limit(1),
    supabase.from("service_prices").select("*").eq("tenant_id", tenantId).or(ACTIVE_OR_NULL),
  ]);

  const settings =
    settingsRes.data && settingsRes.data.length > 0 ? settingsRes.data[0] : {};
  const services = servicesRes.data || [];

  // Real free times for the treatment she asked about (lib/botSlots.ts). "" unless BOT_BOOKING_ENABLED and this business is
  // listed in BOT_BOOKING_TENANTS: the prompt is then exactly as before. Her message first, then her earlier ones, newest first.
  const texts = [message, ...history.filter((t) => t.role === "user").map((t) => t.text).reverse()];
  const slotsBlock = await botSlotsBlock({ db: supabase, env: process.env, tenantId, settings, services, texts, appUrl: APP_URL });
  // Stage 2 (lib/botAuto.ts): when the bot may send by itself for this business, it marks its own answer simple or "for her".
  const autoVerdict = botAutoEnabled(process.env, tenantId) && botAutoOn(settings);
  const systemPrompt = buildSystemPrompt({ settings, services, tenantId, appUrl: APP_URL, slotsBlock, autoVerdict });

  // tenantId here is VERIFIED: the caller resolved it server-side from the
  // GreenAPI instance id on the inbound webhook, not from anything the sender
  // could set.
  const aiResponse = await trackedCreate(anthropic, {
    // Haiku 5.5 thinks before it writes, and the thinking counts against max_tokens: the room is for that, not for a
    // longer reply (the prompt holds it to three sentences). A refusal comes back with no text, so she answers by hand.
    model: MODELS.cheap,
    max_tokens: 2000,
    output_config: { effort: EFFORT.cheap },
    system: systemPrompt,
    // The last turns with this client (lib/waConversation.js), then the message being answered.
    messages: buildBotMessages(history, `${clientName ? `(שם הלקוחה: ${clientName})\n` : ""}הודעת הלקוחה: ${message}`),
  }, { tenantId, callSite: "whatsapp-webhook" });

  // Haiku 5.5 can decline (stop_reason "refusal") and has no server-side fallback. Send nothing rather than half an answer:
  // the client's message stays for her to answer by hand. Cut off mid-reply ("max_tokens") is treated the same way.
  if (aiResponse.stop_reason === "refusal" || aiResponse.stop_reason === "max_tokens") {
    console.warn(`[whatsapp-webhook] no bot reply for tenant ${tenantId}: stop_reason=${aiResponse.stop_reason}`);
    return { reply: "", auto: false };
  }

  const text = aiResponse.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .filter(Boolean)
    .join("\n")
    .trim();
  if (!autoVerdict) return { reply: text, auto: false };
  // The verdict line never reaches the client or her queue. Whether this one goes out by itself is decided in code.
  const { reply, simple } = parseVerdict(text);
  const decision = decideBotAutoSend({ env: process.env, tenantId, settings, clientText: message, reply, simple, appUrl: APP_URL });
  return { reply, auto: decision.auto };
}

// Records "הסר" for one business: her client cards and leads with this phone stop getting marketing. With ack, a short "removed"
// message goes back once (not again if she was already removed).
async function recordOptOut(tenantId, senderChatId, senderName, ack, text = "") {
  try {
    const variants = phoneVariants(senderToPhone(senderChatId));
    if (!variants.length) return;
    // Only this sender's cards, by phone (not every card in the business), in any shape the phone was stored.
    const { data: cards } = await supabase.from("clients").select("id, marketing_opted_out_at").eq("tenant_id", tenantId).in("phone", variants);
    const fresh = (cards || []).filter(c => !c.marketing_opted_out_at);
    if (fresh.length) {
      const { error: optErr } = await supabase.from("clients").update(optOutFields()).in("id", fresh.map(c => c.id)).eq("tenant_id", tenantId);
      if (optErr) console.error("[whatsapp-webhook] opt-out not recorded:", optErr.message);
    }
    // A person who is only a LEAD (a Facebook form, the skin scan) can ask to stop too. The column arrives with
    // add_audit_hardening_2026-10-18.sql; until then this is skipped.
    const { error: leadErr } = await supabase.from("leads").update(optOutFields()).eq("tenant_id", tenantId).in("phone", variants);
    if (leadErr && !/marketing_opted_out_at|schema cache|does not exist/i.test(leadErr.message || "")) console.error("[whatsapp-webhook] lead opt-out not recorded:", leadErr.message);
    if (ack && ((cards || []).length === 0 || fresh.length > 0)) {
      // The business's language (settings.branding.language): an English business answers "stop" in English. Best effort: Hebrew if unread.
      let lang = "he";
      try { const { data: st } = await supabase.from("settings").select("branding").eq("tenant_id", tenantId).maybeSingle(); lang = langOfSettings(st); } catch { /* Hebrew */ }
      await sendWhatsApp(senderToPhone(senderChatId), optOutAckText(text, lang), { name: senderName || "לקוחה", type: "marketing_optout_ack", tenantId });
    }
  } catch (e) { console.error("[whatsapp-webhook] opt-out failed:", e?.message); }
}

// She answered a client herself, from her own phone (outgoingMessageReceived, only from a connected business instance whose
// settings ask for it: lib/greenApi/connect.ts webhookSettings). The bot's drafts still waiting in her queue for that chat are out
// of date: off the list, marked so the bot knows she is in this conversation (ownerIsTalking). Only the chat id is used; what she
// wrote is never read or stored.
const OWNER_ANSWERED = "superseded: she answered herself";
const OWNER_TALKING_MS = 2 * 3600 * 1000;
async function ownerAnswered(tenantId, chatId) {
  const variants = phoneVariants(senderToPhone(chatId));
  if (!variants.length) return 0;
  const { data, error } = await supabase.from("whatsapp_messages").update({ status: "dismissed", error_detail: OWNER_ANSWERED })
    .eq("tenant_id", tenantId).eq("status", "pending_manual").eq("message_type", "ai_agent_reply").in("recipient_phone", variants).select("id");
  if (error) { console.error("[whatsapp-webhook] owner-answered cleanup failed:", error.message); return 0; }
  return (data || []).length;
}

// Is she in this conversation herself? A bot draft to this client was taken off because she answered, within the last two hours.
async function ownerIsTalking(tenantId, phone) {
  try {
    const variants = phoneVariants(phone);
    if (!variants.length) return false;
    const since = new Date(Date.now() - OWNER_TALKING_MS).toISOString();
    const { data, error } = await supabase.from("whatsapp_messages").select("id").eq("tenant_id", tenantId).eq("message_type", "ai_agent_reply")
      .eq("error_detail", OWNER_ANSWERED).in("recipient_phone", variants).gte("created_at", since).limit(1);
    return !error && (data || []).length > 0;
  } catch { return false; }
}

// The business whose OWN connected instance this is (settings.green_api_instance), exactly one, or null. Never the central number.
// The same one read also brings what "רשימת מעקב" (lib/followUps.ts) needs to know whether it is on, so a business with it off
// costs no extra request.
const INSTANCE_COLUMNS = "tenant_id, automations, business_name, business_phone";
async function instanceSettings(idInstance) {
  if (!idInstance) return null;
  try {
    const { data, error } = await supabase.from("settings").select(INSTANCE_COLUMNS).eq("green_api_instance", String(idInstance)).limit(2);
    if (!error && data && data.length === 1 && data[0].tenant_id) return data[0];
  } catch { /* nobody */ }
  return null;
}
async function tenantOfInstance(idInstance) {
  return (await instanceSettings(idInstance))?.tenant_id || null;
}

export async function POST(request) {
  // The body first (the token is checked against the instance it names), then the gate, before anything else is done.
  // A 401 rather than a silent 200: GreenAPI retries a non-200 for a while and then stops, and the retries are the signal
  // she needs while configuring the token - a silent 200 would make a wrong token look like a working webhook with a mute bot.
  let body = null;
  try { body = await request.json(); } catch { body = null; }
  if (!body || typeof body !== "object" || !isAuthorizedWebhook(request, { body })) {
    console.warn("[whatsapp-webhook] refused: missing or wrong webhook token for the instance named");
    return webhookUnauthorized();
  }
  try {

    // The delivery/read-receipt callback - see recordDeliveryStatus's own
    // header on why this used to be silently discarded by the check below.
    if (body.typeWebhook === "outgoingMessageStatus") {
      await recordDeliveryStatus(body);
      return Response.json({ ok: true });
    }

    // A WhatsApp CALL to a business's own number (incomingCall, sent when the instance's incomingCallWebhook is 'yes'). Only for
    // "רשימת מעקב" (both switches on, lib/followUpsFlag.js): an unanswered call becomes a row on her list and a short automatic reply
    // from her number (lib/followUps.ts handleIncomingCall: once per idMessage, once per number per 12 hours, never to her own or the
    // platform's numbers, never to someone who asked to stop, not while her automations are paused). Never the central number.
    if (body.typeWebhook === "incomingCall") {
      const centralCallId = String(process.env.GREENAPI_ID_INSTANCE || "").trim();
      if (centralCallId && String(body.instanceData?.idInstance || "") === centralCallId) return Response.json({ ok: true, ignored: "central" });
      const s = await instanceSettings(body.instanceData?.idInstance);
      if (!s || !followUpsOn(s)) return Response.json({ ok: true, ignored: "followups off" });
      const r = await handleIncomingCall({ repo: supabaseFollowUpRepo(supabase), send: sendWhatsApp, body, settings: s, appUrl: APP_URL });
      return Response.json({ ok: true, call: r.outcome, ...(r.outcome === "recorded" ? { reply: r.reply } : {}) });
    }

    // Groups, broadcast lists, status updates and channels are never answered, opted out or sent to the AI (audit 2026-12-15:
    // with her own number connected, every message in her family group became a Claude call and a private draft to that member).
    // Checked before anything else reads the message.
    const kind = chatKind(body.senderData, { outgoing: body.typeWebhook === "outgoingMessageReceived" });
    if ((body.typeWebhook === "incomingMessageReceived" || body.typeWebhook === "outgoingMessageReceived") && kind !== "private") {
      return Response.json({ ok: true, ignored: kind });
    }

    // The same delivery twice (GreenAPI retries one it did not see answered): handled once (audit MD-08). Cheap, and before any
    // routing, opt-out or AI call. Without the table yet (wa_inbound_central_2026-12-27.sql) nothing is deduped, as before.
    if (body.typeWebhook === "incomingMessageReceived" || body.typeWebhook === "outgoingMessageReceived") {
      const seen = await seenWebhook(supabase, body.instanceData?.idInstance, body.idMessage);
      if (seen === "duplicate") return Response.json({ ok: true, duplicate: true });
    }

    if (body.typeWebhook === "outgoingMessageReceived") {
      // Only for a business's own connected number; the central number has no person typing on it.
      const ownerRow = await instanceSettings(body.instanceData?.idInstance);
      const owner = ownerRow?.tenant_id || null;
      if (!owner) return Response.json({ ok: true, ignored: "not a connected business" });
      const cleared = await ownerAnswered(owner, body.senderData?.chatId);
      // "רשימת מעקב": she answered this client, so the client's message is no longer waiting for her.
      if (followUpsOn(ownerRow)) await noteOwnerReply({ repo: supabaseFollowUpRepo(supabase), settings: ownerRow, phone: senderToPhone(body.senderData?.chatId) });
      return Response.json({ ok: true, ownerAnswered: true, cleared });
    }

    if (body.typeWebhook !== "incomingMessageReceived") {
      return Response.json({ ok: true, ignored: body.typeWebhook });
    }

    const text = extractText(body.messageData);
    // A private chat (checked above): the chat IS the person. Never a group participant's own id.
    const senderChatId = body.senderData?.chatId || body.senderData?.sender;
    const senderName = body.senderData?.senderName || body.senderData?.chatName || "";
    const idInstance = body.instanceData?.idInstance;

    if (!text || !senderChatId) {
      return Response.json({ ok: true, ignored: "no text" });
    }

    // Resolve tenant strictly from the GreenAPI instance that received the
    // message. We never fall back to a default tenant - replying under the
    // wrong business would leak/derail another cosmetician's conversation.
    //
    // EXACTLY ONE row may match. The lookup used to take the first of any
    // number, unordered, so a second tenant who wrote this instance id into
    // her own settings could win the race for another tenant's messages.
    // The settings save can no longer write that column and the database
    // now refuses a duplicate (add_settings_write_guard.sql); this is the
    // third guard, for a duplicate that predates both: two matches means
    // nobody gets the message, and the log says so.
    let tenantId = null;
    let ownSettings = null; // the business's settings row when the message came to HER own number (for "רשימת מעקב")
    if (idInstance) {
      try {
        const { data, error } = await supabase
          .from("settings")
          .select(INSTANCE_COLUMNS)
          .eq("green_api_instance", String(idInstance))
          .limit(2);
        if (!error && data && data.length === 1 && data[0].tenant_id) {
          tenantId = data[0].tenant_id;
          ownSettings = data[0];
        } else if (!error && data && data.length > 1) {
          console.error(`[whatsapp-webhook] instance ${String(idInstance)} matches ${data.length} tenants; refusing to route`);
        }
      } catch (_) { /* no tenant -> skip below */ }
    }

    // The CENTRAL number (lib/whatsapp.js sends every business's messages from it) belongs to no single settings row. The business
    // is the one that actually wrote to this phone, from our own outbound log (lib/waInbound.js routeCentralReply):
    //   exactly one business in the last 60 days -> that one;
    //   several -> the one that wrote LAST, if within 48 hours (she is answering it: a reminder, a confirmation);
    //   several, none within 48 hours, "הסר" -> the one that wrote last. A removal is for the business whose message she is
    //     answering, never for every business at once (2026-12-27 audit LO-08; it used to remove her from all of them);
    //   otherwise nobody: the message is kept without a business and the operator is told (below).
    const centralId = String(process.env.GREENAPI_ID_INSTANCE || "").trim();
    const isCentral = !!(centralId && idInstance && String(idInstance) === centralId);
    if (!tenantId && isCentral) {
      try {
        const variants = phoneVariants(senderToPhone(senderChatId));
        if (variants.length) {
          const since = new Date(Date.now() - CENTRAL_LOOKBACK_MS).toISOString();
          const { data: sent } = await supabase.from("whatsapp_messages").select("tenant_id, created_at").in("recipient_phone", variants).gte("created_at", since).not("tenant_id", "is", null).order("created_at", { ascending: false }).limit(200);
          tenantId = routeCentralReply(sent || [], { optOut: isOptOutReply(text) }).tenantId;
        }
      } catch (e) { console.error("[whatsapp-webhook] central routing failed:", e?.message); }
    }

    // A message to the central number that belongs to no business we can name: never dropped (audit BL-01). Kept without a
    // business, and the operator is told in the admin panel; nothing is sent back.
    if (!tenantId && isCentral) {
      const phone = senderToPhone(senderChatId);
      const allow = hit(`wa-unrouted:${phone || senderChatId}`, { limit: 3, windowMs: 60 * 60_000 });
      const r = await keepUnroutedReply({ db: supabase, phone, text, record: recordInbound, alert: raiseOpsAlert, allowAlert: () => allow.ok });
      return Response.json({ ok: true, unrouted: true, kept: r.kept });
    }

    // Unknown instance / no matching tenant: acknowledge the webhook (so it is
    // not retried) but do NOT reply under anyone else's account.
    if (!tenantId) {
      return Response.json({ ok: true, ignored: "unknown tenant" });
    }

    // "הסר": every promotional message we send says "reply הסר to be removed". That has to work on its own, before the bot
    // (which would answer it as a question) and whether or not the bot is on. Only an exact one-word request counts, so an
    // ordinary sentence that happens to contain the word is never read as an opt-out.
    if (isOptOutReply(text)) {
      // The same cap as the bot below: a loop of "הסר" must not become a loop of lookups and acknowledgements.
      const optBurst = hit(`wa-optout:${tenantId}:${senderToPhone(senderChatId) || senderChatId}`, { limit: 5, windowMs: 10 * 60_000 });
      if (!optBurst.ok) return Response.json({ ok: true, optOut: "rate-limited" });
      await recordOptOut(tenantId, senderChatId, senderName, true, text);
      return Response.json({ ok: true, optOut: true });
    }

    // "רשימת מעקב" (both switches on): a client wrote on HER own number. If she has not answered in 3 hours, she is told (the cron,
    // app/api/followups/run). Nothing is sent to the client here. Never for the central number.
    if (!isCentral && ownSettings && followUpsOn(ownSettings)) {
      await noteInboundMessage({ repo: supabaseFollowUpRepo(supabase), settings: ownSettings, phone: senderToPhone(senderChatId), name: senderName, idMessage: body.idMessage });
    }

    // No automatic AI replies on the CENTRAL number (owner's decision, 2026-10-23): it speaks for every business at once, its
    // replies cannot go out on their own anyway (ai_agent_reply waits in her manual queue), and every client "תודה" cost a Claude
    // call. CENTRAL_BOT_ENABLED=1 brings it back.
    // But the client's answer is never dropped (2026-12-27 audit BL-01: "לא אגיע" to a reminder vanished): it is kept and the
    // business owner is told ("לקוחה ענתה: ..." in her notifications, and push). No AI call, nothing sent to the client.
    if (isCentral && process.env.CENTRAL_BOT_ENABLED !== "1") {
      const phone = senderToPhone(senderChatId);
      const burst = hit(`wa-forward:${tenantId}:${phone || senderChatId}`, { limit: 6, windowMs: 10 * 60_000 });
      const fwd = await forwardCentralReply({
        db: supabase, tenantId, phone, senderName, text, notify: notifyOwner, record: recordInbound,
        variants: phoneVariants(phone), allowNotify: () => burst.ok,
      });
      return Response.json({ ok: true, botOff: "central", forwarded: fwd.notified, kept: fwd.kept });
    }

    // The bot is a paid monthly add-on (lib/pricing.ts BOT_ADDON). A business that bought it and whose month ran out (a declined renewal,
    // or a cancel past its end) gets no more bot answers; her number stays connected and "הסר" above still works. No add-on row at all
    // (the pilot list, a number mapped by hand) is never stopped here, and a read error never stops a paying business's bot.
    try {
      const paid = await readBotAddonRow(supabase, tenantId);
      if (botAddonExpired(paid.row, israelDate())) return Response.json({ ok: true, botOff: "unpaid" });
    } catch (e) { console.error("[whatsapp-webhook] bot add-on check failed:", e?.message); }

    // Respect the tenant's bot on/off switch and active hours
    const active = await shouldBotReply(tenantId);
    if (!active) {
      return Response.json({ ok: true, botOff: true });
    }

    // She is answering this client herself right now (she replied from her phone, which took the bot's last draft off): the bot
    // does not draft into her conversation.
    if (await ownerIsTalking(tenantId, senderToPhone(senderChatId))) {
      return Response.json({ ok: true, botOff: "owner_talking" });
    }

    // Burst guard, per SENDER and per TENANT.
    //
    // This is the one AI call in the product that a stranger can trigger at
    // will: every inbound WhatsApp message becomes a Claude call, billed to her
    // tenant. The webhook secret above proves the delivery came from GreenAPI;
    // it says nothing about who messaged her, and her clients message her
    // without an account - so the per-sender cap still stands.
    //
    // Per-IP would be meaningless: the request comes from GreenAPI's servers,
    // not from the sender, so every message shares one IP. The two keys that
    // mean anything are who sent it and whose business it lands in.
    //
    // A real conversation is a handful of messages. Twelve from one number in
    // ten minutes is already generous; 60 across the whole business in ten
    // minutes is busier than any beta clinic.
    //
    // We ACKNOWLEDGE the webhook rather than returning 429: GreenAPI retries a
    // failed delivery, and a retry loop on a rate-limited endpoint would spend
    // exactly what this is here to protect. Staying silent costs one bot reply;
    // erroring costs the same reply several times over.
    const senderKey = senderToPhone(senderChatId) || senderChatId || "unknown";
    const senderBurst = hit(`wa-bot:sender:${tenantId}:${senderKey}`, {
      limit: 12,
      windowMs: 10 * 60_000,
    });
    if (!senderBurst.ok) {
      console.warn(`[whatsapp-webhook] sender burst limit hit for tenant ${tenantId}`);
      return Response.json({ ok: true, rateLimited: "sender" });
    }
    const tenantBurst = hit(`wa-bot:tenant:${tenantId}`, {
      limit: 60,
      windowMs: 10 * 60_000,
    });
    if (!tenantBurst.ok) {
      console.warn(`[whatsapp-webhook] tenant burst limit hit for tenant ${tenantId}`);
      return Response.json({ ok: true, rateLimited: "tenant" });
    }

    // The conversation so far (read BEFORE this message is kept, so it is not in its own history), then keep this one
    // for the next turn. Only here, when the bot is about to answer: a business whose bot is off stores nothing.
    const senderPhone = senderToPhone(senderChatId);
    const history = await loadRecentTurns(supabase, { tenantId, variants: phoneVariants(senderPhone) });
    await recordInbound(supabase, { tenantId, phone: senderPhone, body: text, source: "greenapi" });

    // Generate the reply directly
    const { reply, auto } = await generateReply({ message: text, clientName: senderName, tenantId, history });

    if (!reply) {
      return Response.json({ ok: true, noReply: true });
    }

    // Send the reply back to the client
    const phone = senderToPhone(senderChatId);
    await sendWhatsApp(phone, reply, {
      name: senderName || "לקוחה",
      type: "ai_agent_reply",
      tenantId,
      // A simple answer she allowed to go out by itself (lib/botAuto.ts); otherwise a draft in her queue, as before.
      botAuto: auto === true,
    });

    return Response.json({ ok: true });
  } catch (err) {
    console.error("whatsapp-webhook error:", err);
    return Response.json({ ok: false, error: "internal" });
  }
}

export async function GET() {
  return Response.json({ ok: true, status: "whatsapp webhook alive" });
}