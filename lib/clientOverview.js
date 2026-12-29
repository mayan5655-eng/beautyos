// lib/clientOverview.js
//
// One consistent picture of a client on her card (2026-12-28): her visits, what she paid, her packages and gift vouchers,
// and what she agreed to, in one place instead of five tabs that each count differently. Pure: the caller passes what the
// dashboard already holds. The same rules as the rest of the app:
//   visits      lib/apptStats.js (her client appointments, cancelled not counted)
//   paid        live receipts (voids removed) with her client_id, as the client list's total
//   marketing   lib/marketingConsent.js marketingStatus. An opt-out stops MARKETING only; reminders and booking
//               confirmations keep coming, and the line says so, so she never thinks a reminder will be missed.
//   vouchers    gift vouchers SHE bought (buyer_phone), still active with a balance: a gift she can be reminded of.

import { countsAsAppointment } from "./apptStats.js";
import { marketingStatus } from "./marketingConsent.js";
import { phoneVariants } from "./clientData.ts";

const pad = (n) => String(n).padStart(2, "0");
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const MARKETING_LINE = {
  consent: "מאשרת עדכונים ומבצעים",
  opted_out: "ביקשה לא לקבל עדכונים ומבצעים. תזכורות ואישורי תור ממשיכים להגיע.",
  none: "לא אישרה עדכונים ומבצעים. תזכורות ואישורי תור מגיעים כרגיל.",
};

export function buildClientOverview({ client, appointments, liveReceipts, packages, vouchers, scans, now = new Date() }) {
  const id = String(client?.id ?? "");
  const today = isoDay(now);
  const mine = (appointments || []).filter((a) => String(a.client_id) === id && countsAsAppointment(a))
    .sort((a, b) => (a.date + String(a.start_minute ?? "")).localeCompare(b.date + String(b.start_minute ?? "")));
  const past = mine.filter((a) => a.date < today || (a.date === today && a.confirmation_status !== "pending"));
  const next = mine.find((a) => a.date >= today && !past.includes(a)) || null;
  const noShows = past.filter((a) => a.confirmation_status === "no_show").length;

  const paid = (liveReceipts || []).filter((r) => String(r.client_id) === id);
  const paidTotal = paid.reduce((s, r) => s + (Number(r.amount) || 0), 0);

  const pkgs = (packages || []).filter((p) => String(p.client_id) === id && p.active)
    .map((p) => ({ id: p.id, service: p.service, left: Math.max(0, (Number(p.total_sessions) || 0) - (Number(p.used_sessions) || 0)), total: Number(p.total_sessions) || 0, expires: p.expires_at || null }));

  const phones = new Set(phoneVariants(client?.phone));
  const gv = (vouchers || []).filter((v) => v && v.status === "active" && !v.voided_at && Number(v.balance) > 0
    && phoneVariants(v.buyer_phone).some((x) => phones.has(x)))
    .map((v) => ({ id: v.id, code: v.code, balance: Number(v.balance), recipient: v.recipient_name || "", expires: v.expires_at || null }));

  const ms = marketingStatus(client);
  return {
    visits: past.length - noShows,
    noShows,
    lastVisit: past.length ? past[past.length - 1].date : null,
    nextVisit: next ? { date: next.date, start_minute: next.start_minute, service: next.service } : null,
    paidTotal,
    packages: pkgs,
    vouchers: gv,
    scans: (scans || []).filter((s) => String(s.client_id) === id).length,
    marketing: { status: ms, line: MARKETING_LINE[ms] },
  };
}
