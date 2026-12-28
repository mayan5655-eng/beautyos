// test-deposit-chain-2026-12-27.ts
//
// The deposit chain of the 2026-12-27 audit, the parts outside lib/grow/cancelFees.ts (whose behaviour is tested in test-grow-cancel.ts):
//   HI-04  the fee detection route answers a real error; the app retries once and tells her; the cron's sweep is the safety net
//   MD-01  every path that confirms a held booking sends the confirmation once (confirmation_sent guard)
//   MD-02  the booking request id: helpers, the route's replay, the page's id, the migration
//   MD-04  no manual deposit next to the Grow deposit (page and answer)
//   MD-05  a deposit service fails closed when the policy cannot be read
//   LO-01  the line under the booking button says the slot is held, in deposit mode
//   LO-04  the comment about system_hold matches the live constraint
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanRequestId, findByRequestId, insertWithRequestId, isMissingRequestIdColumn } from './lib/bookingRequestId.js';

let n = 0;
const ok = async (name: string, fn: () => void | Promise<void>) => { await fn(); n++; console.log('ok -', name); };
// The real (tr-wrapped) source: these checks protect the code, not only the words (scripts/test-source-view.mjs, raw).
const read = (p: string) => String(readFileSync(p, { encoding: 'utf8', raw: true } as never)).replace(/\r\n/g, '\n');

// A tiny stand-in for the supabase query builder: records the filters, answers what the test says.
function fakeDb(answer: (filters: Record<string, unknown>) => { data: unknown; error: unknown }) {
  return {
    from() {
      const filters: Record<string, unknown> = {};
      const q = {
        select() { return q; },
        eq(k: string, v: unknown) { filters[k] = v; return q; },
        limit() { return Promise.resolve(answer(filters)); },
      };
      return q;
    },
  };
}

await ok('MD-02 cleanRequestId takes the page\'s id shape only', () => {
  assert.equal(cleanRequestId('3F2504E0-4F89-41D3-9A0C-0305E82C3301'), '3f2504e0-4f89-41d3-9a0c-0305e82c3301');
  assert.equal(cleanRequestId(undefined), null); assert.equal(cleanRequestId(42), null);
  assert.equal(cleanRequestId("x'; drop table"), null); assert.equal(cleanRequestId('abc'), null, 'too short');
  assert.equal(cleanRequestId('a'.repeat(65)), null, 'too long');
});

await ok('MD-02 findByRequestId: the same business, the same request AND the same phone; a missing column is "none", quietly', async () => {
  const row = { id: 'ap1', date: '2026-12-28', confirmation_status: 'confirmed', client_phone: '0501234567' };
  let seen: Record<string, unknown> = {};
  const db = fakeDb((f) => { seen = f; return { data: [row], error: null }; });
  assert.deepEqual(await findByRequestId(db, 'T1', 'req-12345678', '0501234567'), row);
  assert.equal(seen.tenant_id, 'T1'); assert.equal(seen.client_request_id, 'req-12345678');
  assert.equal(await findByRequestId(db, 'T1', 'req-12345678', '0509999999'), null, 'another phone never reads her booking');
  assert.equal(await findByRequestId(db, 'T1', null, '0501234567'), null, 'no id, no lookup');
  const missing = fakeDb(() => ({ data: null, error: { code: '42703', message: 'column appointments.client_request_id does not exist' } }));
  assert.equal(await findByRequestId(missing, 'T1', 'req-12345678', '0501234567'), null, 'before the migration: nothing found, nothing thrown');
});

await ok('MD-02 insertWithRequestId: stores the id; without the column, the same row once more without it; any other error stands', async () => {
  const calls: Record<string, unknown>[] = [];
  const row = { tenant_id: 'T1', name: 'דנה' };
  await insertWithRequestId(row, 'req-12345678', async (r: Record<string, unknown>) => { calls.push(r); return { data: r, error: null }; });
  assert.equal(calls.length, 1); assert.equal(calls[0].client_request_id, 'req-12345678');
  calls.length = 0;
  const res = await insertWithRequestId(row, 'req-12345678', async (r: Record<string, unknown>) => {
    calls.push(r);
    return 'client_request_id' in r ? { data: null, error: { code: 'PGRST204', message: "Could not find the 'client_request_id' column of 'appointments' in the schema cache" } } : { data: r, error: null };
  });
  assert.equal(calls.length, 2); assert.ok(!('client_request_id' in calls[1])); assert.equal(res.error, null);
  calls.length = 0;
  const other = await insertWithRequestId(row, 'req-12345678', async (r: Record<string, unknown>) => { calls.push(r); return { data: null, error: { code: '23P01', message: 'conflicting key value violates exclusion constraint' } }; });
  assert.equal(calls.length, 1); assert.equal((other.error as { code: string }).code, '23P01');
  assert.equal(isMissingRequestIdColumn({ code: '42703', message: 'column "buffer_minutes" of relation "appointments" does not exist' }), false, 'never another column');
  calls.length = 0;
  await insertWithRequestId(row, null, async (r: Record<string, unknown>) => { calls.push(r); return { data: r, error: null }; });
  assert.ok(!('client_request_id' in calls[0]), 'no id: the row as it always was');
});

await ok('MD-02 the route answers a repeat with the first booking, before the slot check, and a 23505 twin too; the page keeps its id for the retry', () => {
  const r = read('app/api/book-appointment/route.js');
  const replayAt = r.indexOf('const prior = await findByRequestId(supabase, activeTenantId, requestId, phoneLocal);');
  assert.ok(replayAt > 0 && replayAt < r.indexOf('if (!teamMode && overlapsLunch(') && replayAt < r.indexOf('const clash = clashesWith('), 'checked before the break and the slot');
  assert.ok(/insertWithRequestId\(row, requestId, \(r\) => supabase\.from\("appointments"\)\.insert\(r\)/.test(r), 'the insert carries the id');
  assert.ok(/const twin = error\.code === "23505" \? await findByRequestId\(/.test(r) && /if \(twin\) return Response\.json\(await replay\(twin\)\);/.test(r), 'a double submit gets the twin\'s booking, not "taken"');
  assert.ok(/const requestId = cleanRequestId\(rawRequestId\);/.test(r));
  const page = read('app/BookingPage.jsx');
  assert.ok(/const requestIdRef = useRef\(null\);/.test(page) && /if \(!requestIdRef\.current\) requestIdRef\.current = newRequestId\(\);/.test(page) && /requestId: requestIdRef\.current,/.test(page));
  assert.ok(/if \(res\.status < 500\) requestIdRef\.current = null;/.test(page), 'a clear answer ends the attempt; a lost one (catch) keeps the id');
  assert.ok(/crypto\.randomUUID\(\)/.test(page));
  const mig = read('supabase/migrations/appointments_client_request_id_2026-12-27.sql');
  assert.match(mig.split('\n')[0], /^-- STATUS: (WRITTEN, NOT RUN|APPLIED )/);
  assert.ok(/add column if not exists client_request_id text/.test(mig) && /create unique index if not exists appointments_tenant_client_request_uniq\s+on public\.appointments \(tenant_id, client_request_id\)\s+where client_request_id is not null/.test(mig));
  assert.ok(!/drop |delete from|truncate|update public/i.test(mig.replace(/^--.*$/gm, '')), 'additive only');
  assert.ok(/-- ── verify/.test(mig));
});

await ok('MD-04 the manual deposit is not shown or answered when the Grow deposit applies', () => {
  const r = read('app/api/book-appointment/route.js');
  assert.ok(/const manualDeposit = \(rules\.depositAmount > 0 && !\(policy && policy\.mode === "deposit"\)\)/.test(r) && /deposit: manualDeposit,/.test(r));
  assert.ok(!/deposit: rules\.depositAmount > 0 \?/.test(r), 'the old unconditional answer is gone');
  const page = read('app/BookingPage.jsx');
  assert.ok(/const growDeposit = needsPolicy && growPolicy\.mode === "deposit";/.test(page));
  assert.ok(/\{bookingRules\.depositAmount > 0 && !growDeposit && <>/.test(page));
});

await ok('MD-05 a deposit service fails closed when the policy cannot be read; a missing table is still "no policy"', () => {
  const r = read('app/api/book-appointment/route.js');
  assert.ok(/policyUnreadable = !\/does not exist\|schema cache\/i\.test\(msg\);/.test(r));
  assert.ok(/if \(policyUnreadable && svcRow\.requires_deposit === true\) \{[\s\S]{0,260}status: 503/.test(r));
  const bookingErrors = read('lib/bookingErrors.ts');
  assert.ok(bookingErrors.includes('לא הצלחנו לבדוק את תנאי המקדמה כרגע. אפשר לנסות שוב בעוד רגע?'), 'the message is translated for the page');
  // The hold release has its own try: its failure never makes the policy "unreadable".
  const rel = r.indexOf('await releaseExpiredHolds(policyDeps, activeTenantId, offerFreedHold);');
  const pol = r.indexOf('policy = await activePolicy(policyDeps, activeTenantId);');
  assert.ok(rel > 0 && pol > rel && /catch \(holdErr\)/.test(r.slice(rel, pol)));
});

await ok('LO-01 in deposit mode the line under the button says the slot is held until the deposit is paid', () => {
  const page = read('app/BookingPage.jsx');
  assert.ok(/\{growDeposit \? tr\("התור יישמר עבורך ל-30 דקות, עד לתשלום המקדמה\. יש שאלה\? אפשר לפנות אלינו בוואטסאפ"\) : tr\("התור נשמר מיד/.test(page));
  for (const f of ['public.en.json', 'public.ar.json']) assert.ok(JSON.parse(read(`lib/i18n/strings/${f}`))['התור יישמר עבורך ל-30 דקות, עד לתשלום המקדמה. יש שאלה? אפשר לפנות אלינו בוואטסאפ'], f);
});

await ok('HI-04 detection: a real error status, a retry and a visible message in the app, the sweep in the cron', () => {
  const route = read('app/api/grow/fees/detect/route.ts');
  assert.ok(/status: 500/.test(route) && /does not exist\|schema cache/.test(route), 'a failure is a 500; only a missing table is "no policy"');
  const app = read('app/beautyos.jsx');
  const fn = app.slice(app.indexOf('const notifyFeeDetect = (appointmentId, event) => {'), app.indexOf('// A fee was charged from a question'));
  assert.ok(/r\.ok && j && j\.success !== false/.test(fn), 'a 500 or success:false is a failure');
  assert.ok(/ok \|\| new Promise\(res => setTimeout\(res, 2000\)\)\.then\(once\)/.test(fn), 'retried once');
  assert.ok(/toast\(tr\("השינוי בתור נשמר, אבל בדיקת דמי הביטול והמקדמה לא הושלמה\."\), "error", \{ label: tr\("לנסות שוב"\), onClick: \(\) => notifyFeeDetect\(appointmentId, event\) \}\)/.test(fn), 'then she is told, with a button to try again');
  assert.ok(!/\.catch\(\(\) => \{\}\)/.test(fn), 'no silent catch');
  const cron = read('app/api/grow/release-holds/route.ts');
  assert.ok(/sweepPaidDeposits\(deps, \{ fromIso: w\.fromIso, toIso: w\.toIso/.test(cron) && /const w = sweepWindow\(now\);/.test(cron), 'the cron runs the sweep');
  assert.ok(cron.indexOf('runDepositSweep(deps, new Date())') > cron.indexOf('releaseExpiredHolds(deps, undefined, offerFreedHold)'), 'after the holds are released');
});

await ok('MD-01 one sender of the deposit confirmation, guarded by confirmation_sent, wired into every path that confirms', () => {
  const c = read('app/api/grow/_cancel.ts');
  assert.ok(/export async function sendDepositConfirmation\(/.test(c));
  assert.ok(/if \(!appt \|\| appt\.confirmation_sent === true \|\| appt\.confirmation_status !== 'confirmed'\) return 'skipped';/.test(c), 'never twice, never for a booking that does not stand');
  assert.ok(/notifyConfirmed: sendDepositConfirmation,/.test(c), 'the cron and the sweep get it through cancelDeps');
  assert.ok(/await sendDepositConfirmation\(p\.tenant_id, appointmentId\);/.test(c), 'the callback uses the same one');
  assert.ok(/if \(opts\?\.retry\) return;/.test(c), 'a retry never adds a deposit-request credit it cannot tell apart');
  const svc = read('lib/grow/service.ts');
  assert.ok(/await runAfterPaid\(p, raw, d, true\);/.test(svc) && /await runAfterPaid\(flipped, raw, d, false\);/.test(svc), 'the follow-up runs on the first callback and again on a later duplicate');
});

await ok('LO-04 the system_hold comment matches the live constraint (it is allowed)', () => {
  const f = read('lib/grow/cancelFees.ts');
  assert.ok(!/allows only 'business' and\s*\/\/\s*'client'/.test(f));
  assert.ok(/appointments_cancelled_by_check allows 'system_hold'/.test(f));
});

console.log(`deposit chain 2026-12-27: ${n} ok`);
