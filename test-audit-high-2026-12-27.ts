// The seven high findings of the 2026-12-27 audit (AUDIT_FAILURES_KALMEA.md). Behaviour where it can run here, source where it cannot.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rd = (p: string) => readFileSync(p, 'utf8');
let n = 0;
const ok = async (name: string, fn: () => unknown) => { await fn(); n++; console.log('ok -', name); };

// HI-01 a client's reply on the central number is kept and the business told
await ok('HI-01 central replies: stored + owner notified, before the central bot-off return', () => {
  const src = rd('app/api/whatsapp-webhook/route.js');
  const off = src.indexOf('botOff: "central"');
  const relay = src.lastIndexOf('relayCentralReply(supabase', off);
  assert.ok(relay > 0 && relay < off, 'the relay runs before the central bot-off answer');
  assert.match(src, /async function relayCentralReply[\s\S]*recordInbound[\s\S]*notifyOwner/);
  assert.match(rd('lib/reminders/dailyReminders.js'), /writeDirectPhone/, 'the late reminder gives her number');
  assert.match(rd('lib/clientMessages.ts'), /writeDirectPhone: \{ he: 'אם משהו משתנה, אפשר לכתוב ישירות ל\{biz\}: \{phone\}'/);
});

// HI-02 a claim that fails on a database error never sends
await ok('HI-02 claim error is not a send', async () => {
  const { claimReminder } = await import('./lib/reminders/dailyReminders.js');
  const err = { from: () => ({ insert: async () => ({ error: { code: '40001', message: 'serialization failure' } }) }) };
  assert.equal(await claimReminder(err, 'a', 'k'), 'error');
  assert.match(rd('lib/reminders/dailyReminders.js'), /claim === 'error' \|\| \(claim === 'none' && requireClaim\)/);
});

// HI-03 GreenAPI calls cannot hang
await ok('HI-03 GreenAPI timeouts', () => {
  assert.match(rd('lib/greenApi/health.ts'), /AbortSignal\.timeout\(8000\)/);
  assert.match(rd('lib/whatsapp.js'), /AbortSignal\.timeout\(15000\)/);
  assert.match(rd('app/api/send-reminders/route.js'), /checkTimedOut/);
});

// HI-04 the demo's public page cannot be pointed elsewhere
await ok('HI-04 demo lock: settings, slug, reset', () => {
  const save = rd('app/api/settings/save/route.ts');
  assert.match(save, /const DEMO_LOCKED = \['business_phone', 'review_url', \.\.\.PIXEL_FIELDS\]/);
  assert.match(save, /isDemoTenantId\(tenantId\)[\s\S]*status: 403/);
  assert.doesNotMatch(save, /^export const DEMO_LOCKED/m, 'a route file exports only handlers');
  const seed = rd('lib/demoSeed.ts');
  for (const k of ["business_phone: '050-0000000'", 'meta_pixel_id: null', 'tiktok_pixel_id: null', 'google_tag_id: null', 'review_url: null', 'slug: `demo-${field}`']) assert.ok(seed.includes(k), k);
  assert.match(rd('supabase/migrations/demo_slug_lock_2026-12-28.sql'), /the demo address cannot be changed/);
});

// HI-05 her before/after results go with her
await ok('HI-05 erase: result paths from a path or a public URL, never another business', async () => {
  const { resultPathOf } = await import('./lib/clientData.ts');
  const t = '11111111-2222-3333-4444-555555555555';
  assert.equal(resultPathOf(t, `${t}/results/a1.jpg`), `${t}/results/a1.jpg`);
  assert.equal(resultPathOf(t, `https://x.supabase.co/storage/v1/object/public/community-images/${t}/results/b_2.webp?v=1`), `${t}/results/b_2.webp`);
  assert.equal(resultPathOf(t, `99999999-2222-3333-4444-555555555555/results/a.jpg`), null, 'another business');
  assert.equal(resultPathOf(t, `${t}/results/../x.jpg`), null);
  assert.equal(resultPathOf(t, null), null);
  const src = rd('lib/clientData.ts');
  assert.match(src, /steps\.push\(await eraseResults\(db, tenantId, clientId\)\)/);
  assert.doesNotMatch(src, /remove published results in the results screen/);
});

// HI-06 is covered in test-grow-cancel.ts ("paid in the LAST SECONDS")
await ok('HI-06 release closes the page only while open', () => {
  const src = rd('lib/grow/cancelFees.ts');
  assert.match(src, /cancelIfCreated/);
  assert.match(src, /updateConsentIf\(c\.id, 'awaiting_deposit', \{ status: 'hold_expired'/);
  assert.match(rd('lib/grow/repo.ts'), /async cancelIfCreated[\s\S]*\.eq\('status', 'created'\)/);
});

// HI-07 a shared booking cap, counted in the database
await ok('HI-07 booking flood: per phone and per business, fails open', async () => {
  const { checkBookingFlood, MAX_ACTIVE_PER_PHONE, MAX_PER_BUSINESS_HOUR } = await import('./lib/bookingFlood.js');
  const fake = (phoneCount: number, hourCount: number, fail = false) => ({
    from: () => {
      const f: Record<string, unknown> = {};
      let phone = false;
      const chain = new Proxy(f, { get: (_o, k) => {
        if (k === 'then') return (res: (v: unknown) => void) => res(fail ? { error: { message: 'x' } } : { count: phone ? phoneCount : hourCount, error: null });
        return (...a: unknown[]) => { if (k === 'eq' && a[0] === 'client_phone') phone = true; return chain; };
      } });
      return chain;
    },
  });
  const base = { tenantId: 't', phone: '0501234567', today: '2026-12-28' };
  assert.deepEqual(await checkBookingFlood(fake(1, 3), base), { ok: true });
  assert.equal((await checkBookingFlood(fake(MAX_ACTIVE_PER_PHONE, 0), base) as { reason?: string }).reason, 'phone');
  assert.equal((await checkBookingFlood(fake(0, MAX_PER_BUSINESS_HOUR), base) as { reason?: string }).reason, 'business');
  assert.deepEqual(await checkBookingFlood(fake(99, 99, true), base), { ok: true }, 'a failed count never blocks a real client');
  const route = rd('app/api/book-appointment/route.js');
  assert.ok(route.indexOf('checkBookingFlood(supabase') < route.indexOf('// 1. Save the appointment to Supabase'), 'checked before the insert');
});

console.log(`${n} checks passed`);
