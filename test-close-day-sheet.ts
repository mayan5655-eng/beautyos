// "סגירת יום" sheet (stage 9, app/CloseDaySheet.jsx): counted by lib/closeDay.js, the month's value by the SAME lib/monthValue.ts
// lines as the home card (the ROI counter is not a second set of numbers), nothing sent from the sheet, opened from Today.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { monthValue, monthValueLines } from './lib/monthValue.ts';

const raw = (p: string) => readFileSync(p, { encoding: 'utf8', raw: true } as never) as unknown as string;
let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };

ok('the sheet counts through buildCloseDay and shows the month value through monthValueLines', () => {
  const src = raw('app/CloseDaySheet.jsx');
  assert.match(src, /buildCloseDay\(\{ appointments, liveReceipts, pending, log: log \|\| \[\], now, endMinute \}\)/);
  assert.match(src, /monthValueLines\(\{ \.\.\.v, filled: filled \|\| 0 \}\)/);
  assert.match(src, /fetch\(`\/api\/month-value\?month=\$\{monthOf\(new Date\(\)\)\}`/);
  assert.doesNotMatch(src, /method: 'POST'|wa\.me|green-api|send-/, 'nothing is sent from the sheet');
});

ok('an unreadable message log hides the messages line instead of showing zero', () => {
  assert.match(raw('app/CloseDaySheet.jsx'), /\{log !== null && logOk && \(/);
});

ok('ROI: a cancelled slot taken again comes first; nothing to say = no section', () => {
  const v = monthValue({ appointments: [{ id: 'a', date: '2026-12-10', self_booked: true, confirmation_status: 'confirmed', confirmation_sent: true }], receipts: [{ appointment_id: 'a', amount: 200 }], clients: [], month: '2026-12' });
  const lines = monthValueLines({ ...v, filled: 2 });
  assert.equal(lines[0].key, 'filled');
  assert.equal(lines[0].big, '2');
  assert.deepEqual(monthValueLines({ bookedOnline: 0, onlineRevenue: 0, confirmed: 0, newClients: 0, filled: 0 }), []);
});

ok('Today: a "סגירת יום" button on "לפני שהולכים הביתה"; the sheet records payment and opens the queue through the existing screens', () => {
  const app = raw('app/beautyos.jsx');
  assert.match(app, /data-testid="open-close-day" onClick=\{\(\)=>setShowCloseDay\(true\)\}/);
  assert.ok(app.indexOf('data-testid="open-close-day"') > app.indexOf('tr("לפני שהולכים הביתה")'));
  assert.match(app, /onRecordPayment=\{\(a\)=>\{setShowCloseDay\(false\);handleOpenCashier\(a\);\}\}/);
  assert.match(app, /onOpenQueue=\{\(\)=>\{setShowCloseDay\(false\);setShowWaQueue\(true\);\}\}/);
});

console.log(`\n${n} passed`);
