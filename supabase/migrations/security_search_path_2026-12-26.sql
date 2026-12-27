-- STATUS: APPLIED 2026-12-27 (owner approved). Verified live: all 13 functions have a fixed search_path.

-- security_search_path_2026-12-26.sql
--
-- Pin search_path on every public function that still has a role-mutable one.
--
-- ── What this fixes ────────────────────────────────────────────────────────
-- Supabase advisor 0011 (function_search_path_mutable), read 2026-12-26, lists 13 functions in public with no
-- search_path of their own (pg_proc.proconfig is null). Such a function resolves unqualified names through the
-- CALLER's search_path, so a role that can create objects in a schema earlier on that path can shadow a table or
-- function the body names. Two of the 13 are SECURITY DEFINER (get_user_tenant_id, set_tenant_id), where that is the
-- classic privilege-escalation shape; the rest are triggers and one invoker helper, pinned for the same hygiene.
--
-- ── Why `public, pg_temp` and not '' ────────────────────────────────────────
-- Read from pg_proc.prosrc on 2026-12-26: increment_page_lead_count() updates the UNQUALIFIED `facebook_pages`, so an
-- empty search_path would break the lead counter. Every other body already qualifies public.* / auth.* or names no
-- table at all. `public, pg_temp` (pg_temp last) is the same setting the repo's other functions carry
-- (claim_tenant_slug, handle_new_user, get_public_page, ...), and auth.uid() is schema-qualified everywhere it is used.
--
-- ── What changes in behaviour ──────────────────────────────────────────────
-- Nothing a caller can see: ALTER FUNCTION ... SET only adds a per-call setting. It does not change the body, the
-- owner, the grants or SECURITY DEFINER/INVOKER. One side effect, accepted: a LANGUAGE sql function with a SET clause
-- is never inlined by the planner. Of the 13 only ai_usage_month_spend() is an inlinable invoker SQL function, and it
-- is called once per AI request from a service-role route, not inside RLS. get_user_tenant_id() is SECURITY DEFINER,
-- which already prevents inlining, so the RLS policies that call it plan exactly as before.
--
-- No data is read, written or deleted. Idempotent: re-running sets the same value.

begin;

alter function public.get_user_tenant_id()                                         set search_path = public, pg_temp;
alter function public.set_tenant_id()                                              set search_path = public, pg_temp;
alter function public.increment_page_lead_count()                                  set search_path = public, pg_temp;
alter function public.update_facebook_pages_updated_at()                           set search_path = public, pg_temp;
alter function public.appointments_sync_start_minute()                             set search_path = public, pg_temp;
alter function public.packages_used_is_derived()                                   set search_path = public, pg_temp;
alter function public.reviews_content_is_immutable()                               set search_path = public, pg_temp;
alter function public.treatment_results_stamp()                                    set search_path = public, pg_temp;
alter function public.ai_usage_month_spend(uuid, timestamp with time zone, numeric) set search_path = public, pg_temp;
alter function public.treatment_results_client_same_tenant()                       set search_path = public, pg_temp;
alter function public.receipts_client_same_tenant()                                set search_path = public, pg_temp;
alter function public.client_memberships_consent_frozen()                          set search_path = public, pg_temp;
alter function public.staff_members_owner_guard()                                  set search_path = public, pg_temp;

commit;

-- ═══════════════════════════════════════════════════════════════════════════
-- VERIFY (read-only)
-- ═══════════════════════════════════════════════════════════════════════════

-- (a) No function in public is left without its own search_path. Expect: 0 rows.
select p.oid::regprocedure as fn
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prokind = 'f'
  and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%');

-- (b) The 13 carry exactly the value set above. Expect: 13 rows, every one `search_path=public, pg_temp`.
select p.oid::regprocedure as fn, p.proconfig
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('get_user_tenant_id', 'set_tenant_id', 'increment_page_lead_count',
                    'update_facebook_pages_updated_at', 'appointments_sync_start_minute', 'packages_used_is_derived',
                    'reviews_content_is_immutable', 'treatment_results_stamp', 'ai_usage_month_spend',
                    'treatment_results_client_same_tenant', 'receipts_client_same_tenant',
                    'client_memberships_consent_frozen', 'staff_members_owner_guard')
order by 1;

-- (c) Nothing else moved: SECURITY DEFINER stays on exactly the two that had it. Expect: 2 rows,
--     get_user_tenant_id and set_tenant_id, prosecdef = true.
select p.proname, p.prosecdef
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('get_user_tenant_id', 'set_tenant_id')
order by 1;

-- (d) The advisor agrees: re-run get_advisors(security) and expect no `function_search_path_mutable` finding.
