// app/api/whatsapp-webhook/chatBooking.js
//
// Wires the booking conversation (lib/waBooking/agent.js) to the real world for the WhatsApp webhook. Not a route: Next
// only serves route.js from this folder.
//
// ── The two doors ────────────────────────────────────────────────────────────────────────────────────────────────────────
// The bot reads her calendar and books through the SAME two handlers her public booking page calls, in process:
//
//   busy   GET  /api/availability        what is taken (appointments with their buffers, her lunch break)
//   book   POST /api/book-appointment    the booking, with every rule that route enforces
//
// Calling the handlers rather than copying their rules is the point. The booking route is 700 lines of decisions (hours,
// notice, holidays, her terms, her cancellation policy and card, intake forms, the team calendar, double booking at the
// database) and a second copy here would be wrong the first time one of them changes. What the route refuses, the bot
// cannot book: it is told to send the booking link instead.
//
// Each sender is her own "address" for those routes' rate limits (x-real-ip is what lib/rateLimit.ts clientIp reads
// first), so one chatty conversation cannot use up the allowance of every other client of the platform, and the route's
// own per-phone and per-business limits apply unchanged.
import { GET as availabilityGET } from "../availability/route";
import { POST as bookPOST } from "../book-appointment/route";
import { trackedCreate } from "@/lib/ai/usage";
import { MODELS, EFFORT } from "@/lib/ai/models";
import { buildSystemPrompt } from "@/lib/botPrompt";
import { buildBotMessages } from "../../../lib/waConversation";
import { chatBookingTools, chatBookingExecutor, runChatBooking } from "../../../lib/waBooking/agent";
import { regularOf } from "../../../lib/waBooking/slots";
import { wallClockNow } from "@/lib/bookingPolicy";
import { hebrewDate, hebrewDateShort } from "../../../lib/messages.js";
import { phoneVariants } from "../../../lib/clientData";
import { businessFieldsOf } from "@/lib/businessFields";
import { hit } from "@/lib/rateLimit";

const DAY = 24 * 3600 * 1000;
/** Bookings one phone may make from the chat in a day. A client books once; twice covers "and one for my daughter". */
export const CHAT_BOOKINGS_PER_DAY = 2;
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** The doors, for one sender of one business. */
export function doorsFor({ tenantId, phone, origin }) {
  const headers = { "x-real-ip": `wa-chat:${phone}` };
  return {
    async busy() {
      const res = await availabilityGET(new Request(`${origin}/api/availability?t=${encodeURIComponent(tenantId)}`, { headers }));
      const body = await res.json().catch(() => ({}));
      if (!body || body.success !== true || !Array.isArray(body.busy)) throw new Error(`availability ${res.status}`);
      return body.busy;
    },
    async book(payload) {
      const res = await bookPOST(new Request(`${origin}/api/book-appointment`, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify(payload) }));
      return { status: res.status, body: await res.json().catch(() => ({})) };
    },
    mayBook: () => hit(`wa-chat-book:${tenantId}:${phone}`, { limit: CHAT_BOOKINGS_PER_DAY, windowMs: DAY }).ok,
  };
}

/** Who is writing, from her card and her visits: one line for the prompt, and what the tools need. Never throws. */
export async function clientContext(supabase, { tenantId, phone, today, settings = null }) {
  const empty = { knownName: "", preferMinute: null, line: "מי שכותבת אינה ברשימת הלקוחות של העסק. לפני שקובעים לה תור, שאלי איך קוראים לה." };
  try {
    const variants = phoneVariants(phone);
    if (!variants.length) return empty;
    const { data: cards, error } = await supabase.from("clients").select("id, name").eq("tenant_id", tenantId).in("phone", variants).limit(2);
    // Two cards with one phone (a mother and a daughter): the bot does not guess which, and asks for the name.
    if (error || !cards || cards.length !== 1 || !cards[0].name) return empty;
    const card = cards[0];
    const { data: appts } = await supabase.from("appointments").select("date, service, start_minute, hour, confirmation_status").eq("tenant_id", tenantId).eq("client_id", card.id).order("date", { ascending: false }).limit(60);
    const rows = appts || [];
    const regular = regularOf(rows, today, businessFieldsOf(settings));
    const upcoming = rows
      .filter((a) => typeof a.date === "string" && a.date.slice(0, 10) > today && a.confirmation_status !== "cancelled")
      .map((a) => `${hebrewDateShort(a.date.slice(0, 10))} ב-${hhmm(Number.isFinite(a.start_minute) ? a.start_minute : Number(a.hour) * 60)} (${a.service || "תור"})`)
      .reverse().slice(0, 3);
    const parts = [`מי שכותבת: ${card.name}, לקוחה מוכרת של העסק.`];
    if (regular) {
      parts.push(`הטיפול הקבוע שלה: ${regular.service}${regular.usualMinute !== null ? `, בדרך כלל בסביבות ${hhmm(regular.usualMinute)}` : ""}.`);
      parts.push(`הביקור האחרון שלה: ${hebrewDateShort(regular.lastDate)}. לפי הקצב שלה הביקור הבא מתאים בסביבות ${hebrewDateShort(regular.dueDate)} (${regular.dueDate}): כשהיא מבקשת "כרגיל" או לא מציינת מתי, חפשי מהתאריך הזה.`);
    }
    if (upcoming.length) parts.push(`יש לה כבר תור עתידי: ${upcoming.join("; ")}. אם היא מבקשת תור, ודאי קודם שהיא רוצה תור נוסף ולא שכחה את הקיים.`);
    return { knownName: card.name, preferMinute: regular ? regular.usualMinute : null, line: parts.join(" ") };
  } catch (e) {
    console.error("[wa-chat-booking] client context failed:", e?.message);
    return empty;
  }
}

/**
 * One inbound message, answered by the bot that books. Returns null when there is nothing to book with (no active
 * service): the caller then answers as it always did.
 *
 * @returns {Promise<null | {text: string, booked: null | {service: string, date: string, minute: number, label: string}}>}
 */
export async function chatBookingReply({ anthropic, supabase, settings, services, tenantId, senderPhone, senderName, message, history, appUrl, now = new Date() }) {
  const tools = chatBookingTools(services);
  if (!tools.length || !senderPhone) return null;
  const { date: today, minutes } = wallClockNow(now);
  const who = await clientContext(supabase, { tenantId, phone: senderPhone, today, settings });
  const system = buildSystemPrompt({
    settings, services, tenantId, appUrl,
    chatBooking: { todayLine: `היום ${hebrewDate(today)} ${today.slice(0, 4)} (${today}), השעה עכשיו ${hhmm(minutes)}.`, clientLine: who.line },
  });
  const exec = chatBookingExecutor({
    settings, services, tenantId, phone: senderPhone, knownName: who.knownName, preferMinute: who.preferMinute,
    bookUrl: `${appUrl}/book?t=${tenantId}`, now, today, doors: doorsFor({ tenantId, phone: senderPhone, origin: appUrl }),
  });
  const current = `${who.knownName || senderName ? `(שם הלקוחה: ${who.knownName || senderName})\n` : ""}הודעת הלקוחה: ${message}`;
  let text = "";
  try {
    const out = await runChatBooking({
      create: (params) => trackedCreate(anthropic, params, { tenantId, callSite: "whatsapp-webhook" }),
      params: { model: MODELS.cheap, max_tokens: 2000, output_config: { effort: EFFORT.cheap }, system },
      messages: buildBotMessages(history, current),
      tools,
      run: exec.run,
    });
    text = out.text;
    if (!text) console.warn(`[wa-chat-booking] no words for tenant ${tenantId}: ${out.stopped} after ${out.steps} step(s)`);
  } catch (e) {
    // A booking that already went through stands, and the route has told her; only a failure before it is the caller's to handle.
    if (!exec.booked()) throw e;
    console.error("[wa-chat-booking] the model failed after a booking:", e?.message);
  }
  const booked = exec.booked();
  if (booked) {
    console.log(`[wa-chat-booking] booked for tenant ${tenantId}: ${booked.date} ${hhmm(booked.minute)}`);
    // The booking route has already written her the confirmation every booking gets (the day, the time, the links to cancel
    // or move). A second "נקבע לך" from the bot beside it would be two messages saying one thing, so the bot adds nothing.
    return { text: "", booked };
  }
  return { text, booked: null };
}
