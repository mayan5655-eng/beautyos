// lib/personalReplace.js
//
// How an edited personal event (blocked time) reaches its new dates WITHOUT ever deleting first.
//
// The bug (2026-12-28): moving a personal event to another date deleted the old row(s) and then inserted new ones. When
// the insert was refused (a client booked that slot meanwhile, a dropped connection) the event was gone and the time
// opened on her booking page. A restore-by-reinsert tried to put it back, and could fail the same way.
//
// Now an edit is planned as:
//   1. updates  - every existing row is UPDATED IN PLACE onto a wanted date: first the rows whose date is still wanted
//                 (a new time or title), then the rest moved onto the wanted dates that have no row yet;
//   2. inserts  - only the wanted dates left over (the event now spans more days than before);
//   3. deletes  - only the rows left over (it now spans fewer days), and only AFTER every update and insert succeeded.
// A move of a one-day block is therefore a single UPDATE: it either happens or the block stays where it was.
//
// Why the order cannot clash with itself: a row is moved only onto a date that no other row of this event is on, and
// the rows deleted at the end are on dates no longer wanted, so the no-overlap constraint never sees the event
// overlapping its own old rows.

/**
 * @param {{ id: any, date: string }[]} existing the event's current rows
 * @param {string[]} dates the wanted dates (any order; duplicates ignored)
 * @returns {{ updates: { row: any, date: string, moved: boolean }[], inserts: string[], deletes: any[] }}
 */
export function planPersonalReplace(existing, dates) {
  const wanted = [...new Set(dates || [])].sort();
  const rows = [...(existing || [])].sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id)));
  const updates = [];
  const used = new Set();
  const covered = new Set();
  for (const d of wanted) {
    const row = rows.find((r) => r.date === d && !used.has(r));
    if (row) { used.add(row); covered.add(d); updates.push({ row, date: d, moved: false }); }
  }
  const spare = rows.filter((r) => !used.has(r));
  const free = wanted.filter((d) => !covered.has(d));
  const pair = Math.min(spare.length, free.length);
  for (let i = 0; i < pair; i++) updates.push({ row: spare[i], date: free[i], moved: true });
  return { updates, inserts: free.slice(pair), deletes: spare.slice(pair) };
}
