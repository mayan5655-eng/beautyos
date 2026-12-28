// Health-data access log (Amendment 13): who viewed which client's health data, what kind, when.
// lib/healthAccessLog.js (debounce, degrade while the migration has not run), the migration's shape, and the call sites.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (p: string) => readFileSync(p, 'utf8');
const { createHealthAccessLogger, isMissingRpcError, DEBOUNCE_MS } = await import('./lib/healthAccessLog.js');

let n = 0;
const ok = () => { n++; };

// 1. One row per client, per kind, per 10 minutes.
{
  let t = 1_000_000;
  const calls: any[] = [];
  const lg = createHealthAccessLogger({ rpc: async (name: string, args: any) => { calls.push({ name, args }); return { error: null }; }, now: () => t, warn: () => {} });
  assert.equal(await lg.log('c1', 'health_fields'), 'logged'); ok();
  assert.deepEqual(calls[0], { name: 'log_health_access', args: { p_client_id: 'c1', p_kind: 'health_fields', p_ref_id: null } }); ok();
  assert.equal(await lg.log('c1', 'health_fields'), 'debounced'); ok();
  assert.equal(await lg.log('c1', 'allergies'), 'logged', 'another kind is its own row'); ok();
  assert.equal(await lg.log('c2', 'health_fields'), 'logged', 'another client is its own row'); ok();
  t += DEBOUNCE_MS - 1;
  assert.equal(await lg.log('c1', 'health_fields'), 'debounced'); ok();
  t += 1;
  assert.equal(await lg.log('c1', 'health_fields'), 'logged'); ok();
  assert.equal(await lg.log('c1', 'health_form', 'f9'), 'logged'); ok();
  assert.equal(calls.at(-1).args.p_ref_id, 'f9'); ok();
  assert.equal(await lg.log('', 'health_fields'), 'skipped'); ok();
  assert.equal(await lg.log('c1', 'everything'), 'skipped'); ok();
  assert.equal(DEBOUNCE_MS, 600000); ok();
}

// 2. Before the migration: the function is missing -> skip silently from then on, ONE console.warn.
{
  const warns: any[] = [];
  let calls = 0;
  const lg = createHealthAccessLogger({ rpc: async () => { calls++; return { error: { code: 'PGRST202', message: 'Could not find the function public.log_health_access' } }; }, warn: (...a: any[]) => warns.push(a) });
  assert.equal(await lg.log('c1', 'health_fields'), 'disabled'); ok();
  assert.equal(await lg.log('c2', 'allergies'), 'disabled'); ok();
  assert.equal(await lg.log('c3', 'health_form'), 'disabled'); ok();
  assert.equal(calls, 1, 'asked once'); ok();
  assert.equal(warns.length, 1, 'warned once'); ok();
  assert.equal(lg.isDisabled(), true); ok();
}

// 3. Any other failure never throws, never blocks, and the next view tries again.
{
  let fail = true;
  const lg = createHealthAccessLogger({ rpc: async () => { if (fail) throw new Error('offline'); return { error: null }; }, warn: () => {} });
  assert.equal(await lg.log('c1', 'health_fields'), 'failed'); ok();
  fail = false;
  assert.equal(await lg.log('c1', 'health_fields'), 'logged', 'a failed log is not debounced'); ok();
  const lg2 = createHealthAccessLogger({ rpc: async () => ({ error: { code: '42501', message: 'client not in this business' } }), warn: () => {} });
  assert.equal(await lg2.log('c1', 'health_fields'), 'failed'); ok();
  assert.equal(lg2.isDisabled(), false, 'a refusal is not "missing"'); ok();
}

for (const e of [{ code: 'PGRST202' }, { code: '42883' }, { status: 404 }, { message: 'function public.log_health_access(uuid, text, uuid) does not exist' }]) assert.equal(isMissingRpcError(e), true);
for (const e of [null, { code: '42501' }, { code: '23505' }, { message: 'timeout' }]) assert.equal(isMissingRpcError(e), false);
ok();

// 4. The migration: RLS, owner-only select, insert only through the definer RPC, no anon, the index, written-not-run.
const sql = rd('supabase/migrations/health_access_log_2026-12-28.sql');
assert.match(sql.split('\n')[0], /^-- STATUS: (WRITTEN, NOT RUN|APPLIED )/); ok();
assert.match(sql, /alter table public\.health_access_log enable row level security;/); ok();
assert.match(sql, /revoke all on public\.health_access_log from public, anon, authenticated;\s*grant select on public\.health_access_log to authenticated;/); ok();
assert.doesNotMatch(sql, /grant (insert|update|delete|all)[^;]*health_access_log/i); ok();
assert.match(sql, /for select to authenticated\s*using \(public\.is_tenant_owner\(tenant_id\)\)/); ok();
assert.match(sql, /security definer\s*set search_path = public, pg_temp/); ok();
assert.match(sql, /v_uid\s+uuid := auth\.uid\(\)/); ok();
assert.match(sql, /v_tenant := public\.get_user_tenant_id\(\)/); ok();
assert.match(sql, /c\.id = p_client_id and c\.tenant_id = v_tenant/); ok();
assert.match(sql, /revoke all on function public\.log_health_access\(uuid, text, uuid\) from public, anon;\s*grant execute on function public\.log_health_access\(uuid, text, uuid\) to authenticated;/); ok();
assert.match(sql, /on public\.health_access_log \(tenant_id, created_at desc\)/); ok();
assert.match(sql, /-- ── Verify/); ok();

// 5. Called where health data is opened: the on-demand read (card, edit form, next-client card) and the form answers.
const app = rd('app/beautyos.jsx');
assert.match(app, /logHealthAccess\(supabase, id, kind\)/); ok();
assert.match(app, /ensureClientHealth\(id, \{ kind: "allergies" \}\)/); ok();
const sheet = rd('app/FormAnswersSheet.jsx');
assert.match(sheet, /setState\('ok'\);\s*\/\/[^\n]*\n\s*logHealthAccess\(supabase, data\.client_id \|\| form\.client_id, 'health_form', data\.id\);/); ok();

// 6. The owner's "who viewed" panel stays hidden until the table exists and has rows.
const panel = rd('app/HealthAccessLogPanel.jsx');
assert.match(panel, /if \(!rows \|\| rows\.length === 0\) return null;/); ok();
assert.match(panel, /if \(isMissingTable\(error\)\) tableMissing = true/); ok();
assert.match(app, /<HealthAccessLogPanel clientId=\{c\.id\}\/>/); ok();

console.log(`${n} checks passed`);
