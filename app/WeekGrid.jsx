"use client";
// app/WeekGrid.jsx
//
// The week calendar's grid (day headers, hour axis, seven day columns of positioned appointment blocks), moved out of
// app/beautyos.jsx unchanged in look and behaviour (2026-12-28 performance pass).
//
// Why a component of its own: the dashboard re-renders every minute (the clock-driven cards) and on every keystroke in
// any of its modals, and each of those renders rebuilt the whole week - seven columns of half-hour rules plus every
// card. Here the grid and each day column are React.memo: everything they draw is computed once in beautyos.jsx with
// useMemo (lib/weekLayout.js), and every callback they receive is stable, so a render that changed nothing in the week
// does not touch the grid, and an edit to one day re-renders that day's column only.
//
// ONE implementation for phone and desktop. It used to be two - an hour-cell grid for desktop and a chip strip for
// phones - which is how the same bug gets fixed twice and then diverges. The axis column is 34px and the seven days
// share what is left, so 440px is enough without horizontal scroll: names truncate rather than forcing the column
// wider. In RTL the first grid column renders on the RIGHT, which is where the hour axis belongs.
//
// Props (all stable between renders unless the week itself changed):
//   days    seven day objects from beautyos.jsx weekDays: { key, date, isToday, isClosed, hasCancel, dayShort, dayName,
//           dh, lanes, cards: [{ appt, s, e, lane, color, staffColor, staffName, subtitle, tightGap }] }
//   axis    { lo, hi, rows } (lib/weekLayout.js weekAxisRange)
//   onOpenDay(date) onNewOnDate(date) onSlot(date, minute) onAppt(appt)
//   lang    the language on screen; only there so a language switch re-renders the memoized grid.

import { memo } from "react";
import { tr } from "@/lib/i18n/tr";
import { fmtTime } from "@/lib/apptTime";
import { isAllDay } from "@/lib/calendarKind";
import { WK_ROW_H } from "@/lib/weekLayout";

// eslint-disable-next-line no-unused-vars -- lang: only a memo key, so a language switch redraws the column's words
const WeekDayColumn = memo(function WeekDayColumn({ day, di, axis, onSlot, onAppt, lang }) {
  const { date, dh, lanes, cards } = day;
  return (
    <div
      onClick={e => {
        // Empty space books at the half hour under the tap.
        const rect = e.currentTarget.getBoundingClientRect();
        const row = Math.floor((e.clientY - rect.top) / WK_ROW_H);
        onSlot(date, axis.lo + Math.max(0, row) * 30);
      }}
      style={{ position: "relative", height: axis.rows * WK_ROW_H, borderRight: di < 6 ? "1px solid var(--line)" : "none", cursor: "pointer" }}>

      {/* Half-hour rules, and shading for the hours this day is not open. The shading is informational: the slot is
          still bookable, because she does take the occasional appointment outside her posted hours. */}
      {Array.from({ length: axis.rows }).map((_, r) => {
        const m = axis.lo + r * 30;
        const open = !!dh && m >= dh.open * 60 && m < dh.close * 60;
        return (
          <div key={r} style={{ position: "absolute", top: r * WK_ROW_H, insetInlineStart: 0, insetInlineEnd: 0, height: WK_ROW_H, boxSizing: "border-box", borderBottom: m % 60 === 30 ? "1px dashed var(--surface-2)" : "1px solid var(--line)", background: open ? undefined : "repeating-linear-gradient(45deg,transparent,transparent 5px,rgba(122,90,136,0.05) 5px,rgba(122,90,136,0.05) 10px)" }} />
        );
      })}

      {cards.map(({ appt, s, e, lane, color, staffColor, staffName, subtitle, tightGap }) => {
        const top = (s - axis.lo) / 30 * WK_ROW_H;
        const h = Math.max(WK_ROW_H - 2, (e - s) / 30 * WK_ROW_H - 2);
        // Below ~46px there is only room for the name; the rest would clip mid-word, which reads worse than being absent.
        const compact = h < 46;
        const cancelled = appt.confirmation_status === "cancelled";
        return (
          <div key={appt.id} className="appt-card" title={`${appt.name}${subtitle ? " · " + subtitle : ""}${staffName ? " · " + staffName : ""} · ${isAllDay(appt) ? tr("כל היום") : `${fmtTime(s)}–${fmtTime(e)}`}${tightGap ? " · " + tr("אין רווח מהתור הקודם") : ""}`}
            onClick={ev => { ev.stopPropagation(); onAppt(appt); }}
            style={{ position: "absolute", top, height: h, insetInlineStart: `${(lane / lanes) * 100}%`, width: `calc(${100 / lanes}% - 2px)`, background: color, borderRadius: "var(--r-xs)", padding: "2px 4px", boxSizing: "border-box", overflow: "hidden", cursor: "pointer", opacity: cancelled ? 0.55 : 1, boxShadow: "var(--shadow-sm)", border: appt.confirmation_status === "confirmed" ? "1.5px solid var(--success)" : cancelled ? "1.5px solid var(--danger)" : "1.5px solid rgba(255,255,255,0.35)", ...(staffColor ? { borderInlineStart: `5px solid ${staffColor}` } : {}) }}>
            {tightGap && <span aria-hidden style={{ position: "absolute", top: 2, insetInlineEnd: 2, fontSize: 10, lineHeight: 1, filter: "drop-shadow(0 1px 1px rgba(0,0,0,0.5))" }}>⏱</span>}
            <p style={{ fontSize: "var(--t-sm)", fontWeight: 700, color: "var(--surface)", textShadow: "0 1px 2px rgba(0,0,0,0.35)", lineHeight: 1.2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{appt.name}</p>
            {!compact && (<>
              <p style={{ fontSize: "var(--t-xs)", color: "rgba(255,255,255,0.92)", lineHeight: 1.2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{subtitle}</p>
              <p style={{ fontSize: "var(--t-xs)", color: "rgba(255,255,255,0.85)", lineHeight: 1.2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{isAllDay(appt) ? tr("כל היום") : tr("עד {0}", [fmtTime(e)])}</p>
            </>)}
          </div>
        );
      })}
    </div>
  );
});

function WeekGrid({ days, axis, pc, pcDeep, scrollRef, onOpenDay, onNewOnDate, onSlot, onAppt, lang }) {
  return (
    <div ref={scrollRef} style={{ maxHeight: "72vh", overflowY: "auto", overflowX: "hidden", WebkitOverflowScrolling: "touch", paddingBottom: 64 }}>

      {/* Day headers. Sticky, so they stay readable while the hours scroll under them. */}
      <div style={{ display: "grid", gridTemplateColumns: "34px repeat(7,1fr)", position: "sticky", top: 0, zIndex: 3, borderBottom: "1px solid var(--line)", background: "linear-gradient(100deg,var(--lavender-100),var(--surface))" }}>
        <div />
        {days.map((d, i) => (
          <div key={i} onClick={() => onOpenDay(d.date)} title={tr("יום {0}", [d.dayName])}
            style={{ padding: "7px 2px", textAlign: "center", cursor: "pointer", borderRight: i < 6 ? "1px solid var(--line)" : "none", background: d.isToday ? "var(--pc-tint)" : undefined, boxShadow: d.isToday ? `inset 0 -2px 0 ${pc}` : undefined }}>
            <p style={{ fontSize: "var(--t-sm)", color: d.isToday ? pcDeep : "var(--ink-3)", fontWeight: d.isToday ? 700 : 600 }}>{d.dayShort}</p>
            <p style={{ fontFamily: "var(--font-frank),'Frank Ruhl Libre',serif", fontSize: "var(--t-lg)", fontWeight: 700, color: d.isToday ? pc : "var(--ink)", lineHeight: 1.25 }}>{d.date.getDate()}</p>
            {d.isClosed && <p style={{ fontSize: "var(--t-xs)", color: "var(--ink-3)", fontWeight: 700 }}>{tr("סגור")}</p>}
            {d.hasCancel && <p style={{ fontSize: "var(--t-xs)", color: "var(--danger)", fontWeight: 600 }}>{tr("ביטול")}</p>}
            {/* Booking without hunting for empty space, and the only booking affordance on a phone. */}
            <button aria-label={tr("תור חדש ליום {0}", [d.dayName])} title={tr("תור חדש")}
              onClick={e => { e.stopPropagation(); onNewOnDate(d.date); }}
              className="tap44" style={{ marginTop: 2, width: 20, height: 20, borderRadius: "50%", border: "none", background: "var(--pc-tint)", color: pcDeep, fontSize: "var(--t-sm)", lineHeight: 1, cursor: "pointer", fontFamily: "inherit", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>+</button>
          </div>
        ))}
      </div>

      {/* Axis + seven day columns. Same template as the header, so the columns line up. */}
      <div style={{ display: "grid", gridTemplateColumns: "34px repeat(7,1fr)" }}>

        {/* Hour axis. A label on each full hour only; the half-hour rows are still there, just unlabelled. */}
        <div style={{ position: "relative", height: axis.rows * WK_ROW_H, borderLeft: "1px solid var(--line)" }}>
          {Array.from({ length: axis.rows }).map((_, r) => {
            const m = axis.lo + r * 30;
            if (m % 60 !== 0) return null;
            return (
              <div key={r} style={{ position: "absolute", top: r * WK_ROW_H - 1, insetInlineStart: 0, insetInlineEnd: 2, textAlign: "center", fontFamily: "var(--font-frank),'Frank Ruhl Libre',serif", fontSize: "var(--t-xs)", color: "var(--ink-3)", fontWeight: 600 }}>{fmtTime(m)}</div>
            );
          })}
        </div>

        {days.map((day, di) => (
          <WeekDayColumn key={di} day={day} di={di} axis={axis} onSlot={onSlot} onAppt={onAppt} lang={lang} />
        ))}
      </div>
    </div>
  );
}

export default memo(WeekGrid);
