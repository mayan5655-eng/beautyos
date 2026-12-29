// Connecting a business's own WhatsApp number (GreenAPI) for the bot: lib/greenApi/connect.ts, app/api/settings/whatsapp,
// app/WhatsAppConnect.jsx (owner 2026-12-13: "תכין את המסך לחיבור Green API").
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import {
  botConnectEnabled, cleanInstanceId, cleanApiToken, cleanApiUrl, instanceState, pointWebhook, webhookSettings, DEFAULT_GREEN_API_URL,
  instanceWebhookToken, creationSettings,
  pairingPhone, pairingCode, qrCode, partnerEnabled, partnerCreateInstance, partnerDeleteInstance,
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

// Each instance gets its own token, HMAC-SHA256(secret, idInstance) (audit 2026-12-15): never the platform-wide secret itself.
const ws = webhookSettings('https://kalmea.app/', 'sec', '1');
const TOK1 = createHmac('sha256', 'sec').update('1').digest('hex');
assert.equal(instanceWebhookToken('sec', '1'), TOK1);
assert.notEqual(instanceWebhookToken('sec', '2'), TOK1, 'another instance, another token');
assert.equal(instanceWebhookToken('', '1'), '', 'no secret, no token');
assert.equal(instanceWebhookToken('sec', 'x1'), '', 'only a numeric instance id');
assert.deepEqual(ws, { webhookUrl: 'https://kalmea.app/api/whatsapp-webhook', webhookUrlToken: TOK1, incomingWebhook: 'yes', outgoingMessageWebhook: 'yes', outgoingAPIMessageWebhook: 'no', outgoingWebhook: 'yes', incomingCallWebhook: 'yes' });
assert.ok(!Object.values(ws).includes('sec'), 'the raw secret is never written into an instance');
assert.equal(creationSettings().webhookUrl, '', 'a partner instance is created with no webhook until its id is known');
assert.equal(await pointWebhook('https://api.green-api.com', '1', 't', ws, fake(200, { saveSettings: true })), true);
assert.equal(calls.at(-1)!.url, 'https://api.green-api.com/waInstance1/setSettings/t');
assert.equal(JSON.parse(String(calls.at(-1)!.init!.body)).webhookUrlToken, TOK1);
assert.equal(await pointWebhook('https://api.green-api.com', '1', 't', ws, fake(200, { saveSettings: false })), false);
assert.equal(await pointWebhook('https://api.green-api.com', '1', 't', ws, boom), false);

// The route: order of checks, and the token never goes back out
const route = raw('app/api/settings/whatsapp/route.ts');
assert.ok(route.indexOf('mayConnect(t.tenantId)') < route.indexOf('instanceState(apiUrl'), 'flag before any GreenAPI call');
assert.ok(route.indexOf(".neq('tenant_id', t.tenantId)") < route.indexOf('instanceState(apiUrl'), 'one number, one business, checked first');
assert.ok(route.indexOf('instanceState(apiUrl') < route.indexOf('pointWebhook(apiUrl') && route.indexOf('pointWebhook(apiUrl') < route.indexOf('saveInstance(t.tenantId, id,'), 'verify, point, then save');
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

// Linking her phone: pairing code (the easy path on one phone) and QR
assert.equal(pairingPhone('050-123-4567'), '972501234567');
assert.equal(pairingPhone('+972 50 123 4567'), '972501234567');
assert.equal(pairingPhone('00972501234567'), '972501234567');
assert.equal(pairingPhone('12345'), null);
assert.equal(pairingPhone(''), null);
const U = 'https://api.green-api.com';
assert.deepEqual(await pairingCode(U, '1', 't', '972501234567', fake(200, { status: true, code: 'ABCD1234' })), { ok: true, code: 'ABCD1234' });
assert.equal(calls.at(-1)!.url, `${U}/waInstance1/getAuthorizationCode/t`);
assert.deepEqual(JSON.parse(String(calls.at(-1)!.init!.body)), { phoneNumber: 972501234567 });
// status false: already linked (state authorized) or a plain failure
assert.deepEqual(await pairingCode(U, '1', 't', '972501234567', (async (url: string) => new Response(JSON.stringify(
  String(url).includes('getStateInstance') ? { stateInstance: 'authorized' } : { status: false, code: '' }), { status: 200 })) as unknown as typeof fetch), { ok: false, reason: 'already' });
assert.deepEqual(await pairingCode(U, '1', 't', '972501234567', fake(200, { status: false })), { ok: false, reason: 'failed' });
assert.deepEqual(await pairingCode(U, '1', 't', '972501234567', boom), { ok: false, reason: 'failed' });
assert.deepEqual(await qrCode(U, '1', 't', fake(200, { type: 'qrCode', message: 'iVBORw0KGgo=' })), { ok: true, png: 'iVBORw0KGgo=' });
assert.equal(calls.at(-1)!.url, `${U}/waInstance1/qr/t`);
assert.deepEqual(await qrCode(U, '1', 't', fake(200, { type: 'alreadyLogged', message: '' })), { ok: false, reason: 'already' });
assert.deepEqual(await qrCode(U, '1', 't', fake(200, { type: 'qrCode', message: '<script>' })), { ok: false, reason: 'failed' }, 'only base64 reaches the img src');
assert.deepEqual(await qrCode(U, '1', 't', fake(200, { type: 'error', message: 'x' })), { ok: false, reason: 'failed' });

// Partner mode: off without the token; create returns the instance, errors (HTTP 200 {code}) are refused; delete logs out first
assert.equal(partnerEnabled({}), false);
assert.equal(partnerEnabled({ GREENAPI_PARTNER_TOKEN: 'gac.x' }), true);
const P = { GREENAPI_PARTNER_TOKEN: 'gac.ptok' };
assert.deepEqual(await partnerCreateInstance({}, 'n', {}, fake(200, {})), { ok: false });
const made = await partnerCreateInstance(P, 'kalmea-aaaaaaaa', ws, fake(200, { idInstance: 1101000001, apiTokenInstance: 'b'.repeat(50), apiUrl: 'https://1101.api.green-api.com' }));
assert.deepEqual(made, { ok: true, idInstance: '1101000001', apiToken: 'b'.repeat(50), apiUrl: 'https://1101.api.green-api.com' });
assert.equal(calls.at(-1)!.url, `${U}/partner/createInstance/gac.ptok`);
const sent = JSON.parse(String(calls.at(-1)!.init!.body));
assert.equal(sent.name, 'kalmea-aaaaaaaa'); assert.equal(sent.webhookUrlToken, TOK1); assert.equal(sent.incomingWebhook, 'yes');
assert.deepEqual(await partnerCreateInstance(P, 'n', {}, fake(200, { code: 401, description: 'Unauthorized' })), { ok: false });
assert.deepEqual(await partnerCreateInstance(P, 'n', {}, fake(200, { idInstance: 1101000001, apiTokenInstance: 'b'.repeat(50), apiUrl: 'https://evil.example.com' })),
  { ok: true, idInstance: '1101000001', apiToken: 'b'.repeat(50), apiUrl: DEFAULT_GREEN_API_URL }, 'a foreign apiUrl is never stored');
calls.length = 0;
assert.equal(await partnerDeleteInstance(P, U, '1101000001', 'tok', fake(200, { deleteInstanceAccount: true })), true);
assert.deepEqual(calls.map((c) => c.url), [`${U}/waInstance1101000001/logout/tok`, `${U}/partner/deleteInstanceAccount/gac.ptok`]);
assert.equal(await partnerDeleteInstance({}, U, '1', 'tok', fake(200, { deleteInstanceAccount: true })), false);
assert.equal(await partnerDeleteInstance(P, U, '1', 'tok', fake(200, { code: 404 })), false);

// The route: linking needs a connected instance; create only in partner mode, never a second billed instance, no orphan left behind
assert.match(route, /action === 'code' \|\| action === 'qr'/);
assert.match(route, /hit\(`wa-link:/);
assert.ok(route.indexOf("if (!partnerEnabled(process.env)) return fail(CONNECT_MSG.off, 403)") < route.indexOf('partnerCreateInstance('));
assert.ok(route.indexOf('existing: true') < route.indexOf('partnerCreateInstance('), 'an existing instance is reused, not doubled');
assert.match(route, /if \(!\(await saveInstance\(t\.tenantId, made\.idInstance[^\n]*\n\s*await partnerDeleteInstance/);
// Created with no webhook, then pointed with ITS OWN token; an instance that will not take it is deleted, not left billed and mute.
assert.match(route, /partnerCreateInstance\(process\.env, `kalmea-\$\{t\.tenantId\.slice\(0, 8\)\}`, creationSettings\(\)\)/);
assert.match(route, /webhookSettings\(APP_URL, secret\(\), made\.idInstance\)/);
assert.match(route, /if \(!madePointed\) \{\s*await partnerDeleteInstance/);
assert.match(route, /webhookSettings\(APP_URL, secret\(\), id\)/, 'connect writes the per-instance token');
// Switching to another instance retires the old one (audit 2026-12-15 #5): a partner one is deleted only when the partner list
// says it is Kalmea's; an unreadable list deletes nothing and logs it for cleanup; her own is only un-pointed.
assert.ok(route.indexOf('const previous = await readCredentials') < route.indexOf('saveInstance(t.tenantId, id,'), 'the old instance is read before it is overwritten');
assert.match(route, /if \(previous && String\(previous\.idInstance\) !== id\) await retirePrevious/);
const retire = route.slice(route.indexOf('async function retirePrevious'), route.indexOf('export async function GET'));
assert.match(retire, /if \(partner && !ours\) \{[^}]*CLEANUP NEEDED/);
assert.match(retire, /if \(ours && ours\.has\(String\(previous\.idInstance\)\)\)/);
assert.ok(!/json\(\{[^}]*apiToken/.test(route) && !/json\(\{[^}]*made\.apiToken/.test(route) && !/\.\.\.made/.test(route), 'the partner instance token never goes out');
assert.match(scr, /data:image\/png;base64,/);
assert.match(scr, /setInterval\(loadQr, 20000\)/);
assert.match(scr, /status\.partner && !manual/);

console.log('ok - GreenAPI connect');
