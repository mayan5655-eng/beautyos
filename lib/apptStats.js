// lib/apptStats.js
//
// ONE rule for "how many appointments" on every owner screen (Today, Insights, the 6-month chart, the month card),
// 2026-12-28. Before this each screen filtered on its own: the Today header counted cancelled visits, the closing list did
// not, and the chart counted her personal events and parsed dates in UTC, so a 1st-of-the-month visit could land in the
// previous month. Revenue already has one source (liveReceipts + monthSummary in lib/till.ts); the chart's per-month sum
// now uses that same receiptsInMonth.
//
// The rule: a client appointment (not her own blocked time, lib/calendarKind.ts) that was not cancelled. A no-show stays
// counted: the time was booked and held for her, which is what "appointments" measures; the no-show rate is its own number.

import { isClientAppointment } from "./calendarKind.ts";
import { receiptsInMonth, totalsOf } from "./till.ts";

/** Counted as an appointment on every screen. */
export function countsAsAppointment(a) {
  return !!a && isClientAppointment(a) && a.confirmation_status !== "cancelled";
}

/** "YYYY-MM-DD" (as stored) is in this local month? `month` is 0-based like Date.getMonth(). String math, never UTC. */
export function dateInMonth(date, month, year) {
  const m = /^(\d{4})-(\d{2})-\d{2}/.exec(String(date || ""));
  return !!m && Number(m[1]) === year && Number(m[2]) - 1 === month;
}

export const apptsOn = (list, date) => (list || []).filter((a) => countsAsAppointment(a) && a.date === date);
export const apptsBetween = (list, from, to) => (list || []).filter((a) => countsAsAppointment(a) && a.date && a.date >= from && a.date <= to);
export const apptsInMonth = (list, month, year) => (list || []).filter((a) => countsAsAppointment(a) && dateInMonth(a.date, month, year));

/**
 * The last `n` months, oldest first: { month, year, count, revenue }. Count by the rule above, revenue from live
 * (not voided) receipts by the same month filter the month card uses, so the chart's last bar equals the card.
 */
export function monthlySeries(appointments, liveReceipts, now = new Date(), n = 6) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const month = d.getMonth(), year = d.getFullYear();
    out.push({ month, year, count: apptsInMonth(appointments, month, year).length, revenue: totalsOf(receiptsInMonth(liveReceipts || [], month, year)).total });
  }
  return out;
}
