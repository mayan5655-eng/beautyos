// node docs/protocol-book/web-api/test.mjs
// Unit tests for codes and tokens, plus the four handlers run in-process with Grow and Gumroad mocked (no real calls).
import assert from 'node:assert/strict';
import * as core from './api/_lib/core.mjs';

let pass = 0;
const results = [];
async function t(name, fn) { try { await fn(); pass++; results.push('ok   ' + name); } catch (e) { results.push('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 3).join('\n     ')); } }

const SECRET = 'test-secret-0123456789-abcdefghijklmnop';
const OTHER = 'another-secret-0123456789-abcdefghijklm';

// ---------- codes ----------
await t('code format: 12 chars, grouped 4-4-4, digits and uppercase only, no 0 O 1 I', () => {
  for (const id of ['425855', '145111110', '33123456', '1', '1073741823']) {
    const c = core.codeFor(id, SECRET);
    assert.match(c, /^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/, c);
  }
});
await t('longer ids still work (13+ chars)', () => {
  const c = core.codeFor('99999999999', SECRET);
  assert.equal(core.verifyCode(c, SECRET), '99999999999');
});
await t('round trip and determinism', () => {
  const c = core.codeFor('145111110', SECRET);
  assert.equal(c, core.codeFor('145111110', SECRET));
  assert.equal(core.verifyCode(c, SECRET), '145111110');
});
await t('lenient typing: lower case, spaces, no dashes, RTL marks', () => {
  const c = core.codeFor('145111110', SECRET);
  assert.equal(core.verifyCode(' ' + c.toLowerCase().replace(/-/g, ' ') + '‏', SECRET), '145111110');
  assert.equal(core.verifyCode(c.replace(/-/g, ''), SECRET), '145111110');
});
await t('Hebrew keyboard layout is mapped to the Latin key', () => {
  const back = { A: 'ש', B: 'נ', C: 'ב', D: 'ג', E: 'ק', F: 'כ', G: 'ע', H: 'י', J: 'ח', K: 'ל', L: 'ך', M: 'צ', N: 'מ', P: 'פ', Q: '/', R: 'ר', S: 'ד', T: 'א', U: 'ו', V: 'ה', W: "'", X: 'ס', Y: 'ט', Z: 'ז' };
  for (const id of ['425855', '145111110', '777777']) {
    const c = core.codeFor(id, SECRET);
    const typed = [...c].map(ch => back[ch] ?? ch).join('');
    assert.equal(core.verifyCode(typed, SECRET), id, typed);
  }
});
await t('wrong secret, changed character, swapped id and non-canonical spelling all fail', () => {
  const c = core.codeFor('145111110', SECRET), n = c.replace(/-/g, '');
  assert.equal(core.verifyCode(c, OTHER), null);
  for (let i = 0; i < n.length; i++) {
    const alt = core.ALPHA[(core.ALPHA.indexOf(n[i]) + 1) % 32];
    assert.equal(core.verifyCode(n.slice(0, i) + alt + n.slice(i + 1), SECRET), null, 'pos ' + i);
  }
  const other = core.codeFor('145111111', SECRET).replace(/-/g, '');
  assert.equal(core.verifyCode(other.slice(0, 6) + n.slice(6), SECRET), null);
  assert.equal(core.verifyCode('2' + n, SECRET), null); // leading zero digit
  assert.equal(core.verifyCode('', SECRET), null);
  assert.equal(core.verifyCode('kalmea', SECRET), null);
});
await t('codes are spread out (no two of 5000 consecutive ids share a code, tags differ)', () => {
  const seen = new Set(), tags = new Set();
  for (let i = 100000000; i < 100005000; i++) { const c = core.codeFor(String(i), SECRET); seen.add(c); tags.add(c.slice(-7)); }
  assert.equal(seen.size, 5000); assert.ok(tags.size > 4990);
});
await t('random guesses do not verify (200k tries)', () => {
  let hits = 0;
  for (let i = 0; i < 200000; i++) { let s = ''; for (let j = 0; j < 12; j++) s += core.ALPHA[Math.floor(Math.random() * 32)]; if (core.verifyCode(s, SECRET)) hits++; }
  assert.equal(hits, 0);
});
await t('short or missing secret is refused', () => {
  assert.throws(() => core.codeFor('1', 'short'));
  assert.throws(() => core.codeFor('1', undefined));
});
await t('bad transaction ids are refused', () => {
  for (const x of ['0', '-1', 'abc', '01', '']) assert.throws(() => core.codeFor(x, SECRET), x);
});
await t('kindOf tells a Gumroad key from a personal code', () => {
  assert.equal(core.kindOf(core.normalize('85DB562A-C11D4B06-A2335A6B-8C079166')), 'gumroad');
  assert.equal(core.kindOf(core.normalize('85db562a c11d4b06 a2335a6b 8c079166')), 'gumroad');
  assert.equal(core.kindOf(core.normalize(core.codeFor('425855', SECRET))), 'grow');
  assert.equal(core.kindOf('KALMEA'), null);
});

// ---------- revocation ----------
await t('PB_REVOKED accepts transaction ids, codes and Gumroad keys', () => {
  const code = core.codeFor('425855', SECRET);
  const s = core.revokedSet(` 145111110 , ${code.toLowerCase()} ,85db562a-c11d4b06-a2335a6b-8c079166`);
  assert.ok(core.isRevoked(s, 'w', '145111110'));
  assert.ok(core.isRevoked(s, 'w', '425855'));
  assert.ok(core.isRevoked(s, 'g', '85DB562A-C11D4B06-A2335A6B-8C079166'));
  assert.ok(!core.isRevoked(s, 'w', '33123456'));
  assert.equal(core.revokedSet('').size, 0); assert.equal(core.revokedSet(undefined).size, 0);
});

// ---------- tokens ----------
await t('token round trip, tamper, wrong secret', () => {
  const tok = core.makeToken('w', '145111110', SECRET, 1_700_000_000_000);
  assert.deepEqual(core.readToken(tok, SECRET), { k: 'w', id: '145111110', iat: 1_700_000_000 });
  assert.equal(core.readToken(tok, OTHER), null);
  const [v, p, s] = tok.split('.');
  const forged = Buffer.from(JSON.stringify({ k: 'w', id: '1', iat: 1 })).toString('base64url');
  assert.equal(core.readToken(`${v}.${forged}.${s}`, SECRET), null);
  assert.equal(core.readToken(`${v}.${p}.${(s[0] === 'A' ? 'B' : 'A') + s.slice(1)}`, SECRET), null);
  assert.equal(core.readToken('garbage', SECRET), null); assert.equal(core.readToken(null, SECRET), null);
});
await t('payment cookie seal: round trip, tamper, wrong secret', () => {
  const c = core.seal({ p: '332002', t: 'abc' }, SECRET);
  assert.deepEqual(core.unseal(c, SECRET), { p: '332002', t: 'abc' });
  assert.equal(core.unseal(c, OTHER), null);
  assert.equal(core.unseal(c.slice(0, -2) + (c.endsWith('AA') ? 'BB' : 'AA'), SECRET), null);
  assert.ok(!c.includes('abc'));
});

// ---------- handlers with mocked Grow / Gumroad ----------
const ENV_KEYS = ['PB_PERSONAL_CODES', 'PB_CODE_SECRET', 'PB_REVOKED', 'PB_PRICE', 'GROW_API_BASE', 'GROW_USER_ID', 'GROW_PAGE_CODE', 'GROW_API_KEY', 'PB_GUMROAD_PRODUCT_ID', 'PB_SITE_URL', 'PB_CONTACT_URL'];
const setEnv = o => { for (const k of ENV_KEYS) delete process.env[k]; Object.assign(process.env, o); };
const GROW_ON = { PB_PERSONAL_CODES: '1', PB_CODE_SECRET: SECRET, PB_PRICE: '290', GROW_API_BASE: 'https://grow.mock', GROW_USER_ID: 'u1', GROW_PAGE_CODE: 'pc1', PB_SITE_URL: 'https://book.example' };
const calls = [];
let growState = { paid: true, sum: '290', txid: '145111110' }, gumState = { status: 200, body: null };
globalThis.fetch = async (url, opts = {}) => {
  const body = opts.body instanceof FormData ? Object.fromEntries(opts.body) : opts.body instanceof URLSearchParams ? Object.fromEntries(opts.body) : opts.body;
  calls.push({ url: String(url), body });
  const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });
  if (String(url).startsWith('https://grow.mock/api/light/server/1.0/')) {
    const m = String(url).split('/').pop();
    if (m === 'createPaymentProcess') return J({ status: 1, err: '', data: { url: 'https://pay.mock/p/xyz', processId: '332002', processToken: 'tok332002abcdef' } });
    if (m === 'getPaymentProcessInfo') {
      if (body.processToken !== 'tok332002abcdef') return J({ status: 0, err: { id: 716, message: 'x' }, data: '' });
      return J({ status: 1, err: '', data: { processId: '332002', processToken: 'tok332002abcdef', transactions: growState.paid === null ? [] : [{ statusCode: growState.paid ? '2' : '1', status: growState.paid ? 'שולם' : 'x', sum: growState.sum, transactionId: growState.txid, transactionToken: 'tt1' }] } });
    }
    if (m === 'approveTransaction') return J({ status: 1, err: '', data: {} });
  }
  if (String(url) === 'https://api.gumroad.com/v2/licenses/verify') return gumState.status === 'throw' ? Promise.reject(new Error('net')) : J(gumState.body, gumState.status);
  throw new Error('unexpected fetch ' + url);
};
const buy = await import('./api/buy.mjs'), thanks = await import('./api/thanks.mjs'), notify = await import('./api/notify.mjs'), check = await import('./api/check.mjs');
const req = (path, init = {}) => new Request('https://book.example' + path, init);
const post = (path, obj) => req(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(obj) });

await t('flag off: every endpoint is 404 and nothing is called', async () => {
  setEnv({}); calls.length = 0;
  assert.equal((await buy.GET(req('/api/buy'))).status, 404);
  assert.equal((await thanks.GET(req('/api/thanks'))).status, 404);
  assert.equal((await notify.POST(req('/api/notify', { method: 'POST', body: 'x' }))).status, 404);
  assert.equal((await check.POST(post('/api/check', { code: 'x' }))).status, 404);
  setEnv({ ...GROW_ON, PB_PERSONAL_CODES: '' });
  assert.equal((await buy.GET(req('/api/buy'))).status, 404);
  setEnv({ ...GROW_ON, PB_CODE_SECRET: 'short' });
  assert.equal((await check.POST(post('/api/check', { code: 'x' }))).status, 404);
  assert.equal(calls.length, 0);
});

const visible = h => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, ' ');
const COPY_RULES = /!|…|\.\.\.| - | – | — |[\u{1F300}-\u{1FAFF}]/u; // Hebrew copy: no "!", no ellipsis, no dashes as punctuation, no emoji
let cookieVal;
await t('buy: form, validation, then Grow process and encrypted cookie', async () => {
  setEnv(GROW_ON); calls.length = 0;
  const g = await buy.GET(req('/api/buy')); const html = await g.text();
  assert.equal(g.status, 200); assert.match(html, /dir="rtl"/); assert.match(html, /290₪/); assert.doesNotMatch(visible(html), COPY_RULES);
  assert.doesNotMatch(visible(await (await buy.GET(req('/api/buy?c=1'))).text()), COPY_RULES);
  const bad = await buy.POST(req('/api/buy', { method: 'POST', body: new URLSearchParams({ fullName: 'דנה', phone: '0501234567' }) }));
  assert.match(await bad.text(), /שם פרטי ושם משפחה/); assert.equal(calls.length, 0);
  const r = await buy.POST(req('/api/buy', { method: 'POST', body: new URLSearchParams({ fullName: 'דנה כהן', phone: '050-123-4567', email: '' }) }));
  assert.equal(r.status, 303); assert.equal(r.headers.get('location'), 'https://pay.mock/p/xyz');
  const sc = r.headers.get('set-cookie'); assert.match(sc, /^__Host-pb_proc=.+; Max-Age=\d+; Path=\/; Secure; HttpOnly; SameSite=Lax$/);
  assert.ok(!sc.includes('tok332002abcdef')); cookieVal = sc.split(';')[0].split('=')[1];
  const sent = calls[0].body;
  assert.equal(sent.successUrl, 'https://book.example/api/thanks?r=1'); assert.equal(sent.notifyUrl, 'https://book.example/api/notify');
  assert.equal(sent.sum, '290'); assert.equal(sent['pageField[phone]'], '0501234567'); assert.equal(sent.pageCode, 'pc1'); assert.equal(sent.userId, 'u1');
});

await t('Kalmea credentials: base with the path is not doubled, platform apiKey goes in the body', async () => {
  setEnv({ ...GROW_ON, GROW_API_BASE: 'https://grow.mock/api/light/server/1.0/', GROW_API_KEY: 'k-platform' }); calls.length = 0;
  const r = await buy.POST(req('/api/buy', { method: 'POST', body: new URLSearchParams({ fullName: 'דנה כהן', phone: '0501234567' }) }));
  assert.equal(r.status, 303); assert.equal(calls[0].url, 'https://grow.mock/api/light/server/1.0/createPaymentProcess'); assert.equal(calls[0].body.apiKey, 'k-platform');
  setEnv(GROW_ON); calls.length = 0;
  await buy.POST(req('/api/buy', { method: 'POST', body: new URLSearchParams({ fullName: 'דנה כהן', phone: '0501234567' }) }));
  assert.equal(calls[0].body.apiKey, undefined);
});

const withCookie = path => req(path, { headers: { cookie: 'x=1; __Host-pb_proc=' + cookieVal } });
await t('thanks: paid transaction shows the personal code, copy button and book link', async () => {
  setEnv(GROW_ON); growState = { paid: true, sum: '290', txid: '145111110' };
  const r = await thanks.GET(withCookie('/api/thanks?r=1&response=success')); const html = await r.text();
  const code = core.codeFor('145111110', SECRET);
  assert.equal(r.status, 200); assert.ok(html.includes(code)); assert.match(html, /id="cp"/); assert.ok(html.includes('https://book.example/index.html#code=' + code));
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.doesNotMatch(visible(html), COPY_RULES);
});
await t('thanks: no cookie, unpaid, low amount, wrong token or revoked never show a code', async () => {
  const code = core.codeFor('145111110', SECRET);
  setEnv(GROW_ON);
  let html = await (await thanks.GET(req('/api/thanks'))).text(); assert.ok(!html.includes(code)); assert.match(html, /מספר העסקה/); assert.doesNotMatch(visible(html), COPY_RULES);
  growState = { paid: false, sum: '290', txid: '145111110' };
  html = await (await thanks.GET(withCookie('/api/thanks'))).text(); assert.ok(!html.includes(code)); assert.match(html, /http-equiv="refresh"/);
  html = await (await thanks.GET(withCookie('/api/thanks?n=8'))).text(); assert.ok(!html.includes(code)); assert.match(html, /145111110/); assert.doesNotMatch(html, /http-equiv/);
  growState = { paid: true, sum: '1', txid: '145111110' };
  html = await (await thanks.GET(withCookie('/api/thanks?n=8'))).text(); assert.ok(!html.includes(code));
  growState = { paid: true, sum: '290', txid: '145111110' };
  const forged = core.seal({ p: '332002', t: 'wrongtoken' }, SECRET);
  html = await (await thanks.GET(req('/api/thanks?n=9', { headers: { cookie: '__Host-pb_proc=' + forged } }))).text(); assert.ok(!html.includes(code));
  const otherKey = core.seal({ p: '332002', t: 'tok332002abcdef' }, OTHER);
  html = await (await thanks.GET(req('/api/thanks', { headers: { cookie: '__Host-pb_proc=' + otherKey } }))).text(); assert.ok(!html.includes(code));
  setEnv({ ...GROW_ON, PB_REVOKED: '145111110' });
  html = await (await thanks.GET(withCookie('/api/thanks'))).text(); assert.ok(!html.includes(code));
});
await t('notify: form-encoded update is re-verified with Grow, then approved', async () => {
  setEnv(GROW_ON); growState = { paid: true, sum: '290', txid: '145111110' }; calls.length = 0;
  const fd = new FormData(); fd.append('status', '1'); fd.append('data[processId]', '332002'); fd.append('data[processToken]', 'tok332002abcdef'); fd.append('data[transactionId]', '999');
  const r = await notify.POST(req('/api/notify', { method: 'POST', body: fd }));
  assert.equal(r.status, 200); assert.equal(await r.text(), 'ok');
  const ap = calls.find(c => c.url.endsWith('approveTransaction')); assert.ok(ap); assert.equal(ap.body.transactionId, '145111110'); // from Grow, not from the update
  const fake = new FormData(); fake.append('data[processId]', '332002'); fake.append('data[processToken]', 'forgedtoken123');
  calls.length = 0; assert.equal(await (await notify.POST(req('/api/notify', { method: 'POST', body: fake }))).text(), 'ignored');
  assert.ok(!calls.some(c => c.url.endsWith('approveTransaction')));
});

let growToken;
await t('check: valid code -> token; wrong, revoked, malformed -> 403 {ok:false} only', async () => {
  setEnv(GROW_ON);
  const code = core.codeFor('145111110', SECRET);
  let r = await check.POST(post('/api/check', { code: code.toLowerCase() })); let b = await r.json();
  assert.equal(r.status, 200); assert.equal(b.ok, true); growToken = b.token; assert.deepEqual(Object.keys(b).sort(), ['ok', 'token']);
  for (const bad of [{ code: code.slice(0, -1) + (code.endsWith('Z') ? 'Y' : 'Z') }, { code: 'kalmea' }, {}, { code: 5 }]) {
    r = await check.POST(post('/api/check', bad)); assert.equal(r.status, 403); assert.deepEqual(await r.json(), { ok: false });
  }
  assert.equal((await check.POST(req('/api/check', { method: 'POST', body: '{nope' }))).status, 400);
  assert.equal((await check.POST(req('/api/check', { method: 'POST', headers: { 'content-length': '9999' }, body: '{}' }))).status, 413);
  setEnv({ ...GROW_ON, PB_REVOKED: '145111110' });
  r = await check.POST(post('/api/check', { code })); assert.equal(r.status, 403);
});
await t('check: token re-check renews, revocation turns it off, forged token refused', async () => {
  setEnv(GROW_ON);
  let r = await check.POST(post('/api/check', { token: growToken })); assert.equal(r.status, 200); assert.ok((await r.json()).token);
  setEnv({ ...GROW_ON, PB_REVOKED: core.codeFor('145111110', SECRET) });
  r = await check.POST(post('/api/check', { token: growToken })); assert.equal(r.status, 403);
  setEnv(GROW_ON);
  r = await check.POST(post('/api/check', { token: core.makeToken('w', '145111110', OTHER) })); assert.equal(r.status, 403);
});

const GUM = { PB_CODE_SECRET: SECRET, PB_GUMROAD_PRODUCT_ID: 'prodABC==' };
const KEY = '85DB562A-C11D4B06-A2335A6B-8C079166';
const purchase = o => ({ success: true, uses: 0, purchase: { product_id: 'prodABC==', refunded: false, disputed: false, dispute_won: false, chargebacked: false, license_key: KEY, ...o } });
let gumToken;
await t('gumroad: flag off -> key refused without calling Gumroad', async () => {
  setEnv(GROW_ON); calls.length = 0;
  const r = await check.POST(post('/api/check', { code: KEY })); assert.equal(r.status, 403); assert.equal(calls.length, 0);
});
await t('gumroad: valid key -> token, sent with product_id and increment_uses_count=false', async () => {
  setEnv(GUM); calls.length = 0; gumState = { status: 200, body: purchase({}) };
  const r = await check.POST(post('/api/check', { code: KEY.toLowerCase().replace(/-/g, ' ') })); const b = await r.json();
  assert.equal(r.status, 200); assert.equal(b.ok, true); gumToken = b.token;
  assert.deepEqual(calls[0].body, { product_id: 'prodABC==', license_key: KEY, increment_uses_count: 'false' });
});
await t('gumroad: refunded, chargebacked, disputed, unknown (404), other product -> 403', async () => {
  setEnv(GUM);
  for (const [s, body] of [[200, purchase({ refunded: true })], [200, purchase({ chargebacked: true })], [200, purchase({ disputed: true })],
    [404, { success: false, message: 'That license does not exist for the provided product.' }], [200, purchase({ product_id: 'other' })]]) {
    gumState = { status: s, body }; const r = await check.POST(post('/api/check', { code: KEY })); assert.equal(r.status, 403, JSON.stringify(body));
  }
  gumState = { status: 200, body: purchase({ disputed: true, dispute_won: true }) };
  assert.equal((await check.POST(post('/api/check', { code: KEY }))).status, 200);
});
await t('gumroad: Gumroad down -> 503 retry (the page keeps the book open)', async () => {
  setEnv(GUM);
  gumState = { status: 'throw' }; assert.equal((await check.POST(post('/api/check', { code: KEY }))).status, 503);
  gumState = { status: 500, body: {} }; assert.equal((await check.POST(post('/api/check', { token: gumToken }))).status, 503);
});
await t('gumroad: token re-check follows a later refund and PB_REVOKED', async () => {
  setEnv(GUM); gumState = { status: 200, body: purchase({}) };
  assert.equal((await check.POST(post('/api/check', { token: gumToken }))).status, 200);
  gumState = { status: 200, body: purchase({ refunded: true }) };
  assert.equal((await check.POST(post('/api/check', { token: gumToken }))).status, 403);
  gumState = { status: 200, body: purchase({}) }; setEnv({ ...GUM, PB_REVOKED: KEY.toLowerCase() });
  assert.equal((await check.POST(post('/api/check', { token: gumToken }))).status, 403);
  assert.equal((await check.POST(post('/api/check', { code: KEY }))).status, 403);
});
await t('a Grow code still opens when only the Gumroad flag is on (same secret)', async () => {
  setEnv(GUM);
  assert.equal((await check.POST(post('/api/check', { code: core.codeFor('425855', SECRET) }))).status, 200);
});

console.log(results.join('\n'));
const fail = results.length - pass;
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
