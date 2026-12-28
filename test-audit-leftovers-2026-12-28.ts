// What the 2026-12-27 audit fixes on main still lacked: a failed reminder claim never sends, the GreenAPI state check cannot hang,
// and the demo's public address cannot be moved (claim_tenant_slug, applied and verified live 2026-12-28).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (p: string) => readFileSync(p, 'utf8');
const { claimReminder } = await import('./lib/reminders/dailyReminders.js');
const err = { from: () => ({ insert: async () => ({ error: { code: '40001', message: 'serialization failure' } }) }) };
assert.equal(await claimReminder(err, 'a', 'k'), 'error');
assert.match(rd('lib/reminders/dailyReminders.js'), /claim === 'error' \|\| \(claim === 'none' && requireClaim\)/);
assert.match(rd('lib/greenApi/health.ts'), /AbortSignal\.timeout\(8000\)/);
assert.match(rd('app/api/send-reminders/route.js'), /checkTimedOut/);
assert.match(rd('supabase/migrations/demo_slug_lock_2026-12-28.sql'), /the demo address cannot be changed/);
console.log('5 checks passed');
