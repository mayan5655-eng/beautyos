#!/usr/bin/env node
// scripts/smoke.mjs — post-deploy smoke check of the routes a broken release would hurt first (2026-12-28).
//
//   node scripts/smoke.mjs [base]      base defaults to https://kalmea.app
//
// Read-only and anonymous: no login, no message, no charge. Each check asks a route a question whose right answer is known
// without credentials (a page loads, a login redirect, a webhook REFUSES an unsigned call). A 5xx, a timeout, or a webhook
// that ACCEPTS an unsigned call is a failure. Exit code 1 on any failure, so CI (.github/workflows/smoke.yml) goes red.
//
// What it covers:
//   app up + database          /api/health?deep=1  -> 200 and ok:true (db reachable, scheduled jobs on time)
//   her dashboard              /dashboard          -> 307 to /login (the app shell answers; a 500 here is a dead app)
//   a real business page       /maayan-cosmetics   -> 200 with the business page in it
//   the demo page + booking    /demo-cosmetics, /book?t=<demo>, /api/availability?t=<demo>  -> 200
//   GreenAPI inbound webhook   POST /api/whatsapp-webhook unsigned -> 401 (refused, and alive)
//   Grow payment webhook       POST /api/grow/webhook unsigned     -> 403 (refused, and alive); GET -> 405

const base = (process.argv[2] || process.env.SMOKE_BASE || 'https://kalmea.app').replace(/\/$/, '');
const DEMO = '00000000-0000-0000-0000-000000000001';
const TIMEOUT = 20_000;

const checks = [
  { name: 'health (deep)', path: '/api/health?deep=1', expect: [200], body: (t) => /"ok":true/.test(t) },
  { name: 'dashboard -> login', path: '/dashboard', expect: [307, 308], location: /\/login/ },
  { name: 'business page maayan-cosmetics', path: '/maayan-cosmetics', expect: [200], body: (t) => /<html/i.test(t) && !/404|לא נמצא/.test(t.slice(0, 2000)) },
  { name: 'demo business page', path: '/demo-cosmetics', expect: [200] },
  { name: 'booking page (demo)', path: `/book?t=${DEMO}`, expect: [200] },
  { name: 'availability (demo)', path: `/api/availability?t=${DEMO}`, expect: [200], body: (t) => /"busy"/.test(t) },
  { name: 'GreenAPI webhook refuses unsigned', path: '/api/whatsapp-webhook', method: 'POST', expect: [401, 403] },
  { name: 'Grow webhook refuses unsigned', path: '/api/grow/webhook', method: 'POST', expect: [401, 403] },
  { name: 'Grow webhook GET not allowed', path: '/api/grow/webhook', expect: [405] },
];

let failed = 0;
for (const c of checks) {
  const t0 = Date.now();
  let line;
  try {
    const r = await fetch(base + c.path, {
      method: c.method || 'GET', redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT),
      headers: c.method === 'POST' ? { 'content-type': 'application/json', 'user-agent': 'kalmea-smoke' } : { 'user-agent': 'kalmea-smoke' },
      body: c.method === 'POST' ? '{}' : undefined,
    });
    const text = c.body ? await r.text() : '';
    const loc = r.headers.get('location') || '';
    const ok = c.expect.includes(r.status) && (!c.body || c.body(text)) && (!c.location || c.location.test(loc));
    line = `${ok ? 'PASS' : 'FAIL'}  ${c.name}  ${r.status}${loc ? ' -> ' + loc : ''}  ${Date.now() - t0}ms`;
    if (!ok) { failed++; line += `  (expected ${c.expect.join('/')})`; }
  } catch (e) {
    failed++;
    line = `FAIL  ${c.name}  ${e?.name === 'TimeoutError' ? 'timeout' : e?.message}`;
  }
  console.log(line);
}
console.log(failed ? `\n${failed} of ${checks.length} checks failed on ${base}` : `\nall ${checks.length} checks passed on ${base}`);
process.exit(failed ? 1 : 0);
