// The week calendar's pure geometry (lib/weekLayout.js) and the memoization that keeps the grid from being rebuilt on
// every dashboard render (app/WeekGrid.jsx, 2026-12-28 performance pass).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (p: string) => readFileSync(p, 'utf8');
const { groupByDate, layLanes, weekAxisRange, firstStartInWeek, sameRows, WK_ROW_H } = await import('./lib/weekLayout.js');

let n = 0;
const ok = () => { n++; };
const sm = (a: any) => (a.start ?? null);
const em = (a: any) => (a.start == null ? null : a.start + (a.dur ?? 60));

// groupByDate: one pass, original order kept, rows without a date skipped.
const A = { id: 1, date: '2026-12-28', start: 600 };
const B = { id: 2, date: '2026-12-29', start: 540 };
const C = { id: 3, date: '2026-12-28', start: 540 };
const by = groupByDate([A, B, null, { id: 9 }, C]);
assert.deepEqual([...by.keys()], ['2026-12-28', '2026-12-29']); ok();
assert.deepEqual(by.get('2026-12-28'), [A, C]); ok();
assert.equal(groupByDate(undefined).size, 0); ok();

// layLanes: sorted by start; overlaps get side-by-side lanes; back-to-back reuses lane 0; never zero height.
{
  const r = layLanes([
    { id: 'a', start: 600, dur: 60 },   // 10:00-11:00
    { id: 'b', start: 630, dur: 60 },   // 10:30 overlaps a
    { id: 'c', start: 660, dur: 30 },   // 11:00 a ended -> lane 0
    { id: 'd', start: 540, dur: 0 },    // 09:00, zero minutes -> 30
  ], sm, em);
  assert.deepEqual(r.list.map((x: any) => x.id), ['d', 'a', 'b', 'c']); ok();
  assert.deepEqual(r.laid.map((x: any) => [x.appt.id, x.lane]), [['d', 0], ['a', 0], ['b', 1], ['c', 0]]); ok();
  assert.equal(r.lanes, 2); ok();
  assert.equal(r.laid[0].e - r.laid[0].s, 30); ok();
  assert.equal(layLanes([], sm, em).lanes, 1, 'an empty day is one full-width lane'); ok();
  const input = [{ id: 'x', start: 700 }, { id: 'y', start: 600 }];
  layLanes(input, sm, em);
  assert.deepEqual(input.map((x) => x.id), ['x', 'y'], 'the caller\'s array is not reordered'); ok();
}

// weekAxisRange: working hours, stretched to cover the week's appointments only, snapped to half hours.
{
  const days = ['2026-12-27', '2026-12-28'];
  const m = groupByDate([
    { date: '2026-12-28', start: 7 * 60 + 15, dur: 30 },   // 07:15 before opening
    { date: '2026-12-27', start: 19 * 60 + 40, dur: 30 },  // ends 20:10 after closing
    { date: '2027-01-05', start: 5 * 60 },                 // another week: ignored
    { date: '2026-12-28', start: null },                   // no start: ignored
  ]);
  assert.deepEqual(weekAxisRange(days, m, 8, 19, sm, em), { lo: 420, hi: 1230, rows: 27 }); ok();
  assert.deepEqual(weekAxisRange(days, new Map(), undefined, undefined, sm, em), { lo: 480, hi: 1140, rows: 22 }); ok();
  assert.deepEqual(weekAxisRange([], new Map(), 10, 10, sm, em), { lo: 600, hi: 630, rows: 1 }); ok();
  assert.equal(firstStartInWeek(days, m, sm), 435); ok();
  assert.equal(firstStartInWeek(['2026-12-30'], m, sm), null); ok();
}

// sameRows: identity per element, so an unchanged day keeps its layout object.
assert.equal(sameRows([A, C], [A, C]), true); ok();
assert.equal(sameRows([A, C], [A, { ...C }]), false, 'an edited appointment is a new object'); ok();
assert.equal(sameRows([A], [A, C]), false); ok();
assert.equal(sameRows(null, []), false); ok();
assert.equal(WK_ROW_H, 28); ok();

// The dashboard: weekDates per week (not per render), one grouping per change, the grid memoized with stable props.
const app = rd('app/beautyos.jsx');
assert.match(app, /const weekDates = useMemo\(\(\) => getWeekDates\(weekStart\), \[weekStartKey\]\);/); ok();
assert.match(app, /const apptsByDate = useMemo\(\(\) => groupByDate\(appointments\), \[appointments\]\);/); ok();
assert.match(app, /const weekDays = useMemo\(\(\) => \{/); ok();
assert.doesNotMatch(app, /appointments\.filter\(a=>a\.date===formatDate\(d\)\)/, 'no per-header filter of every appointment'); ok();
assert.doesNotMatch(app, /appointments\s*\.filter\(a => a\.date === ds && startMinute/, 'no per-day filter of every appointment'); ok();
for (const cb of ['weekOnOpenDay', 'weekOnNewOnDate', 'weekOnSlot', 'weekOnAppt']) assert.match(app, new RegExp(`const ${cb}\\s*= useCallback\\(`));
ok();
assert.match(app, /<WeekGrid days=\{weekDays\} axis=\{weekAxis\} pc=\{pc\} pcDeep=\{pcDeep\} scrollRef=\{weekScrollRef\} lang=\{uiLang\}/); ok();
const grid = rd('app/WeekGrid.jsx');
assert.match(grid, /const WeekDayColumn = memo\(function WeekDayColumn/); ok();
assert.match(grid, /export default memo\(WeekGrid\);/); ok();

console.log(`${n} checks passed`);
