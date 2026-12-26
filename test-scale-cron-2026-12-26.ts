// test-scale-cron-2026-12-26.ts
//
// The 100-businesses scale audit (2026-12-26): the smart reminders' global cap scales with the businesses that have someone
// to message, rotates its start, reads a bounded appointment window and only the client columns it uses; the daily reminders
// have a catch-up run that cannot double-send; the all-tenant crons that were serial loops run through lib/cronFanout.js with
// a budget. Pure logic is run for real against in-memory fakes; the wiring is checked in the source. Nothing reaches anyone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeCapDb } from './testkit/capDb.js';
import { runSmartReminders as runSmartRemindersTyped, selectWithCaps, runCapFor, DEFAULT_CAPS, dateNDaysAgo } from './lib/reminders/smartReminders.js';
import { runDailyReminders, FRESH_BOOKING_MS, CATCHUP_DELAY_MS, STATUS_UNCLAIMED } from './lib/reminders/dailyReminders.js';
import { reminderCronSlot } from './lib/shabbat.js';

// The engine's JSDoc names only its first three options; the rest (now, caps) are real parameters.
const runSmartReminders = runSmartRemindersTyped as unknown as (o: Record<string, unknown>) => Promise<{ stats: any }>;

let n = 0;
const ok = async (name: string, fn: () => unknown | Promise<unknown>) => { await fn(); n++; console.log('ok -', name); };
const raw = (p: string) => (readFileSync as any)(p, { encoding: 'utf8', raw: true }) as string;
const pad = (x: number, w = 3) => String(x).padStart(w, '0');

// ── 1. the smart reminders' global cap ─────────────────────────────────────────────────────────────────────────────────
await ok('the global cap scales with the businesses that have candidates, never below 200, never above maxPerRun', () => {
  assert.equal(runCapFor(DEFAULT_CAPS, 3), 200);
  assert.equal(runCapFor(DEFAULT_CAPS, 30), 600);
  assert.equal(runCapFor(DEFAULT_CAPS, 100), DEFAULT_CAPS.maxPerRun);
  assert.equal(runCapFor({ perRun: 200, perTenant: 20 }, 100), 2000, 'no maxPerRun: perTenant x businesses');
});

await ok('100 businesses, each with a birthday, a review and winbacks: every birthday and review is selected', () => {
  const mk = (t: number, i: string, type: string) => ({ tenantId: `t${pad(t)}`, clientId: `t${pad(t)}-${i}`, type, referenceId: 'r', client: {} });
  const all: any[] = [];
  for (let t = 0; t < 100; t++) {
    all.push(mk(t, 'b', 'birthday'), mk(t, 'r', 'review'));
    for (let i = 0; i < 30; i++) all.push(mk(t, `w${i}`, 'winback'));
  }
  const { selected, deferred } = selectWithCaps(all, DEFAULT_CAPS);
  assert.equal(selected.filter((c) => c.type === 'birthday').length, 100);
  assert.equal(selected.filter((c) => c.type === 'review').length, 100);
  assert.equal(selected.length, DEFAULT_CAPS.maxPerRun);
  assert.equal(selected.length + deferred.length, all.length);
  // A fixed cap below two per business (the old 200 at 150 businesses): some reviews wait for a tomorrow that never comes.
  const old = selectWithCaps(all, { perRun: 150, perTenant: 20, maxPerRun: 150 });
  assert.ok(old.selected.filter((c) => c.type === 'review').length < 100);
});

await ok('the round-robin start rotates with the offset (the lowest ids do not always get the extra slot)', () => {
  const cands = ['a', 'b', 'c', 'd'].flatMap((t) => [0, 1].map((i) => ({ tenantId: t, clientId: `${t}${i}`, type: 'winback', referenceId: 'r', client: {} })));
  const tight = { perRun: 2, perTenant: 5, maxPerRun: 2 };
  const firstOf = (offset: number) => selectWithCaps(cands, tight, { offset }).selected.map((c) => c.tenantId);
  assert.deepEqual(firstOf(0), ['a', 'b']);
  assert.deepEqual(firstOf(1), ['b', 'c']);
  assert.deepEqual(firstOf(3), ['d', 'a']);
  assert.deepEqual(firstOf(-1), ['d', 'a'], 'a negative offset still lands in range');
});

// ── 2. bounded reads, and what a deferred birthday costs ───────────────────────────────────────────────────────────────
await ok('appointments are read from ~400 days back (plus the future), clients by named columns, and the result is unchanged', async () => {
  const NOW = new Date('2026-10-05T12:00:00Z');
  const T = 'tenant-scale';
  const clients = Array.from({ length: 6 }, (_, i) => ({ id: `c${i}`, name: `C${i}`, phone: `050000000${i}`, tenant_id: T, marketing_consent: true, status: 'active', birthday: null }));
  const appointments = [
    { id: 'a0', client_id: 'c0', date: dateNDaysAgo(200, NOW), tenant_id: T, confirmation_status: 'confirmed' }, // win-back
    { id: 'a1', client_id: 'c1', date: dateNDaysAgo(20, NOW), tenant_id: T, confirmation_status: 'confirmed' },  // too recent
    { id: 'a2', client_id: 'c2', date: dateNDaysAgo(900, NOW), tenant_id: T, confirmation_status: 'confirmed' },
    { id: 'a3', client_id: 'c2', date: dateNDaysAgo(150, NOW), tenant_id: T, confirmation_status: 'confirmed' }, // last visit wins
  ];
  const db = makeCapDb({ settings: [{ tenant_id: T, business_name: 'S' }], clients, appointments, packages: [], auto_reminders_log: [] });
  const seen: { table: string; cols: string; gte: [string, string] | null }[] = [];
  const from = db.from.bind(db);
  db.from = (t: string) => {
    const c: any = from(t);
    const rec = { table: t, cols: '', gte: null as [string, string] | null };
    seen.push(rec);
    const sel = c.select, gte = c.gte;
    c.select = (cols: string, o: unknown) => { rec.cols = cols; return sel(cols, o); };
    c.gte = (col: string, v: string) => { rec.gte = [col, v]; return gte(col, v); };
    return c;
  };
  const sent: string[] = [];
  const out = await runSmartReminders({ db, now: NOW, send: async (phone: string) => { sent.push(phone); return { ok: true }; } });
  assert.deepEqual(sent.sort(), ['0500000000', '0500000002'], 'win-back for c0 and c2 (last visit 150 days ago), not c1');
  const apptRead = seen.find((r) => r.table === 'appointments' && /confirmation_status, service$/.test(r.cols));
  assert.ok(apptRead && apptRead.gte && apptRead.gte[0] === 'date' && apptRead.gte[1] === dateNDaysAgo(400, NOW), JSON.stringify(apptRead));
  const clientRead = seen.find((r) => r.table === 'clients');
  assert.ok(clientRead && clientRead.cols !== '*' && /marketing_consent/.test(clientRead.cols) && /birthday/.test(clientRead.cols));
  assert.deepEqual(out.stats.deferredByType, {});
});

await ok('a birthday deferred by the cap is counted by type, and the route raises it', async () => {
  const NOW = new Date('2026-10-05T12:00:00Z');
  const T = 'tenant-bday';
  const clients = Array.from({ length: 5 }, (_, i) => ({ id: `b${i}`, name: `B${i}`, phone: `05100000${i}`, tenant_id: T, marketing_consent: true, birthday: '1990-10-05' }));
  const db = makeCapDb({ settings: [{ tenant_id: T, business_name: 'S' }], clients, appointments: [], packages: [], auto_reminders_log: [] });
  const out = await runSmartReminders({ db, now: NOW, caps: { perRun: 2, perTenant: 2, maxPerRun: 2 }, send: async () => ({ ok: true }) });
  assert.equal(out.stats.deferredByType.birthday, 3);
  const route = raw('app/api/send-smart-reminders/route.js');
  assert.match(route, /stats\.deferredByType\?\.birthday/);
  assert.match(route, /stats\.deferredByType\?\.review/);
});

// ── 3. the daily reminders' catch-up run ───────────────────────────────────────────────────────────────────────────────
const deps = {
  startMinute: (a: any) => (a.start_minute ?? a.hour * 60),
  isPersonal: (a: any) => a.kind === 'personal',
  confirmLinks: () => ({ confirmUrl: 'https://x/c', cancelUrl: 'https://x/x' }),
  isDemoTenantId: () => false,
  isMissingColumnError: () => false,
};
const TOMORROW = '2026-10-06';
const dailyWorld = (createdAt: string | null = null) => ({
  settings: [{ tenant_id: 'T1', business_name: 'Biz' }],
  appointments: [{ id: 'x1', name: 'Dana', service: 'facial', date: TOMORROW, hour: 10, start_minute: 600, duration: 45, client_phone: '0501234567', tenant_id: 'T1', confirmation_status: 'confirmed', kind: 'appointment', created_at: createdAt }],
  whatsapp_messages: [],
});
const withClaims = (db: any, error: { code?: string; message: string } | null) => {
  const from = db.from.bind(db);
  db.from = (t: string) => {
    const c: any = from(t);
    if (t === 'reminder_claims') c.insert = () => Promise.resolve({ error });
    return c;
  };
  return db;
};

await ok('catch-up: a reminder already claimed by the first run is not sent again', async () => {
  const sent: string[] = [];
  const db = withClaims(makeCapDb(dailyWorld()), { code: '23505', message: 'duplicate key' });
  const run = await runDailyReminders({ db, send: async (p: string) => { sent.push(p); return { ok: true }; }, tomorrow: TOMORROW, baseUrl: 'https://x', deps, requireClaim: true, freshBookingMs: FRESH_BOOKING_MS + CATCHUP_DELAY_MS });
  assert.equal(sent.length, 0);
  assert.equal(run.results[0].status, 'כבר נשלח');
});

await ok('catch-up: without a claim (no reminder_claims table) it sends nothing; the regular run keeps the old behaviour', async () => {
  const none = { code: '42P01', message: 'relation "reminder_claims" does not exist' };
  const sent: string[] = [];
  const run = await runDailyReminders({ db: withClaims(makeCapDb(dailyWorld()), none), send: async (p: string) => { sent.push(p); return { ok: true }; }, tomorrow: TOMORROW, baseUrl: 'https://x', deps, requireClaim: true });
  assert.equal(sent.length, 0);
  assert.equal(run.results[0].status, STATUS_UNCLAIMED);
  const sent2: string[] = [];
  await runDailyReminders({ db: withClaims(makeCapDb(dailyWorld()), none), send: async (p: string) => { sent2.push(p); return { ok: true }; }, tomorrow: TOMORROW, baseUrl: 'https://x', deps });
  assert.equal(sent2.length, 1);
});

await ok('catch-up: "booked just now" is judged as of the first run (a booking 3h10m old is still skipped)', async () => {
  const nowMs = Date.parse('2026-10-05T14:40:00Z');
  const created = new Date(nowMs - (3 * 60 + 10) * 60_000).toISOString();
  const sent: string[] = [];
  const run = await runDailyReminders({ db: makeCapDb(dailyWorld(created)), send: async (p: string) => { sent.push(p); return { ok: true }; }, tomorrow: TOMORROW, baseUrl: 'https://x', deps, now: () => nowMs, requireClaim: true, freshBookingMs: FRESH_BOOKING_MS + CATCHUP_DELAY_MS });
  assert.equal(sent.length, 0);
  assert.match(run.results[0].status, /נקבע זה עתה/);
});

await ok('the catch-up entries pass the Shabbat / hour gate exactly where the :00 entries do', () => {
  const at = (iso: string) => new Date(iso);
  // An ordinary Monday, winter (UTC+2) and summer (UTC+3): 14:40 runs, the night entries do not.
  for (const day of ['2026-12-07', '2026-07-06']) {
    assert.equal(reminderCronSlot(at(`${day}T14:00:00Z`)).run, true);
    assert.equal(reminderCronSlot(at(`${day}T14:40:00Z`)).run, true, `${day} 14:40`);
    assert.equal(reminderCronSlot(at(`${day}T10:40:00Z`)).run, false);
    assert.equal(reminderCronSlot(at(`${day}T17:40:00Z`)).run, false);
    assert.equal(reminderCronSlot(at(`${day}T18:40:00Z`)).run, false);
  }
  // A Friday: the early entry and its catch-up run, the afternoon ones do not.
  assert.equal(reminderCronSlot(at('2026-12-11T10:00:00Z')).run, true);
  assert.equal(reminderCronSlot(at('2026-12-11T10:40:00Z')).run, true);
  assert.equal(reminderCronSlot(at('2026-12-11T14:40:00Z')).run, false);
  // Saturday night in winter: the night entry that runs, and its catch-up in the same hour; never during Shabbat.
  const night = [17, 18].find((h) => reminderCronSlot(at(`2026-12-12T${h}:00:00Z`)).run);
  assert.ok(night, 'one night entry runs');
  assert.equal(reminderCronSlot(at(`2026-12-12T${night}:40:00Z`)).run, true);
  assert.equal(reminderCronSlot(at('2026-12-12T14:40:00Z')).run, false, 'Shabbat afternoon: held');
});

await ok('vercel.json: catch-up entry, smart reminders 30 minutes later, and the route detects the catch-up', () => {
  const crons = JSON.parse(readFileSync('vercel.json', 'utf8')).crons as Array<{ path: string; schedule: string }>;
  const has = (p: string, s: string) => crons.some((c) => c.path === p && c.schedule === s);
  assert.ok(has('/api/send-reminders', '40 10,14,17,18 * * *'));
  for (const s of ['30 10 * * *', '30 14 * * *', '30 17,18 * * *']) assert.ok(has('/api/send-smart-reminders', s), s);
  assert.ok(!crons.some((c) => c.path === '/api/send-smart-reminders' && /^0 /.test(c.schedule)), 'no smart run on the same minute as send-reminders');
  const r = raw('app/api/send-reminders/route.js');
  assert.match(r, /getUTCMinutes\(\) >= 30/);
  assert.match(r, /requireClaim: true/);
  assert.match(r, /fanOut\(\[\.\.\.queuedByTenant\(run\.results\)\]/, 'owner notices in parallel, within the budget');
});

// ── 4-10. the other crons ──────────────────────────────────────────────────────────────────────────────────────────────
await ok('send-greetings: fanOut with a budget, rotated by day, and an alert for whoever it missed', () => {
  const r = raw('app/api/send-greetings/route.js');
  assert.match(r, /export const maxDuration = 300;/);
  assert.match(r, /fanOut\(rotateByDay\(tenants, now\)/);
  assert.match(r, /concurrency: 4, budgetMs: 200_000/);
  assert.match(r, /describeMissed\("ברכות אישיות", fan\)/);
  assert.match(r, /raiseOpsAlert\(/);
  assert.doesNotMatch(r, /for \(const t of tenants\)/);
});

await ok('facebook ad spend: Graph calls time out, tenants run through fanOut inside maxDuration, in a fixed rotating order', () => {
  assert.match(readFileSync('lib/facebook/insights.js', 'utf8'), /fetch\(url\.toString\(\), \{ signal: AbortSignal\.timeout\(15000\) \}\)/);
  const r = raw('app/api/facebook/ad-spend/route.ts');
  const max = Number(/export const maxDuration = (\d+)/.exec(r)?.[1]);
  const budget = Number(/budgetMs: (\d+)_000/.exec(r)?.[1]) * 1000;
  const item = Number(/itemTimeoutMs: (\d+)_000/.exec(r)?.[1]) * 1000;
  assert.ok(budget + item < max * 1000, `${budget} + ${item} < ${max}s`);
  assert.match(r, /list\.sort\(/);
  assert.match(r, /await fanOut\(ordered,/);
});

await ok('content reminders: fanOut with a ~40 s budget under the 60 s limit', () => {
  const r = raw('app/api/content/remind/route.ts');
  assert.match(r, /export const maxDuration = 60;/);
  assert.match(r, /budgetMs: 40_000, itemTimeoutMs: 15_000/);
});

await ok('weekly report and evening summary: 90 s budgets inside a raised maxDuration, weekly report alerts', () => {
  const w = raw('app/api/send-weekly-report/route.js');
  assert.match(w, /export const maxDuration = 180;/);
  assert.match(w, /budgetMs: 90_000/);
  assert.match(w, /describeMissed\("סיכום שבועי", summary\)/);
  assert.match(readFileSync('lib/eveningRun.js', 'utf8'), /budgetMs = 90_000/);
  assert.match(raw('app/api/send-owner-evening/route.js'), /export const maxDuration = 180;/);
});

await ok('memberships due list: every row, paged, oldest due date first (no .limit(1000))', () => {
  const r = readFileSync('lib/membershipsRepo.ts', 'utf8');
  const listDue = r.slice(r.indexOf('async listDue('), r.indexOf('async listStaleCharging('));
  assert.match(listDue, /readAllRows\(db, 'client_memberships', \{ order: \['next_charge_on', 'id'\]/);
  assert.doesNotMatch(listDue.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n'), /limit\(1000\)/);
});

await ok('billing runDue: no invoice is started past the budget; they stay pending for the next run', () => {
  const s = readFileSync('lib/billing/service.ts', 'utf8');
  const tail = s.slice(s.indexOf('const pending = await d.repo.pendingInvoices();'));
  assert.match(tail.slice(0, 400), /opts\.budgetMs && Date\.now\(\) - started > opts\.budgetMs\) \{ sum\.invoicesDeferred/);
});

console.log(`\n${n} checks passed`);
