import { tr } from "./i18n/tr.ts";
// lib/waStatusLabel.js
//
// The status column in her message log (app/beautyos.jsx, הודעות > יומן הודעות).
//
// It used to be "anything that is not 'sent' is ✕ נכשל". But most rows are
// pending_manual: lib/whatsapp.js queues every message it does not send
// automatically (all marketing, and every utility message while the central
// number is off) for her to send with one tap. Her first booking confirmation
// showed as a red failure while it was simply waiting for her (2026-10-20
// new-tenant walk). A message is only "failed" when it really failed.
//
// "sent" still only means GreenAPI accepted the call; delivery_status is the
// honest arrival answer (migrations/whatsapp-delivery-status.sql).

/** A queued message whose automatic send may have gone out anyway (no answer / lost answer from GreenAPI). Same text as MAYBE_SENT_MARK. */
export function isMaybeSent(m) {
  return typeof m?.error_detail === "string" && m.error_detail.startsWith("maybe_sent:");
}

export function waStatusLabel(m) {
  const status = m && m.status;
  // The automatic send got no clear answer (lib/whatsapp.js MAYBE_SENT_MARK): the client may already have it (audit MD-10).
  if (status === "pending_manual" && isMaybeSent(m)) return { text: tr("⚠ ייתכן שכבר נשלחה · כדאי לבדוק בוואטסאפ לפני ששולחים שוב"), color: "var(--warning)" };
  if (status === "pending_manual") return { text: tr("⏳ ממתינה לשליחה ממך"), color: "var(--warning)" };
  if (status === "dismissed") return { text: tr("הוסרה מהרשימה בלי שליחה"), color: "var(--ink-3)" };
  if (status !== "sent") return { text: tr("✕ לא נשלחה"), color: "var(--danger)" };
  // Her tap on "שליחה" in the queue marks the row sent with no GreenAPI id: it opened in her own WhatsApp.
  if (!m.green_api_id && !m.delivery_status) return { text: tr("✓ נפתחה לשליחה בוואטסאפ שלך"), color: "var(--ink-3)" };
  if (m.delivery_status === "read") return { text: tr("✓✓ נקראה"), color: "var(--success)" };
  if (m.delivery_status === "delivered") return { text: tr("✓✓ הגיעה"), color: "var(--success)" };
  if (m.delivery_status === "undelivered") return { text: tr("⚠ לא הגיעה"), color: "var(--danger)" };
  return { text: tr("✓ נמסרה לוואטסאפ · אין אישור הגעה"), color: "var(--ink-3)" };
}

/** Hebrew names for message_type, including the automatic kinds the smart reminders write. */
export const WA_TYPE_LABELS = {
  reminder: "תזכורת", confirmation: "אישור הגעה", booking_confirm: "אישור תור",
  owner_alert: "התראת תור", reminder_failure: "דוח תזכורות", skin_report: "דוח עור",
  skin_lead_alert: "פנייה מהסורק", slot_offer: "הצעת תור", lead_bulk: "הודעה לפניות",
  comeback: "חזרנו לעבוד", auto_winback: "החזרת לקוחה", auto_review: "בקשת ביקורת",
  auto_birthday: "ברכת יום הולדת", auto_greeting_birthday: "ברכת יום הולדת", auto_greeting_anniversary: "ברכת שנה אצלי", auto_greeting_holiday: "ברכת חג", auto_package_done: "סיום חבילה", auto_package_expiring: "תוקף חבילה",
  auto_rebook: "תזכורת לתור הבא", marketing_optout_ack: "אישור הסרה מהרשימה", ai_agent_reply: "תשובת בוט",
  cancel_notice: "ביטול תור",
  general: "כללי",
};

/**
 * Did this message NOT reach the client? Either the send itself failed (status 'failed'), or GreenAPI accepted it and then
 * reported it undelivered (delivery_status 'undelivered': no WhatsApp on the number, blocked, a logged-out session). Stage 2
 * (2026-12-28): the Today card used to list only the first kind, so a reminder that "went out" and never arrived stayed
 * invisible unless she opened the log. Queued (pending_manual) and dismissed rows are not failures: they wait for her.
 */
export function didNotReachClient(m) {
  if (!m) return false;
  if (m.status === "failed") return true;
  return m.status === "sent" && m.delivery_status === "undelivered";
}
