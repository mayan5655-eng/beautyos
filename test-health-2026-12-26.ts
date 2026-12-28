// Health monitoring (2026-12-26): every cron records how its run ENDED (cron_runs, lib/cronHeartbeat.js withCronFinish), an hourly
// watchdog (lib/watchdog.js, app/api/watchdog) checks crons / today's reminders / the booking page / WhatsApp and alerts the
// operator ONCE per new problem, and a public /api/health answers an outside uptime pinger without exposing anything.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { importApp } from './testkit/render.mjs';
import { CRON_JOBS, withCronFinish, summarizeCronBody, cronRunOk } from './lib/cronHeartbeat.js';
import {
  cronProblems, unhandledReminders, bookingPageProblem, whatsappFailureProblem, alreadyAlerted, formatWatchdogAlert,
  isRestDay, israelDayStart, dayBefore, runWatchdog, STUCK_MS,
} from './lib/watchdog.js';

const rd = (p: string) => readFileSync(p, 'utf8').split('\r\n').join('\n');
let n = 0;
const ok = async (name: string, fn: () => void | Promise<void>) => { await fn(); n++; console.log('ok -', name); };
const H = 60 * 60 * 1000;

// ── a tiny fake supabase client ─────────────────────────────────────────────
type Rows = Record<string, any[]>;
function fakeDb(tables: Rows, writes: any[] = []) {
  const q = (table: string) => {
    let rows = [...(tables[table] || [])];
    let head = false;
    const api: any = {
      select: (_c?: string, o?: any) => { if (o?.head) head = true; return api; },
      eq: (k: string, v: any) => { rows = rows.filter((r) => r[k] === v); return api; },
      neq: (k: string, v: any) => { rows = rows.filter((r) => r[k] !== v); return api; },
      in: (k: string, vs: any[]) => { rows = rows.filter((r) => vs.includes(r[k])); return api; },
      gte: (k: string, v: any) => { rows = rows.filter((r) => String(r[k]) >= String(v)); return api; },
      order: () => api, range: (a: number, b: number) => { rows = rows.slice(a, b + 1); return api; },
      limit: () => api,
      maybeSingle: async () => ({ data: rows[0] || null, error: null }),
      update: (v: any) => ({ eq: async (k: string, val: any) => { writes.push({ table, op: 'update', v, k, val }); return { error: null }; } }),
      upsert: async (v: any) => { writes.push({ table, op: 'upsert', v }); return { error: null }; },
      then: (res: any, rej: any) => Promise.resolve({ data: head ? null : rows, error: null, count: rows.length }).then(res, rej),
    };
    return api;
  };
  return { from: q };
}

// ── 1. the run record ───────────────────────────────────────────────────────
await ok('vercel.json: the watchdog runs hourly at a jittered minute, and is a known job', () => {
  const crons = JSON.parse(rd('vercel.json')).crons as Array<{ path: string; schedule: string }>;
  assert.ok(crons.some((c) => c.path === '/api/watchdog' && c.schedule === '47 * * * *'));
  assert.equal(CRON_JOBS.watchdog.path, '/api/watchdog');
});

await ok('every cron route exports GET (and POST) through withCronFinish with its own job, auth first', () => {
  for (const [job, { path }] of Object.entries(CRON_JOBS)) {
    const dir = join('app', ...path.split('/').filter(Boolean));
    const file = readdirSync(dir).find((f) => /^route\.(js|ts)$/.test(f))!;
    const src = rd(join(dir, file));
    assert.ok(src.includes(`export const GET = withCronFinish('${job}', cronGet);`), `${path}: GET wrapped`);
    assert.ok(!/export async function (GET|POST)\(/.test(src), `${path}: no unwrapped handler`);
    const auth = src.indexOf('isAuthorizedCron(request)) return cronUnauthorized()');
    assert.ok(auth > 0 && src.indexOf(`markCronRun('${job}')`) > auth, `${path}: auth before the stamp`);
  }
});

await ok('the run summary keeps counts only: no names, phones or tenant ids', () => {
  const s = summarizeCronBody({ success: true, sent: 3, date: '2026-12-27', results: [{ name: 'רונית', phone: '0501234567' }], fanout: { total: 4, ok: 3, failed: ['448e9e45'], timedOut: [], notStarted: [] } });
  assert.deepEqual(s, { success: true, sent: 3, results_count: 1, fanout_total: 4, fanout_ok: 3, fanout_failed: 1, fanout_timedOut: 0, fanout_notStarted: 0 });
  assert.ok(!JSON.stringify(s).includes('רונית') && !JSON.stringify(s).includes('050') && !JSON.stringify(s).includes('448e9e45'));
});

await ok('a run is ok only when it answered 2xx (not 207) and did not say success:false', () => {
  assert.equal(cronRunOk(200, { success: true }), true);
  assert.equal(cronRunOk(200, { success: false }), false);
  assert.equal(cronRunOk(207, { success: true }), false);
  assert.equal(cronRunOk(500, null), false);
});

await ok('withCronFinish records the outcome once per request, passes the response through, and records nothing for 401', async () => {
  const writes: any[] = [];
  const db = fakeDb({}, writes);
  const inner = async (_r: Request) => Response.json({ success: false, error: 'appointments read failed', sent: 0 }, { status: 500 });
  const POST = withCronFinish('send-reminders', inner, { db });
  const GET = withCronFinish('send-reminders', async (r: Request) => POST(r), { db });
  const res = await GET(new Request('http://x/api/send-reminders'));
  assert.equal(res.status, 500);
  assert.equal((await res.json()).error, 'appointments read failed', 'the body is still readable');
  assert.equal(writes.length, 1, 'GET handing on to POST is one record');
  assert.equal(writes[0].v.last_ok, false);
  assert.equal(writes[0].v.last_status, 500);
  assert.equal(writes[0].v.last_error, 'appointments read failed');
  const refused = withCronFinish('send-reminders', async (_r: Request) => new Response('no', { status: 401 }), { db });
  await refused(new Request('http://x'));
  assert.equal(writes.length, 1, '401 writes nothing');
  const thrower = withCronFinish('send-reminders', async (_r: Request): Promise<Response> => { throw new Error('boom'); }, { db });
  await assert.rejects(thrower(new Request('http://x')), /boom/);
  assert.equal(writes[1].v.last_ok, false);
});

// ── 2. cron problems ────────────────────────────────────────────────────────
const NOW = new Date('2026-12-27T10:30:00Z');
const at = (msAgo: number) => new Date(NOW.getTime() - msAgo).toISOString();
const healthyRows = () => Object.keys(CRON_JOBS).map((job) => ({ job, last_run_at: at(H / 2), last_finished_at: at(H / 2 - 60_000), last_ok: true }));

await ok('crons: healthy is silent; late, killed mid-run and failed are each named once', () => {
  assert.deepEqual(cronProblems(healthyRows(), NOW), []);
  const rows = healthyRows().map((r) => r.job === 'billing-charge-due' ? { ...r, last_run_at: at(30 * H), last_finished_at: at(30 * H) }
    : r.job === 'send-reminders' ? { ...r, last_run_at: at(STUCK_MS + 60_000), last_finished_at: at(25 * H) }
    : r.job === 'content-remind' ? { ...r, last_ok: false, last_error: 'boom' }
    : r.job === 'watchdog' ? { ...r, last_run_at: at(10 * H) } : r);
  const keys = cronProblems(rows, NOW).map((p) => p.key).sort();
  assert.deepEqual(keys, ['failed:content-remind', 'stale:billing-charge-due', 'stuck:send-reminders']);
  const text = cronProblems(rows, NOW).map((p) => p.text).join('\n');
  assert.match(text, /חיוב חודשי של מנויות לא רצה בזמן/);
  assert.match(text, /תזכורות לתורים התחילה .* ולא סיימה/);
  assert.match(text, /תזכורת בוקר ללוח התוכן - ההרצה האחרונה לא הצליחה: boom/);
});

await ok('crons: a run still going (under 15 minutes) is not "stuck"; a job without any finish yet is not judged', () => {
  const rows = healthyRows().map((r) => r.job === 'send-reminders' ? { ...r, last_run_at: at(5 * 60_000), last_finished_at: at(25 * H) } : r);
  assert.deepEqual(cronProblems(rows, NOW), []);
  const legacy = healthyRows().map((r) => ({ job: r.job, last_run_at: r.last_run_at }));
  assert.deepEqual(cronProblems(legacy, NOW), []);
});

// ── 3. reminders ────────────────────────────────────────────────────────────
const deps = { isPersonal: (a: any) => a.kind === 'personal', isDemoTenantId: (t: string) => t.startsWith('00000000'), isYomTov: () => false };
const T = 'aaaaaaaa-1111-2222-3333-444444444444';
const old = '2026-12-20T08:00:00Z';
const appt = (id: string, extra: any = {}) => ({ id, date: '2026-12-27', tenant_id: T, client_phone: '0500000000', client_id: null, confirmation_status: 'pending', created_at: old, kind: 'appointment', ...extra });

await ok('reminders: an eligible appointment with no claim is missed; everything skipped on purpose is not', () => {
  const appts = [
    appt('a1'), appt('a2'), // a2 is handled
    appt('p', { kind: 'personal' }),
    appt('fresh', { created_at: '2026-12-26T09:00:00Z' }), // booked yesterday: its confirmation may stand in
    appt('nophone', { client_phone: '' }),
    appt('demo', { tenant_id: '00000000-0000-0000-0000-000000000001' }),
    appt('other-day', { date: '2026-12-28' }),
  ];
  const r = unhandledReminders({ appts, settingsByTenant: { [T]: {} }, closed: new Set(), handled: new Set(['a2']), today: '2026-12-27', deps });
  assert.deepEqual(r.missed.map((a: any) => a.id), ['a1']);
  assert.equal(r.eligible, 2);
  const off = unhandledReminders({ appts: [appt('a1')], settingsByTenant: { [T]: { reminders_enabled: false } }, closed: new Set(), handled: new Set(), today: '2026-12-27', deps });
  const closed = unhandledReminders({ appts: [appt('a1')], settingsByTenant: { [T]: {} }, closed: new Set([T]), handled: new Set(), today: '2026-12-27', deps });
  assert.equal(closed.missed.length, 0);
  assert.equal(off.missed.length, 0, 'her reminders switch off');
  const paused = unhandledReminders({ appts: [appt('a1')], settingsByTenant: { [T]: { automations: { paused: true } } }, closed: new Set(), handled: new Set(), today: '2026-12-27', deps });
  assert.equal(paused.missed.length, 0, 'automations paused');
});

await ok('reminders: the cutoff is the start of yesterday in Israel, the earlier of UTC+2/+3', () => {
  assert.equal(dayBefore('2027-01-01'), '2026-12-31');
  assert.equal(israelDayStart('2026-12-26').toISOString(), '2026-12-25T21:00:00.000Z');
  assert.equal(isRestDay('2026-12-26'), true, 'a Saturday');
  assert.equal(isRestDay('2026-12-27'), false);
});

// ── 4. booking page, WhatsApp, dedupe ───────────────────────────────────────
await ok('booking page: 200 with the name is fine; another status, a missing name, or no answer is a problem', () => {
  assert.equal(bookingPageProblem({ status: 200, html: '<title>קליניקת דמו - קוסמטיקה</title>' }, 'קליניקת דמו - קוסמטיקה'), null);
  assert.match(bookingPageProblem({ status: 500, html: '' }, 'x')!.text, /עונה 500/);
  assert.match(bookingPageProblem({ status: 200, html: 'Application error' }, 'קליניקת דמו')!.text, /בלי שם העסק/);
  assert.match(bookingPageProblem({ error: 'no answer within 20s' }, 'x')!.text, /לא נטען/);
});

await ok('WhatsApp failures: only a pile (5+ and more than sent) is a problem', () => {
  const rows = (f: number, s: number) => [...Array(f).fill({ status: 'failed' }), ...Array(s).fill({ status: 'sent' })];
  assert.equal(whatsappFailureProblem(rows(4, 0)), null);
  assert.equal(whatsappFailureProblem(rows(6, 10)), null);
  assert.match(whatsappFailureProblem(rows(6, 2))!.text, /6 הודעות וואטסאפ נכשלו/);
});

await ok('dedupe: one alert per new problem; the same problems within 12 hours say nothing', () => {
  const problems = [{ key: 'stale:invariants', text: 'x' }];
  assert.match(formatWatchdogAlert(problems, new Set()), /^בדיקת תקינות שעתית: משהו לא עובד/);
  const recent = alreadyAlerted([{ details: { keys: ['stale:invariants'] } }]);
  assert.equal(formatWatchdogAlert(problems, recent), '');
  assert.notEqual(formatWatchdogAlert([...problems, { key: 'booking-page', text: 'y' }], recent), '', 'a new problem alerts again');
  assert.equal(formatWatchdogAlert([], new Set()), '');
});

// ── 5. the whole run against fake data ──────────────────────────────────────
await ok('runWatchdog: names a missed reminder, a down page and a logged-out session; sends nothing itself', async () => {
  const writes: any[] = [];
  const db = fakeDb({
    cron_runs: healthyRows(),
    appointments: [appt('a1'), appt('a2')],
    settings: [{ tenant_id: T }, { tenant_id: '00000000-0000-0000-0000-000000000001', business_name: 'קליניקת דמו' }],
    // A bare claim is no longer "handled" (2026-12-27 audit HI-14): only a reminder row or an automatic claim marked sent.
    reminder_claims: [{ appointment_id: 'a2', kind: 'day_before:2026-12-27' }],
    whatsapp_messages: [],
    wa_auto_claims: [],
  }, writes);
  const fetched: string[] = [];
  const r = await runWatchdog({
    db, baseUrl: 'https://kalmea.example', now: NOW,
    deps: { ...deps, closedTenantIds: async () => new Set(), checkInstanceState: async () => ({ ok: true, authorized: false, stateInstance: 'notAuthorized' }),
      fetch: (async (u: string) => { fetched.push(u); return new Response('down', { status: 502 }); }) as any },
  });
  const keys = r.problems.map((p) => p.key).sort();
  assert.deepEqual(keys, ['booking-page', 'reminders:2026-12-27', 'wa-session']);
  assert.deepEqual(fetched, ['https://kalmea.example/demo-cosmetics']);
  assert.equal(writes.length, 0, 'the watchdog reads only');
  const text = r.problems.find((p) => p.key.startsWith('reminders'))!.text;
  assert.match(text, /2 תורים להיום \(2026-12-27\) לא קיבלו תזכורת/, 'a2 has only a bare claim: missed too');
  assert.ok(text.includes(T.slice(0, 8)) && !text.includes(T), 'a short business id only');
});

// ── 6. the route and /api/health ────────────────────────────────────────────
await ok('the watchdog route: cron auth first, alerts only through raiseOpsAlert to the operator number, never a client', () => {
  const src = rd('app/api/watchdog/route.ts');
  assert.ok(src.indexOf('isAuthorizedCron(request)) return cronUnauthorized()') < src.indexOf("markCronRun('watchdog')"));
  assert.match(src, /raiseOpsAlert\(\{[\s\S]*to: String\(process\.env\.NEXT_PUBLIC_SUPPORT_WHATSAPP/);
  assert.ok(!/sendWhatsApp\(/.test(src), 'no direct send');
  assert.ok(!src.includes('448e9e45'));
});

await ok('/api/health: public, no secrets or tenant data, 503 when the database does not answer', async () => {
  const src = rd('app/api/health/route.ts');
  assert.ok(!src.includes('isAuthorizedCron'), 'public on purpose');
  assert.ok(!/tenant_id|business_name|appointments|clients/.test(src.replace(/^\/\/.*$/gm, '')), 'reads cron_runs only');
  const { GET } = await importApp('app/api/health/route.ts');
  const res = await GET(new Request('http://x/api/health'));
  // The test environment's database is a placeholder that cannot answer: the honest answer is 503, not a fake "ok".
  assert.equal(res.status, 503);
  const body = await res.json();
  assert.deepEqual(Object.keys(body).sort(), ['build', 'checks', 'ok', 'time']);
  assert.equal(body.ok, false);
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

console.log(`${n} passed`);
