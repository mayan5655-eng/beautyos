// Stage 9 ROI (2026-12-29): "סגירת יום" shows the month's value from the SAME lib/monthValue.ts lines as the home money card.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { monthValue, monthValueLines } from './lib/monthValue.ts';

const raw = (p: string) => readFileSync(p, { encoding: 'utf8', raw: true } as never) as unknown as string;
const sheet = raw('app/CloseDaySheet.jsx');
assert.match(sheet, /monthValueLines\(\{ \.\.\.monthValue\(\{ appointments: allAppointments \|\| appointments, receipts: liveReceipts, clients, month: monthOf\(now\) \}\), filled \}\)/);
assert.match(sheet, /fetch\(`\/api\/month-value\?month=\$\{monthOf\(new Date\(\)\)\}`/);
assert.match(sheet, /\{roi\.length > 0 && \(/, 'nothing to say = no section');
assert.match(raw('app/MonthValueCard.jsx'), /monthValueLines\(\{ \.\.\.monthValue\(/, 'the home card uses the same lines');
assert.match(raw('app/beautyos.jsx'), /<CloseDaySheet [\s\S]{0,160}?allAppointments=\{appointments\} clients=\{clients\}/);
const lines = monthValueLines({ ...monthValue({ appointments: [{ id: 'a', date: '2026-12-10', self_booked: true, confirmation_status: 'confirmed', confirmation_sent: true }], receipts: [{ appointment_id: 'a', amount: 200 }], clients: [], month: '2026-12' }), filled: 2 });
assert.equal(lines[0].key, 'filled', 'a cancelled slot taken again comes first');
assert.deepEqual(monthValueLines({ bookedOnline: 0, onlineRevenue: 0, confirmed: 0, newClients: 0, filled: 0 }), []);
console.log('7 checks passed');

// With My day on (the default for every business) the evening card is hidden, so My day carries the door in the evening.
{
  const app = raw('app/beautyos.jsx');
  assert.match(app, /onCloseDay=\{\(\(\)=>\{[\s\S]{0,400}?return \(now\.getHours\(\)>=17\|\|allEnded\)\?\(\)=>setShowCloseDay\(true\):undefined;\}\)\(\)\}/);
  assert.match(raw('app/MyDayCard.jsx'), /\{onCloseDay && \([\s\S]{0,400}?data-testid="my-day-close-day"/);
  console.log('ok - My day opens "סגירת יום" in the evening');
}
