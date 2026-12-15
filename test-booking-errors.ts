// test-booking-errors.ts: every refusal the booking route can show a client is translatable, and the numbered ones keep their numbers.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOOKING_ERRORS_HE, LEAD_HOURS_HE, MAX_AHEAD_HE, OUTSIDE_HOURS_HE, fillHe, bookingErrorText } from './lib/bookingErrors.ts';
import { trFor } from './lib/i18n/publicTr.ts';

const route = readFileSync('app/api/book-appointment/route.js', { encoding: 'utf8', raw: true } as any).toString();
const page = readFileSync('app/BookingPage.jsx', { encoding: 'utf8', raw: true } as any).toString();
const ar = JSON.parse(readFileSync('lib/i18n/strings/public.ar.json', 'utf8'));
const en = JSON.parse(readFileSync('lib/i18n/strings/public.en.json', 'utf8'));

// Every literal Hebrew error the route returns is in the list (a new one must be added there to reach the translator).
const literals = [...route.matchAll(/error: "([^"]*[֐-׿][^"]*)"/g)].map((m) => m[1]);
assert.ok(literals.length >= 15, 'the route still returns its messages');
for (const l of literals) assert.ok(BOOKING_ERRORS_HE.includes(l), `not in lib/bookingErrors.ts: ${l}`);
const whys = [...route.matchAll(/\? "([^"]*[֐-׿][^"]*)"/g)].map((m) => m[1]);
for (const l of whys) if (/אפשר/.test(l)) assert.ok(BOOKING_ERRORS_HE.includes(l), `not in lib/bookingErrors.ts: ${l}`);
assert.ok(!/error: `[^`]*[֐-׿]/.test(route), 'no Hebrew template literal left: numbered messages go through fillHe and i18n');

// Translated in both languages.
for (const k of BOOKING_ERRORS_HE) {
  assert.ok(ar[k], `no Arabic for: ${k}`);
  assert.ok(en[k], `no English for: ${k}`);
}

// The Hebrew text the route sends is what it always was.
assert.equal(fillHe(MAX_AHEAD_HE, [30]), 'ניתן לקבוע תור עד 30 ימים מראש. אפשר לבחור מועד קרוב יותר?');
assert.equal(fillHe(OUTSIDE_HOURS_HE, ['09:00', '18:00']), 'השעה הזו מחוץ לשעות הפעילות (09:00–18:00). אפשר לבחור מועד אחר.');

// The page: numbered message translated with its number, plain text translated, unknown text as is, nothing -> fallback.
const trAr = trFor('ar');
assert.equal(bookingErrorText(trAr, { error: fillHe(LEAD_HOURS_HE, [3]), i18n: { key: LEAD_HOURS_HE, args: [3] } }, 'x'), 'يمكن حجز موعد قبل 3 ساعات على الأقل. هل تختارين موعدًا لاحقًا قليلًا؟');
assert.equal(bookingErrorText(trAr, { error: 'השעה הזו כבר נתפסה, אפשר לבחור שעה אחרת?' }, 'x'), ar['השעה הזו כבר נתפסה, אפשר לבחור שעה אחרת?']);
assert.equal(bookingErrorText(trAr, { error: 'הודעה חדשה' }, 'x'), 'הודעה חדשה');
assert.equal(bookingErrorText(trAr, { i18n: { key: 'not a known key', args: [] } }, 'x'), 'x', 'a key not on the list is not trusted');
assert.equal(bookingErrorText(trAr, null, 'fallback'), 'fallback');
assert.equal(bookingErrorText(trFor('he'), { error: 'חסרים פרטים' }, 'x'), 'חסרים פרטים');

// Wired on the page.
assert.match(page, /setErrorMsg\(bookingErrorText\(tr, result, tr\(CLIENT_STUCK_HE\)\)\)/);
assert.match(page, /setErrorMsg\(tr\(phoneErr\)\)/);
assert.equal((page.match(/setSlotTakenMsg\(bookingErrorText\(tr, result,/g) || []).length, 2);

console.log('ok - booking errors in the client language');
