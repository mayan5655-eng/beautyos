// lib/closeDay.js
//
// "סגירת יום": one sheet at the end of her day (2026-12-28), from what the dashboard already holds plus the message log
// she can already open (GET /api/messages). Pure: the caller passes the lists and endMinute (lib/apptTime).
//   1. Today in the till: what she took (live receipts only, the same set as the till and the month card).
//   2. Visits with no payment recorded yet (lib/closingList.js unpaidVisits, the same rule as "לפני שהולכים הביתה").
//      Worded "no payment recorded", never "did not pay": a package or a transfer she has not logged looks the same.
//   3. Tomorrow: how many, how many confirmed, who has not confirmed (lib/apptStats.js counting rule).
//   4. Reminders and booking confirmations still waiting for her tap in the manual queue (pending_manual). These are
//      NOT marketing: an opt-out never removes them (lib/marketingConsent.js), so they always appear here.
//   5. Today's messages to clients: sent / waiting / failed. Messages to her (alerts, reports) are not counted.

import { unpaidVisits, joinNames } from "./closingList.js";
import { apptsOn } from "./apptStats.js";
import { receiptsOnDay, totalsOf, localDayKey } from "./till.ts";

const pad = (n) => String(n).padStart(2, "0");
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Messages about a visit that keep coming whatever the client chose about marketing. */
export const SERVICE_MESSAGE_TYPES = new Set(["reminder", "booking_confirm", "reminder_manual", "intake", "reschedule", "cancel"]);
/** Messages to her, not to a client. */
const OWNER_TYPES = new Set(["invariants", "owner_alert", "owner_evening", "owner_digest", "weekly_report", "monthly_report", "watchdog", "ops"]);

export function buildCloseDay({ appointments, liveReceipts, pending, log, now, endMinute }) {
  const today = isoDay(now);
  const tomorrow = isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));

  const takings = totalsOf(receiptsOnDay(liveReceipts || [], today));
  const unpaid = unpaidVisits({ appointments, receipts: liveReceipts, now, endMinute });

  const tmr = apptsOn(appointments, tomorrow);
  const confirmed = tmr.filter((a) => a.confirmation_status === "confirmed");
  const unconfirmed = tmr.filter((a) => a.confirmation_status !== "confirmed");

  const waiting = (pending || []).filter((m) => m && m.status === "pending_manual" && SERVICE_MESSAGE_TYPES.has(String(m.message_type || "")));

  const todays = (log || []).filter((m) => m && localDayKey(m.created_at) === today && !OWNER_TYPES.has(String(m.message_type || "")));
  const messages = {
    sent: todays.filter((m) => m.status === "sent" || m.status === "delivered" || m.status === "read").length,
    waiting: todays.filter((m) => m.status === "pending_manual").length,
    failed: todays.filter((m) => m.status === "failed").length,
  };

  const todos = (unpaid.length ? 1 : 0) + (unconfirmed.length ? 1 : 0) + (waiting.length ? 1 : 0) + (messages.failed ? 1 : 0);
  return {
    takings: { total: takings.total, count: takings.count },
    unpaid,
    unpaidNames: joinNames(unpaid.map((a) => a.name)),
    tomorrow: { count: tmr.length, confirmed: confirmed.length, unconfirmedNames: joinNames(unconfirmed.map((a) => a.name)), unconfirmed: unconfirmed.length },
    remindersWaiting: waiting.length,
    messages,
    allClear: todos === 0,
  };
}
