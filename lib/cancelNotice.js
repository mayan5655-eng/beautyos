// lib/cancelNotice.js
// The message that tells a client her appointment was cancelled by the business
// (app/api/cancel-notice). Warm and first person, like every client message.
import { greet, lines, hebrewDate } from "./messages.js";
import { greetFor, dateFor } from "./clientMessages.ts";

export function cancelNoticeText({ clientName, service, date, time, businessName, therapistName, lang = "he" }) {
  // A business that chose Arabic or English (settings.branding.language). Anything else: the Hebrew below, unchanged.
  if (lang === "ar" || lang === "en") {
    const ar = lang === "ar";
    return lines(
      greetFor(clientName, lang),
      ar ? `للأسف عليّ إلغاء موعدك${businessName ? ` في ${businessName}` : ""}.` : `I am sorry, I have to cancel your appointment${businessName ? ` at ${businessName}` : ""}.`,
      "",
      [service, date ? dateFor(date, lang) : null, time || null].filter(Boolean).join(" · "),
      "",
      ar ? "آسفة على التغيير. يسعدني أن أحدد لك موعدًا آخر، متى يناسبك؟" : "Sorry for the change. I would be glad to book you another time, when suits you?",
      therapistName ? `${therapistName} 🌸` : "🌸"
    );
  }
  return lines(
    greet(clientName),
    `לצערי אני צריכה לבטל את התור שלך${businessName ? ` ב${businessName}` : ""}.`,
    "",
    [service, date ? hebrewDate(date) : null, time || null].filter(Boolean).join(" · "),
    "",
    "מצטערת על השינוי. אשמח לקבוע לך מועד אחר, מתי נוח לך?",
    therapistName ? `${therapistName} 🌸` : "🌸"
  );
}
