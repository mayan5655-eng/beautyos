// The two-week test on the subscribers screen (lib/pilotTest.ts), from Idan Waller's stress test, 2026-12-02.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pilotFunnel, botDraftSummary, sentShare, PILOT_DAYS, PILOT_TARGETS } from './lib/pilotTest.ts';

const now = new Date('2026-12-15T12:00:00Z');
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();

assert.equal(PILOT_DAYS, 14);
assert.deepEqual(PILOT_TARGETS, { signups: 8, whatsapp: 3, messaging: 1 }, 'his success line');

const f = pilotFunnel([
  { createdAt: daysAgo(1), whatsappSet: true, whatsappSent30d: 2 },
  { createdAt: daysAgo(5), whatsappSet: true, cloudMessages30d: 0, whatsappSent30d: 0 },
  { createdAt: daysAgo(13), whatsappSet: false },
  { createdAt: daysAgo(20), whatsappSet: true, whatsappSent30d: 9 }, // too old: not in this test
  { createdAt: null, whatsappSet: true },
  { createdAt: daysAgo(3), whatsappSet: null, cloudMessages30d: 1 },
], now);
assert.deepEqual(f, { signups: 4, whatsapp: 2, messaging: 2 });

const d = botDraftSummary([
  { tenant_id: 'a', status: 'sent' }, { tenant_id: 'a', status: 'sent' }, { tenant_id: 'a', status: 'dismissed' },
  { tenant_id: 'b', status: 'pending_manual' }, { tenant_id: 'b', status: 'failed' },
]);
assert.deepEqual(d, { total: 5, sent: 2, skipped: 1, waiting: 1, failed: 1, businesses: 2 });
assert.equal(sentShare(d), 67);
assert.equal(sentShare(botDraftSummary([{ tenant_id: 'a', status: 'pending_manual' }])), null, 'nothing decided yet');

const client = readFileSync('app/dashboard/admin/subscribers/SubscribersClient.tsx', 'utf8');
assert.match(client, /<PilotCard rows=\{rows\} now=\{now\} botDrafts=\{botDrafts\} \/>/);
assert.match(client, /כולל תשובות שתיקנת בוואטסאפ לפני השליחה/, 'says what "sent" cannot show');

console.log('pilot test: ok');
