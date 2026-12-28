// test-wa-central-inbound.ts
//
// 2026-12-27 audit, WhatsApp findings, each pinned to the failure it closes:
//   BL-01 a client's answer to the central number is kept and forwarded to the owner (never dropped); reminders carry her own wa.me
//   HI-05 reminders use the linked client card's phone first (test-overnight-2026-10-21.ts pins the helper; here the app edit)
//   HI-14 the GreenAPI send is bounded; the watchdog counts a reminder as handled only with a message row
//   MD-07 the watchdog counts fallbacks as failures and reports today's reminders still waiting in a queue
//   MD-08 inbound deliveries are deduped on (instance, message id), before routing, opt-out or AI
//   MD-09 delivery status only moves up, and is scoped to the instance's business
//   MD-10 a send with no clear answer is marked "maybe sent", and the message log says so
//   LO-05 an operator alert with the central number down is not a tenant-less pending_manual row
//   LO-06 the apiToken never reaches error_detail
//   LO-08 "הסר" to the central number removes her from the business she is answering only
// Fakes only: nothing here reaches a database or WhatsApp.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seenWebhook, routeCentralReply, forwardCentralReply, keepUnroutedReply, maskPhone, CENTRAL_RECENT_MS } from './lib/waInbound.js';
import { recordInbound } from './lib/waConversation.js';
import { clientReplyNotice, CLIENT_REPLY_KIND } from './lib/clientReplyNotice.ts';
import { deliveryStatusesBelow, deliveryStatusMayMove } from './lib/greenApi/deliveryStatus.ts';
import { redactGreenApi, sendErrorDetail, MAYBE_SENT_MARK, SEND_TIMEOUT_MS } from './lib/whatsapp.js';
import { waStatusLabel, isMaybeSent } from './lib/waStatusLabel.js';
import { whatsappFailureProblem, queuedReminderProblem, runWatchdog } from './lib/watchdog.js';
import { CRON_JOBS } from './lib/cronHeartbeat.js';
import { businessWaLink, writeDirectFor, askDirectFor } from './lib/clientMessages.ts';
import { ownerTrFor } from './lib/i18n/ownerServerTr.ts';

const rd = (p: string) => readFileSync(p, 'utf8').split('\r\n').join('\n');
let n = 0;
const ok = async (name: string, fn: () => unknown) => { await fn(); n++; console.log(`ok - ${name}`); };
const route = rd('app/api/whatsapp-webhook/route.js');

// ── MD-08 dedupe ──────────────────────────────────────────────────────────────
await ok('seenWebhook: first delivery is new, a repeat is a duplicate, no table / no id is handled as before', async () => {
  const seen = new Set<string>();
  const db = { from: (t: string) => ({ insert: async (row: any) => {
    assert.equal(t, 'whatsapp_webhook_seen');
    const k = `${row.id_instance}|${row.id_message}`;
    if (seen.has(k)) return { error: { code: '23505', message: 'duplicate key' } };
    seen.add(k); return { error: null };
  } }) };
  assert.equal(await seenWebhook(db, 1101, 'ABC'), 'new');
  assert.equal(await seenWebhook(db, 1101, 'ABC'), 'duplicate');
  assert.equal(await seenWebhook(db, 2202, 'ABC'), 'new', 'the key is the instance AND the message id');
  assert.equal(await seenWebhook(db, 1101, ''), 'unchecked');
  const missing = { from: () => ({ insert: async () => ({ error: { code: 'PGRST205', message: "Could not find the table 'public.whatsapp_webhook_seen'" } }) }) };
  assert.equal(await seenWebhook(missing, 1, 'x'), 'unchecked', 'before the migration: handled as before');
  const throws = { from: () => { throw new Error('down'); } };
  assert.equal(await seenWebhook(throws, 1, 'x'), 'unchecked');
});

await ok('route: auth, then dedupe, before routing, opt-out and any AI call', () => {
  const auth = route.indexOf('isAuthorizedWebhook(request, { body })');
  const dedupe = route.indexOf('await seenWebhook(supabase, body.instanceData?.idInstance, body.idMessage)');
  assert.ok(auth > 0 && dedupe > auth);
  assert.ok(dedupe < route.indexOf('routeCentralReply('));
  assert.ok(dedupe < route.indexOf('if (isOptOutReply(text)) {'));
  assert.ok(dedupe < route.indexOf('await generateReply('));
  assert.match(route, /if \(seen === "duplicate"\) return Response\.json\(\{ ok: true, duplicate: true \}\);/);
  const mig = rd('supabase/migrations/wa_inbound_central_2026-12-27.sql');
  assert.match(mig, /^-- STATUS: (WRITTEN, NOT RUN|APPLIED )/);
  assert.match(mig, /primary key \(id_instance, id_message\)/);
  assert.match(mig, /alter table public\.whatsapp_inbound alter column tenant_id drop not null/);
  assert.match(mig, /enable row level security/);
  assert.match(mig, /-- ── VERIFY/);
});

// ── BL-01 / LO-08 routing ────────────────────────────────────────────────────
await ok('routeCentralReply: one business; several -> the last within 48h; "הסר" -> only the one she answers; else nobody', () => {
  const now = Date.parse('2026-12-27T12:00:00Z');
  const h = (x: number) => new Date(now - x * 3600_000).toISOString();
  assert.equal(CENTRAL_RECENT_MS, 48 * 3600_000);
  assert.equal(routeCentralReply([{ tenant_id: 'a', created_at: h(500) }], { now }).tenantId, 'a', 'only one business ever wrote');
  const several = [{ tenant_id: 'b', created_at: h(3) }, { tenant_id: 'a', created_at: h(10) }];
  assert.equal(routeCentralReply(several, { now }).tenantId, 'b');
  assert.equal(routeCentralReply(several, { now, optOut: true }).tenantId, 'b', 'an opt-out is for the business she answers');
  const old = [{ tenant_id: 'b', created_at: h(100) }, { tenant_id: 'a', created_at: h(200) }];
  assert.equal(routeCentralReply(old, { now }).tenantId, null, 'cannot tell whose conversation');
  assert.equal(routeCentralReply(old, { now, optOut: true }).tenantId, 'b', 'never every business: the last that wrote');
  assert.equal(routeCentralReply([], { now }).tenantId, null);
  assert.ok(!route.includes('for (const t of centralTenants)'), 'the loop that removed her from every business is gone');
});

await ok('forwardCentralReply: keeps her words, tells the owner "לקוחה ענתה: <name>", no WhatsApp to the owner', async () => {
  const kept: any[] = [];
  const notes: any[] = [];
  const db = { from: (t: string) => {
    assert.equal(t, 'clients');
    const api: any = { select: () => api, eq: () => api, in: () => api, limit: async () => ({ data: [{ name: 'רונית לוי' }], error: null }) };
    return api;
  } };
  const r = await forwardCentralReply({
    db, tenantId: 't1', phone: '0521234567', senderName: 'Roni', text: 'לא אגיע מחר, סליחה',
    variants: ['0521234567'], record: async (_db: any, row: any) => { kept.push(row); return true; }, notify: async (p: any) => { notes.push(p); },
  });
  assert.deepEqual(r, { kept: true, notified: true });
  assert.deepEqual(kept, [{ tenantId: 't1', phone: '0521234567', body: 'לא אגיע מחר, סליחה', source: 'greenapi' }]);
  assert.equal(notes.length, 1);
  assert.equal(notes[0].tenantId, 't1');
  assert.equal(notes[0].kind, CLIENT_REPLY_KIND);
  assert.equal(notes[0].whatsapp, false, 'an answer to the shared number never becomes more traffic on it');
  const built = notes[0].build(ownerTrFor('he'));
  assert.equal(built.title, 'לקוחה ענתה: רונית לוי', 'her name as she saved it on the card');
  assert.ok(built.body.includes('"לא אגיע מחר, סליחה"') && built.body.includes('0521234567'));
  const en = notes[0].build(ownerTrFor('en'));
  assert.equal(en.title, 'A client replied: רונית לוי');

  const limited = await forwardCentralReply({ db, tenantId: 't1', phone: '050', text: 'x', record: async () => true, notify: async () => { throw new Error('must not notify'); }, allowNotify: () => false });
  assert.deepEqual(limited, { kept: true, notified: false, limited: true }, 'a burst is still kept, not re-notified');
  const failing = await forwardCentralReply({ db, tenantId: 't1', phone: '050', text: 'x', record: async () => false, notify: async () => { throw new Error('push down'); } });
  assert.deepEqual(failing, { kept: false, notified: false }, 'never throws');
});

await ok('clientReplyNotice: profile name when no card, phone when no name, long text shortened', () => {
  const tr = ownerTrFor('he');
  assert.equal(clientReplyNotice(tr, { name: '', phone: '0521234567', text: 'היי' }).title, 'לקוחה ענתה: 0521234567');
  assert.equal(clientReplyNotice(tr, { name: null, phone: null, text: 'היי' }).title, 'לקוחה ענתה: לקוחה');
  assert.ok(clientReplyNotice(tr, { name: 'a', phone: '1', text: 'א'.repeat(1000) }).body.length < 520);
});

await ok('keepUnroutedReply: kept without a business, operator told (admin panel), nothing sent', async () => {
  const kept: any[] = [];
  const alerts: any[] = [];
  const r = await keepUnroutedReply({ db: {}, phone: '0521234567', text: 'שלום', record: async (_db: any, row: any) => { kept.push(row); return true; }, alert: async (a: any) => { alerts.push(a); } });
  assert.deepEqual(r, { kept: true, alerted: true });
  assert.equal(kept[0].tenantId, null);
  assert.equal(kept[0].unrouted, true);
  assert.equal(alerts[0].source, 'whatsapp-inbound');
  assert.equal(alerts[0].send, undefined, 'no WhatsApp to the operator for a stranger\'s message');
  assert.ok(!alerts[0].message.includes('0521234567') && alerts[0].message.includes(maskPhone('0521234567')), 'the number masked');
  const quiet = await keepUnroutedReply({ db: {}, phone: '05', text: 'x', record: async () => true, alert: async () => { throw new Error('no'); }, allowAlert: () => false });
  assert.deepEqual(quiet, { kept: true, alerted: false });
});

await ok('recordInbound: a business row as before; an unrouted row only when asked; nothing without either', async () => {
  const rows: any[] = [];
  const db = { from: () => ({ insert: async (r: any) => { rows.push(r); return { error: null }; } }) };
  assert.equal(await recordInbound(db, { tenantId: 't1', phone: '050', body: 'x' }), true);
  assert.equal(await recordInbound(db, { tenantId: null, phone: '050', body: 'x' }), false);
  assert.equal(await recordInbound(db, { tenantId: null, unrouted: true, phone: '050', body: 'y' }), true);
  assert.deepEqual(rows.map((r) => r.tenant_id), ['t1', null]);
});

await ok('route: the central number keeps unrouted messages, forwards routed ones, and the bot path is unchanged', () => {
  const unrouted = route.indexOf('await keepUnroutedReply({');
  assert.ok(unrouted > 0 && unrouted < route.indexOf('ignored: "unknown tenant"'));
  assert.ok(unrouted > route.indexOf('routeCentralReply('));
  const fwd = route.indexOf('await forwardCentralReply({');
  assert.ok(fwd > route.indexOf('if (isOptOutReply(text)) {') && fwd < route.indexOf('await generateReply('));
  assert.match(route, /alert: raiseOpsAlert/);
});

// ── BL-01: her own contact in the reminder ───────────────────────────────────
await ok('reminders carry her own wa.me (settings.business_phone), and say nothing new without one', () => {
  assert.equal(businessWaLink('050-123-4567'), 'https://wa.me/972501234567');
  assert.equal(businessWaLink(''), null);
  assert.equal(writeDirectFor('סטודיו נועה', '0501234567', 'he'), 'אם משהו משתנה, אפשר לכתוב ישירות לסטודיו נועה כאן: https://wa.me/972501234567');
  assert.equal(writeDirectFor('סטודיו נועה', null, 'he'), 'אם משהו משתנה, אפשר לכתוב ישירות לסטודיו נועה.', 'unchanged without a phone');
  assert.equal(askDirectFor('סטודיו נועה', '0501234567', 'he'), 'לכל שאלה, אפשר לכתוב ישירות לסטודיו נועה: https://wa.me/972501234567');
  assert.equal(askDirectFor('סטודיו נועה', '', 'he'), null);
  assert.match(askDirectFor('Studio', '0501234567', 'en')!, /^Any questions\? You can message Studio directly: https:\/\/wa\.me\//);
  const r = rd('lib/reminders/dailyReminders.js');
  assert.match(r, /lateForLinks \? writeDirectFor\(bizName, s\.business_phone, lang\)/);
  assert.match(r, /lateForLinks \? null : askDirectFor\(bizName, s\.business_phone, lang\)/);
});

// ── HI-05 in the app ─────────────────────────────────────────────────────────
await ok('editing an appointment to another client card moves client_phone to the new card', () => {
  const app = rd('app/beautyos.jsx');
  assert.match(app, /if\(prevAppt&&String\(prevAppt\.client_id\|\|""\)!==String\(clientId\|\|""\)\) patch\.client_phone=String\(clients\.find\(c=>c\.id===clientId\)\?\.phone\|\|""\)\.trim\(\)\|\|null;/);
  assert.ok(app.indexOf('patch.client_phone=') < app.indexOf('const {data,error}=await writeWithApptBuffer(patch,'));
});

// ── MD-09 ────────────────────────────────────────────────────────────────────
await ok('delivery status only moves up, in the same statement, scoped to the instance\'s business', () => {
  assert.deepEqual(deliveryStatusesBelow('read').sort(), ['delivered', 'sent', 'undelivered']);
  assert.deepEqual(deliveryStatusesBelow('delivered').sort(), ['sent', 'undelivered']);
  assert.deepEqual(deliveryStatusesBelow('undelivered'), []);
  assert.equal(deliveryStatusMayMove('read', 'delivered'), false, 'a late "delivered" never overwrites "read"');
  assert.equal(deliveryStatusMayMove('delivered', 'read'), true);
  assert.equal(deliveryStatusMayMove(null, 'undelivered'), true);
  assert.equal(deliveryStatusMayMove('delivered', 'undelivered'), false);
  const fn = route.slice(route.indexOf('async function recordDeliveryStatus'), route.indexOf('// Convert a GreenAPI chatId'));
  assert.match(fn, /\.or\(below\.length \? `delivery_status\.is\.null,delivery_status\.in\.\(\$\{below\.join\(","\)\}\)` : "delivery_status\.is\.null"\)/);
  assert.match(fn, /if \(tenantScope\) q = q\.eq\("tenant_id", tenantScope\);/);
  assert.match(fn, /tenantScope = await tenantOfInstance\(idInstance\);\n\s*if \(!tenantScope\) \{/);
});

// ── HI-14 / MD-10 / LO-05 / LO-06 ────────────────────────────────────────────
await ok('the GreenAPI send is bounded, a lost answer is "maybe sent", and the token never reaches error_detail', () => {
  const wa = rd('lib/whatsapp.js');
  assert.equal(SEND_TIMEOUT_MS, 15_000);
  assert.match(wa, /signal: AbortSignal\.timeout\(SEND_TIMEOUT_MS\)/);
  assert.ok(!/JSON\.stringify\(result\)/.test(wa), 'every error_detail goes through sendErrorDetail');
  const token = 'abcdef0123456789token';
  const leaked = `request to https://api.green-api.com/waInstance1101/sendMessage/${token} failed`;
  assert.ok(!redactGreenApi(leaked, token).includes(token));
  assert.ok(!redactGreenApi(leaked, undefined).includes(token), 'even without knowing the token');
  assert.match(redactGreenApi(leaked, token), /waInstance1101\/sendMessage\/\[token\]/);
  const maybe = sendErrorDetail({ ok: false, error: `fetch failed ${token}`, maybeSent: true }, token);
  assert.ok(maybe.startsWith(MAYBE_SENT_MARK) && !maybe.includes(token) && !maybe.includes('maybeSent'));
  assert.ok(!sendErrorDetail({ ok: false, httpStatus: 500 }, token).startsWith(MAYBE_SENT_MARK), 'a clear refusal is not "maybe"');
  // LO-05: an operator alert with the central number down is logged failed, not queued for nobody.
  const block = wa.slice(wa.indexOf('if (!cred.connected && isPlatformOpsAlert) {'), wa.indexOf('if (!cred.connected) {\n    console.error(`[whatsapp] central number not connected for tenant'));
  assert.ok(block.length > 0);
  assert.match(block, /status: "failed"/);
  const code = block.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.ok(!/pending_manual|fallbackToQueue/.test(code));
});

await ok('her message log warns "ייתכן שכבר נשלחה" on a queued message that may have gone out', () => {
  const m = { status: 'pending_manual', error_detail: `${MAYBE_SENT_MARK} {"error":"no answer within 15s"}` };
  assert.equal(isMaybeSent(m), true);
  assert.match(waStatusLabel(m).text, /ייתכן שכבר נשלחה/);
  assert.equal(waStatusLabel({ status: 'pending_manual', error_detail: '{"httpStatus":500}' }).text, '⏳ ממתינה לשליחה ממך');
  assert.equal(waStatusLabel({ status: 'pending_manual' }).text, '⏳ ממתינה לשליחה ממך');
});

// ── HI-14 / MD-07 watchdog ───────────────────────────────────────────────────
await ok('whatsappFailureProblem counts fallbacks to the queue as failures', () => {
  const rows = [
    ...Array.from({ length: 5 }, () => ({ status: 'pending_manual', error_detail: '{"error":"fetch failed"}' })),
    ...Array.from({ length: 10 }, () => ({ status: 'pending_manual', error_detail: null })), // her normal manual queue
    { status: 'sent' },
  ];
  assert.match(whatsappFailureProblem(rows)!.text, /^5 הודעות וואטסאפ נכשלו/);
  assert.equal(whatsappFailureProblem(rows.slice(5)), null);
});

await ok('queuedReminderProblem: fallbacks always; any queued one only while automatic sending is on', () => {
  const rows = [
    { appointment_id: 'a', status: 'pending_manual', error_detail: 'central WhatsApp number not connected' },
    { appointment_id: 'b', status: 'pending_manual', error_detail: null },
    { appointment_id: 'c', status: 'pending_manual', error_detail: 'x' },
    { appointment_id: 'c', status: 'sent' },
    { appointment_id: 'z', status: 'pending_manual', error_detail: 'x' }, // not eligible today
  ];
  const off = queuedReminderProblem({ rows, eligibleIds: ['a', 'b', 'c'], autoSendOn: false, today: '2026-12-27', tenantOf: { a: 'aaaaaaaa-1' } });
  assert.equal(off!.count, 1);
  assert.equal(off!.problem.key, 'reminders-queued:2026-12-27');
  assert.match(off!.problem.text, /^1 תזכורות לתורים של היום \(2026-12-27\) עדיין ממתינות/);
  assert.equal(queuedReminderProblem({ rows, eligibleIds: ['a', 'b', 'c'], autoSendOn: true, today: '2026-12-27' })!.count, 2);
  assert.equal(queuedReminderProblem({ rows: rows.slice(1, 2), eligibleIds: ['b'], autoSendOn: false, today: '2026-12-27' }), null);
});

function fakeDb(tables: Record<string, any[]>) {
  const q = (table: string) => {
    let rows = [...(tables[table] || [])];
    const api: any = {
      select: () => api,
      eq: (k: string, v: any) => { rows = rows.filter((r) => r[k] === v); return api; },
      neq: (k: string, v: any) => { rows = rows.filter((r) => r[k] !== v); return api; },
      in: (k: string, vs: any[]) => { rows = rows.filter((r) => vs.includes(r[k])); return api; },
      gte: (k: string, v: any) => { rows = rows.filter((r) => String(r[k]) >= String(v)); return api; },
      order: () => api, range: (a: number, b: number) => { rows = rows.slice(a, b + 1); return api; }, limit: () => api,
      maybeSingle: async () => ({ data: rows[0] || null, error: null }),
      then: (res: any, rej: any) => Promise.resolve({ data: rows, error: null, count: rows.length }).then(res, rej),
    };
    return api;
  };
  return { from: q };
}

await ok('runWatchdog: a message row or a SENT automatic claim is handled; a bare claim is not; a queued fallback is reported', async () => {
  const NOW = new Date('2026-12-27T10:30:00Z');
  const T = 'bbbbbbbb-1111-2222-3333-444444444444';
  const appt = (id: string) => ({ id, date: '2026-12-27', tenant_id: T, client_phone: '0500000000', client_id: null, confirmation_status: 'pending', created_at: '2026-12-20T08:00:00Z', kind: 'appointment' });
  const db = fakeDb({
    cron_runs: Object.keys(CRON_JOBS).map((job) => ({ job, last_run_at: new Date(NOW.getTime() - 1800_000).toISOString(), last_finished_at: new Date(NOW.getTime() - 1860_000).toISOString(), last_ok: true })),
    appointments: [appt('m1'), appt('m2'), appt('m3'), appt('m4'), appt('m5')],
    settings: [{ tenant_id: T }, { tenant_id: '00000000-0000-0000-0000-000000000001', business_name: 'דמו' }],
    reminder_claims: [{ appointment_id: 'm2', kind: 'day_before:2026-12-27' }],
    whatsapp_messages: [
      { appointment_id: 'm1', message_type: 'reminder', status: 'sent', created_at: '2026-12-26T12:00:00Z' },
      { appointment_id: 'm5', message_type: 'reminder', status: 'pending_manual', error_detail: `${MAYBE_SENT_MARK} {}`, created_at: '2026-12-26T12:00:00Z' },
    ],
    wa_auto_claims: [{ appointment_id: 'm3', status: 'sent', wa_message_id: 'w1' }, { appointment_id: 'm4', status: 'claimed', wa_message_id: null }],
  });
  const r = await runWatchdog({
    db, baseUrl: 'https://kalmea.example', now: NOW,
    deps: {
      isPersonal: () => false, isDemoTenantId: (t: string) => t.startsWith('00000000'), isYomTov: () => false, closedTenantIds: async () => new Set(),
      checkInstanceState: async () => ({ ok: true, authorized: true }), autoSendOn: async () => false,
      fetch: (async () => new Response('<html>דמו</html>', { status: 200 })) as any,
    },
  });
  const keys = r.problems.map((p) => p.key).sort();
  assert.deepEqual(keys, ['reminders-queued:2026-12-27', 'reminders:2026-12-27']);
  const missed = r.problems.find((p) => p.key === 'reminders:2026-12-27')!.text;
  assert.match(missed, /^2 תורים להיום/, 'm2 (bare claim) and m4 (automatic claim never sent)');
  assert.equal(r.checks.reminders.waiting, 1);
  const route = rd('app/api/watchdog/route.ts');
  assert.match(route, /autoSendOn: \(\) => isUtilityAutoSendEnabled\(db\)/);
  assert.match(rd('lib/waCloud/auto.ts'), /\.\.\.\(p\.appointmentId \? \{ appointment_id: p\.appointmentId \} : \{\}\)/);
});

console.log(`wa central inbound: ${n} ok`);
