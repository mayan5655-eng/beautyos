// One picture of a client on her card (lib/clientOverview.js).
import assert from 'node:assert/strict';
import { buildClientOverview, MARKETING_LINE } from './lib/clientOverview.js';

const now = new Date(2026, 11, 28, 12, 0);
const client = { id: 'c1', phone: '050-1234567', marketing_opted_out_at: '2026-10-01' };
const appointments = [
  { client_id: 'c1', date: '2026-11-01', confirmation_status: 'confirmed', service: 'פנים' },
  { client_id: 'c1', date: '2026-12-01', confirmation_status: 'no_show', service: 'פנים' },
  { client_id: 'c1', date: '2026-12-10', confirmation_status: 'cancelled', service: 'פנים' },
  { client_id: 'c1', date: '2027-01-05', confirmation_status: 'confirmed', service: 'גבות', start_minute: 600 },
  { client_id: 'c2', date: '2026-11-01', confirmation_status: 'confirmed' },
];
const o = buildClientOverview({
  client, appointments, now,
  liveReceipts: [{ client_id: 'c1', amount: 250 }, { client_id: 'c2', amount: 900 }],
  packages: [{ id: 'p1', client_id: 'c1', active: true, service: 'פנים', total_sessions: 5, used_sessions: 2 }, { id: 'p2', client_id: 'c1', active: false, total_sessions: 3, used_sessions: 0 }],
  vouchers: [{ id: 'v1', status: 'active', balance: 200, buyer_phone: '0501234567', recipient_name: 'אמא', code: 'AB12' }, { id: 'v2', status: 'active', balance: 0, buyer_phone: '0501234567' }, { id: 'v3', status: 'active', balance: 100, buyer_phone: '0529999999' }],
  scans: [{ client_id: 'c1' }, { client_id: 'c2' }],
});
assert.equal(o.visits, 1, 'a no-show and a cancellation are not visits');
assert.equal(o.noShows, 1);
assert.equal(o.lastVisit, '2026-12-01');
assert.equal(o.nextVisit?.date, '2027-01-05');
assert.equal(o.paidTotal, 250);
assert.deepEqual(o.packages.map((p: { left: number }) => p.left), [3]);
assert.deepEqual(o.vouchers.map((v: { id: string }) => v.id), ['v1'], 'a voucher she bought, with a balance, matched by phone in any format');
assert.equal(o.scans, 1);
assert.equal(o.marketing.status, 'opted_out');
assert.match(o.marketing.line, /תזכורות ואישורי תור ממשיכים/, 'an opt-out never reads as if reminders stop');
assert.match(MARKETING_LINE.none, /תזכורות ואישורי תור מגיעים/);
console.log('11 checks passed');
