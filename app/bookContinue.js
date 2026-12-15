// app/bookContinue.js
// "להמשיך עם Kalmea" from the protocol book and its countdown card: her plan payment page when one is set (lib/planPay.ts),
// otherwise a WhatsApp chat with Kalmea; null when neither exists (the caller then opens help). Tiny on purpose, so the
// countdown card does not pull the book's title list into the main bundle.
import { planPayUrl } from "@/lib/planPay";
import { supportWhatsAppUrl } from "@/lib/support";
import { tr } from "@/lib/i18n/tr";

export function continueUrl() {
  return planPayUrl() || supportWhatsAppUrl(tr("היי, אני רוצה להמשיך עם Kalmea ולפתוח את 512 הפרוטוקולים"));
}
