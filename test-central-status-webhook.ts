// test-central-status-webhook.ts  (audit HI-13)
//
// lib/greenApi/centralWebhook.ts with a fake GreenAPI and a fake ops_events: the central instance is made to send delivery
// statuses (outgoingWebhook 'yes') only when its webhook URL is ours, with a setSettings body of exactly that one field, at
// most once a day, and every attempt is reported. The webhook URL and the token are never written and never logged. Plus the
// webhook route side: an outgoingMessageStatus delivery from the central instance passes the same token check as an incoming one.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ensureCentralStatusWebhook, isOurWebhookUrl, SOURCE, RETRY_MS } from './lib/greenApi/centralWebhook.ts';
import { isAuthorizedWebhook, WEBHOOK_SECRET_ENV } from './lib/webhookAuth.js';

let n = 0;
const ok = async (name: string, fn: () => void | Promise<void>) => { await fn(); n++; console.log('ok -', name); };

const ID = '7107629829';
const TOKEN = 'central-api-token-do-not-leak';
const SECRET = 'k9Xb-3fQ_sT7pLmZ2vR8wHnC1dY4gU6aE0iO5jN';
const APP = 'https://kalmea.co.il';
const env = { GREENAPI_ID_INSTANCE: ID, GREENAPI_API_TOKEN: TOKEN, GREENAPI_API_URL: 'https://7107.api.greenapi.com' };
const NOW = new Date('2026-12-28T10:47:00Z');

function world(o: { settings?: Record<string, unknown>; getStatus?: number; saveOk?: boolean; events?: { source: string; created_at: string }[]; eventsError?: boolean } = {}) {
  const calls: { url: string; method: string; body: unknown }[] = [];
  const alerts: any[] = [];
  const events = o.events ? [...o.events] : [];
  const settings = { webhookUrl: `${APP}/api/whatsapp-webhook`, webhookUrlToken: 'SECRET-IN-SETTINGS', outgoingWebhook: 'no', incomingWebhook: 'yes', ...(o.settings || {}) };
  const fetch = async (url: string, init?: RequestInit) => {
    const method = init?.method || 'GET';
    calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (url.endsWith(`/waInstance${ID}/getSettings/${TOKEN}`)) {
      if (o.getStatus && o.getStatus !== 200) return new Response('nope', { status: o.getStatus });
      return Response.json(settings);
    }
    if (url.endsWith(`/waInstance${ID}/setSettings/${TOKEN}`) && method === 'POST') return Response.json({ saveSettings: o.saveOk !== false });
    throw new Error('unexpected fetch ' + url);
  };
  const db = {
    from: (t: string) => {
      assert.equal(t, 'ops_events');
      const f: Record<string, string> = {};
      const api: any = {
        select: () => api, limit: () => api,
        eq: (c: string, v: string) => { f[`eq:${c}`] = v; return api; },
        gte: (c: string, v: string) => { f[`gte:${c}`] = v; return api; },
        then: (res: any, rej: any) => Promise.resolve(o.eventsError
          ? { data: null, error: { message: 'boom' } }
          : { data: events.filter((e) => e.source === f['eq:source'] && e.created_at >= f['gte:created_at']).map((_, i) => ({ id: i })), error: null }).then(res, rej),
      };
      return api;
    },
  };
  const alert = async (a: any) => { alerts.push(a); events.push({ source: a.source, created_at: NOW.toISOString() }); return { recorded: true }; };
  return { calls, alerts, events, run: (now = NOW) => ensureCentralStatusWebhook({ db, env, appUrl: APP, now, fetch, alert }) };
}
const sets = (calls: { method: string; url: string; body: unknown }[]) => calls.filter((c) => c.url.includes('/setSettings/'));

await ok('our webhook, status callbacks off: setSettings with ONLY { outgoingWebhook: "yes" }, reported as info', async () => {
  const w = world();
  assert.deepEqual(await w.run(), { action: 'enabled' });
  assert.equal(sets(w.calls).length, 1);
  assert.deepEqual(sets(w.calls)[0].body, { outgoingWebhook: 'yes' }, 'never the URL, the token or anything else');
  assert.equal(w.alerts.length, 1);
  assert.equal(w.alerts[0].source, SOURCE);
  assert.equal(w.alerts[0].severity, 'info');
  assert.equal(w.alerts[0].details.action, 'set_outgoing_webhook');
  const said = JSON.stringify(w.alerts);
  assert.ok(!said.includes(TOKEN) && !said.includes('SECRET-IN-SETTINGS') && !said.includes('/api/whatsapp-webhook'), 'no token, no webhook URL in the report');
});

await ok('at most once a day: a second run within 24 hours does nothing; the next day it tries again', async () => {
  const w = world();
  await w.run();
  assert.deepEqual(await w.run(new Date(NOW.getTime() + 60 * 60 * 1000)), { action: 'skipped', reason: 'tried_today' });
  assert.equal(sets(w.calls).length, 1);
  assert.deepEqual(await w.run(new Date(NOW.getTime() + RETRY_MS + 60_000)), { action: 'enabled' });
  assert.equal(sets(w.calls).length, 2);
});

await ok('already on: nothing written, nothing reported', async () => {
  const w = world({ settings: { outgoingWebhook: 'yes' } });
  assert.deepEqual(await w.run(), { action: 'ok' });
  assert.equal(sets(w.calls).length, 0);
  assert.equal(w.alerts.length, 0);
});

await ok('the webhook URL is not ours: nothing written, reported once as a warning', async () => {
  const w = world({ settings: { webhookUrl: 'https://someone-else.example/hook?token=abc' } });
  assert.deepEqual(await w.run(), { action: 'not_ours', reported: true });
  assert.equal(sets(w.calls).length, 0);
  assert.equal(w.alerts[0].severity, 'warning');
  assert.equal(w.alerts[0].details.webhookHost, 'someone-else.example');
  assert.ok(!JSON.stringify(w.alerts).includes('token=abc'), 'the URL (and a token in it) is not copied into the report');
  assert.deepEqual(await w.run(new Date(NOW.getTime() + 3600_000)), { action: 'skipped', reason: 'tried_today' });
  assert.equal(w.alerts.length, 1);
  const empty = world({ settings: { webhookUrl: '' } });
  assert.equal((await empty.run()).action, 'not_ours');
});

await ok('setSettings refused: reported as an error, and still only once a day', async () => {
  const w = world({ saveOk: false });
  assert.deepEqual(await w.run(), { action: 'enable_failed', reason: 'saveSettings was not true' });
  assert.equal(w.alerts[0].severity, 'error');
  assert.equal(w.alerts[0].details.ok, false);
  assert.equal((await w.run(new Date(NOW.getTime() + 3600_000))).action, 'skipped');
  assert.equal(sets(w.calls).length, 1);
});

await ok('unreadable log, unreachable GreenAPI, missing credentials: nothing written', async () => {
  const a = world({ eventsError: true });
  assert.deepEqual(await a.run(), { action: 'skipped', reason: 'log_unreadable' });
  assert.equal(sets(a.calls).length, 0);
  const b = world({ getStatus: 500 });
  assert.deepEqual(await b.run(), { action: 'unknown', reason: 'getSettings HTTP 500' });
  assert.equal(sets(b.calls).length, 0);
  const calls: string[] = [];
  const r = await ensureCentralStatusWebhook({ db: {}, env: { GREENAPI_ID_INSTANCE: ID }, appUrl: APP, now: NOW, fetch: async (u: string) => { calls.push(u); return new Response(''); }, alert: async () => undefined });
  assert.deepEqual(r, { action: 'skipped', reason: 'not_configured' });
  assert.equal(calls.length, 0);
});

await ok('an old attempt (over 24 hours) or another source does not block', async () => {
  const w = world({ events: [{ source: SOURCE, created_at: new Date(NOW.getTime() - RETRY_MS - 1000).toISOString() }, { source: 'watchdog', created_at: NOW.toISOString() }] });
  assert.equal((await w.run()).action, 'enabled');
});

await ok('isOurWebhookUrl: our host (or its www twin) and the webhook path; a token query is fine; anything else is not ours', () => {
  assert.ok(isOurWebhookUrl('https://kalmea.co.il/api/whatsapp-webhook', APP));
  assert.ok(isOurWebhookUrl('https://www.kalmea.co.il/api/whatsapp-webhook?token=x', APP));
  assert.ok(isOurWebhookUrl('https://kalmea.co.il/api/whatsapp-webhook/', APP));
  assert.ok(!isOurWebhookUrl('https://kalmea.co.il.evil.example/api/whatsapp-webhook', APP));
  assert.ok(!isOurWebhookUrl('http://kalmea.co.il/api/whatsapp-webhook', APP));
  assert.ok(!isOurWebhookUrl('https://kalmea.co.il/api/other', APP));
  assert.ok(!isOurWebhookUrl('', APP));
  assert.ok(!isOurWebhookUrl(null, APP));
});

await ok('the watchdog route runs it after its checks, never lets it fail the run, and alerts through raiseOpsAlert', () => {
  const src = fs.readFileSync('app/api/watchdog/route.ts', 'utf8');
  assert.match(src, /import \{ ensureCentralStatusWebhook \} from '@\/lib\/greenApi\/centralWebhook'/);
  const at = src.indexOf('ensureCentralStatusWebhook({');
  assert.ok(at > src.indexOf('runWatchdog({'), 'after the checks');
  assert.ok(src.lastIndexOf('try {', at) > src.indexOf('runWatchdog({'), 'inside its own try');
  assert.match(src, /alert: \(a\) => raiseOpsAlert\(\{ db, \.\.\.a,/);
  const lib = fs.readFileSync('lib/greenApi/centralWebhook.ts', 'utf8').replace(/\/\/[^\n]*/g, '');
  assert.ok(!/\bwebhookUrl(Token)?\s*:(?!\s*unknown\b)/.test(lib), 'the lib never sets webhookUrl or webhookUrlToken (the one typed parameter aside)');
  assert.equal((lib.match(/\/setSettings\//g) || []).length, 1, 'one setSettings call');
  assert.match(lib, /body: JSON\.stringify\(\{ outgoingWebhook: 'yes' \}\)/);
});

// ── the receiving side: GreenAPI's status callback uses the same webhookUrlToken as an incoming message ──
await ok('webhook: an outgoingMessageStatus from the central instance passes with the same token as incoming; a wrong one does not', () => {
  const wenv = { [WEBHOOK_SECRET_ENV]: SECRET, GREENAPI_ID_INSTANCE: ID };
  const status = { typeWebhook: 'outgoingMessageStatus', instanceData: { idInstance: Number(ID) }, idMessage: 'BAE5', status: 'delivered', sendByApi: true };
  const incoming = { typeWebhook: 'incomingMessageReceived', instanceData: { idInstance: Number(ID) } };
  const req = (h: Record<string, string>, q = '') => new Request(`https://kalmea.co.il/api/whatsapp-webhook${q}`, { method: 'POST', headers: h });
  for (const r of [() => req({ authorization: `Bearer ${SECRET}` }), () => req({}, `?token=${SECRET}`)]) {
    assert.equal(isAuthorizedWebhook(r(), { env: wenv, body: status }), isAuthorizedWebhook(r(), { env: wenv, body: incoming }));
    assert.equal(isAuthorizedWebhook(r(), { env: wenv, body: status }), true);
  }
  assert.equal(isAuthorizedWebhook(req({ authorization: 'Bearer wrong' }), { env: wenv, body: status }), false);
  const route = fs.readFileSync('app/api/whatsapp-webhook/route.js', 'utf8');
  const gate = route.indexOf('isAuthorizedWebhook(request, { body })');
  const branch = route.indexOf('body.typeWebhook === "outgoingMessageStatus"');
  assert.ok(gate > 0 && branch > gate, 'the status branch sits behind the same gate, right after it');
  assert.ok(route.indexOf('recordDeliveryStatus(body)', branch) > branch);
});

console.log(`central status webhook: ${n} ok`);

await ok('2026-12-28: the project\'s own Vercel alias counts as ours, and an earlier "not ours" report does not block enabling', async () => {
  assert.ok(isOurWebhookUrl('https://beautyos-theta.vercel.app/api/whatsapp-webhook?token=x', APP));
  assert.ok(!isOurWebhookUrl('https://beautyos-theta.evil.app/api/whatsapp-webhook', APP));
  const { triedRecently } = await import('./lib/greenApi/centralWebhook.ts');
  const db = { from: () => ({ select: () => ({ eq: () => ({ gte: () => ({ limit: async () => ({ data: [{ id: 1, details: { action: 'not_ours' } }], error: null }) }) }) }) }) };
  assert.equal(await triedRecently(db, new Date(), true), false);
  assert.equal(await triedRecently(db, new Date(), false), true);
});
