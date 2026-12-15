// test-webhook-auth.js
//
// Proves lib/webhookAuth.js: the inbound WhatsApp webhook accepts only a
// request carrying the token of the instance its body names (HMAC of the
// secret and the instance id; the raw secret only for the central instance),
// and refuses everything when no secret is configured.
// Plain node, no network.

import { createHmac } from 'node:crypto';
import { isAuthorizedWebhook, instanceToken, webhookUnauthorized, _resetWarning, WEBHOOK_SECRET_ENV } from './lib/webhookAuth.js';
import { instanceWebhookToken as connectToken } from './lib/greenApi/connect.ts';

let passed = 0, failed = 0;
function eq(actual, expected, label) {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a === e) { passed++; }
  else { failed++; console.error(`FAIL ${label}\n  expected ${e}\n  got      ${a}`); }
}

const SECRET = 'k9Xb-3fQ_sT7pLmZ2vR8wHnC1dY4gU6aE0iO5jN';
const CENTRAL = '7107629829';
const TENANT_INSTANCE = '7105000001';
const OTHER_INSTANCE = '7105000002';
const env = { [WEBHOOK_SECRET_ENV]: SECRET, GREENAPI_ID_INSTANCE: CENTRAL };
const quiet = { error() {} };
const req = (url, headers = {}) => new Request(url, { method: 'POST', headers });
const body = (id) => ({ typeWebhook: 'incomingMessageReceived', instanceData: { idInstance: Number(id) } });
const status = (id) => ({ typeWebhook: 'outgoingMessageStatus', instanceData: { idInstance: Number(id) }, idMessage: 'X', status: 'read' });
const tokenOf = (id) => createHmac('sha256', SECRET).update(String(id)).digest('hex');
const U = 'http://x/api/whatsapp-webhook';

eq(instanceToken(SECRET, TENANT_INSTANCE), tokenOf(TENANT_INSTANCE), 'the token is HMAC-SHA256(secret, idInstance), hex');
eq(instanceToken(SECRET, TENANT_INSTANCE), connectToken(SECRET, TENANT_INSTANCE), 'the same token connect writes into her instance');

// ── A business instance: only ITS OWN token ────────────────────────────────
eq(isAuthorizedWebhook(req(U, { authorization: `Bearer ${tokenOf(TENANT_INSTANCE)}` }), { env, body: body(TENANT_INSTANCE) }), true, 'her own token, Bearer');
eq(isAuthorizedWebhook(req(U, { authorization: tokenOf(TENANT_INSTANCE) }), { env, body: body(TENANT_INSTANCE) }), true, 'her own token, bare');
eq(isAuthorizedWebhook(req(U, { authorization: `Bearer ${tokenOf(TENANT_INSTANCE)}` }), { env, body: body(OTHER_INSTANCE) }), false, 'her token naming ANOTHER business instance is refused');
eq(isAuthorizedWebhook(req(U, { authorization: `Bearer ${tokenOf(TENANT_INSTANCE)}` }), { env, body: body(CENTRAL) }), false, 'her token naming the central instance is refused');
eq(isAuthorizedWebhook(req(U, { authorization: `Bearer ${tokenOf(TENANT_INSTANCE)}` }), { env, body: status(OTHER_INSTANCE) }), false, 'a forged delivery status for another instance is refused');
eq(isAuthorizedWebhook(req(U, { authorization: `Bearer ${SECRET}` }), { env, body: body(TENANT_INSTANCE) }), false, 'the raw secret is NOT accepted for a business instance');
eq(isAuthorizedWebhook(req(`${U}?token=${tokenOf(TENANT_INSTANCE)}`), { env, body: body(TENANT_INSTANCE) }), false, 'no query token for a business instance');
eq(isAuthorizedWebhook(req(`${U}?token=${SECRET}`), { env, body: body(TENANT_INSTANCE) }), false, 'not even the raw secret in the query');
eq(isAuthorizedWebhook(req(U, { authorization: `Bearer ${tokenOf(TENANT_INSTANCE)}` }), { env }), false, 'no body, no instance: refused');
eq(isAuthorizedWebhook(req(U, { authorization: `Bearer ${tokenOf('')}` }), { env, body: { typeWebhook: 'x' } }), false, 'a body without instanceData: refused');

// ── The central instance: its own token, or the raw secret it was configured with ──
eq(isAuthorizedWebhook(req(U, { authorization: `Bearer ${SECRET}` }), { env, body: body(CENTRAL) }), true, 'central: raw secret, Bearer');
eq(isAuthorizedWebhook(req(U, { authorization: `bearer ${SECRET}` }), { env, body: body(CENTRAL) }), true, 'central: bearer, lower case');
eq(isAuthorizedWebhook(req(U, { authorization: SECRET }), { env, body: body(CENTRAL) }), true, 'central: bare header value');
eq(isAuthorizedWebhook(req(`${U}?token=${SECRET}`), { env, body: body(CENTRAL) }), true, 'central: token in the query string');
eq(isAuthorizedWebhook(req(`${U}?token=${SECRET}`, { authorization: 'Bearer wrong' }), { env, body: body(CENTRAL) }), true, 'central: a right query token beats a wrong header');
eq(isAuthorizedWebhook(req(U, { authorization: `Bearer ${SECRET}` }), { env, body: status(CENTRAL) }), true, 'central: delivery statuses keep working');
eq(isAuthorizedWebhook(req(U, { authorization: `Bearer ${tokenOf(CENTRAL)}` }), { env, body: body(CENTRAL) }), true, 'central: its own HMAC token too');
eq(isAuthorizedWebhook(req(U, { authorization: `Bearer ${SECRET}` }), { env: { [WEBHOOK_SECRET_ENV]: SECRET }, body: body(CENTRAL) }), false, 'no GREENAPI_ID_INSTANCE: the raw secret is good for nothing');

// ── Refused ────────────────────────────────────────────────────────────────
const C = body(CENTRAL);
eq(isAuthorizedWebhook(req(U), { env, body: C }), false, 'nothing presented');
eq(isAuthorizedWebhook(req(U, { authorization: 'Bearer ' + SECRET.slice(0, -1) + '0' }), { env, body: C }), false, 'one character off');
eq(isAuthorizedWebhook(req(U, { authorization: 'Bearer ' + SECRET.slice(0, -1) }), { env, body: C }), false, 'one character short');
eq(isAuthorizedWebhook(req(U, { authorization: 'Bearer ' + SECRET + 'x' }), { env, body: C }), false, 'one character long');
eq(isAuthorizedWebhook(req(`${U}?token=`), { env, body: C }), false, 'empty query token');
eq(isAuthorizedWebhook(req(U, { authorization: 'Bearer' }), { env, body: C }), false, 'Bearer with nothing after it');

// ── Fail closed when the secret is not configured ──────────────────────────
{
  const logged = [];
  const log = { error: (...a) => logged.push(a.join(' ')) };
  _resetWarning();
  eq(isAuthorizedWebhook(req('http://x/', { authorization: `Bearer ${SECRET}` }), { env: { GREENAPI_ID_INSTANCE: CENTRAL }, log, body: body(CENTRAL) }), false, 'unset secret refuses even a matching header');
  eq(isAuthorizedWebhook(req('http://x/', { authorization: 'Bearer anything' }), { env: {}, log }), false, 'unset secret refuses everything');
  eq(isAuthorizedWebhook(req('http://x/'), { env: { [WEBHOOK_SECRET_ENV]: '   ' }, log }), false, 'whitespace-only secret counts as unset');
  eq(logged.length, 1, 'the missing-secret warning prints once per process, not per request');
  eq(logged[0].includes(WEBHOOK_SECRET_ENV), true, 'and names the variable');
  eq(logged[0].includes(SECRET), false, 'and never prints a secret');
}

// ── The refusal response ───────────────────────────────────────────────────
{
  const res = webhookUnauthorized();
  eq(res.status, 401, '401');
}

// ── An empty configured secret never matches an empty presented one ────────
eq(isAuthorizedWebhook(req('http://x/?token='), { env: { [WEBHOOK_SECRET_ENV]: '', GREENAPI_ID_INSTANCE: CENTRAL }, log: quiet, body: body(CENTRAL) }), false, 'empty equals empty is still refused');

console.log(`test-webhook-auth: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
