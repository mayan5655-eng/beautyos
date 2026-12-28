// test-settings-read-columns.ts  (audit LO-10)
//
// The encrypted tokens never reach a browser: the dashboard reads settings by a named column list
// (lib/settingsReadColumns.ts) that holds every settings column except the secrets, and no file reads '*' from settings
// or facebook_pages through a client that might be a session. The migration that takes table-level SELECT away from
// `authenticated` grants exactly the same columns back.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SETTINGS_BASE_GRANTED_COLUMNS,
  SETTINGS_DASHBOARD_COLUMNS,
  SETTINGS_SECRET_COLUMNS,
  SETTINGS_DROPPED_COLUMNS,
  FACEBOOK_PAGES_SECRET_COLUMNS,
  isSecretColumn,
  readDashboardSettings,
} from './lib/settingsReadColumns.ts';

let n = 0;
const ok = async (name: string, fn: () => void | Promise<void>) => { await fn(); n++; console.log('ok -', name); };
const raw = (f: string) => fs.readFileSync(f, { encoding: 'utf8', raw: true } as any) as unknown as string;

// The live table on 2026-12-28 (information_schema.columns, ordinal order).
const LIVE_SETTINGS_2026_12_28 = ['id', 'business_name', 'therapist_name', 'primary_color', 'working_hours_start', 'working_hours_end', 'tenant_id',
  'business_phone', 'working_days', 'bot_active', 'bot_mode', 'review_url', 'business_tax_status', 'send_receipt_auto', 'gap_fill_enabled',
  'reminders_enabled', 'review_requests_enabled', 'winback_enabled', 'package_reminders_enabled', 'business_hours', 'faq', 'green_api_instance',
  'green_api_url', 'automations', 'branding', 'green_api_token_encrypted', 'facebook_page_id', 'facebook_page_name', 'facebook_page_token_encrypted',
  'facebook_connected_at', 'facebook_page_subscribed', 'lead_api_key_hash', 'ai_generation_cap', 'business_fields', 'business_tax_status_set_at',
  'meta_pixel_id', 'tiktok_pixel_id', 'google_tag_id'];

await ok('the dashboard list is every live column except the secrets, no secret in it, no duplicate', () => {
  const dash = new Set(SETTINGS_DASHBOARD_COLUMNS);
  assert.equal(dash.size, SETTINGS_DASHBOARD_COLUMNS.length, 'no duplicates');
  for (const c of SETTINGS_DASHBOARD_COLUMNS) assert.ok(!isSecretColumn('settings', c), `secret in the dashboard list: ${c}`);
  for (const c of LIVE_SETTINGS_2026_12_28) {
    assert.ok(dash.has(c) || isSecretColumn('settings', c), `live column ${c} is neither read by the dashboard nor named a secret`);
  }
  for (const c of SETTINGS_SECRET_COLUMNS) assert.ok(isSecretColumn('settings', c));
  for (const c of FACEBOOK_PAGES_SECRET_COLUMNS) assert.ok(isSecretColumn('facebook_pages', c));
  assert.ok(isSecretColumn('settings', 'some_future_key_encrypted'), 'any *_encrypted column is a secret by name');
  // The frozen base is exactly what the revoke migration grants (the same rule, applied to the live table).
  assert.deepEqual([...SETTINGS_BASE_GRANTED_COLUMNS], LIVE_SETTINGS_2026_12_28.filter((c) => !isSecretColumn('settings', c)));
});

// ── every column a migration ever added is accounted for, and a new one is granted in its own migration ──
function sqlFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...sqlFiles(p));
    else if (e.name.endsWith('.sql')) out.push(p);
  }
  return out;
}
const statements = (sql: string) => sql.replace(/--[^\n]*/g, '').split(';').map((s) => s.trim()).filter(Boolean);

await ok('every settings column a migration adds is read by the dashboard, named a secret, or dropped; a new one is granted', () => {
  const known = new Set<string>([...SETTINGS_DASHBOARD_COLUMNS, ...SETTINGS_SECRET_COLUMNS, ...SETTINGS_DROPPED_COLUMNS]);
  const base = new Set<string>(SETTINGS_BASE_GRANTED_COLUMNS);
  const added: string[] = [];
  for (const f of sqlFiles('supabase/migrations')) {
    const sql = raw(f);
    for (const st of statements(sql)) {
      if (!/^alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:public\.)?"?settings"?\s/i.test(st)) continue;
      for (const m of st.matchAll(/add\s+column\s+(?:if\s+not\s+exists\s+)?"?([a-z_][a-z0-9_]*)"?/gi)) {
        const col = m[1].toLowerCase();
        added.push(col);
        assert.ok(known.has(col), `${f} adds settings.${col}: add it to SETTINGS_DASHBOARD_COLUMNS (and grant it) or to SETTINGS_SECRET_COLUMNS in lib/settingsReadColumns.ts`);
        if (!base.has(col) && !isSecretColumn('settings', col)) {
          const granted = new RegExp(`grant\\s+select\\s*\\([^)]*\\b${col}\\b[^)]*\\)\\s+on\\s+(?:table\\s+)?(?:public\\.)?settings\\s+to\\s+[^;]*\\bauthenticated\\b`, 'i');
          assert.ok(granted.test(sql), `${f} adds settings.${col} after the column revoke: it must also "grant select (${col}) on public.settings to authenticated"`);
        }
      }
    }
  }
  assert.ok(added.includes('green_api_token_encrypted') && added.includes('meta_pixel_id'), 'the scan finds the known additions: ' + added.join(','));
  for (const c of SETTINGS_DASHBOARD_COLUMNS) {
    if (base.has(c)) continue;
    assert.ok(added.includes(c), `${c} is in the dashboard list but no migration adds it`);
  }
});

await ok('the migration revokes the table grant and grants back every non-secret column, from information_schema, in one transaction', () => {
  const f = 'supabase/migrations/revoke_secret_columns_from_browser_2026-12-28.sql';
  const sql = raw(f);
  assert.match(sql.split('\n')[0], /STATUS: (WRITTEN, NOT RUN|APPLIED )/);
  const body = statements(sql).join(';\n');
  assert.match(body, /revoke select on public\.settings from authenticated/i);
  assert.match(body, /revoke all on public\.facebook_pages from authenticated/i);
  assert.equal((body.match(/from information_schema\.columns/gi) || []).length, 2, 'both column lists come from information_schema');
  assert.equal((body.match(/column_name !~ '_encrypted\$'/g) || []).length, 2, 'every *_encrypted column is left out, on both tables');
  assert.match(body, /column_name <> 'lead_api_key_hash'/);
  assert.match(body, /grant select \(%I\) on public\.settings to authenticated/);
  assert.match(body, /grant select \(%I\) on public\.facebook_pages to authenticated/);
  assert.ok(/^begin$/im.test(body) && /^commit$/im.test(body), 'atomic: no moment where the dashboard has neither grant');
  assert.ok(!/grant\s+(select|insert|update|all)[^;(]*on\s+(table\s+)?public\.(settings|facebook_pages)\s+to\s+authenticated/i.test(body), 'no table-level grant back');
});

// ── the grep check: no '*' from settings or facebook_pages through a client that may be a session ──
function sources(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...sources(p));
    else if (/\.(jsx?|tsx?|mjs)$/.test(e.name)) out.push(p);
  }
  return out;
}
// Server files whose '*' read is through the SERVICE ROLE (checked by hand 2026-12-28; each names its client). A new entry
// here needs the same check: a session client asking for '*' fails once the revoke migration has run.
const SERVICE_ROLE_STAR_READS: Record<string, string> = {
  'app/[slug]/gift/page.tsx': 'admin()',
  'app/api/facebook/oauth/start/route.ts': 'admin()',
  'app/api/grow/_cancel.ts': 'db = admin()',
  'app/api/products/route.ts': 'db = admin()',
  'app/api/rebook/today/route.js': 'admin (service key)',
  'app/api/vouchers/route.ts': 'db = admin()',
  'app/api/waitlist/activity/route.js': 'admin (service key)',
  'app/api/whatsapp-webhook/route.js': 'module client with the service key',
  'lib/facebook/adsContext.ts': 'db = service client',
  'lib/giftVoucherShop.ts': 'callers pass admin()',
  'lib/giftVoucherView.ts': 'callers pass admin()',
  'lib/productPublic.ts': 'app/api/products/public passes admin()',
  'lib/waitlistOffers.js': 'lib/waitlistRuntime admin(), app/api/confirm* service clients',
  'lib/watchdog.js': 'cron, service client',
  'lib/reminders/dailyReminders.js': 'cron, service client',
};
const BROWSER_CLIENT = /from\s+['"](?:\.{1,2}\/)+supabase(?:\.js)?['"]|from\s+['"]@\/app\/supabase(?:\.js)?['"]/;

await ok("no browser or session file reads '*' from settings or facebook_pages", () => {
  const star = /\.from\(\s*['"](settings|facebook_pages)['"]\s*\)\s*\.select\(\s*(?:['"`]\s*\*\s*['"`])?\s*\)/g;
  const paged = /readAllRows\(\s*[^,()]+,\s*['"](settings|facebook_pages)['"]\s*(?:\)|,\s*\{([^}]*)\})/g;
  const found: string[] = [];
  for (const f of [...sources('app'), ...sources('lib'), 'middleware.ts'].filter((x) => fs.existsSync(x))) {
    const src = raw(f);
    const hits = [...src.matchAll(star)].length + [...src.matchAll(paged)].filter((m) => !/\bcolumns\s*:/.test(m[2] || '')).length;
    if (!hits) continue;
    found.push(f);
    assert.ok(!BROWSER_CLIENT.test(src) && !/^\s*['"]use client['"]/m.test(src), `${f} is browser code and reads '*' from settings/facebook_pages`);
    assert.ok(f in SERVICE_ROLE_STAR_READS, `${f} reads '*' from settings/facebook_pages: name the columns (lib/settingsReadColumns.ts), or, if it is the service role, add it to SERVICE_ROLE_STAR_READS after checking`);
  }
  for (const f of Object.keys(SERVICE_ROLE_STAR_READS)) assert.ok(found.includes(f), `stale allowlist entry: ${f} no longer reads '*'`);
  assert.ok(!found.includes('app/beautyos.jsx'));
  assert.match(raw('app/beautyos.jsx'), /\["settings",\s+readDashboardSettings\(supabase\)\]/, 'the dashboard boot reads settings through the named list');
});

await ok('no browser file names a token column at all', () => {
  for (const f of sources('app').filter((x) => !x.startsWith(`app${path.sep}api${path.sep}`))) {
    const src = raw(f);
    if (!BROWSER_CLIENT.test(src) && !/^\s*['"]use client['"]/m.test(src)) continue;
    const code = src.replace(/\/\/[^\n]*/g, '');
    assert.ok(!/_token_encrypted|lead_api_key_hash/.test(code), `${f} mentions a secret column`);
  }
});

// ── readDashboardSettings with a fake client ──
type R = { data: unknown; error: { code?: string; message?: string } | null };
function fake(answer: (cols: string[]) => R) {
  const asked: string[][] = [];
  return {
    asked,
    client: { from: (t: string) => { assert.equal(t, 'settings'); return { select: async (c: string) => { const cols = c.split(', '); asked.push(cols); return answer(cols); } }; } },
  };
}

await ok('readDashboardSettings: asks for exactly the dashboard columns, never "*"', async () => {
  const f = fake(() => ({ data: [{ tenant_id: 't' }], error: null }));
  const r = await readDashboardSettings(f.client);
  assert.deepEqual(r.data, [{ tenant_id: 't' }]);
  assert.equal(f.asked.length, 1);
  assert.deepEqual(f.asked[0], [...SETTINGS_DASHBOARD_COLUMNS]);
  assert.ok(!f.asked[0].includes('*') && !f.asked[0].some((c) => isSecretColumn('settings', c)));
});

await ok('readDashboardSettings: a column the database lacks is dropped alone and the read retried', async () => {
  const cols = [...SETTINGS_DASHBOARD_COLUMNS, 'feature_x'];
  const f = fake((c) => (c.includes('feature_x') ? { data: null, error: { code: '42703', message: 'column settings.feature_x does not exist' } } : { data: [], error: null }));
  const warn = console.warn; console.warn = () => {};
  const r = await readDashboardSettings(f.client, cols).finally(() => { console.warn = warn; });
  assert.equal(r.error, null);
  assert.equal(f.asked.length, 2);
  assert.deepEqual(f.asked[1], [...SETTINGS_DASHBOARD_COLUMNS]);
});

await ok('readDashboardSettings: permission denied (a column added without its grant) falls back to the granted base once', async () => {
  const cols = [...SETTINGS_DASHBOARD_COLUMNS, 'new_col'];
  const f = fake((c) => (c.includes('new_col') ? { data: null, error: { code: '42501', message: 'permission denied for table settings' } } : { data: [{ id: 1 }], error: null }));
  const err = console.error; console.error = () => {};
  const r = await readDashboardSettings(f.client, cols).finally(() => { console.error = err; });
  assert.deepEqual(r.data, [{ id: 1 }]);
  assert.deepEqual(f.asked[1], [...SETTINGS_BASE_GRANTED_COLUMNS]);
  // ...but a refusal of the base itself is returned as the error it is, not retried forever.
  const g = fake(() => ({ data: null, error: { code: '42501', message: 'permission denied for table settings' } }));
  const r2 = await readDashboardSettings(g.client);
  assert.equal(r2.error?.code, '42501');
  assert.equal(g.asked.length, 1);
});

await ok('readDashboardSettings: any other error comes back as it is (a failed read is not an empty read)', async () => {
  const f = fake(() => ({ data: null, error: { code: '08006', message: 'connection failure' } }));
  const r = await readDashboardSettings(f.client);
  assert.equal(r.error?.code, '08006');
  assert.equal(f.asked.length, 1);
});

console.log(`settings read columns: ${n} ok`);
