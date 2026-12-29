"use client";
// "סגירת יום" (2026-12-28): the whole end of her day on one sheet, opened from the evening card "לפני שהולכים הביתה".
// Everything is computed by lib/closeDay.js from lists the dashboard already holds, plus today's message log (GET /api/messages,
// her own tenant only). It reads; it sends nothing. Each line that needs her has ONE button that opens the place she acts in.
//
// The referral line (invite another cosmetician) shows only while NEXT_PUBLIC_REFERRALS is on and /api/referrals/me gives a
// real share link: never in the demo, never as a promise of something that is off.
//
// "מה קלמיה עשתה בשבילך החודש" (stage 9 ROI, 2026-12-29): the month's value under the day, from the SAME lib/monthValue.ts lines
// as the home money card (cancelled slots taken again through an offer link, self-booked visits and what they paid, WhatsApp
// confirmations, new clients). Not a second set of numbers, nothing estimated; no lines = no section.

import { useEffect, useMemo, useState } from "react";
import Sheet from "./Sheet";
import { tr, trv } from "@/lib/i18n/tr";
import { monthValue, monthOf, monthValueLines, prevMonth } from "@/lib/monthValue";
import { buildCloseDay } from "@/lib/closeDay";
import { referralsEnabled } from "@/lib/referral";

const money = (n) => `₪${Math.round(Number(n) || 0).toLocaleString("en-US")}`;

function Row({ testid, ok, title, detail, action }) {
  return (
    <div data-testid={testid} style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 0", borderTop: "1px solid var(--line)" }}>
      <span aria-hidden="true" style={{ flexShrink: 0, width: 22, height: 22, borderRadius: "50%", display: "grid", placeItems: "center", fontSize: "var(--t-xs)", fontWeight: 700, background: ok ? "var(--success-bg, #E4EFE6)" : "var(--warning-bg, #FBEDE9)", color: ok ? "var(--success)" : "var(--warning)" }}>{ok ? "✓" : "!"}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: "var(--t-md)", color: "var(--ink)", margin: 0, fontWeight: 600 }}>{title}</p>
        {detail && <p style={{ fontSize: "var(--t-sm)", color: "var(--ink-2)", margin: "2px 0 0", lineHeight: 1.5 }}>{detail}</p>}
      </div>
      {action}
    </div>
  );
}

export default function CloseDaySheet({ onClose, appointments, allAppointments, clients, liveReceipts, pending, endMinute, onOpenQueue, onOpenCashier, onOpenTomorrow }) {
  const [log, setLog] = useState(null);
  const [ref, setRef] = useState(null);
  const [filled, setFilled] = useState(0);

  useEffect(() => {
    let live = true;
    fetch("/api/messages", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (live) setLog(j?.success ? j.messages || [] : []); }).catch(() => { if (live) setLog([]); });
    fetch(`/api/month-value?month=${monthOf(new Date())}`, { cache: "no-store" }).then((r) => r.json()).then((j) => { if (live && j?.success) setFilled(Number(j.filled) || 0); }).catch(() => {});
    if (referralsEnabled()) {
      fetch("/api/referrals/me", { cache: "no-store" }).then((r) => r.json()).then((j) => { if (live && j?.success && j.ready && !j.demo && !j.blocked && j.share) setRef(j); }).catch(() => {});
    }
    return () => { live = false; };
  }, []);

  const now = useMemo(() => new Date(), []);
  const d = useMemo(() => buildCloseDay({ appointments, liveReceipts, pending, log: log || [], now, endMinute }), [appointments, liveReceipts, pending, log, now, endMinute]);
  // Against the same days of last month (1..today), so a month in progress is never compared with a whole one.
  const roi = useMemo(() => {
    if (!clients) return [];
    const src = { appointments: allAppointments || appointments, receipts: liveReceipts, clients };
    const month = monthOf(now);
    return monthValueLines({ ...monthValue({ ...src, month }), filled }, monthValue({ ...src, month: prevMonth(month), throughDay: now.getDate() }));
  },
    [allAppointments, appointments, liveReceipts, clients, now, filled]);
  const btn = { padding: "7px 13px", fontSize: "var(--t-sm)", flexShrink: 0 };

  return (
    <Sheet open onClose={onClose} width={440} zIndex={4000} title={tr("סגירת יום")}>
      <div data-testid="close-day" style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ background: "var(--surface-2)", borderRadius: "var(--r-md)", padding: "14px 16px", marginBottom: 6, textAlign: "center" }}>
          <p style={{ fontSize: "var(--t-sm)", color: "var(--ink-2)", margin: 0 }}>{tr("נכנס היום לקופה")}</p>
          <p className="serif" style={{ fontSize: "var(--t-3xl, 32px)", fontWeight: 600, color: "var(--ink)", margin: "2px 0 0" }}><bdi dir="ltr">{money(d.takings.total)}</bdi></p>
          <p style={{ fontSize: "var(--t-xs)", color: "var(--ink-3)", margin: "2px 0 0" }}>{d.takings.count === 1 ? tr("תשלום אחד") : tr("{0} תשלומים", [d.takings.count])}</p>
        </div>

        <Row testid="close-day-unpaid" ok={!d.unpaid.length}
          title={d.unpaid.length ? tr("{0} ביקורים בלי תשלום רשום", [d.unpaid.length]) : tr("כל הביקורים של היום רשומים בקופה")}
          detail={d.unpaid.length && !(onOpenCashier && d.unpaid.length <= 3) ? d.unpaidNames : null}
          action={d.unpaid.length === 1 && onOpenCashier ? <button className="primary-btn" style={btn} onClick={() => onOpenCashier(d.unpaid[0])}>{tr("לרשום תשלום")}</button> : null} />
        {/* Two or three unpaid visits: one line each with its own button, so she records them without hunting through the calendar. */}
        {onOpenCashier && d.unpaid.length > 1 && d.unpaid.length <= 3 && (
          <div data-testid="close-day-unpaid-list" style={{ padding: "0 32px 8px 0" }}>
            {d.unpaid.map((a) => (
              <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "5px 0" }}>
                <p style={{ flex: 1, margin: 0, fontSize: "var(--t-sm)", color: "var(--ink-2)" }}>{a.name}{a.service ? ` · ${a.service}` : ""}</p>
                <button className="ghost-btn" style={btn} onClick={() => onOpenCashier(a)}>{tr("לרשום תשלום")}</button>
              </div>
            ))}
          </div>
        )}

        <Row testid="close-day-tomorrow" ok={!d.tomorrow.unconfirmed}
          title={d.tomorrow.count === 0 ? tr("מחר אין תורים") : tr("מחר: {0} תורים, {1} אישרו הגעה", [d.tomorrow.count, d.tomorrow.confirmed])}
          detail={d.tomorrow.unconfirmed ? tr("עוד לא אישרו: {0}", [d.tomorrow.unconfirmedNames]) : null}
          action={d.tomorrow.unconfirmed && onOpenTomorrow ? <button className="ghost-btn" style={btn} onClick={onOpenTomorrow}>{tr("ליומן של מחר")}</button> : null} />

        <Row testid="close-day-reminders" ok={!d.remindersWaiting}
          title={d.remindersWaiting ? tr("{0} תזכורות ואישורים מחכים לשליחה שלך", [d.remindersWaiting]) : tr("אין תזכורות שמחכות לך")}
          detail={d.remindersWaiting ? tr("הן לא נשלחות לבד. תזכורות נשלחות גם ללקוחות שביקשו לא לקבל דיוור.") : null}
          action={d.remindersWaiting && onOpenQueue ? <button className="primary-btn" style={btn} onClick={onOpenQueue}>{tr("לשליחה")}</button> : null} />

        <Row testid="close-day-messages" ok={!d.messages.failed}
          title={log === null ? tr("בודקת את ההודעות של היום…") : tr("הודעות היום ללקוחות: {0} נשלחו", [d.messages.sent])}
          detail={log === null ? null : [d.messages.waiting ? tr("{0} מחכות", [d.messages.waiting]) : "", d.messages.failed ? tr("{0} לא יצאו", [d.messages.failed]) : ""].filter(Boolean).join(" · ") || null} />

        {d.allClear && log !== null && (
          <p data-testid="close-day-clear" style={{ fontSize: "var(--t-md)", color: "var(--ink-2)", textAlign: "center", margin: "14px 0 0" }}>{tr("הכול סגור להיום. אפשר ללכת הביתה 🌸")}</p>
        )}

        {roi.length > 0 && (
          <div data-testid="close-day-roi" style={{ marginTop: 16, padding: "12px 14px", borderRadius: "var(--r-md)", background: "var(--surface-2)" }}>
            <p style={{ fontSize: "var(--t-sm)", fontWeight: 700, color: "var(--ink)", margin: "0 0 6px" }}>{tr("מה קלמיה עשתה בשבילך החודש")}</p>
            {roi.map((l) => (
              <p key={l.key} style={{ fontSize: "var(--t-sm)", color: "var(--ink-2)", margin: "3px 0", lineHeight: 1.5 }}><b style={{ color: "var(--ink)" }}><bdi>{l.big}</bdi></b> {trv(l.text)}{l.was && <span style={{ color: "var(--ink-3)" }}> {tr("(באותם ימים בחודש שעבר: {0})", [l.was])}</span>}</p>
            ))}
          </div>
        )}

        {ref && (
          <div data-testid="close-day-referral" style={{ marginTop: 16, padding: "12px 14px", borderRadius: "var(--r-md)", border: "1px solid var(--line)", display: "flex", alignItems: "center", gap: 10 }}>
            <p style={{ flex: 1, margin: 0, fontSize: "var(--t-sm)", color: "var(--ink-2)", lineHeight: 1.5 }}>{tr("מכירה קוסמטיקאית או מניקוריסטית שתשמח לסדר כזה? אפשר לשלוח לה הזמנה.")}</p>
            <a href={ref.share} target="_blank" rel="noreferrer" className="wa-btn" style={{ ...btn, minHeight: 40, display: "inline-flex", alignItems: "center" }}>{tr("להזמין חברה")}</a>
          </div>
        )}
      </div>
    </Sheet>
  );
}
