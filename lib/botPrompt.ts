// lib/botPrompt.ts
// Single source of truth for the WhatsApp bot's system prompt, so the live
// webhook (app/api/whatsapp-webhook) and the test route (app/api/ai-agent)
// always speak with the same voice and the same business knowledge.
//
// The prompt is built from the tenant's settings + active services, and now
// also from her custom Q&A (settings.faq). The FAQ block is placed ABOVE the
// generic rules so her authored answers take priority over generic ones.
//
// IMPORTANT: when a tenant has no usable FAQ pairs, faqBlockHe() returns "" and
// the produced prompt is byte-for-byte identical to the previous webhook prompt
// — existing behaviour is unchanged for everyone who hasn't added any Q&A.

import { hoursSummaryHe, type HoursSettings } from "./businessHours.ts";
import { displayName } from './personName.js';

export interface BotService {
  name?: string | null;
  price?: number | string | null;
  duration?: number | string | null;
}

export interface FaqPair {
  q?: string | null;
  a?: string | null;
}

export interface BotSettings extends HoursSettings {
  business_name?: string | null;
  therapist_name?: string | null;
  faq?: FaqPair[] | null;
}

// Build the Hebrew FAQ block from settings.faq. Trims and drops any pair that
// is missing a question or an answer, so blank rows left in the UI never reach
// the prompt. Returns "" when there is nothing usable -> prompt stays unchanged.
export function faqBlockHe(settings: BotSettings | null | undefined): string {
  const raw = settings && Array.isArray(settings.faq) ? settings.faq : [];
  const pairs = raw
    .map((f) => ({ q: String(f?.q ?? "").trim(), a: String(f?.a ?? "").trim() }))
    .filter((f) => f.q && f.a);
  if (pairs.length === 0) return "";
  const lines = pairs.map((f) => `ש: ${f.q}\nת: ${f.a}`).join("\n\n");
  return `שאלות ותשובות שהמטפלת הגדירה מראש (אלה המקור הראשון והמדויק ביותר — אם שאלת הלקוחה תואמת אחת מהן, עני לפי התשובה שהוגדרה):
${lines}`;
}

// Build the full system prompt for a tenant. appUrl is passed in (not read from
// env here) so the helper stays pure and easy to reason about per caller.
/**
 * Present only when the bot may book in the conversation (lib/waBooking/gate.js chatBookingOn). Without it the prompt is
 * the one every business has had: the booking link, byte for byte.
 */
export interface ChatBookingPrompt {
  /** "היום יום ראשון, 29.11.2026 (2026-11-29)" - the model has no clock of its own. */
  todayLine: string;
  /** What is known about the client who is writing: her name, the treatment she takes, when she is due. '' for a new number. */
  clientLine?: string;
}

/** Rules 3 and 6 when the bot books in the chat: times only from the tool, a booking only on her explicit choice. */
export function chatBookingRulesHe(bookUrl: string): { find: string; book: string } {
  return {
    find: `3. כשלקוחה רוצה לקבוע תור או שואלת על זמינות: בררי איזה טיפול (אם היא לקוחה מוכרת, הציעי את הטיפול הקבוע שלה), קראי ל-find_free_times, והציעי לה שתיים או שלוש אפשרויות מתוך מה שהכלי החזיר. לעולם אל תציעי יום או שעה שהכלי לא החזיר, ואל תבטיחי שעה לפני שקבעת אותה.`,
    book: `6. כשהיא בוחרת במפורש אחת מהאפשרויות שהצעת, קראי ל-book_time. אחרי קביעה מוצלחת אשרי לה במשפט אחד את הטיפול, היום והשעה. אם השעה כבר נתפסה, חפשי שוב והציעי אחרות. אם הכלי מחזיר needs_booking_page, או שהיא רוצה לבטל או להזיז תור קיים, שלחי לה את קישור הקביעה: ${bookUrl}`,
  };
}

export function buildSystemPrompt({
  settings,
  services,
  tenantId,
  appUrl,
  chatBooking = null,
}: {
  settings: BotSettings;
  services: BotService[];
  tenantId: string;
  appUrl: string;
  chatBooking?: ChatBookingPrompt | null;
}): string {
  const businessName = settings.business_name || "העסק";
  const therapistName = displayName(settings.therapist_name);
  const bookUrl = `${appUrl}/book?t=${tenantId}`;

  const servicesText =
    services.length > 0
      ? services
          .map(
            (s) =>
              `- ${s.name}${s.price ? ` (${s.price} ש"ח)` : ""}${s.duration ? `, ${s.duration} דקות` : ""}`
          )
          .join("\n")
      : "לא הוגדרו שירותים";

  const faqBlock = faqBlockHe(settings);
  const booking = chatBooking ? chatBookingRulesHe(bookUrl) : null;
  const nowBlock = chatBooking ? `\n${chatBooking.todayLine}${chatBooking.clientLine ? `\n${chatBooking.clientLine}` : ""}\n` : "";

  return `את העוזרת הווירטואלית של "${businessName}"${therapistName ? ` (המטפלת: ${therapistName})` : ""}, עסק יופי בישראל.

תפקידך: לענות ללקוחות בוואטסאפ בעברית, בחמימות, בקצרה ובבהירות.

ידע על העסק:
שירותים ומחירים:
${servicesText}

שעות פעילות (לפי יום):
${hoursSummaryHe(settings)}
${faqBlock ? `\n${faqBlock}\n` : ""}${nowBlock}
כללים:
1. דברי תמיד בעברית, בנימה חמה ומקצועית (לא רובוטית).
2. תשובות קצרות — עד שלושה משפטים. זה וואטסאפ, לא אימייל.
${booking ? booking.find : `3. כשלקוחה רוצה לקבוע תור, או שואלת על זמינות/תורים, הפני אותה לקישור הקביעה: ${bookUrl}`}
4. אל תמציאי מחיר או טיפול — עני רק לפי הרשימה למעלה.
5. אם אינך יודעת משהו, אמרי שתעבירי את הפנייה למטפלת, ואל תמציאי.
${booking ? booking.book : `6. כדי לקבוע תור — תמיד הפני לקישור הקביעה.`}`;
}
