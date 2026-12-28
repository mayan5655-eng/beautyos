// Smart Gap Autopilot, the engine (lib/gapAutopilot.ts) against an in-memory repository:
// - nothing goes out without her approval (the scan only writes pending rows; only the ids she sends go, once);
// - the re-check before sending (slot taken, client no longer eligible, too close) expires the row and sends nothing;
// - the demo sends nothing and writes nothing;
// - with either switch off nothing runs and nothing shows;
// - the status is the truth (sent only when the provider took it, queued when it waits for her, failed and the link cancelled otherwise).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { scanTenant, loadQueue, sendOffers, skipOffers, GAP_OFFER_TYPE, type GapRepo, type QueueRow, type SettingsRow } from './lib/gapAutopilot.ts';
import { gapAutopilotOn, gapAutopilotVisible } from './lib/gapAutopilotFlag.js';

let passed = 0;
const t = async (name: string, fn: () => Promise<void> | void) => { try { await fn(); passed++; } catch (e) { console.error('FAIL', name); throw e; } };

const TENANT = 'aaaaaaaa-0000-4000-8000-000000000001';
const DEMO = '00000000-0000-0000-0000-000000000001';
// Monday 4 Jan 2027, 10:00 in Israel.
const NOW = new Date('2027-01-04T08:00:00Z');
const H = (o: number, c: number) => ({ open: o, close: c });
const settingsOf = (tenant_id: string, flags: { visible?: boolean; on?: boolean } = {}): SettingsRow => ({
  tenant_id, business_name: 'סטודיו נטע',
  business_hours: { 0: H(9, 17), 1: H(9, 17), 2: H(9, 17), 3: H(9, 17), 4: H(9, 17), 5: null, 6: null },
  branding: {}, business_fields: [],
  automations: { feature_flags: { gap_autopilot: flags.visible ?? true }, gap_autopilot: flags.on ?? true },
});

function makeRepo(tenantId = TENANT, flags: { visible?: boolean; on?: boolean } = {}) {
  const st = {
    settings: settingsOf(tenantId, flags) as SettingsRow | null,
    services: [{ name: 'לק ג׳ל', duration: 60, buffer_minutes: 0, active: true }],
    appts: [] as Array<Record<string, unknown>>,
    clients: [
      { id: 'c1', name: 'דנה', phone: '0521111111', status: 'active', marketing_consent: true, marketing_opted_out_at: null },
      { id: 'c2', name: 'רוני', phone: '0522222222', status: 'active', marketing_consent: true, marketing_opted_out_at: null },
    ] as Array<Record<string, unknown>>,
    queue: [] as QueueRow[],
    offers: [] as Array<Record<string, unknown>>,
    optedOut: new Set<string>(),
    writes: 0,
  };
  // History: gel every 21 days, last time 43 days ago -> overdue.
  for (const c of ['c1', 'c2']) st.appts.push(
    { client_id: c, date: '2026-11-01', start_minute: 600, duration: 60, service: 'לק ג׳ל', confirmation_status: 'confirmed' },
    { client_id: c, date: '2026-11-22', start_minute: 600, duration: 60, service: 'לק ג׳ל', confirmation_status: 'confirmed' },
  );
  let seq = 0;
  const repo: GapRepo = {
    async settings() { return st.settings; },
    async enabledTenants() { return st.settings ? [st.settings] : []; },
    async team() { return null; },
    async services() { return st.services as never; },
    async appointmentsBetween(_t, from, to) { return st.appts.filter((a) => String(a.date) >= from && String(a.date) <= to) as never; },
    async history() { return st.appts as never; },
    async clients() { return st.clients as never; },
    async client(_t, id) { return (st.clients.find((c) => c.id === id) as never) || null; },
    async clientAppointments(_t, id) { return st.appts.filter((a) => a.client_id === id) as never; },
    async waitlist() { return []; },
    async liveOffers() { return st.offers.filter((o) => o.status === 'sent') as never; },
    async recentOffers(_t, _s, clientId) { return st.offers.filter((o) => !clientId || o.client_id === clientId) as never; },
    async queueBlocking() { return st.queue.filter((r) => ['pending', 'approved', 'sent', 'queued'].includes(r.status)).map((r) => ({ client_id: r.client_id, status: r.status })); },
    async optedOutPhones() { return st.optedOut; },
    async cappedPhones() { return new Set(); },
    async offersSince() { return st.offers.filter((o) => o.status !== 'cancelled').length; },
    async pendingQueue() { return st.queue.filter((r) => r.status === 'pending').map((r) => ({ ...r })); },
    async queueByIds(tenant, ids) { return st.queue.filter((r) => r.tenant_id === tenant && ids.includes(r.id)).map((r) => ({ ...r })); },
    async insertQueue(rows) {
      st.writes++;
      let n = 0;
      for (const r of rows) {
        if (st.queue.some((q) => q.tenant_id === r.tenant_id && q.gap_date === r.gap_date && q.start_minute === r.start_minute && q.client_id === r.client_id)) continue;
        st.queue.push({ ...r, id: `q${++seq}` } as QueueRow); n++;
      }
      return n;
    },
    async moveQueue(tenant, id, from, patch) {
      st.writes++;
      const r = st.queue.find((x) => x.tenant_id === tenant && x.id === id && x.status === from);
      if (!r) return false;
      Object.assign(r, patch); return true;
    },
    async insertOffer(row) { st.writes++; const o = { id: `o${++seq}`, ...row }; st.offers.push(o); return { id: o.id }; },
    async cancelOffer(_t, token) { st.writes++; const o = st.offers.find((x) => x.token === token); if (o) o.status = 'cancelled'; },
  };
  return { repo, st };
}

type Sent = { phone: string; text: string; opts: Record<string, unknown> };
const sender = (answer: (n: number) => Record<string, unknown> = () => ({ queued: true, messageId: 'm1' })) => {
  const sent: Sent[] = [];
  const send = async (phone: string, text: string, opts: Record<string, unknown>) => { sent.push({ phone, text, opts }); return answer(sent.length) as never; };
  return { sent, send };
};
const awake = () => null; // never quiet hours in these tests
let tok = 0;
const newToken = () => `ga${String(++tok).padStart(32, '0')}`;
const sendArgs = (repo: GapRepo, send: ReturnType<typeof sender>['send'], ids: string[], tenantId = TENANT) =>
  ({ repo, send, tenantId, userId: 'u1', ids, baseUrl: 'https://app.test', now: NOW, newToken, quietReason: awake });

// ── flags ──
await t('flags: both switches are needed; the platform switch alone shows nothing', () => {
  assert.equal(gapAutopilotOn(settingsOf(TENANT)), true);
  assert.equal(gapAutopilotOn(settingsOf(TENANT, { on: false })), false, 'her switch off');
  assert.equal(gapAutopilotOn(settingsOf(TENANT, { visible: false })), false, 'the platform flag off');
  assert.equal(gapAutopilotVisible(settingsOf(TENANT, { on: false })), true);
  assert.equal(gapAutopilotOn(null), false);
  assert.equal(gapAutopilotOn({ automations: { gap_autopilot: 'true', feature_flags: { gap_autopilot: 'true' } } }), false, 'only real booleans');
});

for (const [label, flags] of [['her switch off', { on: false }], ['the platform flag off', { visible: false }]] as const) {
  await t(`flags off (${label}): the scan writes nothing, the queue shows nothing, the send sends nothing`, async () => {
    const { repo, st } = makeRepo(TENANT, flags);
    assert.equal((await scanTenant({ repo, tenantId: TENANT, now: NOW })).status, 'off');
    assert.equal(st.queue.length, 0);
    // Even rows already in the table (written while it was on) do not show and do not go.
    st.queue.push({ id: 'old', tenant_id: TENANT, gap_date: '2027-01-06', start_minute: 600, end_minute: 1020, staff_id: null, client_id: 'c1', client_name: 'דנה', service: 'לק ג׳ל', duration: 60, reason: 'overdue', reason_detail: {}, score: 500, message_preview: 'x {{claim_link}}', status: 'pending' });
    assert.deepEqual(await loadQueue({ repo, tenantId: TENANT }), { on: false, demo: false, gaps: [] });
    const s = sender();
    const r = await sendOffers(sendArgs(repo, s.send, ['old']));
    assert.equal(r.status, 'off');
    assert.equal(s.sent.length, 0);
    assert.equal(st.queue[0].status, 'pending');
    assert.equal(st.offers.length, 0);
  });
}

await t('the card renders nothing unless the queue says on', () => {
  const src = readFileSync('app/GapAutopilotCard.jsx', 'utf8');
  assert.match(src, /if \(!data \|\| data\.on !== true \|\| !Array\.isArray\(data\.gaps\) \|\| data\.gaps\.length === 0\) return null;/);
  // Wired 2026-12-28: only behind her own switch, so a business that never turned it on makes no request.
  assert.match(readFileSync('app/beautyos.jsx', 'utf8'), /settings\?\.automations\?\.gap_autopilot===true&&<GapAutopilotCard\/>/);
});

// ── no send without approval ──
await t('the scan writes pending rows for review and sends nothing', async () => {
  const { repo, st } = makeRepo();
  const s = sender();
  const r = await scanTenant({ repo, tenantId: TENANT, now: NOW });
  assert.equal(r.status, 'queued_for_review');
  assert.ok(st.queue.length >= 2);
  assert.ok(st.queue.every((q) => q.status === 'pending'));
  assert.equal(st.offers.length, 0, 'no claim link exists before she approves');
  assert.equal(s.sent.length, 0);
  assert.ok(st.queue.every((q) => q.message_preview.includes('{{claim_link}}')), 'the preview carries a placeholder, never a live link');
  assert.ok(st.queue.every((q) => q.reason === 'overdue'));
  // One client is offered one gap a run; a second scan adds nothing for the same clients.
  assert.equal(new Set(st.queue.map((q) => q.client_id)).size, st.queue.length);
  const again = await scanTenant({ repo, tenantId: TENANT, now: NOW });
  assert.notEqual(again.status, 'queued_for_review');
  assert.equal(st.queue.length, 2);
});

await t('loadQueue: one entry per gap, candidates by score, with the reason and the preview', async () => {
  const { repo } = makeRepo();
  await scanTenant({ repo, tenantId: TENANT, now: NOW });
  const q = await loadQueue({ repo, tenantId: TENANT });
  assert.equal(q.on, true);
  assert.equal(q.demo, false);
  assert.ok(q.gaps.length >= 1);
  const c = q.gaps[0].candidates[0];
  assert.equal(c.reason, 'overdue');
  assert.equal(c.detail.daysSince, 43);
  assert.match(c.preview, /עברו כבר 6 שבועות|עברו כבר/);
});

await t('only the ids she approved go, each once; a second tap sends nothing', async () => {
  const { repo, st } = makeRepo();
  await scanTenant({ repo, tenantId: TENANT, now: NOW });
  const [a, b] = st.queue;
  const s = sender();
  const r = await sendOffers(sendArgs(repo, s.send, [a.id]));
  assert.equal(r.queued, 1);
  assert.equal(s.sent.length, 1);
  assert.equal(b.status, 'pending', 'the other one waits for her');
  assert.equal(s.sent[0].opts.type, GAP_OFFER_TYPE);
  assert.equal(s.sent[0].opts.tenantId, TENANT);
  assert.match(s.sent[0].text, /https:\/\/app\.test\/claim\/ga0+\d+/);
  assert.doesNotMatch(s.sent[0].text, /\{\{claim_link\}\}/);
  const twice = await sendOffers(sendArgs(repo, s.send, [a.id]));
  assert.equal(twice.queued + twice.sent, 0);
  assert.equal(s.sent.length, 1);
  assert.equal(twice.results[0].status, 'not_pending');
});

await t('another business\'s row id is never sent', async () => {
  const { repo, st } = makeRepo();
  await scanTenant({ repo, tenantId: TENANT, now: NOW });
  st.queue[0].tenant_id = 'bbbbbbbb-0000-4000-8000-000000000002';
  const s = sender();
  const r = await sendOffers(sendArgs(repo, s.send, [st.queue[0].id]));
  assert.equal(s.sent.length, 0);
  assert.equal(r.results.length, 0);
});

await t('two taps at once: the row is claimed pending->approved by one of them only', async () => {
  const { repo, st } = makeRepo();
  await scanTenant({ repo, tenantId: TENANT, now: NOW });
  const s = sender();
  const [r1, r2] = await Promise.all([sendOffers(sendArgs(repo, s.send, [st.queue[0].id])), sendOffers(sendArgs(repo, s.send, [st.queue[0].id]))]);
  assert.equal(r1.queued + r2.queued, 1);
  assert.equal(s.sent.length, 1);
});

// ── the re-check ──
await t('re-check: the slot was booked since the scan -> expired, nothing sent, no link', async () => {
  const { repo, st } = makeRepo();
  await scanTenant({ repo, tenantId: TENANT, now: NOW });
  const row = st.queue[0];
  st.appts.push({ date: row.gap_date, start_minute: row.start_minute, duration: 30, service: 'x', confirmation_status: 'confirmed' });
  const s = sender();
  const r = await sendOffers(sendArgs(repo, s.send, [row.id]));
  assert.equal(r.expired, 1);
  assert.equal(r.results[0].reason, 'slot_taken');
  assert.equal(s.sent.length, 0);
  assert.equal(st.offers.length, 0);
  assert.equal(row.status, 'expired');
});
await t('re-check: she withdrew marketing consent since the scan -> expired', async () => {
  const { repo, st } = makeRepo();
  await scanTenant({ repo, tenantId: TENANT, now: NOW });
  const row = st.queue[0];
  st.clients.find((c) => c.id === row.client_id)!.marketing_opted_out_at = '2027-01-04T07:00:00Z';
  const s = sender();
  const r = await sendOffers(sendArgs(repo, s.send, [row.id]));
  assert.equal(r.results[0].reason, 'not_eligible:no_consent');
  assert.equal(s.sent.length, 0);
});
await t('re-check: she booked a future appointment since the scan -> expired', async () => {
  const { repo, st } = makeRepo();
  await scanTenant({ repo, tenantId: TENANT, now: NOW });
  const row = st.queue[0];
  st.appts.push({ client_id: row.client_id, date: '2027-01-20', start_minute: 600, duration: 60, service: 'לק ג׳ל', confirmation_status: 'confirmed' });
  const r = await sendOffers(sendArgs(repo, sender().send, [row.id]));
  assert.equal(r.results[0].reason, 'not_eligible:future_appointment');
});
await t('re-check: the slot is now too close -> expired; quiet hours -> nothing at all', async () => {
  const { repo, st } = makeRepo();
  await scanTenant({ repo, tenantId: TENANT, now: NOW });
  const row = st.queue[0];
  const late = new Date(`${row.gap_date}T${String(Math.floor(row.start_minute / 60) - 2 - 1).padStart(2, '0')}:00:00Z`); // ~1 hour before, Israel time
  const r = await sendOffers({ ...sendArgs(repo, sender().send, [row.id]), now: late });
  assert.equal(r.results[0].reason, 'too_close');
  const { repo: r2, st: st2 } = makeRepo();
  await scanTenant({ repo: r2, tenantId: TENANT, now: NOW });
  const s = sender();
  const q = await sendOffers({ ...sendArgs(r2, s.send, [st2.queue[0].id]), quietReason: () => 'shabbat' });
  assert.equal(q.status, 'quiet_hours');
  assert.equal(s.sent.length, 0);
  assert.equal(st2.queue[0].status, 'pending', 'it waits for her to send it later');
});
await t('re-check: a treatment that needs a deposit or her policy is never offered through the link', async () => {
  const { repo, st } = makeRepo();
  await scanTenant({ repo, tenantId: TENANT, now: NOW });
  const s = sender();
  const r = await sendOffers({ ...sendArgs(repo, s.send, [st.queue[0].id]), claimable: async () => false });
  assert.equal(r.results[0].reason, 'needs_booking');
  assert.equal(s.sent.length, 0);
});

// ── demo ──
await t('demo: the scan may prepare rows, but the send sends nothing and writes nothing', async () => {
  const { repo, st } = makeRepo(DEMO);
  await scanTenant({ repo, tenantId: DEMO, now: NOW });
  assert.equal((await loadQueue({ repo, tenantId: DEMO })).demo, true);
  const before = st.writes;
  const s = sender(() => ({ ok: true }));
  const r = await sendOffers(sendArgs(repo, s.send, st.queue.map((q) => q.id), DEMO));
  assert.equal(r.status, 'demo');
  assert.equal(r.demo, true);
  assert.equal(s.sent.length, 0);
  assert.equal(st.writes, before, 'not one write');
  assert.ok(st.queue.every((q) => q.status === 'pending'));
});

// ── truthful status ──
await t('status is the truth: sent / queued / failed (and a failed link is cancelled)', async () => {
  const { repo, st } = makeRepo();
  await scanTenant({ repo, tenantId: TENANT, now: NOW });
  const answers = [{ ok: true }, { ok: false, error: 'boom' }];
  const s = sender((n) => answers[n - 1]);
  const r = await sendOffers(sendArgs(repo, s.send, st.queue.map((q) => q.id)));
  assert.equal(r.sent, 1);
  assert.equal(r.failed, 1);
  assert.equal(r.queued, 0);
  assert.deepEqual(st.queue.map((q) => q.status).sort(), ['failed', 'sent']);
  const failedRow = st.queue.find((q) => q.status === 'failed')!;
  const failedOffer = st.offers.find((o) => o.id === (failedRow as unknown as { slot_offer_id: string }).slot_offer_id)!;
  assert.equal(failedOffer.status, 'cancelled', 'nobody got that link, so it does not stay live');
});
await t('demoBlocked from the sender is "failed", never "sent"', async () => {
  const { repo, st } = makeRepo();
  await scanTenant({ repo, tenantId: TENANT, now: NOW });
  const r = await sendOffers(sendArgs(repo, sender(() => ({ demoBlocked: true })).send, [st.queue[0].id]));
  assert.equal(r.sent, 0);
  assert.equal(r.failed, 1);
});
await t('the daily cap stops the send too', async () => {
  const { repo, st } = makeRepo();
  await scanTenant({ repo, tenantId: TENANT, now: NOW });
  st.settings = { ...st.settings!, automations: { ...(st.settings!.automations as object), waitlist_daily_cap: 1 } };
  const s = sender();
  const r = await sendOffers(sendArgs(repo, s.send, st.queue.map((q) => q.id)));
  assert.equal(s.sent.length, 1);
  assert.deepEqual(r.results.map((x) => x.status).sort(), ['daily_cap', 'queued']);
});
await t('a missing table answers needs_migration, not a crash', async () => {
  const { repo } = makeRepo();
  repo.pendingQueue = async () => { throw new Error('relation "public.gap_offer_queue" does not exist'); };
  assert.equal((await scanTenant({ repo, tenantId: TENANT, now: NOW })).status, 'needs_migration');
});

// ── skip ──
await t('skip goes through the database decision, one id at a time', async () => {
  const seen: string[] = [];
  const r = await skipOffers({ decide: async (id) => { seen.push(id); return id === 'gone' ? 'not_found' : 'skipped'; }, ids: ['a', 'a', 'gone'] });
  assert.deepEqual(seen, ['a', 'gone']);
  assert.equal(r.skipped, 1);
});

// ── the routes stay thin and gated ──
await t('routes: the send needs an owner session and an active plan; the scan is a cron and sends nothing', () => {
  const send = readFileSync('app/api/gap-autopilot/send/route.ts', 'utf8');
  assert.match(send, /ownerCaller\(\{ active: true/);
  const scan = readFileSync('app/api/gap-autopilot/scan/route.ts', 'utf8');
  assert.match(scan, /isAuthorizedCron/);
  assert.match(scan, /withCronFinish\('gap-autopilot-scan'/);
  assert.doesNotMatch(scan, /sendWhatsApp|sendOffers/);
  const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));
  assert.ok(vercel.crons.some((c: { path: string; schedule: string }) => c.path === '/api/gap-autopilot/scan' && c.schedule === '0 7,8 * * *'));
});

console.log(`test-gap-queue: passed ${passed} failed 0`);
