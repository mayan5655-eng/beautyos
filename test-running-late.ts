// test-running-late.ts: "מתעכבת? לעדכן אותה" on the next-client card (lib/nextClient.js lateMessageHe, app/beautyos.jsx).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lateMessageHe, LATE_CHOICES } from './lib/nextClient.js';

const m = lateMessageHe({ clientName: 'דנה כהן', businessName: 'סטודיו מיכל', minutes: 15, startMinute: 14 * 60 + 10 });
assert.equal(m, 'היי דנה, כאן סטודיו מיכל. הטיפול שלפנייך מתארך, אני מתעכבת בערך 15 דקות. אפשר להגיע בשעה 14:25. סליחה ותודה על הסבלנות');
assert.ok(lateMessageHe({ clientName: '', businessName: '', minutes: 10, startMinute: 9 * 60 + 55 }).startsWith('היי. הטיפול'), 'no name, no business: still reads');
assert.match(lateMessageHe({ minutes: 30, startMinute: 23 * 60 + 45 }), /בשעה 00:15/, 'past midnight wraps');
assert.match(lateMessageHe({ minutes: 20, startMinute: 600 }), /בשעה 10:20/);
for (const x of LATE_CHOICES) {
  const t = lateMessageHe({ clientName: 'נועה', minutes: x, startMinute: 600 });
  assert.ok(!/[–—]/.test(t) && !/ - /.test(t), 'no dashes');
  assert.ok(!/פרסומת/.test(t), 'operational, never labelled as an ad');
}
assert.deepEqual(LATE_CHOICES, [10, 15, 20, 30]);

const app = fs.readFileSync('app/beautyos.jsx', 'utf8');
const i = app.indexOf('data-testid="running-late"');
assert.ok(i > 0, 'on the card');
const block = app.slice(i - 400, i + 900);
assert.match(block, /waMsg\(ph,lateMessageHe\(/, 'opens her own WhatsApp with the text, nothing is sent by itself');
assert.match(block, /if\(!ph\|\|st==null\) return null/, 'hidden without a phone or a start time');
assert.match(block, /minHeight:44/, 'tap target');
console.log('test-running-late: ok');
