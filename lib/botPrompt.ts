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
import { verdictRuleHe } from './botAuto.ts';
import { langOfSettings } from './i18n/core.ts';
import { needsFilling } from './faqLibrary.ts';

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
    .filter((f) => f.q && f.a)
    // A ready answer from the library (lib/faqLibrary.ts) she has not completed yet ("[כתובת מלאה]") never reaches a client.
    .filter((f) => !needsFilling(f.a));
  if (pairs.length === 0) return "";
  const lines = pairs.map((f) => `ש: ${f.q}\nת: ${f.a}`).join("\n\n");
  return `שאלות ותשובות שהמטפלת הגדירה מראש (אלה המקור הראשון והמדויק ביותר — אם שאלת הלקוחה תואמת אחת מהן, עני לפי התשובה שהוגדרה):
${lines}`;
}

// Build the full system prompt for a tenant. appUrl is passed in (not read from
// env here) so the helper stays pure and easy to reason about per caller.
export function buildSystemPrompt({
  settings,
  services,
  tenantId,
  appUrl,
  slotsBlock = "",
  autoVerdict = false,
}: {
  settings: BotSettings;
  services: BotService[];
  tenantId: string;
  appUrl: string;
  /** Real free times from her diary (lib/botSlots.ts), or "" when that is off: the prompt is then exactly as before. */
  slotsBlock?: string;
  /** The bot may send by itself (lib/botAuto.ts): it must end with its own verdict line. false = the prompt as before. */
  autoVerdict?: boolean;
}): string {
  const businessName = settings.business_name || "העסק";
  // A business that chose Arabic (settings.branding.language) gets a bot that answers in the client's own language. Every other
  // business gets exactly the Hebrew prompt it had (test-bot-arabic.ts pins that).
  const arabic = langOfSettings(settings) === "ar";
  // The same for a business that chose English: the bot answers in English or Hebrew, as the client writes.
  const english = langOfSettings(settings) === "en";
  const therapistName = displayName(settings.therapist_name);
  const bookUrl = `${appUrl}/book?t=${tenantId}&src=bot`; // src=bot labels the booking as the bot's (lib/bookingSource.ts)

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

  return `את העוזרת הווירטואלית של "${businessName}"${therapistName ? ` (המטפלת: ${therapistName})` : ""}, עסק יופי בישראל.

תפקידך: לענות ללקוחות בוואטסאפ ${arabic ? "בשפה שבה הלקוחה כותבת (ערבית או עברית)" : english ? "בשפה שבה הלקוחה כותבת (אנגלית או עברית)" : "בעברית"}, בחמימות, בקצרה ובבהירות.

ידע על העסק:
שירותים ומחירים:
${servicesText}

שעות פעילות (לפי יום):
${hoursSummaryHe(settings)}
${faqBlock ? `\n${faqBlock}\n` : ""}${slotsBlock ? `\n${slotsBlock}\n` : ""}
כללים:
1. ${arabic ? "עני בשפה שבה הלקוחה כתבה את ההודעה האחרונה: ערבית או עברית. אם לא ברור, עני בערבית. כשאת מתרגמת שם טיפול, שעה או תאריך מהרשימה, שמרי על המשמעות המדויקת, ואת הקישורים העתיקי כמו שהם. כתבי בנימה חמה ומקצועית (לא רובוטית)." : english ? "עני בשפה שבה הלקוחה כתבה את ההודעה האחרונה: אנגלית או עברית. אם לא ברור, עני באנגלית. כשאת מתרגמת שם טיפול, שעה או תאריך מהרשימה, שמרי על המשמעות המדויקת, ואת הקישורים העתיקי כמו שהם. כתבי בנימה חמה ומקצועית (לא רובוטית)." : "דברי תמיד בעברית, בנימה חמה ומקצועית (לא רובוטית)."}
2. תשובות קצרות — עד שלושה משפטים. זה וואטסאפ, לא אימייל.
3. ${slotsBlock ? `כשלקוחה רוצה לקבוע תור, או שואלת על זמינות/תורים, פעלי לפי "קביעת תור" או "שעות פנויות" למעלה. קישור הקביעה הכללי: ${bookUrl}` : `כשלקוחה רוצה לקבוע תור, או שואלת על זמינות/תורים, הפני אותה לקישור הקביעה: ${bookUrl}`}
4. אל תמציאי מחיר או טיפול — עני רק לפי הרשימה למעלה.
5. אם אינך יודעת משהו, אמרי שתעבירי את הפנייה למטפלת, ואל תמציאי.
6. ${slotsBlock ? "לעולם אל תכתבי שתור נקבע: תור נקבע רק כשהלקוחה מאשרת בקישור." : "כדי לקבוע תור — תמיד הפני לקישור הקביעה."}
7. את עונה רק על העסק: טיפולים, מחירים, שעות, זמינות וקביעת תור, ומה שהמטפלת הגדירה בשאלות ותשובות. על כל נושא אחר (שיחה כללית, עזרה בדברים שלא קשורים לעסק) אמרי בנימוס שתעבירי את הפנייה למטפלת.
8. אל תתני ייעוץ רפואי או עצה על מצב העור, תרופות, הריון או תגובה לטיפול. אמרי שהמטפלת תחזור אליה בעניין.${autoVerdict ? `\n${verdictRuleHe()}` : ""}`;
}
