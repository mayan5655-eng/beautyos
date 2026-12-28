-- STATUS: APPLIED 2026-12-28 (owner pre-approved). Verified live: grants, storage policies, bucket limits, rate_limit_hit.
--
-- tenant_rows_locked_2026-12-27.sql  (audit 2026-12-27, HI-06)
--
-- Read live 2026-12-27 (read-only):
--   public.tenants         authenticated holds INSERT (table level, every column incl. plan_status, paid_until, slug,
--                          is_demo, owner_id), plus UPDATE on the single column `name`. Policy tenants_insert_authenticated
--                          (WITH CHECK owner_id = auth.uid()) lets any signed-in user create a "business" with a paid plan
--                          and take any free slug. 0 such rows exist today.
--   public.tenant_members  authenticated holds INSERT, UPDATE, DELETE, TRUNCATE; policies tenant_members_delete_owner /
--                          _update_owner / _insert_owner (is_tenant_owner(tenant_id)). /demo/<field> hands every visitor the
--                          demo OWNER session, so one visitor could delete or demote the demo owner's membership row and take
--                          the demo down for everybody, or add a stranger's user id as a member of the demo.
--
-- Who writes these rows, checked in code and in the database:
--   tenants        handle_new_user (SECURITY DEFINER trigger on auth.users) creates the row at signup; the admin route
--                  (app/api/admin/tenants) and the demo provisioning/reset use the service role. No browser or session code
--                  inserts a tenant (grep: .from('tenants').insert|upsert -> only scripts/provision-demo-tenants.ts, service
--                  role). The onboarding rename (app/onboarding/page.tsx: update({ name })) keeps its column grant.
--   tenant_members handle_new_user (SECURITY DEFINER) inserts the owner row. No app code inserts, updates or deletes
--                  tenant_members with a session (team members live in staff_members, app/api/team uses the service role).
--                  So nothing a real business does today needs these privileges.
--
-- What this does (no row is read, changed or deleted):
--   1. revoke INSERT on public.tenants from authenticated and anon (table level and every column level grant).
--   2. revoke INSERT, UPDATE, DELETE, TRUNCATE on public.tenant_members from authenticated and anon (same).
--   3. a RESTRICTIVE policy: no session may UPDATE the demo tenants' rows (the `name` grant would otherwise still let a
--      visitor rename the public demo until the nightly reset).
-- The permissive policies stay in place (LO-11 snapshot documents them); without the grants they can never apply.
-- SECURITY DEFINER functions run as their owner and are not affected.
--
-- Risk: low. If some future screen needs to add a team member to tenant_members from the browser, it must go through a
-- server route with the service role (as every other privileged write does) or this grant has to be given back on purpose.
-- Rollback: grant insert on public.tenants to authenticated; grant insert, update, delete on public.tenant_members to authenticated;
--           drop policy tenants_demo_no_update on public.tenants;

begin;

revoke insert on table public.tenants from authenticated, anon;
revoke insert, update, delete, truncate on table public.tenant_members from authenticated, anon;

-- Column-level grants are separate ACL entries that a table-level REVOKE leaves behind: remove them too.
do $$
declare c record;
begin
  for c in select attname from pg_attribute where attrelid = 'public.tenants'::regclass and attnum > 0 and not attisdropped loop
    execute format('revoke insert (%I) on table public.tenants from authenticated, anon', c.attname);
  end loop;
  for c in select attname from pg_attribute where attrelid = 'public.tenant_members'::regclass and attnum > 0 and not attisdropped loop
    execute format('revoke insert (%I), update (%I) on table public.tenant_members from authenticated, anon', c.attname, c.attname);
  end loop;
end $$;

drop policy if exists tenants_demo_no_update on public.tenants;
create policy tenants_demo_no_update on public.tenants
  as restrictive for update to authenticated
  using (id not in ('00000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000002'::uuid))
  with check (id not in ('00000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000002'::uuid));

commit;

-- ── verify ──────────────────────────────────────────────────────────────────
-- 1. no INSERT on tenants; no INSERT/UPDATE/DELETE/TRUNCATE on tenant_members, for authenticated or anon -> 0 rows
-- select table_name, grantee, privilege_type from information_schema.role_table_grants
--  where table_schema='public' and grantee in ('authenticated','anon')
--    and ((table_name='tenants' and privilege_type='INSERT')
--      or (table_name='tenant_members' and privilege_type in ('INSERT','UPDATE','DELETE','TRUNCATE')));
-- select table_name, grantee, privilege_type, column_name from information_schema.column_privileges
--  where table_schema='public' and grantee in ('authenticated','anon')
--    and ((table_name='tenants' and privilege_type='INSERT')
--      or (table_name='tenant_members' and privilege_type in ('INSERT','UPDATE')));            -> 0 rows
-- 2. what must survive: SELECT on both for authenticated, UPDATE(name) on tenants -> rows present
-- select table_name, privilege_type, column_name from information_schema.column_privileges
--  where table_schema='public' and grantee='authenticated' and table_name in ('tenants','tenant_members')
--    and (privilege_type='SELECT' and column_name in ('id','tenant_id','user_id') or privilege_type='UPDATE');
-- 3. the restrictive policy exists
-- select policyname, permissive, cmd from pg_policies where schemaname='public' and tablename='tenants' and policyname='tenants_demo_no_update';
-- 4. the demo still opens: both demo tenants have their owner row
-- select tenant_id, role from public.tenant_members
--  where tenant_id in ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002');   -> 2 rows, role owner
