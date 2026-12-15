// lib/waitlistText.js
//
// The smart waitlist's two client messages (lib/waitlistOffers.js sends them). Kept apart from the server module so the browser can
// show her the EXACT offer before she turns the feature on (app/AutomationSuggestCard.jsx): one source for the preview and the send.

import { fmtTime } from "./apptTime.ts";
import { MARKETING_FOOTER } from "./marketingConsent.js";

export const niceDate = (date) => { const [, m, d] = String(date).split("-"); return d && m ? `${d}/${m}` : String(date); };

// lang 'ar' / 'en': the business chose that language (settings.branding.language). Anything else is the Hebrew, unchanged.
export function offerMessage({ name, clinic, service, date, minute, url, lang = "he" }) {
  if (lang === "ar") return (
    `مرحبا${name ? ` ${name}` : ""} 🌸\n` +
    `هنا ${clinic}. أنتِ في قائمة الانتظار لدينا، وتحرّر موعد${service ? ` لـ${service}` : ""} في ${niceDate(date)} الساعة ${fmtTime(minute)}.\n` +
    `تريدينه؟ يمكنك حجزه من هنا، والأولى التي تضغط تحصل عليه:\n${url}\n\n${MARKETING_FOOTER}`
  );
  if (lang === "en") return (
    `Hi${name ? ` ${name}` : ""} 🌸\n` +
    `This is ${clinic}. You are on our waiting list, and a slot${service ? ` for ${service}` : ""} opened on ${niceDate(date)} at ${fmtTime(minute)}.\n` +
    `Want it? You can take it here, first to tap gets it:\n${url}\n\n${MARKETING_FOOTER}`
  );
  return (
    `שלום${name ? ` ${name}` : ""}! 🌸\n` +
    `כאן ${clinic}. את ברשימת ההמתנה שלנו, והתפנה תור${service ? ` ל${service}` : ""} ב-${niceDate(date)} בשעה ${fmtTime(minute)}.\n` +
    `רוצה אותו? אפשר לתפוס כאן, והראשונה שלוחצת מקבלת:\n${url}\n\n${MARKETING_FOOTER}`
  );
}

export function takenMessage({ name, clinic, service, date, minute, lang = "he" }) {
  if (lang === "ar") return (
    `مرحبا${name ? ` ${name}` : ""} 🌸\n` +
    `الموعد${service ? ` لـ${service}` : ""} في ${niceDate(date)} الساعة ${fmtTime(minute)} تم حجزه، سبقتك إليه زبونة أخرى هذه المرة.\n` +
    `ما زلتِ في قائمة الانتظار في ${clinic}، وسنخبرك عندما يتحرّر موعد آخر.`
  );
  if (lang === "en") return (
    `Hi${name ? ` ${name}` : ""} 🌸\n` +
    `The slot${service ? ` for ${service}` : ""} on ${niceDate(date)} at ${fmtTime(minute)} has been taken, someone got there first this time.\n` +
    `You are still on ${clinic}'s waiting list, and we will tell you when another one opens.`
  );
  return (
    `שלום${name ? ` ${name}` : ""} 🌸\n` +
    `התור${service ? ` ל${service}` : ""} ב-${niceDate(date)} בשעה ${fmtTime(minute)} כבר נתפס, מישהי הקדימה אותך הפעם.\n` +
    `את נשארת ברשימת ההמתנה של ${clinic}, ונעדכן אותך כשיתפנה עוד תור.`
  );
}
