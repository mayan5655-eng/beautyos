// One rule for appointment counts on every owner screen (lib/apptStats.js).
import assert from 'node:assert/strict';
import { countsAsAppointment, dateInMonth, apptsOn, apptsInMonth, monthlySeries } from './lib/apptStats.js';
import { monthSummary } from './lib/till.ts';

const appts = [
  { date: '2026-12-01', confirmation_status: 'confirmed' },
  { date: '2026-12-01', confirmation_status: 'cancelled' },
  { date: '2026-12-01', confirmation_status: 'no_show' },
  { date: '2026-12-01', kind: 'personal', name: 'רואה חשבון' },
  { date: '2026-11-30', confirmation_status: 'pending' },
  { date: '2027-01-01', confirmation_status: 'confirmed' },
];
assert.equal(countsAsAppointment(appts[0]), true);
assert.equal(countsAsAppointment(appts[1]), false, 'cancelled is not counted');
assert.equal(countsAsAppointment(appts[2]), true, 'a no-show held the time');
assert.equal(countsAsAppointment(appts[3]), false, 'her own blocked time is not an appointment');
assert.equal(apptsOn(appts, '2026-12-01').length, 2);
// the 1st of the month belongs to that month whatever the time zone (string math, not new Date("YYYY-MM-DD") in UTC)
assert.equal(dateInMonth('2026-12-01', 11, 2026), true);
assert.equal(dateInMonth('2026-11-30', 11, 2026), false);
assert.equal(apptsInMonth(appts, 11, 2026).length, 2);

const receipts = [
  { amount: 200, created_at: '2026-12-01T08:00:00', payment_method: 'מזומן' },
  { amount: 300, created_at: '2026-11-15T08:00:00', payment_method: 'מזומן' },
];
const s = monthlySeries(appts, receipts, new Date(2026, 11, 28), 2);
assert.deepEqual(s.map((x) => [x.month, x.count, x.revenue]), [[10, 1, 300], [11, 2, 200]]);
// the chart's last bar is the month card's number
assert.equal(s[1].revenue, monthSummary(receipts, 11, 2026).total);
console.log('11 checks passed');
