-- STATUS: APPLIED 2026-12-27 (owner approved). Verified live: anon can execute exactly the 7 public get_* functions; authenticated kept every grant.

-- security_anon_execute_2026-12-26.sql
--
-- Take EXECUTE away from `anon` (and from PUBLIC, through which most of these reach anon) on every SECURITY DEFINER
-- function in public that no logged-out caller uses. The seven functions the public pages call stay as they are.
--
-- ── What was read, 2026-12-26 (read-only) ──────────────────────────────────
-- pg_proc + has_function_privilege('anon', oid, 'EXECUTE'): 24 SECURITY DEFINER functions in public are executable by
-- anon (Supabase advisor 0028 lists the same 24). For each, the code was searched for supabase.rpc('<name>') and the
-- database for every other way anon could reach it:
--   * RLS policies whose role list includes anon or PUBLIC and that call one of them: only on tables where anon holds
--     NO table privilege at all (advisor_messages, campaigns, campaign_posts, community_posts, expenses,
--     facebook_groups, post_performance, skin_scans, auto_reminders_log, client_photos, treatment_protocols), so an anon
--     query is refused before the policy runs. No anon-readable table or storage policy calls any of them.
--   * Views: none in public calls any of them.
--   * Other functions: only SECURITY DEFINER ones call them (academy_has_grant, claim_tenant_slug, is_tenant_active,
--     set_tenant_id, platform_tenant_metrics), which run as their owner, so the caller's EXECUTE is not consulted.
--   * Trigger functions (13 of the 24): fired by the trigger, never through PostgREST. PostgreSQL checks EXECUTE on a
--     trigger function when the trigger is CREATED, not when it fires, and calling one as an RPC fails anyway
--     ("trigger functions can only be called as triggers"). handle_new_user fires on auth.users as the auth service.
--
-- KEEP (a logged-out page calls it with the anon key; file:line as of this commit):
--   get_public_branding(uuid)        lib/branding.js:307 via app/[slug]/page.tsx:111, app/BookingPage.jsx:532, lib/og/tenantOg.tsx:54
--   get_public_page(text)            lib/publicPage.js:32 via app/[slug]/page.tsx:78
--   get_public_results(uuid)         app/[slug]/page.tsx:191
--   get_public_reviews(uuid)         app/[slug]/page.tsx:178
--   get_public_services(uuid)        lib/publicServices.js:37 via app/[slug]/page.tsx:120, app/BookingPage.jsx:533
--   get_public_tenant_by_slug(text)  app/[slug]/page.tsx:96, app/[slug]/gift/page.tsx:37, lib/og/tenantOg.tsx:47
--   get_tenant_pixels(uuid)          lib/tenantPixels.ts:16 (anon key client)
--
-- REVOKE (no anon caller): the 17 below.
--   get_user_tenant_id / is_tenant_active are called from code only through the signed-in session client
--   (app/api/**, app/usePlanState.js:31, app/PlanBlockedScreen.jsx:102, lib/planGuard.ts:60, app/protocols/read/*).
--   For anon both already answer "no tenant" / fail open; after this an anon call errors, and every caller already
--   treats an error exactly like null (checked: `if (!tenantId) return`, planGuard fails open on error).
--   tenant_effective_status(uuid) has no rpc caller at all; it is used inside is_tenant_active and
--   platform_tenant_metrics (both SECURITY DEFINER). It answered any tenant's plan status to anyone: a small leak.
--
-- ── Why authenticated is granted back ──────────────────────────────────────
-- Most of these reach authenticated ONLY through the PUBLIC grant (proacl default). Revoking PUBLIC alone would take
-- get_user_tenant_id away from signed-in users, and with it nearly every RLS policy in the product. So each revoke is
-- followed by an explicit grant to authenticated and service_role for every function they could execute before. This
-- migration narrows anon and nothing else. (tenant_effective_status: authenticated could not execute it before and
-- still cannot.)
--
-- No data is read, written or deleted. Idempotent.

begin;

-- ── trigger functions ──────────────────────────────────────────────────────
revoke execute on function public.appointments_staff_check()             from public, anon;
revoke execute on function public.client_memberships_on_client_delete()  from public, anon;
revoke execute on function public.gift_voucher_ledger_same_tenant()      from public, anon;
revoke execute on function public.gift_vouchers_same_tenant()            from public, anon;
revoke execute on function public.handle_new_user()                      from public, anon;
revoke execute on function public.loyalty_client_same_tenant()           from public, anon;
revoke execute on function public.loyalty_redemption_same_tenant()       from public, anon;
revoke execute on function public.packages_sync_used()                   from public, anon;
revoke execute on function public.product_stock_ledger_same_tenant()     from public, anon;
revoke execute on function public.products_keep_tenant()                 from public, anon;
revoke execute on function public.set_tenant_id()                        from public, anon;

grant execute on function public.appointments_staff_check()             to authenticated, service_role;
grant execute on function public.client_memberships_on_client_delete()  to authenticated, service_role;
grant execute on function public.gift_voucher_ledger_same_tenant()      to authenticated, service_role;
grant execute on function public.gift_vouchers_same_tenant()            to authenticated, service_role;
grant execute on function public.handle_new_user()                      to authenticated, service_role;
grant execute on function public.loyalty_client_same_tenant()           to authenticated, service_role;
grant execute on function public.loyalty_redemption_same_tenant()       to authenticated, service_role;
grant execute on function public.packages_sync_used()                   to authenticated, service_role;
grant execute on function public.product_stock_ledger_same_tenant()     to authenticated, service_role;
grant execute on function public.products_keep_tenant()                 to authenticated, service_role;
grant execute on function public.set_tenant_id()                        to authenticated, service_role;

-- ── membership / plan helpers (signed-in callers and RLS only) ─────────────
revoke execute on function public.get_user_tenant_id()                   from public, anon;
revoke execute on function public.is_tenant_active()                     from public, anon;
revoke execute on function public.is_tenant_admin_or_owner(uuid)         from public, anon;
revoke execute on function public.is_tenant_member(uuid)                 from public, anon;
revoke execute on function public.is_tenant_owner(uuid)                  from public, anon;
revoke execute on function public.tenant_effective_status(uuid)          from public, anon;

grant execute on function public.get_user_tenant_id()                   to authenticated, service_role;
grant execute on function public.is_tenant_active()                     to authenticated, service_role;
grant execute on function public.is_tenant_admin_or_owner(uuid)         to authenticated, service_role;
grant execute on function public.is_tenant_member(uuid)                 to authenticated, service_role;
grant execute on function public.is_tenant_owner(uuid)                  to authenticated, service_role;
grant execute on function public.tenant_effective_status(uuid)          to service_role;

commit;

-- ═══════════════════════════════════════════════════════════════════════════
-- VERIFY (read-only)
-- ═══════════════════════════════════════════════════════════════════════════

-- (a) The SECURITY DEFINER functions anon can still execute are exactly the seven the public pages call.
--     Expect 7 rows: get_public_branding, get_public_page, get_public_results, get_public_reviews,
--     get_public_services, get_public_tenant_by_slug, get_tenant_pixels.
select p.oid::regprocedure as fn
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'EXECUTE')
order by 1;

-- (b) Signed-in users lost nothing. Expect 16 rows, every one auth_exec = true (all revoked functions except
--     tenant_effective_status), and service_exec = true on all 17.
select p.proname,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_exec,
       has_function_privilege('service_role', p.oid, 'EXECUTE')  as service_exec
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('appointments_staff_check', 'client_memberships_on_client_delete', 'gift_voucher_ledger_same_tenant',
                    'gift_vouchers_same_tenant', 'handle_new_user', 'loyalty_client_same_tenant',
                    'loyalty_redemption_same_tenant', 'packages_sync_used', 'product_stock_ledger_same_tenant',
                    'products_keep_tenant', 'set_tenant_id', 'get_user_tenant_id', 'is_tenant_active',
                    'is_tenant_admin_or_owner', 'is_tenant_member', 'is_tenant_owner', 'tenant_effective_status')
order by 1;

-- (c) The public booking page still resolves as anon (pick the DEMO tenant's slug, never a real one):
--     set role anon; select * from public.get_public_tenant_by_slug('<demo-slug>'); reset role;
--     Expect: one row (id, name). And `set role anon; select public.get_user_tenant_id();` now raises
--     "permission denied for function get_user_tenant_id".

-- (d) After running, test signup on a NEW test email (handle_new_user) and one booking on the demo tenant's /book page,
--     then re-run get_advisors(security): anon_security_definer_function_executable should list only the seven above.
