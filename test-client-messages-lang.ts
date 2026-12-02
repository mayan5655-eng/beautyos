// Client messages in the business's language (lib/clientMessages.ts, owner 2026-12-02). Two promises:
//   1. Hebrew is byte-for-byte what it was (every piece equals the Hebrew helper it wraps);
//   2. Arabic and English contain no Hebrew letters (apart from names the owner typed).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dateFor, durationFor, hoursFor, greetFor, moveLineFor, cancelLinesFor, say } from './lib/clientMessages.ts';
import { hebrewDate, durationHe, moveLine } from './lib/messages.js';
import { cancelLinesHe, resolveBookingRules } from './lib/bookingPolicy.ts';

const HEB = /[֐-׿]/;
const now = new Date('2026-12-01T09:00:00+02:00');
const rulesNone = resolveBookingRules({});
const rules24 = resolveBookingRules({ booking_rules: { cancel_window_hours: 24 } });
const slotFar = { date: '2026-12-10', startMinute: 600 };
const slotNear = { date: '2026-12-01', startMinute: 18 * 60 };

// 1. Hebrew unchanged
for (const d of ['2026-12-05', '2026-01-31', 'bad']) assert.equal(dateFor(d, 'he'), hebrewDate(d));
for (const m of [30, 45, 60, 90, 120, 180, 0, null]) assert.equal(durationFor(m, 'he'), durationHe(m as number));
assert.equal(greetFor('דנה', 'he'), 'שלום דנה! 🌸');
assert.equal(greetFor('', 'he'), 'שלום! 🌸');
assert.equal(moveLineFor('https://x/r', {}, 'he'), moveLine('https://x/r', {}));
assert.equal(moveLineFor(null, {}, 'he'), null);
for (const [rules, opts] of [
  [rulesNone, {}], [rules24, { businessName: 'סטודיו נועה', slot: slotFar, now }], [rules24, { businessName: 'סטודיו נועה', slot: slotNear, now }], [rules24, { underPolicy: true }],
] as const) assert.deepEqual(cancelLinesFor(rules, opts as any, 'he'), cancelLinesHe(rules, opts as any));
assert.equal(say('booked', 'he', { biz: 'סטודיו' }), 'התור שלך בסטודיו נקבע.');
assert.equal(say('bye', 'he', { biz: 'סטודיו' }), 'להתראות,\nסטודיו');

// 2. Arabic and English speak their language, and make the same decisions
for (const lang of ['ar', 'en'] as const) {
  assert.doesNotMatch(dateFor('2026-12-05', lang), HEB, lang);
  assert.doesNotMatch(durationFor(45, lang), HEB);
  assert.doesNotMatch(hoursFor(24, lang), HEB);
  assert.doesNotMatch(greetFor('Dana', lang), HEB);
  assert.doesNotMatch(say('booked', lang, { biz: 'Studio' }), HEB);
  assert.doesNotMatch(String(moveLineFor('https://x/r', {}, lang)), HEB);
  assert.equal(moveLineFor('https://x/r', { booking_rules: { max_reschedules: 0 } }, lang), null, 'moving turned off stays off');
  const far = cancelLinesFor(rules24, { businessName: 'Studio', slot: slotFar, now }, lang);
  const near = cancelLinesFor(rules24, { businessName: 'Studio', slot: slotNear, now }, lang);
  assert.equal(far.showLink, true); assert.equal(near.showLink, false, 'inside her window: no link, same as Hebrew');
  for (const t of [far.before, far.after, near.before]) assert.doesNotMatch(String(t), HEB);
}
assert.match(dateFor('2026-12-05', 'en'), /Saturday/);
assert.match(dateFor('2026-12-05', 'ar'), /5/, 'Arabic dates use Western digits');

// 3. The booking confirmation is built from these, from her settings' language; the Meta template stays Hebrew.
const notify = readFileSync('lib/bookingNotify.js', 'utf8');
assert.match(notify, /const lang = langOfSettings\(settingsRow\);/);
assert.match(notify, /greetFor\(nameStr, lang\)/);
assert.match(notify, /say\("booked", lang, \{ biz: bizName \}\)/);
assert.match(notify, /cloudParams: \[nameStr \|\| "יקרה", businessName, durationText/, 'the Hebrew Meta template keeps Hebrew parameters');

console.log('client messages in her language: ok');
