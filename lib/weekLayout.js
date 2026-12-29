// lib/weekLayout.js
//
// The pure half of the week calendar (app/WeekGrid.jsx), pulled out of app/beautyos.jsx so it can be computed ONCE per
// change of the appointments instead of on every render of the dashboard (2026-12-28 performance pass).
//
// What was slow: every render of the dashboard (and it re-renders every minute, and on every keystroke in any modal)
// rebuilt the week: each of the seven day headers filtered ALL appointments for its date, each of the seven columns
// filtered them again to lay out lanes, getWeekDates() made a new array so the week-axis useMemo never hit, and the
// grid itself (seven columns of half-hour rules plus the cards) was re-rendered whole. Now:
//   * groupByDate()  - one pass over the appointments, a Map from date to that day's rows (useMemo on appointments);
//   * layLanes()     - one day's lanes, from that day's rows only;
//   * weekAxisRange()- the week's axis from the seven days' rows, not from every appointment ever loaded;
//   * sameRows()     - lets a day whose rows did not change keep its previous layout object, so React.memo on its
//                      column skips it.

// Pixels per 30-minute row in the week grid. 28 gives a 60-minute appointment 56px - enough for a name plus one detail
// line at 62px wide.
export const WK_ROW_H = 28;

/** Map date ("YYYY-MM-DD") -> the appointments on it, in their original order. One pass. */
export function groupByDate(appointments) {
  const m = new Map();
  for (const a of appointments || []) {
    if (!a || !a.date) continue;
    let list = m.get(a.date);
    if (!list) { list = []; m.set(a.date, list); }
    list.push(a);
  }
  return m;
}

/**
 * One day's appointments, each with a lane so overlaps sit side by side.
 *
 * Classic interval packing: an appointment takes the first lane whose previous occupant has already ended.
 * Non-overlapping appointments all reuse lane 0 and get the full column; only genuine overlaps split it.
 * `rows` must already be filtered to the ones with a start time (and to the staff filter); they are sorted here.
 *
 * @returns {{ list: any[], laid: { appt: any, s: number, e: number, lane: number }[], lanes: number }}
 */
export function layLanes(rows, startMinute, endMinute) {
  const list = [...(rows || [])].sort((a, b) => startMinute(a) - startMinute(b));
  const laid = [];
  for (const appt of list) {
    const s = startMinute(appt);
    const e = Math.max(endMinute(appt) ?? s + 30, s + 30); // never zero-height
    let lane = 0;
    while (laid.some((x) => x.lane === lane && x.e > s)) lane += 1;
    laid.push({ appt, s, e, lane });
  }
  const lanes = laid.reduce((m, x) => Math.max(m, x.lane + 1), 1);
  return { list, laid, lanes };
}

/**
 * The week axis: 30-minute rows over the working day, EXTENDED to cover any appointment in the displayed week that
 * falls outside those hours (clamping would hide it).
 * @param {string[]} dayKeys the seven dates
 */
export function weekAxisRange(dayKeys, byDate, startHour, endHour, startMinute, endMinute) {
  let lo = (startHour ?? 8) * 60;
  let hi = (endHour ?? 19) * 60;
  for (const ds of dayKeys) {
    for (const a of byDate.get(ds) || []) {
      const s = startMinute(a);
      if (s === null || s === undefined) continue;
      const e = endMinute(a) ?? s + 60;
      if (s < lo) lo = s;
      if (e > hi) hi = e;
    }
  }
  lo = Math.floor(lo / 30) * 30;
  hi = Math.ceil(hi / 30) * 30;
  if (hi <= lo) hi = lo + 30;
  return { lo, hi, rows: (hi - lo) / 30 };
}

/** The earliest start in the week, or null - where the grid scrolls to when it opens. */
export function firstStartInWeek(dayKeys, byDate, startMinute) {
  let first = null;
  for (const ds of dayKeys) {
    for (const a of byDate.get(ds) || []) {
      const s = startMinute(a);
      if (s === null || s === undefined) continue;
      if (first === null || s < first) first = s;
    }
  }
  return first;
}

/** Same rows, same objects, same order: the day did not change. */
export function sameRows(a, b) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
