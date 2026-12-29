// Stage 9 ROI (2026-12-29): "סגירת יום" shows the month's value from the SAME lib/monthValue.ts lines as the home money card.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { monthValue, monthValueLines } from './lib/monthValue.ts';

const raw = (p: string) => readFileSync(p, { encoding: 'utf8', raw: true } as never) as unknown as string;
const sheet = raw('app/CloseDaySheet.jsx');
assert.match(sheet, /const src = \{ appointments: allAppointments \|\| appointments, receipts: liveReceipts, clients \};[\s\S]{0,120}?monthValueLines\(\{ \.\.\.monthValue\(\{ \.\.\.src, month \}\), filled \}/, 'the sheet counts like the home card');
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

// Same days last month, a payment button per unpaid visit, tomorrow's calendar, and back to the sheet after the queue.
{
  const mv = await import('./lib/monthValue.ts');
  assert.equal(mv.prevMonth('2026-01'), '2025-12');
  assert.equal(mv.prevMonth('2026-12'), '2026-11');
  const appts = [
    { id: 1, date: '2026-11-03', self_booked: true }, { id: 2, date: '2026-11-20', self_booked: true },
    { id: 3, date: '2026-12-02', self_booked: true }, { id: 4, date: '2026-12-04', self_booked: true }, { id: 5, date: '2026-12-05', self_booked: true },
  ];
  const clients = [{ created_at: '2026-11-02T10:00:00Z' }, { created_at: '2026-11-25T10:00:00Z' }, { created_at: '2026-12-01T10:00:00Z' }];
  const prev = mv.monthValue({ appointments: appts, receipts: [], clients, month: '2026-11', throughDay: 10 });
  assert.equal(prev.bookedOnline, 1, 'the 20th is past day 10');
  assert.equal(prev.newClients, 1, 'the 25th is past day 10');
  const lines = mv.monthValueLines(mv.monthValue({ appointments: appts, receipts: [], clients, month: '2026-12' }), prev);
  assert.equal(lines.find((l) => l.key === 'online')?.was, '1');
  assert.equal(lines.find((l) => l.key === 'new')?.was, undefined, 'same figure: no comparison');
  const sheet = raw('app/CloseDaySheet.jsx');
  assert.match(sheet, /month: prevMonth\(month\), throughDay: now\.getDate\(\)/);
  assert.match(sheet, /data-testid="close-day-unpaid-list"/);
  const app = raw('app/beautyos.jsx');
  assert.match(app, /onOpenTomorrow=\{\(\)=>\{setShowCloseDay\(false\);[\s\S]{0,160}?setCalDay\(t\)/);
  assert.match(app, /if \(!showWaQueue && backToCloseDay\.current\) \{ backToCloseDay\.current = false; setShowCloseDay\(true\); \}/);
  console.log('ok - last month by the same days, unpaid buttons, tomorrow, back from the queue');
}
