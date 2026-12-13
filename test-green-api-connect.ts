// Connecting a business's own WhatsApp number (GreenAPI) for the bot: lib/greenApi/connect.ts, app/api/settings/whatsapp,
// app/WhatsAppConnect.jsx (owner 2026-12-13: "תכין את המסך לחיבור Green API").
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  botConnectEnabled, cleanInstanceId, cleanApiToken, cleanApiUrl, instanceState, pointWebhook, webhookSettings, DEFAULT_GREEN_API_URL,
} from './lib/greenApi/connect.ts';
import { deployFlagsFor } from './lib/deployFlags.ts';

const raw = (p: string) => readFileSync(p, 'utf8');
const T = 'aaaaaaaa-1111-2222-3333-bbbbbbbbbbbb';
const on = { BOT_CONNECT_ENABLED: '1', BOT_CONNECT_TENANTS: `x, ${T.toUpperCase()}`, GREENAPI_WEBHOOK_SECRET: 's3cret' };

// The flag: all three, or hidden
assert.equal(botConnectEnabled(on, T), true);
assert.equal(botConnectEnabled({ ...on, BOT_CONNECT_ENABLED: '' }, T), false);
assert.equal(botConnectEnabled({ ...on, GREENAPI_WEBHOOK_SECRET: '' }, T), false, 'no secret, no screen: the bot would be mute');
assert.equal(botConnectEnabled(on, 'another'), false);
assert.equal(botConnectEnabled(on, null), false);
assert.equal(deployFlagsFor(T, on).botConnect, true);
assert.equal(deployFlagsFor(T, {}).botConnect, false);

// Inputs
assert.equal(cleanInstanceId(' 7103 123 456 '), '7103123456');
assert.equal(cleanInstanceId('abc'), null);
assert.equal(cleanApiToken('a'.repeat(50)), 'a'.repeat(50));
assert.equal(cleanApiToken('short'), null);
assert.equal(cleanApiToken('a'.repeat(30) + '/../x'), null);

// The api URL is held to GreenAPI's hosts: the server never calls an address she types
assert.equal(cleanApiUrl(''), DEFAULT_GREEN_API_URL);
assert.equal(cleanApiUrl('https://7103.api.greenapi.com/'), 'https://7103.api.greenapi.com');
assert.equal(cleanApiUrl('https://api.green-api.com'), 'https://api.green-api.com');
for (const bad of ['http://api.green-api.com', 'https://evil.com', 'https://api.green-api.com.evil.com', 'https://169.254.169.254',
  'https://user:pw@api.green-api.com', 'https://api.green-api.com:8443', 'https://x.y.api.greenapi.com', 'javascript:alert(1)'])
  assert.equal(cleanApiUrl(bad), null, bad);

// GreenAPI calls, with a fake fetch
const calls: { url: string; init?: RequestInit }[] = [];
const fake = (status: number, body: unknown) => (async (url: string, init?: RequestInit) => {
  calls.push({ url, init });
  return new Response(JSON.stringify(body), { status });
}) as unknown as typeof fetch;
assert.deepEqual(await instanceState('https://api.green-api.com', '123456', 't'.repeat(30), fake(200, { stateInstance: 'authorized' })), { ok: true, state: 'authorized', authorized: true });
assert.equal(calls.at(-1)!.url, `https://api.green-api.com/waInstance123456/getStateInstance/${'t'.repeat(30)}`);
assert.deepEqual(await instanceState('https://api.green-api.com', '1', 't', fake(200, { stateInstance: 'notAuthorized' })), { ok: true, state: 'notAuthorized', authorized: false });
assert.deepEqual(await instanceState('https://api.green-api.com', '1', 't', fake(401, {})), { ok: false, reason: 'bad_credentials' });
assert.deepEqual(await instanceState('https://api.green-api.com', '1', 't', fake(500, {})), { ok: false, reason: 'unreachable' });
const boom = (async () => { throw new Error('net'); }) as unknown as typeof fetch;
assert.deepEqual(await instanceState('https://api.green-api.com', '1', 't', boom), { ok: false, reason: 'unreachable' });

const ws = webhookSettings('https://kalmea.app/', 'sec');
assert.deepEqual(ws, { webhookUrl: 'https://kalmea.app/api/whatsapp-webhook', webhookUrlToken: 'sec', incomingWebhook: 'yes', outgoingMessageWebhook: 'no', outgoingAPIMessageWebhook: 'no' });
assert.equal(await pointWebhook('https://api.green-api.com', '1', 't', ws, fake(200, { saveSettings: true })), true);
assert.equal(calls.at(-1)!.url, 'https://api.green-api.com/waInstance1/setSettings/t');
assert.equal(JSON.parse(String(calls.at(-1)!.init!.body)).webhookUrlToken, 'sec');
assert.equal(await pointWebhook('https://api.green-api.com', '1', 't', ws, fake(200, { saveSettings: false })), false);
assert.equal(await pointWebhook('https://api.green-api.com', '1', 't', ws, boom), false);

// The route: order of checks, and the token never goes back out
const route = raw('app/api/settings/whatsapp/route.ts');
assert.ok(route.indexOf('botConnectEnabled(process.env, t.tenantId)') < route.indexOf('instanceState(apiUrl'), 'flag before any GreenAPI call');
assert.ok(route.indexOf(".neq('tenant_id', t.tenantId)") < route.indexOf('instanceState(apiUrl'), 'one number, one business, checked first');
assert.ok(route.indexOf('instanceState(apiUrl') < route.indexOf('pointWebhook(apiUrl') && route.indexOf('pointWebhook(apiUrl') < route.indexOf('writeToken('), 'verify, point, then save');
assert.match(route, /GREENAPI_ID_INSTANCE/, 'the central number cannot be claimed');
assert.ok(!/apiToken[^,\n]*\}\);\s*$/m.test(route) && !/json\(\{[^}]*apiToken/.test(route) && !/json\(\{[^}]*token\b/.test(route), 'no token in a response');
assert.match(route, /requireActiveTenant/);
assert.match(route, /hit\(`wa-connect:/);

// The screen: behind the flag, token write-only
const app = raw('app/beautyos.jsx');
assert.match(app, /\{deployFlags\.botConnect&&<WhatsAppConnect /);
const scr = raw('app/WhatsAppConnect.jsx');
assert.match(scr, /type="password"/);
assert.match(scr, /setApiToken\(''\)/, 'cleared after connecting');
assert.match(raw('app/useDeployFlags.js'), /store\.botConnect = ok && j\.botConnect === true/);
assert.match(raw('app/api/feature-visibility/route.ts'), /botConnect: false/);

console.log('ok - GreenAPI connect');
