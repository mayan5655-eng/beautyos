// "המודעות שלי" end to end, with the real route handlers and a fake Meta: the Graph API and the service-role database are
// answered by a stubbed fetch, the session client by testkit's in-memory stub. Covers what a cosmetician meets: her
// numbers (form leads + WhatsApp chats), picking one of her ad accounts (and never someone else's), a blocked/unpaid
// account, an expired token, the tips, and the disconnect that removes her rows and tokens and nobody else's.
import assert from 'node:assert/strict';
import { register } from 'node:module';

register('./testkit/aliasLoader.mjs', import.meta.url);
process.env.TOKEN_ENCRYPTION_KEY = 'a'.repeat(64);

const { encryptToken } = await import('./lib/facebook/encryption.ts');
const route: any = await import('./app/api/marketing/campaigns/route.js');
const disconnect: any = await import('./app/api/facebook/disconnect/route.ts');

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const TOKEN = 'EAAB-USER-TOKEN-OF-A';

let n = 0;
const ok = async (name: string, fn: () => Promise<void>) => { await fn(); n++; console.log('ok -', name); };

// ── session client (testkit stub): A is logged in. The Page rows live in the "database", read by the route with the service
// role (the token columns are not readable by a session, audit LO-10), so the session stub refuses facebook_pages outright. ──
let dbRows: any[] = [];
const serviceReads: string[] = [];
function sessionDb(rows: any[], tenant: string | null = A) {
  dbRows = rows;
  const q = (table: string) => {
    if (table === 'facebook_pages') throw new Error('facebook_pages read through the session client');
    const f: [string, unknown][] = [];
    const api: any = {
      select: () => api, limit: () => api, order: () => api,
      eq: (c: string, v: unknown) => { f.push([c, v]); return api; },
      then: (res: any, rej: any) => Promise.resolve({ data: table === 'facebook_pages' ? rows.filter((r) => f.every(([c, v]) => r[c] === v)) : [], error: null }).then(res, rej),
    };
    return api;
  };
  return {
    auth: { getUser: async () => ({ data: { user: { id: 'u' } } }) },
    rpc: async (name: string) => (name === 'get_user_tenant_id' ? { data: tenant, error: null } : { data: null, error: null }),
    from: q,
  };
}
const pageRow = (over: any = {}) => ({
  tenant_id: A, page_id: '555', page_name: 'Kalmea', is_active: true,
  page_access_token_encrypted: encryptToken('PAGE-TOKEN-A'), user_access_token_encrypted: encryptToken(TOKEN),
  granted_scopes: 'public_profile,pages_show_list,ads_read', long_lived_token_expires_at: new Date(Date.now() + 864e5 * 30).toISOString(),
  ...over,
});

// ── fake Meta ──
type Meta = { accounts: any[]; campaigns: Record<string, any[]>; insights: Record<string, any[]>; fail?: { code: number } };
const graphCalls: string[] = [];
function fakeMeta(m: Meta) {
  return async (input: any, init?: any) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    if (url.hostname === 'placeholder.supabase.co' && url.pathname === '/rest/v1/facebook_pages' && (init?.method || 'GET') === 'GET') {
      const f = [...url.searchParams.entries()].filter(([k]) => k !== 'select' && k !== 'limit');
      serviceReads.push(f.map(([k, v]) => `${k}=${v}`).sort().join('&'));
      const hit = dbRows.filter((r) => f.every(([k, v]) => `eq.${r[k]}` === v));
      return new Response(JSON.stringify(hit), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (url.hostname === 'graph.facebook.com') {
      assert.equal(url.searchParams.get('access_token') !== null, true);
      const path = url.pathname.replace(/^\/v[\d.]+\//, '');
      graphCalls.push(`${init?.method || 'GET'} ${path}`);
      const json = (b: any, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } });
      if (m.fail) return json({ error: { message: 'Error validating access token', code: m.fail.code } }, 400);
      if (path === 'me/adaccounts') return json({ data: m.accounts });
      let mm = /^act_(\d+)\/campaigns$/.exec(path);
      if (mm) return json({ data: m.campaigns[mm[1]] || [] });
      mm = /^act_(\d+)\/insights$/.exec(path);
      if (mm) return json({ data: m.insights[mm[1]] || [] });
      if (/^\d+\/subscribed_apps$/.test(path)) return json({ success: true });
      return json({ error: { message: 'unknown path ' + path, code: 100 } }, 400);
    }
    throw new Error('unexpected fetch ' + url.href);
  };
}

const logs: string[] = [];
const realLog = console.log;
console.log = (...a: any[]) => { logs.push(a.join(' ')); };
const done = (name: string) => realLog('ok -', name);
const okq = async (name: string, fn: () => Promise<void>) => { await fn(); n++; done(name); };

const META: Meta = {
  accounts: [
    { account_id: '111', name: 'Clinic', currency: 'ILS', account_status: 1 },
    { account_id: '826387168567709', name: 'Kalmea', currency: 'ILS', account_status: 1, disable_reason: 0 },
  ],
  campaigns: {
    '826387168567709': [
      { id: 'c1', name: 'עברית', status: 'ACTIVE', effective_status: 'ACTIVE', objective: 'OUTCOME_ENGAGEMENT', daily_budget: '4000' },
      { id: 'c2', name: 'ערבית', status: 'ACTIVE', effective_status: 'ACTIVE', objective: 'OUTCOME_ENGAGEMENT', daily_budget: '3000' },
      { id: 'c3', name: 'טיוטה ישנה', status: 'PAUSED', effective_status: 'PAUSED', objective: 'OUTCOME_LEADS' },
    ],
    '111': [{ id: 'x1', name: 'Clinic leads', status: 'ACTIVE', effective_status: 'ACTIVE' }],
  },
  insights: {
    '826387168567709': [
      { campaign_id: 'c1', spend: '280', impressions: '9000', clicks: '200', reach: '4000', frequency: '2.25', actions: [{ action_type: 'onsite_conversion.messaging_conversation_started_7d', value: '12' }] },
      { campaign_id: 'c2', spend: '150', impressions: '6000', clicks: '90', reach: '1500', frequency: '4', actions: [] },
    ],
    '111': [],
  },
};

await okq('she sees her chosen account: WhatsApp chats count as enquiries, an old draft is hidden, tips appear', async () => {
  (globalThis as any).__TEST_SUPABASE__ = sessionDb([pageRow()]);
  globalThis.fetch = fakeMeta(META) as any;
  graphCalls.length = 0; logs.length = 0;
  const res = await route.GET(new Request('http://localhost/api/marketing/campaigns?adAccountId=826387168567709'));
  const j = await res.json();
  assert.equal(j.ok, true, JSON.stringify(j));
  assert.equal(j.datePreset, 'last_7d');
  assert.equal(j.adAccountId, '826387168567709');
  assert.deepEqual(j.campaigns.map((c: any) => c.id), ['c1', 'c2'], 'the paused draft with no spend is not listed');
  assert.equal(j.campaigns[0].contacts, 12);
  assert.equal(j.campaigns[0].cpl, 23);
  assert.deepEqual([j.totals.spend, j.totals.contacts, j.totals.chats, j.totals.cpl], [430, 12, 12, 36]);
  assert.equal(j.accountProblem, null);
  assert.deepEqual(j.advice.map((a: any) => [a.kind, a.campaignId]), [['no_contacts', 'c2'], ['budget_capped', 'c1']]);
  assert.deepEqual(Object.keys(j.adAccounts[0]).sort(), ['account_id', 'currency', 'name'], 'no other account field leaves the server');
  assert.ok(graphCalls.every((c) => c.startsWith('GET ')), 'read only: ' + graphCalls.join(', '));
  assert.ok(graphCalls.some((c) => c === 'GET act_826387168567709/insights'));
  assert.ok(logs.some((l) => l.startsWith('[meta] GET act_826387168567709/insights 200')), 'one log line per call');
  assert.ok(!logs.join('\n').includes(TOKEN) && !logs.join('\n').includes('access_token'), 'the token is never logged');
  assert.ok(!JSON.stringify(j).includes(TOKEN));
  assert.ok(serviceReads.length > 0 && serviceReads.every((r) => r === `is_active=eq.true&tenant_id=eq.${A}`), 'the service-role read is scoped to her tenant: ' + serviceReads.join(' | '));
});

await okq('an ad account id that is not hers is ignored: the first of hers is shown, the other is never asked for', async () => {
  graphCalls.length = 0;
  const res = await route.GET(new Request('http://localhost/api/marketing/campaigns?adAccountId=999999'));
  const j = await res.json();
  assert.equal(j.ok, true);
  assert.equal(j.adAccountId, '111');
  assert.ok(!graphCalls.some((c) => c.includes('999999')));
  const bad = await route.GET(new Request('http://localhost/api/marketing/campaigns?adAccountId=me/feed'));
  assert.equal(bad.status, 400, 'a Graph path is refused outright');
});

await okq('an unpaid ad account: numbers still shown, with the problem named', async () => {
  globalThis.fetch = fakeMeta({ ...META, accounts: [{ ...META.accounts[1], account_status: 3 }] }) as any;
  const j = await (await route.GET(new Request('http://localhost/api/marketing/campaigns'))).json();
  assert.equal(j.ok, true);
  assert.equal(j.accountProblem, 'unpaid');
  assert.equal(j.campaigns.length, 2);
});

await okq('an expired token: "connect again", from the stored date without calling Meta, or from Meta\'s code 190', async () => {
  (globalThis as any).__TEST_SUPABASE__ = sessionDb([pageRow({ long_lived_token_expires_at: '2026-01-01T00:00:00Z' })]);
  graphCalls.length = 0;
  let j = await (await route.GET(new Request('http://localhost/api/marketing/campaigns'))).json();
  assert.deepEqual([j.ok, j.code], [false, 'token_expired']);
  assert.equal(graphCalls.length, 0);
  (globalThis as any).__TEST_SUPABASE__ = sessionDb([pageRow()]);
  globalThis.fetch = fakeMeta({ ...META, fail: { code: 190 } }) as any;
  j = await (await route.GET(new Request('http://localhost/api/marketing/campaigns'))).json();
  assert.deepEqual([j.ok, j.code], [false, 'token_expired']);
});

await okq('no ads permission granted, no ad account, not connected: each says so with its own code', async () => {
  (globalThis as any).__TEST_SUPABASE__ = sessionDb([pageRow({ granted_scopes: 'public_profile,pages_show_list' })]);
  globalThis.fetch = fakeMeta(META) as any;
  let j = await (await route.GET(new Request('http://localhost/api/marketing/campaigns'))).json();
  assert.equal(j.code, 'needs_permission');
  (globalThis as any).__TEST_SUPABASE__ = sessionDb([pageRow()]);
  globalThis.fetch = fakeMeta({ ...META, accounts: [] }) as any;
  j = await (await route.GET(new Request('http://localhost/api/marketing/campaigns'))).json();
  assert.equal(j.code, 'no_ad_account');
  (globalThis as any).__TEST_SUPABASE__ = sessionDb([pageRow({ tenant_id: B })]);
  j = await (await route.GET(new Request('http://localhost/api/marketing/campaigns'))).json();
  assert.equal(j.code, 'not_connected', "B's page is never A's");
});

await okq('disconnect: her rows and tokens are deleted, the Page is unsubscribed, another business is untouched', async () => {
  const rows = [pageRow({ id: 1 }), pageRow({ id: 2, page_id: '556', is_active: false }), pageRow({ id: 3, tenant_id: B, page_id: '777' })];
  (globalThis as any).__TEST_SUPABASE__ = sessionDb(rows);
  const rest: string[] = [];
  const meta = fakeMeta(META);
  graphCalls.length = 0;
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    if (url.hostname === 'placeholder.supabase.co') {
      const method = init?.method || 'GET';
      const tenant = (url.searchParams.get('tenant_id') || '').replace(/^eq\./, '');
      rest.push(`${method} ${url.pathname} tenant=${tenant}`);
      const hit = rows.filter((r) => r.tenant_id === tenant);
      if (method === 'DELETE') for (const h of hit) rows.splice(rows.indexOf(h), 1);
      return new Response(JSON.stringify(hit.map((r) => ({ id: r.id, page_id: r.page_id, page_access_token_encrypted: r.page_access_token_encrypted, is_active: r.is_active }))), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return meta(input, init);
  }) as any;
  const res = await disconnect.POST();
  const j = await res.json();
  assert.deepEqual(j, { success: true, removed: 2 }, JSON.stringify(j) + ' ' + rest.join(' | '));
  assert.deepEqual(rows.map((r) => r.tenant_id), [B], "only B's row is left");
  assert.deepEqual(graphCalls, ['DELETE 555/subscribed_apps'], 'the active Page is unsubscribed; the paused one already was');
  assert.ok(rest.every((r) => r.endsWith(`tenant=${A}`)), rest.join(' | '));
});

console.log = realLog;
console.log(`my ads route: ${n} ok`);
void ok;
