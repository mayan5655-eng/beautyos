// lib/gapOfferText.js
//
// The Smart Gap Autopilot's client message (lib/gapAutopilot.ts). One source for the preview she approves in the card
// (gap_offer_queue.message_preview) and the text that is sent: the preview carries LINK_PLACEHOLDER where the claim link goes, and the
// send puts the real link there (withLink). Nothing else in the text changes between the two.
//
// Promotional (it offers a slot to a client who did not ask for this one): it always carries the removal footer, and sendWhatsApp puts
// "פרסומת" first (lib/marketingConsent.js). A waiting-list client gets the waiting-list wording she already knows (lib/waitlistText.js).

import { fmtTime } from "./apptTime.ts";
import { MARKETING_FOOTER } from "./marketingConsent.js";
import { niceDate, offerMessage } from "./waitlistText.js";
import { sinceHe } from "./reminders/rebook.js";

export const LINK_PLACEHOLDER = "{{claim_link}}";

const first = (n) => String(n || "").trim().split(/\s+/)[0] || "";

/**
 * @param {{ name?: string|null, clinic: string, service: string, date: string, minute: number, reason: string, daysSince?: number|null, url?: string, lang?: string }} p
 */
export function gapOfferMessage({ name, clinic, service, date, minute, reason, daysSince = null, url = LINK_PLACEHOLDER, lang = "he" }) {
  const n = first(name);
  if (reason === "waitlist") return offerMessage({ name: n, clinic, service, date, minute, url, lang });
  if (lang === "ar") return (
    `مرحبا${n ? ` ${n}` : ""} 🌸\n` +
    `هنا ${clinic}. تحرّر لدينا موعد${service ? ` لـ${service}` : ""} في ${niceDate(date)} الساعة ${fmtTime(minute)}، وفكّرنا بك.\n` +
    `تريدينه؟ يمكنك حجزه من هنا، والأولى التي تضغط تحصل عليه:\n${url}\n\n${MARKETING_FOOTER}`
  );
  if (lang === "en") return (
    `Hi${n ? ` ${n}` : ""} 🌸\n` +
    `This is ${clinic}. A slot${service ? ` for ${service}` : ""} opened on ${niceDate(date)} at ${fmtTime(minute)}, and we thought of you.\n` +
    `Want it? You can take it here, first to tap gets it:\n${url}\n\n${MARKETING_FOOTER}`
  );
  const since = Number.isFinite(daysSince) && daysSince > 0 && (reason === "overdue" || reason === "winback")
    ? `עברו כבר ${sinceHe(daysSince)} מהטיפול האחרון, ו` : "";
  return (
    `שלום${n ? ` ${n}` : ""}! 🌸\n` +
    `כאן ${clinic}. ${since}התפנה אצלנו תור${service ? ` ל${service}` : ""} ב-${niceDate(date)} בשעה ${fmtTime(minute)}. חשבנו עלייך.\n` +
    `רוצה אותו? אפשר לשריין כאן, והראשונה שלוחצת מקבלת:\n${url}\n\n${MARKETING_FOOTER}`
  );
}

/** The approved preview with the real claim link in place of the placeholder. */
export function withLink(preview, url) {
  return String(preview || "").split(LINK_PLACEHOLDER).join(url);
}
