-- STATUS: DOCUMENTATION ONLY (not run 2026-12-28): mirrors the live policies; the grants revoked today make the tenants insert/delete policies inert.
--
-- live_policies_snapshot_2026-12-27.sql  (audit 2026-12-27, LO-11)
--
-- Policies that exist in production but were never written into a file in this repo (drift). Read from pg_policies on
-- 2026-12-27 (read-only) and written here in idempotent form (drop if exists + create), exactly as they are live, so the
-- repo describes the database again. Running this file re-creates the same policies; it grants nothing.
--
-- Not re-created here on purpose:
--   storage "allow upload to client-images" (INSERT, role PUBLIC, WITH CHECK bucket_id = 'client-images'): live until
--     client_images_tenant_folder_2026-12-27.sql replaces it with three tenant-folder policies. Recorded only so the history
--     is complete:
--       create policy "allow upload to client-images" on storage.objects for insert to public
--         with check (bucket_id = 'client-images'::text);
--
-- Notes on what is captured:
--   tenants_delete_owner: live, but DELETE was revoked from authenticated on 2026-12-27 (tenants_no_client_delete_2026-12-27.sql),
--     so it can never apply. Kept to match the database.
--   tenants_insert_authenticated, tenant_members_insert/update/delete_owner: live, but their grants are revoked by
--     tenant_rows_locked_2026-12-27.sql, so they can never apply either. Kept to match the database.
--   tenants_select_own and tenants_insert_authenticated also appear in older files; the live text (with the (select ...)
--     init-plan wrapping from rls_initplan_and_fk_indexes_2026-12-26.sql) is the one below.
--
-- Run order: AFTER tenant_rows_locked_2026-12-27.sql and client_images_tenant_folder_2026-12-27.sql (it does not touch
-- what they add).
-- Risk: none expected (same definitions as live). Verify queries at the bottom compare with pg_policies.

begin;

-- ── public.tenants ──
drop policy if exists tenants_select_own on public.tenants;
create policy tenants_select_own on public.tenants for select to authenticated
  using ((id = (select public.get_user_tenant_id())) or (owner_id = (select auth.uid())));

drop policy if exists tenants_insert_authenticated on public.tenants;
create policy tenants_insert_authenticated on public.tenants for insert to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists tenants_update_owner on public.tenants;
create policy tenants_update_owner on public.tenants for update to authenticated
  using (public.is_tenant_owner(id)) with check (public.is_tenant_owner(id));

drop policy if exists tenants_delete_owner on public.tenants;
create policy tenants_delete_owner on public.tenants for delete to authenticated
  using (public.is_tenant_owner(id));

-- ── public.tenant_members ──
drop policy if exists tenant_members_select_same_tenant on public.tenant_members;
create policy tenant_members_select_same_tenant on public.tenant_members for select to authenticated
  using (public.is_tenant_member(tenant_id));

drop policy if exists tenant_members_insert_owner on public.tenant_members;
create policy tenant_members_insert_owner on public.tenant_members for insert to authenticated
  with check (public.is_tenant_owner(tenant_id));

drop policy if exists tenant_members_update_owner on public.tenant_members;
create policy tenant_members_update_owner on public.tenant_members for update to authenticated
  using (public.is_tenant_owner(tenant_id)) with check (public.is_tenant_owner(tenant_id));

drop policy if exists tenant_members_delete_owner on public.tenant_members;
create policy tenant_members_delete_owner on public.tenant_members for delete to authenticated
  using (public.is_tenant_owner(tenant_id));

-- ── storage.objects: the public community bucket ──
drop policy if exists "community-images tenant insert" on storage.objects;
create policy "community-images tenant insert" on storage.objects for insert to authenticated
  with check ((bucket_id = 'community-images'::text) and ((storage.foldername(name))[1] = (public.get_user_tenant_id())::text));

commit;

-- ── verify: every policy above is live with the same text ──
-- select schemaname, tablename, policyname, permissive, roles::text, cmd, qual, with_check from pg_policies
--  where (schemaname='public' and tablename in ('tenants','tenant_members')) or schemaname='storage'
--  order by 1,2,3;
--   -> tenants: tenants_delete_owner, tenants_demo_no_update (RESTRICTIVE, from tenant_rows_locked), tenants_insert_authenticated,
--      tenants_select_own, tenants_update_owner; tenant_members: _delete_owner, _insert_owner, _select_same_tenant, _update_owner;
--      storage: client-images tenant delete/insert/read (from client_images_tenant_folder), community-images tenant insert.
