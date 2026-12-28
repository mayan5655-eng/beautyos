// Audit 2026-12-27: the demo's own rows, client-images storage, demo settings, sign-out scope, the shared rate limiter,
// client erasure of before/after results, and the migrations that go with them (HI-06, HI-07, HI-08, HI-11, HI-12, MD-03,
// MD-13, MD-15, LO-09, LO-11, LO-12). Runs the real code where it is pure or takes a fake database; reads the files for
// the wiring.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DEMO_TENANT_IDS, DEMO_AUTH_EMAILS } from './lib/demoTenants.ts';
import { DEMO_WIPE_STAGES, DEMO_KEEP_TABLES, demoCanonicalSettings, healDemoTenantRows, resetDemoTenant } from './lib/demoSeed.ts';
import { SETTINGS_EDITABLE_COLUMNS } from './lib/settingsColumns.ts';
import { resultPhotoRef } from './lib/clientData.ts';
import {
  hit, checkIpLimit, RATE_POLICIES, sharedKeyOf, __setSharedCounterForTests, __flushSharedForTests, type SharedCounter,
} from './lib/rateLimit.ts';

const rd = (p: string) => fs.readFileSync(p, 'utf8');
let n = 0;
const ok = async (name: string, fn: () => unknown) => { await fn(); n++; console.log(`ok - ${name}`); };

// Every public table with tenant_id, read from information_schema on 2026-12-27 (94). A new table must be added here AND
// to one of the two lists in lib/demoSeed.ts.
const TENANT_TABLES_2026_12_27 = [
  'academy_course_access', 'academy_lesson_progress', 'ad_actions', 'ad_spend', 'admin_audit_log', 'admin_tenant_contacts',
  'advisor_messages', 'ai_usage', 'appointment_policy_consents', 'appointments', 'auto_reminders_log', 'billing_addons',
  'billing_card_consents', 'billing_payments', 'billing_recurring_addons', 'billing_subscriptions', 'book_purchases',
  'campaign_posts', 'campaigns', 'cancellation_fee_items', 'client_credits', 'client_memberships', 'client_pages',
  'client_photos', 'clients', 'community_posts', 'content_item_platforms', 'content_items', 'content_plans',
  'content_preferences', 'designs', 'expenses', 'facebook_groups', 'facebook_oauth_states', 'facebook_pages',
  'facebook_webhook_events', 'forms', 'gift_voucher_ledger', 'gift_vouchers', 'grow_account_secrets', 'grow_accounts',
  'grow_cancel_policies', 'grow_card_consents', 'grow_card_tokens', 'grow_onboarding_pending', 'grow_payments',
  'grow_signup_requests', 'grow_token_charges', 'lead_activities', 'leads', 'legal_receipt_accounts', 'loyalty_adjustments',
  'loyalty_redemptions', 'marketing_suppressions', 'membership_periods', 'membership_plans', 'membership_redemptions',
  'notifications', 'owner_notifications', 'owner_phones', 'owner_questions', 'owner_welcome_messages', 'package_entries',
  'package_offerings', 'packages', 'post_performance', 'product_feedback', 'product_stock_ledger', 'products',
  'publish_events', 'publish_jobs', 'push_subscriptions', 'receipt_voids', 'receipts', 'referral_codes', 'referral_rewards',
  'reviews', 'service_prices', 'settings', 'share_events', 'skin_scans', 'slot_offers', 'staff_members', 'support_messages',
  'tenant_members', 'treatment_protocols', 'treatment_results', 'visit_feedback', 'wa_auto_claims', 'wa_auto_optouts',
  'wa_cloud_messages', 'waitlist', 'whatsapp_inbound', 'whatsapp_messages',
];

// A chainable fake database that records every write and answers everything with no rows.
type Op = { table: string; op: string; arg?: unknown; filters: Array<[string, string, unknown]> };
function recordingDb(opts: { ownerId?: string | null; authUsers?: Array<{ id: string; email: string }> } = {}) {
  const ops: Op[] = [];
  const db = {
    ops,
    from(table: string) {
      const rec: Op = { table, op: 'select', filters: [] };
      let isSelect = true;
      const api: any = new Proxy({}, {
        get(_t, prop: string) {
          if (prop === 'then') {
            return (res: (v: unknown) => unknown) => {
              if (!isSelect) ops.push(rec);
              return Promise.resolve({ data: [], error: null }).then(res);
            };
          }
          if (prop === 'maybeSingle' || prop === 'single') {
            return async () => {
              if (!isSelect) ops.push(rec);
              if (table === 'tenants' && isSelect) return { data: opts.ownerId ? { owner_id: opts.ownerId } : null, error: null };
              return { data: null, error: null };
            };
          }
          return (...args: unknown[]) => {
            if (['insert', 'upsert', 'update', 'delete'].includes(prop)) { isSelect = false; rec.op = prop; rec.arg = args[0]; }
            if (['eq', 'neq', 'in', 'is'].includes(prop)) rec.filters.push([prop, String(args[0]), args[1]]);
            return api;
          };
        },
      });
      return api;
    },
    storage: { from: () => ({ list: async () => ({ data: [] }), remove: async () => ({ error: null }) }) },
    auth: { admin: { listUsers: async () => ({ data: { users: opts.authUsers || [] } }) } },
  };
  return db;
}

await ok('LO-12: every tenant table is either wiped by the demo reset or kept on purpose, never both', () => {
  const wiped = DEMO_WIPE_STAGES.flat();
  assert.equal(new Set(wiped).size, wiped.length, 'no table twice in the wipe stages');
  for (const t of wiped) assert.ok(!DEMO_KEEP_TABLES.includes(t), `${t} is both wiped and kept`);
  const all = new Set([...wiped, ...DEMO_KEEP_TABLES]);
  assert.deepEqual([...all].sort(), [...TENANT_TABLES_2026_12_27].sort(), 'the two lists together are exactly the live tenant tables');
  for (const keep of ['settings', 'tenant_members', 'ai_usage', 'grow_payments', 'billing_subscriptions']) assert.ok(DEMO_KEEP_TABLES.includes(keep), keep);
  for (const gone of ['forms', 'push_subscriptions', 'community_posts', 'treatment_results', 'client_photos', 'owner_phones']) assert.ok(wiped.includes(gone), gone);
});

await ok('LO-12: children before the parents their no-action foreign keys point at', () => {
  const stageOf = (t: string) => DEMO_WIPE_STAGES.findIndex((s) => s.includes(t));
  for (const [child, parent] of [
    ['receipt_voids', 'receipts'], ['gift_voucher_ledger', 'gift_vouchers'], ['gift_vouchers', 'receipts'],
    ['product_stock_ledger', 'products'], ['product_stock_ledger', 'receipts'], ['appointments', 'staff_members'],
    ['slot_offers', 'staff_members'], ['membership_redemptions', 'client_memberships'], ['appointments', 'clients'],
  ]) assert.ok(stageOf(child) < stageOf(parent), `${child} (stage ${stageOf(child)}) before ${parent} (stage ${stageOf(parent)})`);
});

await ok('HI-06 / LO-12: the reset only ever deletes the demo tenant, restores its tenants row and owner membership', async () => {
  const owner = '374c3b99-ee29-4c00-a7b7-72f511610bc7';
  const db = recordingDb({ ownerId: owner });
  const now = new Date('2026-12-27T10:00:00Z');
  await resetDemoTenant(db as never, 'cosmetics', now);
  const id = DEMO_TENANT_IDS.cosmetics;
  const deletes = db.ops.filter((o) => o.op === 'delete');
  for (const d of deletes) {
    const scoped = d.filters.find(([f, c]) => f === 'eq' && c === 'tenant_id');
    assert.equal(scoped?.[2], id, `${d.table} delete is scoped to the demo tenant`);
  }
  for (const t of DEMO_WIPE_STAGES.flat()) assert.ok(deletes.some((d) => d.table === t), `${t} wiped`);
  for (const t of DEMO_KEEP_TABLES.filter((x) => x !== 'tenant_members')) assert.ok(!deletes.some((d) => d.table === t), `${t} kept`);
  const tenantUp = db.ops.find((o) => o.table === 'tenants' && o.op === 'upsert');
  assert.ok(tenantUp, 'tenants row upserted');
  const row = tenantUp!.arg as Record<string, unknown>;
  assert.equal(row.id, id); assert.equal(row.owner_id, owner); assert.equal(row.is_demo, true); assert.equal(row.slug, 'demo-cosmetics');
  assert.equal(row.trial_ends_at, new Date(now.getTime() + 30 * 86_400_000).toISOString());
  const member = db.ops.find((o) => o.table === 'tenant_members' && o.op === 'upsert');
  assert.deepEqual(member?.arg, { tenant_id: id, user_id: owner, role: 'owner' });
  const stray = db.ops.find((o) => o.table === 'tenant_members' && o.op === 'delete');
  assert.ok(stray && stray.filters.some(([f, c, v]) => f === 'neq' && c === 'user_id' && v === owner), 'only memberships other than the owner go');
});

await ok('HI-06: the owner is found by the demo auth email when the tenants row is gone', async () => {
  const db = recordingDb({ ownerId: null, authUsers: [{ id: 'u-other', email: 'x@y.z' }, { id: 'u-nails', email: DEMO_AUTH_EMAILS.nails }] });
  await healDemoTenantRows(db as never, 'nails');
  assert.equal((db.ops.find((o) => o.table === 'tenants' && o.op === 'upsert')!.arg as any).owner_id, 'u-nails');
});

await ok('HI-11: the reset puts every editable settings column back to the demo values', async () => {
  for (const field of ['cosmetics', 'nails'] as const) {
    const c = demoCanonicalSettings(field);
    for (const col of SETTINGS_EDITABLE_COLUMNS) {
      if (col === 'business_tax_status_set_at') continue; // an optional column (hand-run migration); not part of the demo look
      assert.ok(col in c, `${field}: ${col} is restored`);
    }
    assert.equal(c.meta_pixel_id, null); assert.equal(c.tiktok_pixel_id, null); assert.equal(c.google_tag_id, null);
    assert.equal(c.review_url, null); assert.equal(c.business_phone, '050-0000000');
    assert.deepEqual(c.business_fields, [field]);
    assert.equal((c.automations as any).onboarding_tour_seen, true, 'no tour in the demo');
    assert.ok(!('feature_flags' in (c.automations as object)), 'platform keys are carried from the stored row, not invented');
  }
  const db = recordingDb({ ownerId: 'o' });
  await resetDemoTenant(db as never, 'nails');
  const up = db.ops.find((o) => o.table === 'settings' && o.op === 'update');
  assert.ok(up && (up.arg as any).google_tag_id === null && (up.arg as any).primary_color === '#C98BA6');
});

await ok('HI-11: settings saves are refused for the demo, before the body is read, in Hebrew with a translation', () => {
  const r = rd('app/api/settings/save/route.ts');
  const guard = r.indexOf('if (isDemoTenantId(tenantId))');
  assert.ok(guard > 0 && guard < r.indexOf('await request.text()'), 'the demo check comes first');
  assert.match(r, /error: 'בדמו אי אפשר לשמור הגדרות'/);
  for (const f of ['lib/i18n/strings/owner.en.json', 'lib/i18n/strings/owner.ar.json']) assert.ok(JSON.parse(rd(f))['בדמו אי אפשר לשמור הגדרות'], f);
});

await ok('HI-12: no sign-out revokes every session of the user (the demo is one shared user)', () => {
  for (const f of ['app/beautyos.jsx', 'app/PhoneGate.tsx', 'app/protocols/read/Reader.tsx']) {
    assert.doesNotMatch(rd(f), /auth\.signOut\(\s*\)/, `${f}: a bare signOut() is global`);
  }
  const app = rd('app/beautyos.jsx');
  assert.equal((app.match(/signOut\(\{ scope: "local" \}\)/g) || []).length, 3);
  assert.match(app, /router\.push\(isDemoTenantId\(settings\?\.tenant_id\) \? "\/demo" : "\/login"\)/, 'in the demo, logging out just leaves the demo');
});

await ok('MD-03: another instance\'s hits, reported by the shared counter, block here too', async () => {
  const store = new Map<string, number>();
  const counter: SharedCounter = async (key, windowMs) => {
    store.set(key, (store.get(key) || 0) + 1);
    return { count: store.get(key)!, resetAt: Date.now() + windowMs };
  };
  __setSharedCounterForTests(counter);
  try {
    const rule = { limit: 3, windowMs: 60_000 };
    const key = 'shared-test:ip:10.0.0.1';
    // Seven hits already counted by other instances.
    store.set(sharedKeyOf(key), 7);
    assert.equal(hit(key, rule).ok, true, 'the first local hit is decided locally, at once');
    await __flushSharedForTests();
    const v = hit(key, rule);
    assert.equal(v.ok, false, 'the next one sees the shared total (8, then 9) and is refused');
    assert.equal(v.first, true, 'and is the one block event of the window');
    assert.equal(hit(key, rule).first, false);
    assert.ok(!sharedKeyOf(key).includes('10.0.0.1') && sharedKeyOf(key).startsWith('shared-test:'), 'no IP leaves the process');
  } finally { __setSharedCounterForTests(null); }
});

await ok('MD-03: a shared counter that fails (migration not run) leaves the in-memory limiter working', async () => {
  let calls = 0;
  __setSharedCounterForTests(async () => { calls++; throw new Error('function public.rate_limit_hit does not exist'); });
  const errors = console.error; console.error = () => {};
  try {
    const rule = { limit: 2, windowMs: 60_000 };
    assert.equal(hit('fail-test:k', rule).ok, true);
    await __flushSharedForTests();
    assert.equal(hit('fail-test:k', rule).ok, true);
    assert.equal(hit('fail-test:k', rule).ok, false, 'memory still counts');
    assert.equal(calls, 1, 'after a failure the shared counter is off for a while: no RPC on every request');
  } finally { console.error = errors; __setSharedCounterForTests(null); }
});

await ok('MD-03: the migration: a table, an atomic SECURITY DEFINER increment, service_role only', () => {
  const sql = rd('supabase/migrations/rate_limit_counters_2026-12-27.sql');
  assert.match(sql.split('\n')[0], /^-- STATUS: (WRITTEN, NOT RUN|APPLIED |DOCUMENTATION ONLY)/);
  assert.match(sql, /on conflict \(key, window_start\) do update set hits = c\.hits \+ excluded\.hits/);
  assert.match(sql, /security definer/); assert.match(sql, /set search_path = ''/);
  assert.match(sql, /revoke all on function public\.rate_limit_hit\(text, integer, integer\) from public, anon, authenticated;/);
  assert.match(sql, /grant execute on function public\.rate_limit_hit\(text, integer, integer\) to service_role;/);
  assert.match(rd('lib/rateLimit.ts'), /rpc\('rate_limit_hit', \{ p_key: key, p_window_ms: windowMs \}\)/);
});

await ok('MD-15: the demo link is rate limited per address on the shared limiter', () => {
  assert.ok(RATE_POLICIES['demo-session'], 'policy exists');
  const r = rd('app/demo/[field]/route.ts');
  assert.ok(r.indexOf("checkIpLimit(request, 'demo-session')") > 0 && r.indexOf("checkIpLimit(request, 'demo-session')") < r.indexOf('await admin.auth.admin.generateLink'), 'checked before a session is minted');
  assert.match(r, /\/demo\?error=busy/);
  assert.match(rd('app/demo/page.tsx'), /busy: '/);
  const req = () => new Request('https://x/demo/cosmetics', { headers: { 'x-real-ip': '203.0.113.77' } });
  let blocked = 0;
  for (let i = 0; i < RATE_POLICIES['demo-session'].perIp.limit + 2; i++) if (checkIpLimit(req(), 'demo-session')) blocked++;
  assert.equal(blocked, 2);
});

await ok('MD-13: a result photo value maps to its bucket and path, only inside her results folder', () => {
  const T = 't1';
  assert.deepEqual(resultPhotoRef(T, `${T}/results/after_x.jpg`), { bucket: 'client-images', path: `${T}/results/after_x.jpg` });
  assert.deepEqual(resultPhotoRef(T, `https://p.supabase.co/storage/v1/object/public/community-images/${T}/results/after_x.jpg?v=1`), { bucket: 'community-images', path: `${T}/results/after_x.jpg` });
  for (const bad of ['', null, `t2/results/a.jpg`, `${T}/clients/c/a.jpg`, `${T}/results/../x`, 'https://evil.example/a.jpg', `https://p.supabase.co/storage/v1/object/public/community-images/t2/results/a.jpg`]) {
    assert.equal(resultPhotoRef(T, bad), null, String(bad));
  }
});

await ok('HI-07 / HI-08: client-images: authenticated only, her own folder, read and delete too, size and type limits', () => {
  const sql = rd('supabase/migrations/client_images_tenant_folder_2026-12-27.sql');
  assert.match(sql.split('\n')[0], /^-- STATUS: (WRITTEN, NOT RUN|APPLIED |DOCUMENTATION ONLY)/);
  assert.match(sql, /drop policy if exists "allow upload to client-images" on storage\.objects;/);
  for (const cmd of ['insert', 'select', 'delete']) assert.match(sql, new RegExp(`for ${cmd} to authenticated`));
  assert.equal((sql.match(/\(storage\.foldername\(name\)\)\[1\] = \(select public\.get_user_tenant_id\(\)\)::text/g) || []).length, 3);
  assert.match(sql, /file_size_limit = 209715200/);
  // Every content type the app uploads into client-images is allowed (a refused type would break a working upload).
  for (const t of ['image/jpeg', 'image/png', 'video/mp4', 'video/webm', 'video/quicktime']) assert.ok(sql.includes(`'${t}'`), t);
  // Every browser upload into the private bucket puts the business id first.
  assert.match(rd('lib/clientImages.js'), /return `\$\{tenantId\}\/clients\/\$\{clientId\}\/\$\{filename\}`;/);
  for (const [f, re] of [
    ['app/ResultsManager.jsx', /const path = `\$\{tenantId\}\/results\//],
    ['app/design/exportPng.js', /const path = `\$\{tenantId\}\/designs\//],
    ['app/design/contentMedia.js', /const path = `\$\{tenantId\}\/content\//],
    ['app/CampaignTemplateWizard.jsx', /const path = `\$\{tenantId\}\/ads\//],
  ] as const) assert.match(rd(f), re, f);
});

await ok('HI-06 / LO-09 / LO-11: the other migrations are written, not run, and say what they do', () => {
  const t = rd('supabase/migrations/tenant_rows_locked_2026-12-27.sql');
  assert.match(t.split('\n')[0], /^-- STATUS: (WRITTEN, NOT RUN|APPLIED |DOCUMENTATION ONLY)/);
  assert.match(t, /revoke insert on table public\.tenants from authenticated, anon;/);
  assert.match(t, /revoke insert, update, delete, truncate on table public\.tenant_members from authenticated, anon;/);
  assert.match(t, /as restrictive for update to authenticated/);
  const l9 = rd('supabase/migrations/revoke_anon_billing_service_prices_2026-12-27.sql');
  assert.match(l9.split('\n')[0], /^-- STATUS: (WRITTEN, NOT RUN|APPLIED |DOCUMENTATION ONLY)/);
  assert.match(l9, /revoke all on table public\.billing_recurring_addons from anon;/);
  assert.match(l9, /revoke all on table public\.service_prices from anon;/);
  const l11 = rd('supabase/migrations/live_policies_snapshot_2026-12-27.sql');
  assert.match(l11.split('\n')[0], /^-- STATUS: (WRITTEN, NOT RUN|APPLIED |DOCUMENTATION ONLY)/);
  for (const p of ['tenants_select_own', 'tenants_insert_authenticated', 'tenants_update_owner', 'tenants_delete_owner', 'tenant_members_select_same_tenant', 'tenant_members_insert_owner', 'tenant_members_update_owner', 'tenant_members_delete_owner', 'community-images tenant insert']) {
    assert.ok(l11.includes(`create policy ${p} `) || l11.includes(`create policy "${p}" `), p);
  }
  assert.ok(!/^create policy "allow upload to client-images"/m.test(l11), 'the open upload policy is only recorded, never re-created');
  // No migration written today drops a table or deletes business rows.
  for (const f of ['tenant_rows_locked', 'client_images_tenant_folder', 'rate_limit_counters', 'revoke_anon_billing_service_prices', 'live_policies_snapshot']) {
    const s = rd(`supabase/migrations/${f}_2026-12-27.sql`).split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
    assert.doesNotMatch(s, /\bdrop table\b|\btruncate\b(?! on)|delete from public\.(?!rate_limit_counters)/i, f);
  }
});

console.log(`test-audit-2026-12-27-demo-storage: ${n} ok`);
