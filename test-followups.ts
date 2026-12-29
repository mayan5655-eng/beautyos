// "רשימת מעקב" (lib/followUps.ts), against an in-memory repository and a fake sender. No database, no GreenAPI, no network:
// - the incomingCall webhook: parsing and statuses; only an unanswered call (missed / declined / timeout) is acted on;
// - the automatic missed-call reply: one per phone per 12 hours, idempotent by idMessage, never to someone who asked to stop,
//   never while her automations are paused, never to her own or the platform's numbers, still at night and on Shabbat;
// - an unanswered client message: her notification after 3 hours, only 08:00-21:00 and not on Shabbat, once; her reply closes it;
// - the nudge ladder (24h, then the last at 72h), PREPARED only, stopping on a booking, a reply, an opt-out or her "לוותר";
// - nothing is ever sent automatically except 'missed_call_reply' (and a nudge only on her tap, as a manual-queue type);
// - with either switch off nothing happens at all;
// - the RPCs: signed in, owner of the row's business, anon gets nothing (the migration's text).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parseIncomingCall, handleIncomingCall, noteInboundMessage, noteOwnerReply, runTenant, listForOwner, sendNudge, callbackDueAt,
  inChaseWindow, isShabbat, nudgeStage, mayNudge, missedCallText, nudgeText, MISSED_CALL_TYPE, NUDGE_TYPE, israelTimeToDate,
  type FollowUpRepo, type FollowUpRow, type LeadRow, type PersonCard, type SettingsRow,
} from './lib/followUps.ts';
import { followUpsOn, followUpsVisible } from './lib/followUpsFlag.js';
import { ensureFollowUpsWebhooks, missingKeys } from './lib/greenApi/followUpsWebhook.ts';
import { webhookSettings } from './lib/greenApi/connect.ts';
import { CRON_JOBS } from './lib/cronHeartbeat.js';

let passed = 0;
const t = async (name: string, fn: () => Promise<void> | void) => { try { await fn(); passed++; } catch (e) { console.error('FAIL', name); throw e; } };

const TENANT = 'aaaaaaaa-0000-4000-8000-000000000001';
const DEMO = '00000000-0000-0000-0000-000000000001';
const APP = 'https://kalmea.app';
const HOUR = 3600_000;
// Monday 4 Jan 2027, 10:00 in Israel (winter, UTC+2).
const MON_10 = new Date('2027-01-04T08:00:00Z');
const MON_23 = new Date('2027-01-04T21:00:00Z');
const SAT_12 = new Date('2027-01-09T10:00:00Z');
const at = (base: Date, h: number) => new Date(base.getTime() + h * HOUR);
const CLIENT_PHONE = '0521111111';
const CHAT = '972521111111@c.us';

const settingsOf = (o: { visible?: boolean; on?: boolean; paused?: boolean; tenant?: string } = {}): SettingsRow => ({
  tenant_id: o.tenant || TENANT, business_name: 'סטודיו נטע', business_phone: '0509999999',
  automations: { feature_flags: { followups: o.visible ?? true }, followups: o.on ?? true, ...(o.paused ? { paused: true } : {}), owner_phone: '0508888888' },
});

const key = (p: string) => String(p || '').replace(/\D/g, '').replace(/^0/, '972');

function makeRepo() {
  let n = 0;
  const st = {
    rows: [] as FollowUpRow[],
    clients: [] as Array<PersonCard & { phone: string }>,
    leads: [] as Array<LeadRow>,
    optedOutNumbers: new Set<string>(),
    bookings: [] as Array<{ phone: string; created_at: string }>,
    inbound: [] as Array<{ phone: string; created_at: string }>,
    sentMessages: [] as Array<{ phone: string; created_at: string; type: string }>,
    clock: MON_10,
  };
  const repo: FollowUpRepo = {
    async insert(row) {
      if (st.rows.some((r) => r.tenant_id === row.tenant_id && r.kind === row.kind && r.source_ref === row.source_ref)) return { row: null, duplicate: true };
      const full: FollowUpRow = {
        id: `fu${++n}`, created_at: st.clock.toISOString(), closed_at: null, closed_reason: null, notified_at: null, sent_at: null, send_status: null,
        ...row,
      } as FollowUpRow;
      st.rows.push(full);
      return { row: { ...full }, duplicate: false };
    },
    async update(tenantId, id, patch, onlyIf) {
      const r = st.rows.find((x) => x.tenant_id === tenantId && x.id === id);
      if (!r || (onlyIf && !onlyIf.includes(r.status))) return false;
      Object.assign(r, patch);
      return true;
    },
    async rows(tenantId, q) {
      return st.rows.filter((r) => r.tenant_id === tenantId
        && (!q.statuses || q.statuses.includes(r.status)) && (!q.kinds || q.kinds.includes(r.kind))
        && (!q.phone || key(r.phone) === key(q.phone)) && (!q.sinceIso || r.created_at >= q.sinceIso)
        && (!q.refs || q.refs.includes(r.source_ref))).map((r) => ({ ...r }));
    },
    async get(tenantId, id) { const r = st.rows.find((x) => x.tenant_id === tenantId && x.id === id); return r ? { ...r } : null; },
    async clientByPhone(_t, phone) { return st.clients.find((c) => key(c.phone) === key(phone)) || null; },
    async leadByPhone(_t, phone) { const l = st.leads.find((x) => key(String(x.phone)) === key(phone)); return l ? { id: l.id, name: l.name, marketing_opted_out_at: l.marketing_opted_out_at || null } : null; },
    async numberOptedOut(_t, phone) { return st.optedOutNumbers.has(key(phone)); },
    async ownerPhones() { return ['+972507777777']; },
    async bookedSince(_t, phone, _c, since) { return st.bookings.some((b) => key(b.phone) === key(phone) && b.created_at >= since); },
    async clientWroteSince(_t, phone, since) { return st.inbound.some((b) => key(b.phone) === key(phone) && b.created_at > since); },
    async answeredSince(_t, phone, since, except) { return st.sentMessages.some((m) => key(m.phone) === key(phone) && m.created_at > since && m.type !== except); },
    async recentLeads(_t, since) { return st.leads.filter((l) => String(l.created_at) >= since); },
    async bookingPath() { return '/studio-neta'; },
  };
  return { repo, st };
}

function makeSend(result: Record<string, unknown> = { ok: true }) {
  const calls: Array<{ phone: string; text: string; options: Record<string, unknown> }> = [];
  const send = async (phone: string, text: string, options: Record<string, unknown>) => { calls.push({ phone, text, options }); return result; };
  return { send, calls };
}
const notifier = () => {
  const calls: Array<{ kind: string; title: string; body: string }> = [];
  const notify = async (p: { kind: string; build?: (t: (he: string, a?: Array<string | number>) => string) => { title: string; body: string } }) => {
    const fill = (he: string, a?: Array<string | number>) => he.replace(/\{(\d+)\}/g, (_m, i) => String(a?.[Number(i)] ?? ''));
    const b = p.build ? p.build(fill) : { title: '', body: '' };
    calls.push({ kind: p.kind, ...b });
  };
  return { notify, calls };
};
const callBody = (status: string, idMessage = 'CALL1', from = CHAT) => ({ typeWebhook: 'incomingCall', instanceData: { idInstance: 1101, wid: '972501234567@c.us' }, timestamp: 1, from, status, idMessage });

// ── the switches ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
await t('both switches must be exactly true', () => {
  assert.equal(followUpsOn(settingsOf()), true);
  assert.equal(followUpsOn(settingsOf({ visible: false })), false);
  assert.equal(followUpsOn(settingsOf({ on: false })), false);
  assert.equal(followUpsOn({ automations: { followups: true } }), false, 'her switch alone is not enough');
  assert.equal(followUpsOn({ automations: { feature_flags: { followups: 'true' }, followups: true } }), false, 'only a real true');
  assert.equal(followUpsVisible(null), false);
  assert.equal(followUpsOn(undefined), false);
});

// ── parsing ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
await t('incomingCall: parsed, and only missed / declined / timeout count as unanswered', () => {
  const p = parseIncomingCall(callBody('missed'));
  assert.ok(p);
  assert.equal(p!.phone, CLIENT_PHONE);
  assert.equal(p!.idMessage, 'CALL1');
  assert.equal(p!.ownWid, '0501234567');
  for (const s of ['missed', 'declined', 'timeout']) assert.equal(parseIncomingCall(callBody(s))!.unanswered, true, s);
  for (const s of ['offer', 'pickUp', 'hangUp', 'busy', '']) assert.equal(parseIncomingCall(callBody(s))!.unanswered, false, s);
  assert.equal(parseIncomingCall({ ...callBody('missed'), typeWebhook: 'incomingMessageReceived' }), null);
  assert.equal(parseIncomingCall(callBody('missed', '')), null, 'no id, nothing to be idempotent on');
  assert.equal(parseIncomingCall(callBody('missed', 'X', '120363@g.us')), null, 'a group call');
  assert.equal(parseIncomingCall(null), null);
});

// ── the automatic missed-call reply ───────────────────────────────────────────────────────────────────────────────────────────
await t('a missed call: one row, one automatic reply from her number type, with her name and booking link', async () => {
  const { repo, st } = makeRepo();
  st.clients.push({ id: 'c1', name: 'דנה כהן', phone: CLIENT_PHONE, marketing_consent: false });
  const { send, calls } = makeSend({ ok: true });
  const r = await handleIncomingCall({ repo, send, body: callBody('missed'), settings: settingsOf(), now: MON_10, env: {}, appUrl: APP });
  assert.deepEqual(r, { outcome: 'recorded', reply: 'sent', id: 'fu1' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.type, MISSED_CALL_TYPE);
  assert.equal(calls[0].options.tenantId, TENANT);
  assert.match(calls[0].text, /^היי דנה, ראיתי שהתקשרת ולא הספקתי לענות 🌸 אפשר לקבוע כאן: https:\/\/kalmea\.app\/studio-neta\?src=call או לכתוב לי מה צריך ואחזור אלייך/);
  assert.ok(!calls[0].text.includes('פרסומת') && !calls[0].text.includes('הסר'), 'an answer to her call, not marketing');
  assert.equal(st.rows[0].kind, 'missed_call');
  assert.equal(st.rows[0].status, 'open', 'stays on her list until the client books or writes');
  assert.equal(st.rows[0].send_status, 'sent');
  assert.equal(st.rows[0].client_id, 'c1');
});

await t('idempotent by idMessage: the same call delivered again sends nothing more', async () => {
  const { repo, st } = makeRepo();
  const { send, calls } = makeSend();
  await handleIncomingCall({ repo, send, body: callBody('missed'), settings: settingsOf(), now: MON_10, env: {}, appUrl: APP });
  const again = await handleIncomingCall({ repo, send, body: callBody('timeout'), settings: settingsOf(), now: MON_10, env: {}, appUrl: APP });
  assert.deepEqual(again, { outcome: 'duplicate' });
  assert.equal(calls.length, 1);
  assert.equal(st.rows.length, 1);
});

await t('one automatic reply per phone per 12 hours', async () => {
  const { repo, st } = makeRepo();
  const { send, calls } = makeSend();
  await handleIncomingCall({ repo, send, body: callBody('missed', 'A'), settings: settingsOf(), now: MON_10, env: {}, appUrl: APP });
  st.clock = at(MON_10, 2);
  const second = await handleIncomingCall({ repo, send, body: callBody('missed', 'B'), settings: settingsOf(), now: at(MON_10, 2), env: {}, appUrl: APP });
  assert.equal(second.outcome === 'recorded' && second.reply, 'cooldown');
  assert.equal(calls.length, 1, 'no second message within 12 hours');
  st.clock = at(MON_10, 13);
  const third = await handleIncomingCall({ repo, send, body: callBody('missed', 'C'), settings: settingsOf(), now: at(MON_10, 13), env: {}, appUrl: APP });
  assert.equal(third.outcome === 'recorded' && third.reply, 'sent');
  assert.equal(calls.length, 2);
});

await t('a reply that waited in her queue also counts toward the 12 hours', async () => {
  const { repo } = makeRepo();
  const { send, calls } = makeSend({ ok: false, queued: true, waLink: 'https://wa.me/x' });
  const a = await handleIncomingCall({ repo, send, body: callBody('missed', 'A'), settings: settingsOf(), now: MON_10, env: {}, appUrl: APP });
  assert.equal(a.outcome === 'recorded' && a.reply, 'queued');
  const b = await handleIncomingCall({ repo, send, body: callBody('missed', 'B'), settings: settingsOf(), now: at(MON_10, 1), env: {}, appUrl: APP });
  assert.equal(b.outcome === 'recorded' && b.reply, 'cooldown');
  assert.equal(calls.length, 1);
});

await t('opted out ("הסר", wa_auto_optouts, or on her card or lead): recorded, nothing sent', async () => {
  for (const how of ['number', 'client', 'lead'] as const) {
    const { repo, st } = makeRepo();
    if (how === 'number') st.optedOutNumbers.add(key(CLIENT_PHONE));
    if (how === 'client') st.clients.push({ id: 'c1', name: 'דנה', phone: CLIENT_PHONE, marketing_opted_out_at: '2026-12-01T00:00:00Z' });
    if (how === 'lead') st.leads.push({ id: 'l1', name: 'דנה', phone: CLIENT_PHONE, status: 'new', service_interest: null, created_at: '2026-12-01T00:00:00Z', marketing_opted_out_at: '2026-12-02T00:00:00Z' });
    const { send, calls } = makeSend();
    const r = await handleIncomingCall({ repo, send, body: callBody('missed'), settings: settingsOf(), now: MON_10, env: {}, appUrl: APP });
    assert.equal(r.outcome === 'recorded' && r.reply, 'opted_out', how);
    assert.equal(calls.length, 0, how);
  }
});

await t('an opt-out record that cannot be read counts as opted out', async () => {
  const { repo } = makeRepo();
  repo.numberOptedOut = async () => null;
  const { send, calls } = makeSend();
  const r = await handleIncomingCall({ repo, send, body: callBody('missed'), settings: settingsOf(), now: MON_10, env: {}, appUrl: APP });
  assert.equal(r.outcome === 'recorded' && r.reply, 'opted_out');
  assert.equal(calls.length, 0);
});

await t('her master pause: recorded on her list, nothing sent', async () => {
  const { repo, st } = makeRepo();
  const { send, calls } = makeSend();
  const r = await handleIncomingCall({ repo, send, body: callBody('missed'), settings: settingsOf({ paused: true }), now: MON_10, env: {}, appUrl: APP });
  assert.equal(r.outcome === 'recorded' && r.reply, 'paused');
  assert.equal(calls.length, 0);
  assert.equal(st.rows.length, 1);
});

await t('never to her own numbers or the platform numbers', async () => {
  const cases: Array<[string, Record<string, string>]> = [
    ['972509999999@c.us', {}],                                  // business_phone
    ['972508888888@c.us', {}],                                  // automations.owner_phone
    ['972507777777@c.us', {}],                                  // owner_phones (verified)
    ['972501234567@c.us', {}],                                  // the instance's own number (wid)
    ['972506666666@c.us', { NEXT_PUBLIC_SUPPORT_WHATSAPP: '050-6666666' }], // the platform's support number
  ];
  for (const [from, env] of cases) {
    const { repo, st } = makeRepo();
    const { send, calls } = makeSend();
    const r = await handleIncomingCall({ repo, send, body: callBody('missed', 'X', from), settings: settingsOf(), now: MON_10, env, appUrl: APP });
    assert.deepEqual(r, { outcome: 'ignored', reason: 'own_number' }, from);
    assert.equal(calls.length + st.rows.length, 0, from);
  }
});

await t('answered or ringing calls are ignored', async () => {
  for (const s of ['offer', 'pickUp', 'hangUp']) {
    const { repo, st } = makeRepo();
    const { send, calls } = makeSend();
    const r = await handleIncomingCall({ repo, send, body: callBody(s), settings: settingsOf(), now: MON_10, env: {}, appUrl: APP });
    assert.deepEqual(r, { outcome: 'ignored', reason: 'answered' });
    assert.equal(calls.length + st.rows.length, 0);
  }
});

await t('at night and on Shabbat the reply still goes (she called us)', async () => {
  for (const now of [MON_23, SAT_12]) {
    const { repo } = makeRepo();
    const { send, calls } = makeSend();
    const r = await handleIncomingCall({ repo, send, body: callBody('missed'), settings: settingsOf(), now, env: {}, appUrl: APP });
    assert.equal(r.outcome === 'recorded' && r.reply, 'sent');
    assert.equal(calls.length, 1);
  }
});

await t('flags off, or the demo: nothing at all', async () => {
  for (const s of [settingsOf({ visible: false }), settingsOf({ on: false }), settingsOf({ tenant: DEMO }), null]) {
    const { repo, st } = makeRepo();
    const { send, calls } = makeSend();
    const r = await handleIncomingCall({ repo, send, body: callBody('missed'), settings: s, now: MON_10, env: {}, appUrl: APP });
    assert.equal(r.outcome, 'ignored');
    assert.equal(calls.length + st.rows.length, 0);
    assert.equal(await noteInboundMessage({ repo, settings: s, phone: CLIENT_PHONE, idMessage: 'M1', now: MON_10, env: {} }), 'off');
    assert.equal(await noteOwnerReply({ repo, settings: s, phone: CLIENT_PHONE }), 0);
    const n = notifier();
    assert.notEqual((await runTenant({ repo, settings: s, notify: n.notify, now: MON_10, appUrl: APP })).status, 'ok');
    assert.equal(n.calls.length, 0);
    assert.equal((await listForOwner({ repo, settings: s, now: MON_10 })).on, false);
    const sn = await sendNudge({ repo, send, settings: s, id: 'fu1', now: MON_10 });
    assert.ok(sn.status === 'off' || sn.status === 'demo');
    assert.equal(st.rows.length, 0);
  }
});

// ── unanswered client messages ────────────────────────────────────────────────────────────────────────────────────────────────
await t('a client message: one open row due in 3 hours; a second message adds none; her own reply closes it', async () => {
  const { repo, st } = makeRepo();
  assert.equal(await noteInboundMessage({ repo, settings: settingsOf(), phone: CLIENT_PHONE, name: 'Dana', idMessage: 'M1', now: MON_10, env: {} }), 'created');
  assert.equal(await noteInboundMessage({ repo, settings: settingsOf(), phone: CLIENT_PHONE, idMessage: 'M2', now: MON_10, env: {} }), 'exists');
  assert.equal(st.rows.length, 1);
  assert.equal(st.rows[0].due_at, at(MON_10, 3).toISOString());
  assert.equal(st.rows[0].message_preview, null, 'what she wrote is not copied here');
  assert.equal(await noteInboundMessage({ repo, settings: settingsOf(), phone: '0509999999', idMessage: 'M3', now: MON_10, env: {} }), 'skipped', 'her own number');
  assert.equal(await noteOwnerReply({ repo, settings: settingsOf(), phone: CLIENT_PHONE }), 1);
  assert.equal(st.rows[0].status, 'done');
  assert.equal(st.rows[0].closed_reason, 'she_replied');
});

await t('3 hours unanswered: she is told once, inside 08:00-21:00 only, never on Shabbat', async () => {
  const { repo } = makeRepo();
  await noteInboundMessage({ repo, settings: settingsOf(), phone: CLIENT_PHONE, idMessage: 'M1', now: MON_10, env: {} });
  const n = notifier();
  await runTenant({ repo, settings: settingsOf(), notify: n.notify, now: at(MON_10, 2.9), appUrl: APP });
  assert.equal(n.calls.length, 0, 'not yet 3 hours');
  await runTenant({ repo, settings: settingsOf(), notify: n.notify, now: at(MON_10, 3), appUrl: APP });
  assert.equal(n.calls.length, 1);
  assert.equal(n.calls[0].kind, 'followup_unanswered');
  assert.match(n.calls[0].body, /wa\.me\/972521111111/);
  assert.match(n.calls[0].body, /tel:\+972521111111/);
  await runTenant({ repo, settings: settingsOf(), notify: n.notify, now: at(MON_10, 3.5), appUrl: APP });
  assert.equal(n.calls.length, 1, 'once');

  const night = makeRepo();
  await noteInboundMessage({ repo: night.repo, settings: settingsOf(), phone: CLIENT_PHONE, idMessage: 'N1', now: at(MON_23, -3), env: {} });
  const nn = notifier();
  await runTenant({ repo: night.repo, settings: settingsOf(), notify: nn.notify, now: MON_23, appUrl: APP });
  assert.equal(nn.calls.length, 0, '23:00 is outside the window');
  await runTenant({ repo: night.repo, settings: settingsOf(), notify: nn.notify, now: at(MON_23, 11), appUrl: APP });
  assert.equal(nn.calls.length, 1, 'told at 10:00 the next morning');

  const sat = makeRepo();
  await noteInboundMessage({ repo: sat.repo, settings: settingsOf(), phone: CLIENT_PHONE, idMessage: 'S1', now: at(SAT_12, -4), env: {} });
  const sn = notifier();
  await runTenant({ repo: sat.repo, settings: settingsOf(), notify: sn.notify, now: SAT_12, appUrl: APP });
  assert.equal(sn.calls.length, 0, 'Shabbat');
});

await t('a message that left through the app answers it; the missed-call reply does not', async () => {
  const { repo, st } = makeRepo();
  await noteInboundMessage({ repo, settings: settingsOf(), phone: CLIENT_PHONE, idMessage: 'M1', now: MON_10, env: {} });
  st.sentMessages.push({ phone: CLIENT_PHONE, created_at: at(MON_10, 1).toISOString(), type: MISSED_CALL_TYPE });
  const n = notifier();
  await runTenant({ repo, settings: settingsOf(), notify: n.notify, now: at(MON_10, 3), appUrl: APP });
  assert.equal(n.calls.length, 1);
  const b = makeRepo();
  await noteInboundMessage({ repo: b.repo, settings: settingsOf(), phone: CLIENT_PHONE, idMessage: 'M1', now: MON_10, env: {} });
  b.st.sentMessages.push({ phone: CLIENT_PHONE, created_at: at(MON_10, 1).toISOString(), type: 'ai_agent_reply' });
  const bn = notifier();
  await runTenant({ repo: b.repo, settings: settingsOf(), notify: bn.notify, now: at(MON_10, 3), appUrl: APP });
  assert.equal(bn.calls.length, 0);
  assert.equal(b.st.rows[0].closed_reason, 'answered');
});

await t('a callback she asked for: told at its time, once', async () => {
  const { repo, st } = makeRepo();
  await repo.insert({ tenant_id: TENANT, client_id: 'c1', lead_id: null, phone: CLIENT_PHONE, name: 'דנה', kind: 'callback', status: 'open', due_at: at(MON_10, 1).toISOString(), source_ref: 'cb:1', message_preview: null });
  const n = notifier();
  await runTenant({ repo, settings: settingsOf(), notify: n.notify, now: MON_10, appUrl: APP });
  assert.equal(n.calls.length, 0);
  await runTenant({ repo, settings: settingsOf(), notify: n.notify, now: at(MON_10, 1), appUrl: APP });
  await runTenant({ repo, settings: settingsOf(), notify: n.notify, now: at(MON_10, 2), appUrl: APP });
  assert.equal(n.calls.length, 1);
  assert.equal(n.calls[0].kind, 'followup_callback');
  assert.equal(n.calls[0].title, 'הגיע הזמן לחזור לדנה');
  assert.equal(st.rows[0].status, 'open', 'stays on her list until she marks it');
});

await t('callback times, in Israel time (winter and summer)', () => {
  assert.equal(callbackDueAt('tomorrow', MON_10).toISOString(), '2027-01-05T08:00:00.000Z');
  assert.equal(callbackDueAt('evening', MON_10).toISOString(), '2027-01-04T17:00:00.000Z');
  assert.equal(callbackDueAt('evening', MON_23).toISOString(), at(MON_23, 1).toISOString(), 'after 19:00: in an hour');
  assert.equal(callbackDueAt('week', MON_10).toISOString(), '2027-01-11T08:00:00.000Z');
  assert.equal(israelTimeToDate('2027-07-05', 10, 0).toISOString(), '2027-07-05T07:00:00.000Z');
});

await t('the window and Shabbat', () => {
  assert.equal(inChaseWindow(MON_10), true);
  assert.equal(inChaseWindow(MON_23), false);
  assert.equal(inChaseWindow(new Date('2027-01-04T05:30:00Z')), false, '07:30');
  assert.equal(isShabbat(SAT_12), true);
  assert.equal(isShabbat(new Date('2027-01-08T08:00:00Z')), false, 'Friday morning');
  assert.equal(isShabbat(new Date('2027-01-08T17:00:00Z')), true, 'Friday 19:00');
  assert.equal(isShabbat(new Date('2027-01-09T18:30:00Z')), false, 'Saturday 20:30, out');
});

// ── the nudge ladder ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const LEAD_AT = MON_10;
function withLead(extra: Partial<LeadRow> = {}) {
  const w = makeRepo();
  w.st.leads.push({ id: 'l1', name: 'רוני לוי', phone: CLIENT_PHONE, status: 'new', service_interest: 'לק ג׳ל', created_at: LEAD_AT.toISOString().replace('Z', ''), ...extra });
  return w;
}
const runAt = async (w: ReturnType<typeof makeRepo>, h: number) => { const n = notifier(); w.st.clock = at(LEAD_AT, h); await runTenant({ repo: w.repo, settings: settingsOf(), notify: n.notify, now: at(LEAD_AT, h), appUrl: APP }); return n; };

await t('a lead with no appointment: nothing at 23h, the first nudge at 24h, the last at 72h, then nothing more', async () => {
  const w = withLead();
  await runAt(w, 23);
  assert.equal(w.st.rows.length, 0);
  await runAt(w, 24);
  const n1 = w.st.rows.filter((r) => r.kind === 'nudge_1');
  assert.equal(n1.length, 1);
  assert.equal(n1[0].status, 'open', 'prepared, waiting for her');
  assert.equal(n1[0].source_ref, 'lead:l1');
  assert.match(n1[0].message_preview!, /^פרסומת\nהיי רוני, רציתי לבדוק אם עוד מתאים לך לקבוע לק ג׳ל 🌸/);
  assert.match(n1[0].message_preview!, /להסרה מרשימת התפוצה השיבי הסר$/);
  await runAt(w, 30);
  assert.equal(w.st.rows.length, 1, 'once');
  await runAt(w, 72);
  const n2 = w.st.rows.filter((r) => r.kind === 'nudge_2');
  assert.equal(n2.length, 1);
  assert.equal(w.st.rows.find((r) => r.kind === 'nudge_1')!.closed_reason, 'superseded', 'one card per person');
  await runAt(w, 100);
  assert.equal(w.st.rows.length, 2, 'two nudges at most');
  await runAt(w, 24 * 8);
  assert.equal(w.st.rows.length, 2);
});

await t('nudges are only prepared in the window, never at night, on Shabbat or while paused', async () => {
  const w = withLead();
  const n = notifier();
  await runTenant({ repo: w.repo, settings: settingsOf(), notify: n.notify, now: at(MON_23, 2), appUrl: APP }); // 01:00
  assert.equal(w.st.rows.length, 0);
  await runTenant({ repo: w.repo, settings: settingsOf({ paused: true }), notify: n.notify, now: at(LEAD_AT, 25), appUrl: APP });
  assert.equal(w.st.rows.length, 0);
  const s = makeRepo();
  s.st.leads.push({ id: 'l1', name: 'רוני', phone: CLIENT_PHONE, status: 'new', service_interest: null, created_at: at(SAT_12, -30).toISOString() });
  await runTenant({ repo: s.repo, settings: settingsOf(), notify: n.notify, now: SAT_12, appUrl: APP });
  assert.equal(s.st.rows.length, 0);
});

await t('the ladder stops on a booking', async () => {
  const w = withLead();
  await runAt(w, 25);
  w.st.bookings.push({ phone: CLIENT_PHONE, created_at: at(LEAD_AT, 30).toISOString() });
  await runAt(w, 31);
  assert.equal(w.st.rows[0].status, 'done');
  assert.equal(w.st.rows[0].closed_reason, 'booked');
  await runAt(w, 73);
  assert.equal(w.st.rows.length, 1, 'no last nudge after a booking');
});

await t('the ladder stops on a reply', async () => {
  const w = withLead();
  w.st.inbound.push({ phone: CLIENT_PHONE, created_at: at(LEAD_AT, 5).toISOString() });
  await runAt(w, 25);
  assert.equal(w.st.rows.length, 0, 'she wrote back: no nudge');
  const v = withLead();
  await runAt(v, 25);
  v.st.clock = at(LEAD_AT, 26);
  await noteInboundMessage({ repo: v.repo, settings: settingsOf(), phone: CLIENT_PHONE, idMessage: 'R1', now: at(LEAD_AT, 26), env: {} });
  await runAt(v, 27);
  assert.equal(v.st.rows.find((r) => r.kind === 'nudge_1')!.closed_reason, 'replied');
  await runAt(v, 73);
  assert.equal(v.st.rows.filter((r) => r.kind === 'nudge_2').length, 0);
});

await t('the ladder stops on an opt-out and on her "לוותר"', async () => {
  const w = withLead({ marketing_opted_out_at: '2027-01-04T09:00:00Z' });
  await runAt(w, 25);
  assert.equal(w.st.rows.length, 0);
  const v = withLead();
  await runAt(v, 25);
  v.st.rows[0].status = 'dismissed';
  await runAt(v, 73);
  assert.equal(v.st.rows.length, 1, 'she let it go: no last nudge');
});

await t('a missed call that did not book gets the same ladder (and is closed by a booking)', async () => {
  const w = makeRepo();
  const { send } = makeSend();
  await handleIncomingCall({ repo: w.repo, send, body: callBody('missed'), settings: settingsOf(), now: MON_10, env: {}, appUrl: APP });
  await runAt(w, 25);
  const nudge = w.st.rows.find((r) => r.kind === 'nudge_1');
  assert.ok(nudge);
  assert.equal(nudge!.source_ref, 'call:fu1');
  assert.match(nudge!.message_preview!, /src=followup/);
});

await t('the marketing rule: consent, or her own fresh inquiry; never after an opt-out', () => {
  const now = MON_10;
  assert.deepEqual(mayNudge({ optedOut: true, client: { id: 'c', name: 'x', marketing_consent: true }, inquiryAt: now.getTime(), now }), { ok: false, basis: null });
  assert.deepEqual(mayNudge({ optedOut: false, client: { id: 'c', name: 'x', marketing_consent: true }, inquiryAt: NaN, now }), { ok: true, basis: 'consent' });
  assert.deepEqual(mayNudge({ optedOut: false, client: null, inquiryAt: at(now, -48).getTime(), now }), { ok: true, basis: 'inquiry' });
  assert.deepEqual(mayNudge({ optedOut: false, client: null, inquiryAt: at(now, -24 * 8).getTime(), now }), { ok: false, basis: null });
  assert.equal(nudgeStage(at(now, -10).getTime(), now), null);
  assert.equal(nudgeStage(at(now, -24).getTime(), now), 'nudge_1');
  assert.equal(nudgeStage(at(now, -72).getTime(), now), 'nudge_2');
  assert.equal(nudgeStage(at(now, -24 * 8).getTime(), now), null);
});

// ── nothing goes out automatically except the missed-call reply ───────────────────────────────────────────────────────────────
await t('the cron never sends: runTenant has no sender at all', () => {
  const src = readFileSync('lib/followUps.ts', 'utf8');
  const body = src.slice(src.indexOf('export async function runTenant'), src.indexOf('async function clientRepliedSince'));
  assert.ok(!/send\(/.test(body) && !/sendWhatsApp/.test(body), 'runTenant calls no sender');
  const route = readFileSync('app/api/followups/run/route.ts', 'utf8');
  assert.ok(!/sendWhatsApp/.test(route), 'the cron route does not import the sender');
});

await t('her "שלחי": re-checked, claimed once, sent as a manual-queue type', async () => {
  const w = withLead();
  await runAt(w, 25);
  const id = w.st.rows[0].id;
  const { send, calls } = makeSend({ ok: false, queued: true, waLink: 'https://wa.me/972521111111?text=x' });
  const r = await sendNudge({ repo: w.repo, send, settings: settingsOf(), id, now: at(LEAD_AT, 26) });
  assert.deepEqual(r, { status: 'queued', waLink: 'https://wa.me/972521111111?text=x' });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.type, NUDGE_TYPE);
  const again = await sendNudge({ repo: w.repo, send, settings: settingsOf(), id, now: at(LEAD_AT, 26) });
  assert.equal(again.status, 'closed');
  assert.equal(calls.length, 1, 'a double tap sends once');

  const b = withLead();
  await runAt(b, 25);
  b.st.bookings.push({ phone: CLIENT_PHONE, created_at: at(LEAD_AT, 25.5).toISOString() });
  const s2 = makeSend();
  assert.equal((await sendNudge({ repo: b.repo, send: s2.send, settings: settingsOf(), id: b.st.rows[0].id, now: at(LEAD_AT, 26) })).status, 'booked');
  assert.equal(s2.calls.length, 0);

  const p = withLead();
  await runAt(p, 25);
  const s3 = makeSend();
  assert.equal((await sendNudge({ repo: p.repo, send: s3.send, settings: settingsOf({ paused: true }), id: p.st.rows[0].id, now: at(LEAD_AT, 26) })).status, 'paused');
  assert.equal(s3.calls.length, 0);
  const s4 = makeSend();
  assert.equal((await sendNudge({ repo: p.repo, send: s4.send, settings: settingsOf(), id: 'fu999', now: at(LEAD_AT, 26) })).status, 'not_found');
});

await t('lib/whatsapp.js: only missed_call_reply is added to the automatic path, from her own number; nudges stay manual', async () => {
  const src = readFileSync('lib/whatsapp.js', 'utf8');
  assert.match(src, /const OWN_NUMBER_AUTO_TYPES = new Set\(\["missed_call_reply"\]\);/);
  const util = src.match(/const UTILITY_TYPES = new Set\(\[([^\]]*)\]\)/)![1];
  assert.ok(!util.includes('missed_call_reply') && !util.includes('followup_nudge'), 'neither goes from the central number by itself');
  assert.ok(!src.includes('followup_nudge'), 'the nudge type is not named anywhere in the sender: it falls to the manual queue');
  assert.match(src, /const cred = ownAuto \? await ownInstanceCredentials\(options\.tenantId\)/, 'from her own number');
  assert.match(src, /\(!isUtilityType\(options\.type\) && !ownAuto\) \|\| !\(await isUtilityAutoSendEnabled\(supabaseLog\)\)/, 'still behind the platform automatic-send switch');
});

await t('the list: most urgent first, only what is due', async () => {
  const { repo, st } = makeRepo();
  const mk = (kind: FollowUpRow['kind'], h: number, due = MON_10) => { st.clock = at(MON_10, h); return repo.insert({ tenant_id: TENANT, client_id: null, lead_id: null, phone: CLIENT_PHONE, name: kind, kind, status: 'open', due_at: due.toISOString(), source_ref: kind + h, message_preview: 'x' }); };
  await mk('nudge_1', -5); await mk('callback', -4); await mk('unanswered_message', -3); await mk('missed_call', -2);
  await mk('callback', -1, at(MON_10, 5));
  const l = await listForOwner({ repo, settings: settingsOf(), now: MON_10 });
  assert.equal(l.on, true);
  assert.deepEqual(l.rows.map((r) => r.kind), ['missed_call', 'unanswered_message', 'callback', 'nudge_1']);
  assert.equal(l.upcoming, 1);
});

await t('texts: her voice, her name when known', () => {
  assert.equal(missedCallText({ name: '', clinic: 'העסק', bookUrl: 'U' }), 'היי, ראיתי שהתקשרת ולא הספקתי לענות 🌸 אפשר לקבוע כאן: U או לכתוב לי מה צריך ואחזור אלייך');
  assert.match(missedCallText({ name: 'מאיה לוי', clinic: 'סטודיו נטע', bookUrl: 'U' }), /^היי מאיה,[\s\S]*\nסטודיו נטע$/);
  assert.match(nudgeText('nudge_2', { name: 'מאיה', bookUrl: 'U' }), /רק מזכירה בעדינות/);
});

// ── the webhook, the GreenAPI settings, the cron ──────────────────────────────────────────────────────────────────────────────
await t('the webhook: incomingCall handled for her OWN instance only, both switches, before anything else reads a message', () => {
  const src = readFileSync('app/api/whatsapp-webhook/route.js', 'utf8');
  const callAt = src.indexOf('body.typeWebhook === "incomingCall"');
  assert.ok(callAt > 0 && callAt < src.indexOf('const kind = chatKind('));
  assert.ok(callAt > src.indexOf('isAuthorizedWebhook(request, { body })'), 'after the token check');
  const block = src.slice(callAt, src.indexOf('const kind = chatKind('));
  assert.match(block, /ignored: "central"/);
  assert.match(block, /if \(!s \|\| !followUpsOn\(s\)\) return/);
  assert.match(src, /if \(!isCentral && ownSettings && followUpsOn\(ownSettings\)\) \{\s*await noteInboundMessage/);
  assert.match(src, /if \(followUpsOn\(ownerRow\)\) await noteOwnerReply/);
});

await t('connect asks for incoming calls and delivery statuses', () => {
  const ws = webhookSettings('https://kalmea.app', 'sec', '1');
  assert.equal(ws.incomingCallWebhook, 'yes');
  assert.equal(ws.outgoingWebhook, 'yes');
});

await t('the daily check: only the missing keys, only on our webhook, once a day, never the URL or token', async () => {
  assert.deepEqual(missingKeys({ incomingCallWebhook: 'yes', outgoingWebhook: 'no' }), ['outgoingWebhook']);
  const calls: Array<{ url: string; body?: unknown }> = [];
  const alerts: Array<{ details: Record<string, unknown> }> = [];
  const world = (settings: Record<string, unknown>, logged: unknown[] = []) => ({
    db: { from: () => ({ select: () => ({ eq: () => ({ gte: () => ({ limit: async () => ({ data: logged, error: null }) }) }) }) }) },
    tenants: [{ tenant_id: TENANT, automations: settingsOf().automations, green_api_instance: '1101' }, { tenant_id: 'off', automations: {}, green_api_instance: '1102' }],
    credentials: async () => ({ idInstance: '1101', apiToken: 'TOKEN123', apiUrl: 'https://api.green-api.com' }),
    appUrl: APP, now: MON_10,
    fetch: async (url: string, init?: RequestInit) => {
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (url.includes('/getSettings/')) return new Response(JSON.stringify(settings), { status: 200 });
      return new Response(JSON.stringify({ saveSettings: true }), { status: 200 });
    },
    alert: async (a: { details: Record<string, unknown> }) => { alerts.push(a); },
  });
  const r = await ensureFollowUpsWebhooks(world({ webhookUrl: `${APP}/api/whatsapp-webhook`, webhookUrlToken: 'T', incomingCallWebhook: 'no', outgoingWebhook: 'yes' }));
  assert.equal(r.action, 'checked');
  const sets = calls.filter((c) => c.url.includes('/setSettings/'));
  assert.equal(sets.length, 1, 'only the business with it on');
  assert.deepEqual(sets[0].body, { incomingCallWebhook: 'yes' }, 'exactly the missing key');
  assert.ok(!JSON.stringify(alerts).includes('TOKEN123'));
  calls.length = 0;
  await ensureFollowUpsWebhooks(world({ webhookUrl: 'https://elsewhere.example/hook', incomingCallWebhook: 'no' }));
  assert.equal(calls.filter((c) => c.url.includes('/setSettings/')).length, 0, 'not ours: left alone');
  calls.length = 0;
  await ensureFollowUpsWebhooks(world({ webhookUrl: `${APP}/api/whatsapp-webhook`, incomingCallWebhook: 'no' }, [{ details: { tenant: TENANT } }]));
  assert.equal(calls.length, 0, 'already tried today');
  const none = await ensureFollowUpsWebhooks({ ...world({}), tenants: [{ tenant_id: 'off', automations: {}, green_api_instance: '1' }] });
  assert.deepEqual(none, { action: 'skipped', reason: 'none' });
});

await t('the cron: every 15 minutes, registered, authorized, finished', () => {
  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));
  assert.ok(vercel.crons.some((c: { path: string; schedule: string }) => c.path === '/api/followups/run' && c.schedule === '*/15 * * * *'));
  assert.equal((CRON_JOBS as Record<string, { path: string }>)['followups-run'].path, '/api/followups/run');
  const route = readFileSync('app/api/followups/run/route.ts', 'utf8');
  assert.match(route, /if \(!isAuthorizedCron\(request\)\) return cronUnauthorized\(\);/);
  assert.match(route, /withCronFinish\('followups-run', cronPost\)/);
});

// ── the RPCs and the table's access ──────────────────────────────────────────────────────────────────────────────────────────
await t('the migration: owner-only reads, no writes for anyone signed in, anon gets nothing, the RPCs check who is asking', () => {
  const sql = readFileSync('supabase/migrations/add_follow_ups_2026-12-29.sql', 'utf8');
  assert.match(sql.split('\n')[0], /^-- STATUS: (WRITTEN, NOT RUN|APPLIED 2026-12-29.*)$/);
  assert.match(sql, /revoke all on public\.follow_ups from anon, authenticated;/);
  assert.match(sql, /grant select on public\.follow_ups to authenticated;/);
  assert.ok(!/grant (insert|update|delete|all)[^;]*follow_ups/i.test(sql));
  assert.match(sql, /using \(public\.is_tenant_owner\(tenant_id\)\)/);
  assert.match(sql, /constraint follow_ups_one_per_source unique \(tenant_id, kind, source_ref\)/);
  assert.match(sql, /create index if not exists follow_ups_tenant_status_due on public\.follow_ups \(tenant_id, status, due_at\)/);
  for (const fn of ['followup_action(uuid, text)', 'followup_create_callback(uuid, uuid, timestamptz)']) {
    assert.ok(sql.includes(`revoke all on function public.${fn} from public, anon;`), fn);
    assert.ok(sql.includes(`grant execute on function public.${fn} to authenticated;`), fn);
  }
  const bodies = sql.split('create or replace function').slice(1);
  assert.equal(bodies.length, 2);
  for (const b of bodies) {
    assert.match(b, /security definer/);
    assert.match(b, /set search_path = public, pg_temp/);
    assert.match(b, /if auth\.uid\(\) is null then\s*raise exception 'not signed in' using errcode = '42501';/);
    assert.match(b, /tm\.user_id = auth\.uid\(\) and tm\.tenant_id = v_tenant and tm\.role in \('owner', 'admin'\)/);
  }
  assert.match(bodies[1], /coalesce\(v_auto -> 'feature_flags' ->> 'followups', ''\) <> 'true' or coalesce\(v_auto ->> 'followups', ''\) <> 'true'/);
  // The routes call the RPCs with HER session, never the service role.
  assert.match(readFileSync('app/api/followups/action/route.ts', 'utf8'), /c\.session\.rpc\('followup_action'/);
  assert.match(readFileSync('app/api/followups/callback/route.ts', 'utf8'), /c\.session\.rpc\('followup_create_callback'/);
});

await t('the app: card and control only with both switches', () => {
  const app = readFileSync('app/beautyos.jsx', 'utf8');
  assert.match(app, /\{followUpsOn\(settings\)&&!isDemoTenantId\(settings\?\.tenant_id\)&&<FollowUpsCard\/>\}/);
  assert.equal((app.match(/followUpsOn\(settings\)&&!isDemoTenantId\(settings\?\.tenant_id\)&&[lc]\.phone&&<FollowUpCallbackControl/g) || []).length, 2);
});

console.log(`test-followups: ${passed} passed`);
