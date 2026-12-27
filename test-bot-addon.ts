// The WhatsApp bot as a paid monthly add-on, 149 ₪ (owner 2026-12-13: "כן תבנה את מסך הרכישה ב-149"): lib/pricing.ts BOT_ADDON,
// lib/botAddon.ts, lib/billing/service.ts buyBotAddon / cancelBotAddon / renewBotAddons, lib/botAccess.ts, app/api/billing/bot,
// app/BotAddon.jsx, the webhook stop and the daily renewal.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BOT_ADDON, botAddonEnabled } from './lib/pricing.ts';
import { israelDate, nextMonthDate, botAddonPaid, botAddonExpired, botAddonView, dateHe, type BotAddonRow } from './lib/botAddon.ts';
import { buyBotAddon, cancelBotAddon, renewBotAddons, type Deps, type PaymentRecord } from './lib/billing/service.ts';
import { botConnectEnabled } from './lib/greenApi/connect.ts';
import { botAccessFor } from './lib/botAccess.ts';
import { addDays, releaseDateOf, releaseDue, releaseUnpaidBotInstances, RELEASE_AFTER_DAYS } from './lib/botRelease.ts';
import { partnerInstanceIds } from './lib/greenApi/connect.ts';
import { botNotice, renewsTomorrow, releaseSoon, type BotNoticeKey } from './lib/botNotices.ts';
import { botNoticeSender } from './lib/botNoticesRun.ts';
import { storeCards, upgradesFlagsOn } from './lib/upgradesStore.ts';
import { botMonthStats, botBookings, monthStartIso } from './lib/botStats.ts';
import { slotLink } from './lib/botSlots.ts';
import { SOURCE_CHANNELS, sourceLabel, readSourceParams } from './lib/bookingSource.ts';

const raw = (p: string) => readFileSync(p, 'utf8');
const T = '22222222-3333-4444-5555-666666666666';
const NOW = new Date('2026-12-13T10:00:00Z');

// ── the price and the switch ──
assert.equal(BOT_ADDON.price, 149);
assert.equal(botAddonEnabled({}), false);
assert.equal(botAddonEnabled({ NEXT_PUBLIC_BOT_ADDON: 'true' }), false);
assert.equal(botAddonEnabled({ NEXT_PUBLIC_BOT_ADDON: '1' }), true);

// ── dates: whole Israel days, the same day next month ──
assert.equal(israelDate(new Date('2026-12-31T22:30:00Z')), '2027-01-01');
assert.equal(nextMonthDate('2026-12-13'), '2027-01-13');
assert.equal(nextMonthDate('2027-01-31'), '2027-02-28');
assert.equal(nextMonthDate('2028-01-31'), '2028-02-29');
assert.equal(dateHe('2027-01-13'), '13.01.2027');

// ── paid / expired / what the screen shows ──
const row = (status: BotAddonRow['status'], end: string): BotAddonRow => ({ tenant_id: T, addon: 'bot', status, price: 149, current_period_end: end });
const today = '2026-12-13';
assert.equal(botAddonPaid(row('active', '2026-12-14'), today), true);
assert.equal(botAddonPaid(row('active', '2026-12-13'), today), false, 'the end day itself is not paid');
assert.equal(botAddonPaid(row('canceled', '2027-01-01'), today), true, 'a canceled month still works to its end');
assert.equal(botAddonPaid(row('lapsed', '2027-01-01'), today), false);
assert.equal(botAddonExpired(null, today), false, 'no row (pilot, mapped by hand) is never stopped');
assert.equal(botAddonExpired(row('canceled', '2026-12-10'), today), true);
assert.equal(botAddonView(null, today), 'offer');
assert.equal(botAddonView(row('active', '2027-01-13'), today), 'active');
assert.equal(botAddonView(row('canceled', '2027-01-13'), today), 'canceled');
assert.equal(botAddonView(row('lapsed', '2026-12-01'), today), 'lapsed');
assert.equal(botAddonView(row('canceled', '2026-12-01'), today), 'offer');

// ── who may connect ──
const base = { BOT_CONNECT_ENABLED: '1', GREENAPI_WEBHOOK_SECRET: 's', BOT_CONNECT_TENANTS: 'pilot-1' };
assert.equal(botConnectEnabled(base, 'pilot-1'), true);
assert.equal(botConnectEnabled(base, T), false);
assert.equal(botConnectEnabled(base, T, true), true, 'a paid add-on opens the connect screen');
assert.equal(botConnectEnabled({ ...base, GREENAPI_WEBHOOK_SECRET: '' }, T, true), false, 'never without the webhook secret');

const fakeDb = (r: BotAddonRow | null, missing = false) => ({
  from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => (missing ? { data: null, error: { code: '42P01', message: 'relation does not exist' } } : { data: r, error: null }) }) }) }) }),
});
const offerEnv = { ...base, NEXT_PUBLIC_BOT_ADDON: '1', BILLING_UI_ENABLED: '1' };
assert.deepEqual(await botAccessFor(fakeDb(null), offerEnv, T, NOW), { connect: false, offer: true, row: null, today });
assert.equal((await botAccessFor(fakeDb(row('active', '2027-01-13')), offerEnv, T, NOW)).connect, true);
assert.equal((await botAccessFor(fakeDb(row('lapsed', '2027-01-13')), offerEnv, T, NOW)).connect, false);
assert.deepEqual(await botAccessFor(fakeDb(null, true), offerEnv, T, NOW), { connect: false, offer: false, row: null, today }, 'no table: no offer');
assert.equal((await botAccessFor(fakeDb(null), { ...offerEnv, NEXT_PUBLIC_BOT_ADDON: '' }, T, NOW)).offer, false);
assert.equal((await botAccessFor(fakeDb(null), { ...offerEnv, BILLING_UI_ENABLED: '' }, T, NOW)).offer, false);
assert.deepEqual(await botAccessFor(fakeDb(null), offerEnv, 'pilot-1', NOW), { connect: true, offer: false, row: null, today }, 'a pilot is never sold to');

// ── buying, cancelling, renewing (a fake ledger and card) ──
function shop(opts: { card?: boolean; charge?: any; rows?: BotAddonRow[]; table?: boolean; replayRow?: PaymentRecord } = {}) {
  const payments: PaymentRecord[] = [];
  const charges: any[] = [];
  const recurring = new Map<string, BotAddonRow>((opts.rows || []).map((r) => [r.tenant_id, r]));
  let id = 0;
  const repo: any = {
    getSub: async (t: string) => ({ id: `sub-${t}`, tenant_id: t, price: 349, status: 'active', token_ref: opts.card === false ? null : 'tok_1', card_last4: '4242' }),
    getTenant: async (t: string) => ({ id: t, name: 'בדיקה', phone: '0500000000' }),
    insertPayment: async (r: any) => { const p = { ...r, id: `p${++id}`, created_at: NOW.toISOString() }; payments.push(p); return p; },
    updatePayment: async (pid: string, patch: any) => { Object.assign(payments.find((p) => p.id === pid)!, patch); },
    findAddonByRequest: async (_t: string, rid: string) => ({ supported: true, row: opts.replayRow && opts.replayRow.request_id === rid ? opts.replayRow : payments.find((p) => p.request_id === rid) || null }),
    getRecurring: async (t: string) => ({ supported: opts.table !== false, row: recurring.get(t) || null }),
    upsertRecurring: async (r: BotAddonRow) => { recurring.set(r.tenant_id, { ...r }); },
    listDueRecurring: async (_a: string, day: string) => [...recurring.values()].filter((r) => r.status === 'active' && r.current_period_end <= day),
  };
  const d: Deps = {
    repo,
    payments: { createCardSession: async () => ({ url: '' }), charge: async (i: any) => { charges.push(i); return opts.charge ?? { ok: true, providerPaymentId: 'pp1', invoiceUrl: 'https://example.test/doc', invoiceNumber: '7' }; } } as any,
    invoicing: { issueInvoice: async () => ({ ok: true, number: '1', url: 'https://example.test/doc' }) } as any,
    now: () => NOW,
    newIdentifier: () => 100000 + id,
  };
  return { d, payments, charges, recurring };
}

{ // a confirmed first charge: 149 now, paid until the same day next month
  const s = shop();
  const r = await buyBotAddon(s.d, T, { requestId: 'req-bot-0001' });
  assert.ok(r.ok && r.charged);
  assert.equal(s.charges.length, 1);
  assert.equal(s.charges[0].amount, 149);
  assert.equal(s.payments[0].kind, 'addon');
  assert.equal(s.payments[0].note, 'bot');
  assert.equal(s.payments[0].period_start, '2026-12-13');
  assert.equal(s.payments[0].period_end, '2027-01-13');
  assert.deepEqual({ ...s.recurring.get(T)!, started_at: undefined }, { tenant_id: T, addon: 'bot', status: 'active', price: 149, current_period_end: '2027-01-13', started_at: undefined, canceled_at: null });
  // the same confirm again (a double tap, a lost answer): no second charge
  const again = await buyBotAddon(s.d, T, { requestId: 'req-bot-0001' });
  assert.ok(again.ok && !again.charged);
  assert.equal(s.charges.length, 1);
  // a new confirm while it is paid: no charge either
  const third = await buyBotAddon(s.d, T, { requestId: 'req-bot-0002' });
  assert.ok(third.ok && !third.charged);
  assert.equal(s.charges.length, 1);
  // cancel: stays paid to the end, no renewal; resume: back to active, still no charge
  const c = await cancelBotAddon(s.d, T);
  assert.equal(c.row!.status, 'canceled');
  assert.equal(botAddonPaid(s.recurring.get(T)!, today), true);
  const res = await buyBotAddon(s.d, T, { requestId: 'req-bot-0003' });
  assert.ok(res.ok && !res.charged);
  assert.equal(s.recurring.get(T)!.status, 'active');
  assert.equal(s.charges.length, 1);
}
{ // declined, no card, no table, no request id: nothing turns on
  const s = shop({ charge: { ok: false, code: 'declined', error: 'refused' } });
  const r = await buyBotAddon(s.d, T, { requestId: 'req-bot-0004' });
  assert.ok(!r.ok && r.reason === 'declined');
  assert.equal(s.recurring.size, 0);
  const nc = shop({ card: false });
  const r2 = await buyBotAddon(nc.d, T, { requestId: 'req-bot-0005' });
  assert.ok(!r2.ok && r2.reason === 'no-card');
  assert.equal(nc.charges.length, 0);
  const nt = shop({ table: false });
  const r3 = await buyBotAddon(nt.d, T, { requestId: 'req-bot-0006' });
  assert.ok(!r3.ok && r3.reason === 'unavailable');
  assert.equal(nt.charges.length, 0);
  const r4 = await buyBotAddon(shop().d, T, {});
  assert.ok(!r4.ok && r4.reason === 'unavailable', 'no request id, no charge');
}
{ // lapsed: turning it on again is a new charge and a new month
  const s = shop({ rows: [row('lapsed', '2026-12-01')] });
  const r = await buyBotAddon(s.d, T, { requestId: 'req-bot-0007' });
  assert.ok(r.ok && r.charged);
  assert.equal(s.recurring.get(T)!.current_period_end, '2027-01-13');
}
{ // the daily renewal: due rows are charged once for the next month, from the old end (not from today)
  const other = '99999999-3333-4444-5555-666666666666';
  const s = shop({ rows: [row('active', '2026-12-13'), { ...row('active', '2027-01-02'), tenant_id: other }, { ...row('canceled', '2026-12-10'), tenant_id: 'c' }] });
  const r = await renewBotAddons(s.d);
  assert.deepEqual(r, { due: 1, renewed: 1, lapsed: 0, waiting: 0, closed: 0 });
  assert.equal(s.charges.length, 1);
  assert.equal(s.payments[0].request_id, `bot-renew-${T}-2026-12-13`);
  assert.equal(s.recurring.get(T)!.current_period_end, '2027-01-13');
  // the run again the same day: nothing is due any more
  assert.deepEqual(await renewBotAddons(s.d), { due: 0, renewed: 0, lapsed: 0, waiting: 0, closed: 0 });
  assert.equal(s.charges.length, 1);
}
{ // a run that died after the charge: the same period's request id finds the charge, no second one, the row moves
  const s0 = shop({ rows: [row('active', '2026-12-13')] });
  const paid = { id: 'pX', tenant_id: T, kind: 'addon', status: 'succeeded', amount: 149, request_id: `bot-renew-${T}-2026-12-13`, period_end: '2027-01-13' } as unknown as PaymentRecord;
  const s = shop({ rows: [row('active', '2026-12-13')], replayRow: paid });
  const r = await renewBotAddons(s.d);
  assert.equal(r.renewed, 1);
  assert.equal(s.charges.length, 0);
  assert.equal(s.recurring.get(T)!.current_period_end, '2027-01-13');
  void s0;
}
{ // a declined renewal stops the bot; an unknown outcome waits
  const s = shop({ rows: [row('active', '2026-12-13')], charge: { ok: false, code: 'declined', error: 'no' } });
  assert.deepEqual(await renewBotAddons(s.d), { due: 1, renewed: 0, lapsed: 1, waiting: 0, closed: 0 });
  assert.equal(s.recurring.get(T)!.status, 'lapsed');
  assert.equal(botAddonExpired(s.recurring.get(T)!, today), true);
  const w = shop({ rows: [row('active', '2026-12-13')], charge: { ok: false, code: 'unreachable', error: 'timeout' } });
  (w.d.payments as any).lookup = async () => ({ ok: true, found: true, status: 'pending' });
  assert.deepEqual(await renewBotAddons(w.d), { due: 1, renewed: 0, lapsed: 0, waiting: 1, closed: 0 });
  assert.equal(w.recurring.get(T)!.status, 'active');
}

{ // 2026-12-15 audit: a closed business (expired, an elapsed trial, paused) is never charged for the bot; its add-on lapses, no charge
  for (const t of [{ plan_status: 'expired' }, { plan_status: 'paused' }, { plan_status: 'trial', trial_ends_at: '2026-12-01T00:00:00Z' }]) {
    const s = shop({ rows: [row('active', '2026-12-13')] });
    (s.d.repo as any).getTenant = async (id: string) => ({ id, name: 'בדיקה', phone: '0500000000', plan_price: 349, ...t });
    assert.deepEqual(await renewBotAddons(s.d), { due: 1, renewed: 0, lapsed: 0, waiting: 0, closed: 1 }, JSON.stringify(t));
    assert.equal(s.charges.length, 0, 'nothing charged');
    assert.equal(s.recurring.get(T)!.status, 'lapsed');
  }
  // an active one (and a live trial) is renewed as before
  for (const t of [{ plan_status: 'active' }, { plan_status: 'trial', trial_ends_at: '2027-02-01T00:00:00Z' }]) {
    const s = shop({ rows: [row('active', '2026-12-13')] });
    (s.d.repo as any).getTenant = async (id: string) => ({ id, name: 'בדיקה', phone: '0500000000', ...t });
    assert.equal((await renewBotAddons(s.d)).renewed, 1);
    assert.equal(s.charges.length, 1);
  }
}

// ── wiring ──
const route = raw('app/api/billing/bot/route.ts');
assert.match(route, /callerIsOwner/);
assert.match(route, /isDemoTenantId/);
assert.match(route, /if \(!access\.offer\) return \{ res: NextResponse\.json\(HIDDEN\) \}/);
assert.match(route, /checkTenantLimit\(c\.tenantId, 'billing-addon'\)/);
assert.ok(!/token_ref|tokenRef/.test(route), 'no card token in the route');
const app = raw('app/beautyos.jsx');
assert.match(app, /\{deployFlags\.botOffer&&<BotAddon /);
const ui = raw('app/BotAddon.jsx');
assert.match(ui, /newRequestId\(\)/);
assert.match(ui, /<bdi dir="ltr">/);
assert.match(raw('app/api/whatsapp-webhook/route.js'), /botAddonExpired\(paid\.row, israelDate\(\)\)/);
const hook = raw('app/api/whatsapp-webhook/route.js');
assert.ok(hook.indexOf('isOptOutReply(text)) {\n      // The same cap') < hook.indexOf('botAddonExpired('), '"הסר" works before the paid check');
assert.match(raw('app/api/billing/charge-due/route.ts'), /renewBotAddons\(/);
assert.match(raw('app/api/settings/whatsapp/route.ts'), /botAccessFor\(/);
const sql = raw('supabase/migrations/add_bot_addon_2026-12-13.sql');
assert.match(sql, /create table if not exists public\.billing_recurring_addons/);
assert.match(sql, /enable row level security/);

// ── releasing an unpaid connection a week after the bot stopped (owner 2026-12-13: "כן") ──
assert.equal(RELEASE_AFTER_DAYS, 7);
assert.equal(addDays('2026-12-28', 7), '2027-01-04');
assert.equal(addDays('2026-12-13', -7), '2026-12-06');
assert.equal(releaseDateOf(row('lapsed', '2026-12-06')), '2026-12-13');
assert.equal(releaseDue(row('lapsed', '2026-12-06'), today), true);
assert.equal(releaseDue(row('lapsed', '2026-12-07'), today), false, 'six days: not yet');
assert.equal(releaseDue(row('canceled', '2026-12-01'), today), true);
assert.equal(releaseDue(row('canceled', '2027-01-01'), today), false, 'a canceled month still paid');
assert.equal(releaseDue(row('active', '2026-12-01'), today), false, 'an active row waits for its renewal');
assert.equal(releaseDue(null, today), false);
{
  const PE = { GREENAPI_PARTNER_TOKEN: 'gac.p' };
  const urls: string[] = [];
  const gf = (owned: unknown, del = true) => (async (url: string) => {
    urls.push(String(url));
    if (String(url).includes('/getInstances/')) return new Response(JSON.stringify(owned), { status: 200 });
    if (String(url).includes('/deleteInstanceAccount/')) return new Response(JSON.stringify({ deleteInstanceAccount: del }), { status: 200 });
    return new Response('{}', { status: 200 }); // logout
  }) as unknown as typeof fetch;
  assert.deepEqual([...(await partnerInstanceIds(PE, gf([{ idInstance: 1101000001 }, { idInstance: 1101000002, deleted: true }])))!], ['1101000001']);
  assert.equal(await partnerInstanceIds({}, gf([])), null);
  assert.equal(await partnerInstanceIds(PE, gf({ code: 401 })), null, 'an error is not an empty list');

  const A = 'aaaaaaaa-0000-0000-0000-000000000001', B = 'bbbbbbbb-0000-0000-0000-000000000002', C = 'cccccccc-0000-0000-0000-000000000003';
  const forgotten: string[] = [];
  const deps = {
    listStopped: async () => [{ ...row('lapsed', '2026-12-01'), tenant_id: A }, { ...row('canceled', '2026-12-05'), tenant_id: B }, { ...row('lapsed', '2026-12-10'), tenant_id: C }],
    readCredentials: async (t: string) => ({ [A]: { idInstance: '1101000001', apiToken: 'a'.repeat(30) }, [B]: { idInstance: '7103999999', apiToken: 'b'.repeat(30) }, [C]: { idInstance: '1101000003', apiToken: 'c'.repeat(30) } } as any)[t],
    forget: async (t: string) => { forgotten.push(t); return true; },
  };
  urls.length = 0;
  const r = await releaseUnpaidBotInstances(deps, PE, { now: NOW, fetch: gf([{ idInstance: 1101000001 }, { idInstance: 1101000003 }]) });
  assert.deepEqual(r, { checked: 2, released: 1, notOurs: 1, failed: 0 });
  assert.deepEqual(forgotten, [A], 'only the partner instance unpaid for a week');
  assert.ok(!urls.some((u) => u.includes('waInstance7103999999')), 'her own account\'s instance is never logged out');
  assert.ok(!urls.some((u) => u.includes('1101000003')), 'C stopped only 3 days ago');
  // partner mode off, or the owned list unreadable: nothing is deleted
  assert.equal((await releaseUnpaidBotInstances(deps, {}, { now: NOW, fetch: gf([]) })).skipped, 'partner-off');
  forgotten.length = 0;
  assert.equal((await releaseUnpaidBotInstances(deps, PE, { now: NOW, fetch: gf({ code: 500 }) })).skipped, 'owned-list-unreadable');
  assert.deepEqual(forgotten, []);
  // GreenAPI refuses the delete: settings are kept, it is counted as failed (and alerted by the cron)
  const r2 = await releaseUnpaidBotInstances(deps, PE, { now: NOW, fetch: gf([{ idInstance: 1101000001 }], false) });
  assert.deepEqual(r2, { checked: 2, released: 0, notOurs: 1, failed: 1 });
  assert.deepEqual(forgotten, []);
}
const due = raw('app/api/billing/charge-due/route.ts');
assert.ok(due.indexOf('renewBotAddons(') < due.indexOf('releaseUnpaidBotInstances('), 'renew first, then release');
assert.match(raw('app/api/settings/whatsapp/route.ts'), /ours\.has\(String\(cred\.idInstance\)\) && await partnerDeleteInstance/);
assert.match(raw('app/BotAddon.jsx'), /st\.releaseOn &&/);

// ── telling HER (never a client) about her bot add-on, in her language ──
{
  const keys: BotNoticeKey[] = ['renew_tomorrow', 'lapsed', 'release_soon', 'released'];
  const r0 = row('lapsed', '2026-12-08');
  for (const lang of ['he', 'ar', 'en'] as const) {
    for (const k of keys) {
      const n = botNotice(k, r0, lang);
      assert.ok(n.title && n.body, `${lang}.${k}`);
      assert.ok(!/[!…]|\.\.\.|\p{Extended_Pictographic}/u.test(n.title + n.body), `${lang}.${k}: style`);
      if (lang !== 'he') assert.ok(!/[֐-׿]/.test(n.title + n.body), `${lang}.${k}: no Hebrew`);
      if (lang === 'ar') assert.ok(/[؀-ۿ]/.test(n.title), `${lang}.${k}: Arabic`);
    }
  }
  assert.match(botNotice('renew_tomorrow', r0, 'ar').body, /149 ₪/);
  assert.match(botNotice('release_soon', r0, 'he').body, /15\.12\.2026/, 'the release date is the end + 7 days');
  assert.equal(botNotice('lapsed', r0, 'xx' as never).title, botNotice('lapsed', r0, 'he').title, 'unknown language: Hebrew');
  assert.equal(renewsTomorrow(row('active', '2026-12-14'), today), true);
  assert.equal(renewsTomorrow(row('canceled', '2026-12-14'), today), false, 'a canceled month does not renew');
  assert.equal(releaseSoon(row('lapsed', '2026-12-08'), today), true, 'released on the 15th, warned on the 13th');
  assert.equal(releaseSoon(row('lapsed', '2026-12-09'), today), false);

  // the sender: her language from settings, and never twice in a day
  const sent: any[] = [];
  let seen: any[] = [];
  const q = (data: any) => { const o: any = { select: () => o, eq: () => o, gte: () => o, limit: async () => ({ data, error: null }), maybeSingle: async () => ({ data, error: null }) }; return o; };
  const db = { from: (t: string) => (t === 'settings' ? q({ branding: { language: 'ar' }, automations: {} }) : q(seen)) };
  const tell = botNoticeSender(db, async (p) => { sent.push(p); }, NOW);
  assert.equal(await tell('lapsed', r0), true);
  assert.equal(sent[0].kind, 'bot_billing');
  assert.equal(sent[0].title, botNotice('lapsed', r0, 'ar').title);
  assert.equal(sent[0].tenantId, T);
  seen = [{ id: 'n1' }];
  assert.equal(await tell('lapsed', r0), false, 'already told today');
  assert.equal(sent.length, 1);
}
const cd = raw('app/api/billing/charge-due/route.ts');
assert.match(cd, /onLapse: \(row\) => \{ void tell\('lapsed', row\); \}/);
assert.match(cd, /onReleased: \(row\) => \{ void tell\('released', row\); \}/);
assert.match(cd, /sendScheduledBotNotices\(db, process\.env, tell\)/);

// ── the card in the upgrades store ──
{
  const d: any = { success: true, billing: true, configured: true, card: null, subStatus: null, nextChargeAt: null, packs: [], annual: null, referrals: false, bot: { offer: true, view: 'offer', price: 149 } };
  assert.equal(upgradesFlagsOn({ NEXT_PUBLIC_BOT_ADDON: '1' }), true);
  assert.deepEqual(storeCards(d, { NEXT_PUBLIC_BOT_ADDON: '1' }), [{ kind: 'bot', view: 'offer', price: 149 }]);
  assert.deepEqual(storeCards(d, {}), [], 'flag off: no card');
  assert.deepEqual(storeCards({ ...d, bot: null }, { NEXT_PUBLIC_BOT_ADDON: '1' }), [], 'not offered to her: no card');
  const up = raw('app/api/billing/upgrades/route.ts');
  assert.ok(up.indexOf('callerIsOwner(admin(), tenantId, user.id)') < up.indexOf('out.bot = {'), 'owner only');
  assert.match(raw('app/UpgradesStore.jsx'), /data-testid="upgrade-card-bot"/);
  assert.match(app, /onOpenBot=\{\(\)=>\{setSelectedClient\(null\);openAddonsRef\.current\?\.\("bot-addon"\);\}\}/);
  assert.match(app, /setSettingsGroup\(target === "bot-addon" && viewAllowsSettingsGroup\(settings, "messages"\) \? "messages" : "account"\)/);
  assert.match(raw('app/BotAddon.jsx'), /id="bot-addon"/);
}

// ── the home card: what the bot did this month, real counts only ──
assert.deepEqual(botMonthStats([
  { recipient_phone: '050-111-2222', status: 'sent' }, { recipient_phone: '0501112222', status: 'pending_manual' },
  { recipient_phone: '0523334444', status: 'sent' }, { recipient_phone: '0529999999', status: 'dismissed' }, { recipient_phone: null, status: 'failed' },
]), { replies: 3, clients: 2, waiting: 1 });
assert.deepEqual(botMonthStats([]), { replies: 0, clients: 0, waiting: 0 });
assert.equal(monthStartIso(new Date('2026-12-13T10:00:00Z')), '2026-11-30T21:00:00.000Z');
{
  const st = raw('app/api/bot/stats/route.ts');
  assert.match(st, /callerTenantId\(session\)/);
  assert.match(st, /if \(!on\) return NextResponse\.json\(HIDE\)/, 'bot not on: no card');
  assert.match(st, /s\.replies > 0 \|\| bookings > 0 \? \{ success: true, show: true/, 'nothing yet: no card');
  assert.match(st, /\.eq\('source', 'bot'\)/, 'only bookings the bot link proves');
  assert.match(st, /appts\.error \|\| typeof appts\.count !== 'number' \? 0/, 'no source column: no bookings tile');
  assert.match(app, /\(settings\.bot_active===true\|\|settings\.bot_active==="true"\)&&<BotResultsCard /);
  assert.match(raw('app/BotResultsCard.jsx'), /s\.bookings > 0 && <div/, 'bookings tile only when there is one');
}

// Bookings made through the bot's links are labelled as the bot's.
assert.ok((SOURCE_CHANNELS as readonly string[]).includes('bot'));
assert.equal(sourceLabel('bot'), 'בוט הווטסאפ');
assert.equal(new URL(slotLink('https://kalmea.app', 't1', 'פילינג', { date: '2026-12-15', start: 870 })).searchParams.get('src'), 'bot');
assert.equal(readSourceParams(new URL(slotLink('https://kalmea.app', 't1', 'פילינג', { date: '2026-12-15', start: 870 })).search).src, 'bot');
assert.equal(botBookings([{ confirmation_status: 'confirmed' }, { confirmation_status: 'cancelled' }, { confirmation_status: null }]), 2);
assert.equal(botBookings([]), 0);

console.log('ok - bot add-on');
