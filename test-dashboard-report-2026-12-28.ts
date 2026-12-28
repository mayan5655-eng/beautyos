// Fixes from the 2026-12-28 dashboard report (server side).
process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'https://placeholder.supabase.co'; process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'placeholder';
import assert from 'node:assert/strict';
const { sessionLoggedOut, _resetSessionStateCache } = await import('./lib/whatsapp.js');
import { unpaidVisits } from './lib/closingList.js';
import { readFileSync } from 'node:fs';

const cred = { apiUrl: 'https://x', idInstance: '1', apiToken: 't' };
const answer = (state: string | null, ok = true) => async () => ({ ok, json: async () => (state ? { stateInstance: state } : {}) }) as never;

_resetSessionStateCache();
assert.equal(await sessionLoggedOut(cred, 0, answer('notAuthorized')), true, 'logged out: queue, never "sent"');
assert.equal(await sessionLoggedOut(cred, 1000, answer('authorized')), true, 'cached for a minute');
assert.equal(await sessionLoggedOut(cred, 61_000, answer('authorized')), false);
_resetSessionStateCache();
assert.equal(await sessionLoggedOut(cred, 0, async () => { throw new Error('timeout'); }), false, 'an unclear answer never blocks a send');
_resetSessionStateCache();
assert.equal(await sessionLoggedOut(cred, 0, answer(null, false)), false);
assert.equal(await sessionLoggedOut({}, 0, answer('notAuthorized')), false);
const src = readFileSync('lib/whatsapp.js', 'utf8');
assert.ok(src.indexOf('await sessionLoggedOut(cred)') < src.indexOf('/sendMessage/${cred.apiToken}`'), 'checked before the send');

// the end-of-day list does not ask for payment on a no-show
const now = new Date(2026, 11, 28, 20, 0);
const v = unpaidVisits({ appointments: [
  { id: 'a', date: '2026-12-28', start_minute: 600, duration: 60, price: 200, confirmation_status: 'no_show' },
  { id: 'b', date: '2026-12-28', start_minute: 700, duration: 60, price: 200, confirmation_status: 'confirmed' },
], receipts: [], now, endMinute: (a: { start_minute: number; duration: number }) => a.start_minute + a.duration });
assert.deepEqual(v.map((a: { id: string }) => a.id), ['b']);
console.log('8 checks passed');

// dashboard (app/beautyos.jsx): the queue warns on a maybe-sent message; revenue says when it includes VAT; phones keep their direction
{
  const app = readFileSync('app/beautyos.jsx', 'utf8');
  assert.match(app, /isMaybeSent\(m\)&&<p data-testid="wa-queue-maybe-sent"/);
  assert.match(app, /business_tax_status!=="exempt"\?/);
  assert.ok(app.includes("כולל מע״מ"));
  assert.match(app, /<bdi dir="ltr">\{m\.recipient_phone\}<\/bdi>/);
  console.log('3 dashboard checks passed');
}

// wired: close-day sheet from the evening card, the client overview on her card, prep_note in the services editor
{
  const app = readFileSync('app/beautyos.jsx', 'utf8');
  assert.match(app, /data-testid="open-close-day"/);
  assert.match(app, /showCloseDay&&<CloseDaySheet/);
  assert.match(app, /buildClientOverview\(\{client:c/);
  assert.match(app, /SERVICE_FIELDS\.push\("prep_note"\)/);
  assert.match(app, /OPTIONAL_SERVICE_COLS\.push\("prep_note"\)/);
  const sheet = readFileSync('app/CloseDaySheet.jsx', 'utf8');
  assert.match(sheet, /if \(referralsEnabled\(\)\)/, 'the referral line only behind its flag');
  assert.match(sheet, /!j\.demo/, 'never in the demo');
  assert.ok(!/fetch\([^)]*method:\s*"(POST|PATCH)"/.test(sheet), 'the sheet only reads');
  console.log('7 wiring checks passed');
}
