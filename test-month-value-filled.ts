// test-month-value-filled.ts: "תורים שהתבטלו ונתפסו מחדש" in the monthly value card (lib/monthValue.ts filledSlots, app/api/month-value).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { filledSlots, monthValueLines } from './lib/monthValue.ts';

const rows = [
  { slot_date: '2026-12-03', slot_start_minute: 600, status: 'claimed' },
  { slot_date: '2026-12-03', slot_start_minute: 600, status: 'claimed' },          // same slot twice: counted once
  { slot_date: '2026-12-05', slot_hour: 14, status: 'superseded', claimed_at: null }, // not taken
  { slot_date: '2026-12-07', slot_hour: 9, status: 'expired', claimed_at: '2026-12-06T10:00:00Z' }, // claimed_at wins
  { slot_date: '2026-12-09', slot_start_minute: 540, status: 'cancelled', claimed_at: 'x' }, // send failed: never counts
  { slot_date: '2026-11-30', slot_start_minute: 600, status: 'claimed' },          // other month
];
assert.equal(filledSlots(rows, '2026-12'), 2, 'distinct claimed slots of the month only');
assert.equal(filledSlots([], '2026-12'), 0);
assert.equal(filledSlots(null as never, '2026-12'), 0, 'no rows: zero, no throw');

const base = { bookedOnline: 0, onlineRevenue: 0, confirmed: 0, newClients: 0 };
assert.deepEqual(monthValueLines({ ...base, filled: 0 }), [], 'zero: nothing shown, the card stays hidden');
assert.deepEqual(monthValueLines(base), [], 'not read: nothing shown');
assert.equal(monthValueLines({ ...base, filled: 1 })[0].text, 'תור שהתבטל ונתפס מחדש');
const many = monthValueLines({ ...base, bookedOnline: 2, filled: 3 });
assert.equal(many[0].key, 'filled', 'first line: the money she would have lost');
assert.equal(many[0].text, 'תורים שהתבטלו ונתפסו מחדש');

const route = fs.readFileSync('app/api/month-value/route.js', 'utf8');
assert.match(route, /rpc\("get_user_tenant_id"\)/, 'tenant from her session');
assert.match(route, /\.eq\("tenant_id", tenantId\)/, 'always filtered by her tenant');
assert.doesNotMatch(route, /\.(insert|update|upsert|delete)\(/, 'read only');
assert.match(route, /\^\\d\{4\}-\(0\[1-9\]\|1\[0-2\]\)\$/, 'month validated');
const card = fs.readFileSync('app/MonthValueCard.jsx', 'utf8');
assert.match(card, /\/api\/month-value\?month=/, 'the card reads it');
for (const l of ['ar', 'en']) {
  const d = JSON.parse(fs.readFileSync(`lib/i18n/strings/owner.${l}.json`, 'utf8'));
  assert.ok(d['תורים שהתבטלו ונתפסו מחדש'] && d['תור שהתבטל ונתפס מחדש'], `${l} translation`);
}
console.log('test-month-value-filled: ok');
