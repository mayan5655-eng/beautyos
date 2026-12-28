// Editing a personal event (blocked time) and moving it to another date never deletes before it has written: the rows
// are updated in place, extra dates inserted, and leftover rows deleted only after everything else succeeded
// (lib/personalReplace.js, app/beautyos.jsx handleSavePersonal). 2026-12-28.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (p: string) => readFileSync(p, 'utf8');
const { planPersonalReplace } = await import('./lib/personalReplace.js');

let n = 0;
const ok = () => { n++; };
const ids = (p: any) => ({
  updates: p.updates.map((u: any) => [u.row.id, u.date, u.moved]),
  inserts: p.inserts,
  deletes: p.deletes.map((r: any) => r.id),
});

// A one-day block moved to another date: ONE update, nothing deleted, nothing inserted.
assert.deepEqual(ids(planPersonalReplace([{ id: 'a', date: '2026-12-28' }], ['2026-12-30'])),
  { updates: [['a', '2026-12-30', true]], inserts: [], deletes: [] }); ok();

// Same dates (a new time or title): updated in place.
assert.deepEqual(ids(planPersonalReplace([{ id: 'a', date: '2026-12-28' }, { id: 'b', date: '2026-12-29' }], ['2026-12-29', '2026-12-28'])),
  { updates: [['a', '2026-12-28', false], ['b', '2026-12-29', false]], inserts: [], deletes: [] }); ok();

// A two-day block shifted by a day: the overlapping day keeps its row, the other row moves onto the new day.
assert.deepEqual(ids(planPersonalReplace([{ id: 'a', date: '2026-12-28' }, { id: 'b', date: '2026-12-29' }], ['2026-12-29', '2026-12-30'])),
  { updates: [['b', '2026-12-29', false], ['a', '2026-12-30', true]], inserts: [], deletes: [] }); ok();

// Longer: rows updated, the extra date inserted.
assert.deepEqual(ids(planPersonalReplace([{ id: 'a', date: '2026-12-28' }], ['2027-01-04', '2027-01-05'])),
  { updates: [['a', '2027-01-04', true]], inserts: ['2027-01-05'], deletes: [] }); ok();

// Shorter: rows updated, the leftover deleted (last, after the writes succeeded).
assert.deepEqual(ids(planPersonalReplace([{ id: 'a', date: '2026-12-28' }, { id: 'b', date: '2026-12-29' }, { id: 'c', date: '2026-12-30' }], ['2027-01-01'])),
  { updates: [['a', '2027-01-01', true]], inserts: [], deletes: ['b', 'c'] }); ok();

// New event: inserts only. Duplicate wanted dates count once.
assert.deepEqual(ids(planPersonalReplace([], ['2026-12-29', '2026-12-28', '2026-12-29'])),
  { updates: [], inserts: ['2026-12-28', '2026-12-29'], deletes: [] }); ok();

// No row is ever moved onto a date another row of the event keeps (the no-overlap constraint would refuse it).
{
  const p = planPersonalReplace([{ id: 'a', date: '2026-12-28' }, { id: 'b', date: '2026-12-30' }], ['2026-12-30', '2026-12-31']);
  const kept = p.updates.filter((u: any) => !u.moved).map((u: any) => u.date);
  for (const u of p.updates.filter((x: any) => x.moved)) assert.ok(!kept.includes(u.date));
  assert.deepEqual(ids(p), { updates: [['b', '2026-12-30', false], ['a', '2026-12-31', true]], inserts: [], deletes: [] }); ok();
}

// The save handler: no delete-then-insert, deletes only after the writes, a toast on every failure.
const app = rd('app/beautyos.jsx');
const start = app.indexOf('const plan = planPersonalReplace(existing, dates);');
assert.ok(start > 0, 'handleSavePersonal uses the planner'); ok();
const body = app.slice(start, app.indexOf('toast(dates.length > 1', start));
const firstDelete = body.indexOf('.delete()');
assert.ok(firstDelete > body.lastIndexOf('.insert(r)'), 'the delete comes after the insert'); ok();
assert.ok(firstDelete > body.indexOf('.update(r)'), 'the delete comes after the updates'); ok();
assert.doesNotMatch(body, /insert\(existing\)/, 'no restore-by-reinsert'); ok();
assert.match(body, /handleDbError\(error, "move personal event"\)/); ok();
assert.match(body, /handleDbError\(error, "create personal event"\)/); ok();
// (the runner shows app/ sources in their Hebrew view, tr("A {0}", [x]) -> `A ${x}`, so match the words, not the call)
assert.match(body, /toast\([^\n]*האירוע נשמר בתאריך החדש, אבל לא הצלחנו להסיר אותו מ-[^\n]*plan\.deletes\.length[^\n]*"error"\);/); ok();
assert.match(rd('lib/i18n/strings/owner.en.json'), /"האירוע נשמר בתאריך החדש, אבל/); ok();

console.log(`${n} checks passed`);
