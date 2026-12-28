// The one live 1 ₪ subscription test (owner approval 2026-12-16): admin only, never her real business, exactly 1 ₪, one charge only,
// and a way to end it so nothing is ever charged again.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (f: string) => fs.readFileSync(f, 'utf8');
let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };
const r = read('app/api/billing/live-test/route.ts');

ok('platform admin only: anyone else gets 404, before anything is read', () => {
  assert.match(r, /const guard = await requirePlatformAdmin\(\);\n  if \(!guard\.ok\) return NextResponse\.json\(\{ ok: false \}, \{ status: 404 \}\);/);
  assert.ok(r.indexOf('requirePlatformAdmin()') < r.indexOf('admin()'), 'the guard runs before the service client');
});
ok('never her real business: a dedicated test business, the real id refused', () => {
  assert.match(r, /const REAL_TENANT = '448e9e45-2251-4572-b665-886c5bc7a4c8';/);
  assert.match(r, /return id && id !== REAL_TENANT \? id : null;/);
  assert.match(r, /return id === REAL_TENANT \? null : id;/);
  assert.doesNotMatch(r, /caller\(\)|callerTenantId/, 'never the caller\'s own business');
});
ok('exactly 1 ₪, through the real card page and callback', () => {
  assert.match(r, /const LIVE_TEST_PRICE = 1;/);
  assert.match(r, /plan_price: LIVE_TEST_PRICE/);
  assert.match(r, /\/api\/billing\/grow-notify\?s=\$\{encodeURIComponent\(signCardSession\(tenantId\)\)\}/);
  assert.doesNotMatch(r, /export const LIVE_TEST_PRICE|runDue|charge-due/);
});
ok('one charge only: a start after a successful charge or with an open test is refused', () => {
  assert.match(r, /\.eq\('status', 'succeeded'\)\.limit\(1\);\n  if \(paid && paid\.length\) return NextResponse\.json\(\{ ok: false, reason: 'done' \}/);
  assert.match(r, /reason: 'running'/);
});
ok('stop: cancelled, card token removed, no next charge; nothing deleted', () => {
  assert.match(r, /status: 'canceled', canceled_at: now, ends_at: now, token_ref: null, next_charge_at: null/);
  assert.doesNotMatch(r, /\.delete\(\)/);
});
ok('the admin screen exists and is linked from the owner page', () => {
  assert.match(read('app/dashboard/owner/billing-test/page.tsx'), /await requireOwner\(\)/);
  assert.match(read('app/dashboard/owner/page.tsx'), /\/dashboard\/owner\/billing-test/);
});
console.log(`${n} ok`);
