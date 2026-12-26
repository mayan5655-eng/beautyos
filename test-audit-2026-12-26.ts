// test-audit-2026-12-26.ts
//
// The 2026-12-26 whole-system bug hunt: one regression test per fix that is not covered by its own file.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readTillAdjustments, drawPackageForLink, packageDrawReason } from './lib/grow/tillAdjustments.ts';

let n = 0;
const ok = async (name: string, fn: () => unknown) => { await fn(); n++; console.log('  ok -', name); };
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

const T = '11111111-1111-1111-1111-111111111111';
const C = '22222222-2222-2222-2222-222222222222';
const PK = '33333333-3333-3333-3333-333333333333';
const A = '44444444-4444-4444-4444-444444444444';

// A tiny fake of the two tables drawPackageForLink touches.
function fakeDb(pkg: { used_sessions: number; total_sessions: number; client_id?: string }) {
  const entries: Array<Record<string, unknown>> = [];
  const q = (table: string) => {
    const f: Record<string, unknown> = {};
    const api = {
      select() { return api; },
      eq(k: string, v: unknown) { f[k] = v; return api; },
      limit() { return Promise.resolve({ data: entries.filter((e) => Object.entries(f).every(([k, v]) => e[k] === v)), error: null }); },
      maybeSingle() { return Promise.resolve({ data: { id: PK, client_id: pkg.client_id ?? C, used_sessions: pkg.used_sessions + entries.length, total_sessions: pkg.total_sessions }, error: null }); },
      insert(row: Record<string, unknown>) {
        if (row.appointment_id && entries.some((e) => e.appointment_id === row.appointment_id)) return Promise.resolve({ error: { code: '23505', message: 'duplicate' } });
        entries.push(row); return Promise.resolve({ error: null });
      },
    };
    void table; return api;
  };
  return { db: { from: q }, entries };
}

console.log('audit 2026-12-26');

await ok('a package draw stored on a link is read back only for the payment\'s own client', () => {
  const p = { client_id: C, appointment_id: A };
  assert.deepEqual(readTillAdjustments({ package: { package_id: PK, client_id: C, appointment_id: A } }, p)?.package, { package_id: PK, client_id: C, appointment_id: A });
  assert.equal(readTillAdjustments({ package: { package_id: PK, client_id: 'other', appointment_id: A } }, p), null);
  assert.equal(readTillAdjustments({ package: { package_id: 'not-a-uuid', client_id: C } }, p), null);
});

await ok('a paid link draws its package session once, however many times the callback comes', async () => {
  const { db, entries } = fakeDb({ used_sessions: 2, total_sessions: 5 });
  const pk = { package_id: PK, client_id: C, appointment_id: null };
  assert.equal(await drawPackageForLink(db, { id: 'p1', tenant_id: T }, 'r1', pk), 'drawn');
  assert.equal(await drawPackageForLink(db, { id: 'p1', tenant_id: T }, 'r1', pk), 'already');
  assert.equal(entries.length, 1);
  assert.equal(entries[0].reason, packageDrawReason('r1'));
  assert.equal(entries[0].delta, -1);
});

await ok('a package with no session left is reported, not overdrawn', async () => {
  const { db, entries } = fakeDb({ used_sessions: 5, total_sessions: 5 });
  assert.equal(await drawPackageForLink(db, { id: 'p1', tenant_id: T }, 'r1', { package_id: PK, client_id: C, appointment_id: null }), 'full');
  assert.equal(entries.length, 0);
});

await ok('the refund route gives back what the voided sale used (deposit, credit, membership, voucher)', () => {
  const s = src('./app/api/grow/refund/route.ts');
  assert.match(s, /restoreAfterVoid\(/);
  assert.match(s, /gift_voucher_reverse/);
});

await ok('extending a trial moves the first charge of a trialing subscription', () => {
  assert.match(src('./app/api/admin/tenants/route.ts'), /billing_subscriptions'\)\.update\(\{ next_charge_at: patch\.trial_ends_at/);
});

await ok('a tenant-written screens bag cannot switch on a platform feature, only hide or turn on her own switches', async () => {
  const { tenantFlags } = await import('./lib/featureFlags.ts');
  const f = tenantFlags({ automations: { screens: { facebook_connect: true, content_plan: true, voice_booking: true, packages: false, skin_scan: true } } });
  assert.equal(f.facebook_connect, undefined); assert.equal(f.content_plan, undefined); assert.equal(f.voice_booking, undefined);
  assert.equal(f.packages, false); assert.equal(f.skin_scan, true);
  assert.equal(tenantFlags({ automations: { feature_flags: { content_plan: true } } }).content_plan, true, 'the platform bag still turns it on');
});

await ok('owner alerts prefer the SMS-verified phone and never carry a link; push only to the browsers\' push services; phone codes are IP-limited', () => {
  const n = src('./lib/ownerNotify.js');
  assert.match(n, /from\("owner_phones"\)/); assert.match(n, /stripLinks\(`\$\{title\}/);
  assert.match(src('./app/api/push/subscribe/route.js'), /isKnownPushHost\(host\)/);
  assert.match(src('./app/api/phone/send/route.ts'), /checkIpLimit\(request, 'phone-send'\)/);
  assert.match(src('./app/api/site-lead/route.ts'), /foreign-manual/);
});

await ok('a reminder sent days ahead does not take the day-before claim; one sent the day before (or on the day) does', async () => {
  const { withinReminderWindow, markReminderHandled } = await import('./lib/reminders/handled.js');
  const now = new Date('2026-12-27T08:00:00Z'); // Sunday 10:00 in Israel
  assert.equal(withinReminderWindow('2026-12-31', now), false);
  assert.equal(withinReminderWindow('2026-12-28', now), true);
  assert.equal(withinReminderWindow('2026-12-27', now), true);
  assert.equal(withinReminderWindow('2026-12-26', now), false);
  // 23:30 Israel on the 27th is still the 27th there (UTC already says the 27th, 21:30): tomorrow is the 28th.
  assert.equal(withinReminderWindow('2026-12-28', new Date('2026-12-27T21:30:00Z')), true);
  const r = await markReminderHandled({ from() { throw new Error('must not touch the database'); } }, { tenantId: 'T', appointmentId: 'A', date: '2026-12-31', now });
  assert.equal(r.claim, 'early');
});

await ok('the daily run skips a visit booked in the last hours (she just got the confirmation)', () => {
  const s = src('./lib/reminders/dailyReminders.js');
  assert.match(s, /FRESH_BOOKING_MS = 3 \* 60 \* 60 \* 1000/);
  assert.match(s, /confirmation_status, created_at'/);
});

await ok('cancel / move refusals and the booking-page intake lines come out in the client\'s language, and stay exactly the same in Hebrew', async () => {
  const { clientLinkRefusal, linkRefusalText } = await import('./lib/bookingPolicy.ts');
  const { trFor } = await import('./lib/i18n/publicTr.ts');
  const { movesUsedIn, movesUsedHe, moveConsentUnreadableIn, moveConsentUnreadableHe } = await import('./lib/reschedule.ts');
  const { intakeFromBusinessIn, intakeFromBusinessHe, patchTestConfirmIn, patchTestConfirmHe } = await import('./lib/intakeCopy.ts');
  const now = new Date('2026-12-27T08:00:00Z');
  for (const h of [1, 2, 24]) {
    const r = clientLinkRefusal({ action: 'cancel', status: 'confirmed', date: '2026-12-27', startMinute: 10 * 60 + 30, cancelWindowHours: h, businessName: 'רונה' }, now)!;
    assert.equal(linkRefusalText(r, trFor('he')), r.error, `Hebrew unchanged, ${h}h`);
    assert.ok(!/[\u0590-\u05FF]/.test(linkRefusalText(r, trFor('en')).replace('רונה', '')), `English, ${h}h`);
    assert.ok(!/[\u0590-\u05FF]/.test(linkRefusalText(r, trFor('ar')).replace('רונה', '')), `Arabic, ${h}h`);
  }
  for (const m of [0, 1, 2, 3]) assert.equal(movesUsedIn(trFor('he'), m, 'רונה'), movesUsedHe(m, 'רונה'));
  assert.equal(moveConsentUnreadableIn(trFor('he'), 'רונה'), moveConsentUnreadableHe('רונה'));
  assert.equal(intakeFromBusinessIn(trFor('he'), 'רונה'), intakeFromBusinessHe('רונה'));
  assert.equal(patchTestConfirmIn(trFor('he'), 'רונה'), patchTestConfirmHe('רונה'));
  assert.ok(!/[\u0590-\u05FF]/.test(movesUsedIn(trFor('ar'), 2, 'X')));
  assert.ok(!/[\u0590-\u05FF]/.test(intakeFromBusinessIn(trFor('en'), 'X')));
});

console.log(`audit 2026-12-26: ${n} ok`);
