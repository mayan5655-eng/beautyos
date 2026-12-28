// lib/marketingConsent.js
//
// Marketing consent and opt-out for CLIENTS (Israeli communications law, section 30A: promotional messages need prior consent and every
// message must say how to be removed). The footer tells her to reply "הסר": app/api/whatsapp-webhook/route.js reads that one-word reply and
// records the opt-out itself; she can also record it on the client card ("הסירה את עצמה מדיוור"), which is the only record of a "הסר" sent to her own WhatsApp.
//
// The columns (supabase/migrations/add_marketing_consent.sql):
//   marketing_consent         boolean  true only after an explicit yes (booking-page checkbox, or she marked it by hand)
//   marketing_consent_at      timestamptz  when
//   marketing_consent_source  text    'booking_page' | 'manual' | 'consent_form'
//   marketing_opted_out_at    timestamptz  when she was asked to stop; wins over consent until a NEW explicit yes arrives
//
// FAILS CLOSED: a client row without these fields (the migration has not run, or an old row) is NOT marketable. Nothing here ever turns a
// missing value into "yes".
//
// What is NOT marketing and must never be filtered with this: reminders, booking confirmations, payment confirmations / receipts, the skin
// report she asked for, and a slot offer to someone who asked to be on the waitlist.

export const MARKETING_FOOTER = "להסרה מרשימת התפוצה השיבי הסר";

// The Spam law (communications law, section 30A(e)) also wants the word "פרסומת" at the very START of every promotional message,
// consent or not (competitor audit 2026-11-16). One rule for the whole product: a message that carries the removal footer is
// promotional, so it opens with this label. Applied at the senders (lib/whatsapp.js sendWhatsApp, the app's wa.me links), so no
// template or composer can forget it.
export const AD_LABEL = "פרסומת";

// A business that chose Arabic (settings.branding.language): its clients also get the label and the removal line in Arabic. The
// Hebrew ones stay, so the message still carries exactly what the law names, and every check that looks for MARKETING_FOOTER
// keeps working. The Arabic keyword (إزالة) is one isOptOutReply understands.
export const AD_LABEL_AR = "إعلان";
export const MARKETING_FOOTER_AR = "لإزالتك من قائمة الرسائل أرسلي: إزالة";
// The same for a business that chose English: the English label and removal line beside the Hebrew ones. "STOP" is one isOptOutReply
// understands.
export const AD_LABEL_EN = "Ad";
export const MARKETING_FOOTER_EN = "To stop receiving these messages, reply STOP";

/**
 * Puts "פרסומת" first on a promotional message (one that has the removal footer). Idempotent; anything else is returned as is.
 * lang 'ar' adds the Arabic removal line above the Hebrew one and the Arabic label beside the Hebrew one; lang 'en' the same in English.
 */
/** @param {unknown} text @param {string} [lang] */
export function withAdLabel(text, lang) {
  let t = String(text ?? "");
  if (!t.includes(MARKETING_FOOTER)) return t;
  const arabic = lang === "ar" || t.includes(MARKETING_FOOTER_AR);
  const english = !arabic && (lang === "en" || t.includes(MARKETING_FOOTER_EN));
  if (arabic && !t.includes(MARKETING_FOOTER_AR)) t = t.replace(MARKETING_FOOTER, `${MARKETING_FOOTER_AR}\n${MARKETING_FOOTER}`);
  if (english && !t.includes(MARKETING_FOOTER_EN)) t = t.replace(MARKETING_FOOTER, `${MARKETING_FOOTER_EN}\n${MARKETING_FOOTER}`);
  if (t.trimStart().startsWith(AD_LABEL)) return t;
  return (arabic ? `${AD_LABEL} | ${AD_LABEL_AR}` : english ? `${AD_LABEL} | ${AD_LABEL_EN}` : AD_LABEL) + "\n" + t.replace(/^\s+/, "");
}

/** May this client receive a promotional message? Consent given, and not opted out since. */
export function canMarket(client) {
  if (!client) return false;
  if (client.marketing_consent !== true) return false;
  if (client.marketing_opted_out_at) return false;
  return true;
}

/** "consent" | "opted_out" | "none" - for the client card. Opt-out wins. */
export function marketingStatus(client) {
  if (client?.marketing_opted_out_at) return "opted_out";
  if (client?.marketing_consent === true) return "consent";
  return "none";
}

/** Adds the removal line once. Safe to call on text that already has it. */
/** @param {unknown} text @param {string} [lang] */
export function withMarketingFooter(text, lang) {
  const t = String(text ?? "").replace(/\s+$/, "");
  if (t.includes(MARKETING_FOOTER)) return withAdLabel(t, lang);
  return withAdLabel(`${t}\n\n${MARKETING_FOOTER}`, lang);
}

/** The fields to write for an explicit yes. `source` is 'booking_page', 'manual' or 'consent_form'. A new yes clears an earlier opt-out. */
export function consentFields(source, nowIso = new Date().toISOString()) {
  return { marketing_consent: true, marketing_consent_at: nowIso, marketing_consent_source: source, marketing_opted_out_at: null };
}

/** True for a message that is exactly the one-word removal request the marketing footer asks for ("הסר"). A sentence that merely contains the word is not. */
export function isOptOutReply(text) {
  // One short request, in the shapes people really write it ("הסר", "תסירי אותי", "להסיר", "stop"). Anything longer, or with other words
  // ("אל תסירו את התור", "הסר את הלק"), is an ordinary message and goes to the bot.
  const t = String(text ?? "").trim();
  if (/^(?:ת?הסר\S*|ת?הסיר\S*|להסיר|תסיר\S*|stop|unsubscribe|remove)(?:\s+(?:אותי|אותנו|me|מהרשימה|מהדיוור|מהתפוצה))*[\s.!]*$/i.test(t)) return true;
  // Arabic, as the Arabic footer asks ("إزالة"), plus the usual ways to say it. Deliberately NOT a bare "إلغاء": that is how a
  // client says "cancel my appointment", which must reach her, not silently unsubscribe.
  const a = t.replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي");
  if (/^(?:ازالة|ازاله|ازيلي|ازيلوني|شيلني|شيليني|الغاء الاشتراك|الغاء الرسائل|وقف الرسائل|اوقفوا الرسائل|بدي اطلع من القائمة)(?:\s+(?:من القائمة|من الرسائل|رجاء|لو سمحتي|لو سمحت))*[\s.!؟]*$/.test(a)) return true;
  // English, as the English footer asks ("STOP"), plus the usual ways to say it. Deliberately NOT a bare "cancel": that is how a client
  // says "cancel my appointment", which must reach her, not silently unsubscribe.
  return /^(?:please\s+)?(?:stop|unsubscribe|remove\s+me|opt\s*-?\s*out|stop\s+(?:sending|messages|messaging)|no\s+more\s+messages)(?:\s+(?:me|messages|messaging|sending|from\s+(?:the|this|your)\s+list|from\s+(?:the|this|your)\s+mailing\s+list|please|thanks|thank\s+you))*[\s.!,]*$/i.test(t);
}

/**
 * The short "you were removed" reply, in the language she wrote "remove" in. English only for a business that chose English
 * (lang 'en') and a request with no Hebrew in it: a Hebrew business answers "stop" in Hebrew, exactly as before.
 */
/** @param {unknown} text @param {string} [lang] */
export function optOutAckText(text, lang) {
  const t = String(text ?? "");
  if (/[\u0600-\u06FF]/.test(t)) return "تمت إزالتك من قائمة الرسائل. من الآن لن تصلك رسائل تسويقية. تذكيرات المواعيد ستستمر بالوصول.";
  if (lang === "en" && !/[\u0590-\u05FF]/.test(t)) return "You have been removed from our messaging list. You will no longer receive marketing messages. Appointment reminders will still arrive.";
  return "הוסרת מרשימת ההודעות. מעכשיו לא יישלחו אלייך הודעות שיווק. תזכורות לתורים ימשיכו להגיע.";
}

/** The fields to write when she is asked to stop. Consent history is kept; the opt-out date is what blocks sending. */
export function optOutFields(nowIso = new Date().toISOString()) {
  return { marketing_opted_out_at: nowIso };
}
