-- STATUS: APPLIED 2026-12-28. Verified: demo owner logs one row per 10 min (rolled back), anon cannot execute, no insert grant.
--
-- health_access_log_2026-12-28.sql  (Privacy Protection Law, Amendment 13 - access log for health data)
--
-- ── What this adds ─────────────────────────────────────────────────────────
-- A record of every time someone in the business views a client's health data in the dashboard:
--   who (user id + the email on her session), which client, which business, what kind of data, when.
--   kind:  'health_fields'  allergies / medical conditions on the client card or the edit form
--          'allergies'      the allergy line on the "next client" card before an appointment
--          'health_form'    the answers of a signed form (health declaration, consent) - ref_id is the form id
--
-- ── Who can do what ────────────────────────────────────────────────────────
--   * RLS on. The business OWNER (is_tenant_owner) can SELECT her own business's rows. Staff cannot read the log.
--   * Nobody can INSERT, UPDATE or DELETE directly: authenticated has SELECT only, anon has nothing.
--   * Rows are written only by log_health_access(client_id, kind, ref_id), SECURITY DEFINER, which takes the user from
--     auth.uid(), the business from get_user_tenant_id() (the same function every RLS policy uses), and refuses unless
--     the client belongs to that business. The browser cannot choose the tenant, the user or the time.
--   * It also skips a duplicate of the same (user, client, kind) within 10 minutes, as a second line behind the
--     browser's own debounce (lib/healthAccessLog.js).
--
-- ── Risk ───────────────────────────────────────────────────────────────────
-- Additive only: a new table, two indexes, one function. Touches no existing row, policy or grant. The dashboard code
-- works with or without it (a missing function is skipped after one console.warn; the "who viewed" panel stays hidden
-- while the table does not exist). Rolling back = drop function public.log_health_access(uuid, text, uuid);
-- drop table public.health_access_log;  (after asking her: it deletes the log.)
--
-- Retention: rows are kept; nothing here deletes them. A retention policy (e.g. 24 months) is a separate decision.

create table if not exists public.health_access_log (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  client_id     uuid,           -- no FK: erasing a client (app/api/clients/erase) must not erase the record that she was viewed
  user_id       uuid not null,
  viewer_email  text,
  kind          text not null check (kind in ('health_fields', 'allergies', 'health_form')),
  ref_id        uuid,
  created_at    timestamptz not null default now()
);

create index if not exists health_access_log_tenant_created_idx on public.health_access_log (tenant_id, created_at desc);
create index if not exists health_access_log_client_created_idx on public.health_access_log (client_id, created_at desc);

alter table public.health_access_log enable row level security;

revoke all on public.health_access_log from public, anon, authenticated;
grant select on public.health_access_log to authenticated;

drop policy if exists health_access_log_owner_select on public.health_access_log;
create policy health_access_log_owner_select on public.health_access_log
  for select to authenticated
  using (public.is_tenant_owner(tenant_id));

create or replace function public.log_health_access(p_client_id uuid, p_kind text, p_ref_id uuid default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid    uuid := auth.uid();
  v_tenant uuid;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if p_kind is null or p_kind not in ('health_fields', 'allergies', 'health_form') then
    raise exception 'unknown kind' using errcode = '22023';
  end if;

  v_tenant := public.get_user_tenant_id();
  if v_tenant is null then
    raise exception 'no business' using errcode = '42501';
  end if;
  if not exists (select 1 from public.tenant_members m where m.user_id = v_uid and m.tenant_id = v_tenant) then
    raise exception 'not a member' using errcode = '42501';
  end if;
  if p_client_id is null or not exists (select 1 from public.clients c where c.id = p_client_id and c.tenant_id = v_tenant) then
    raise exception 'client not in this business' using errcode = '42501';
  end if;

  -- Same viewer, same client, same kind, within 10 minutes: already recorded.
  if exists (
    select 1 from public.health_access_log l
     where l.client_id = p_client_id and l.user_id = v_uid and l.kind = p_kind
       and l.created_at > now() - interval '10 minutes'
  ) then
    return;
  end if;

  insert into public.health_access_log (tenant_id, client_id, user_id, viewer_email, kind, ref_id)
  values (v_tenant, p_client_id, v_uid, nullif(auth.jwt() ->> 'email', ''), p_kind, p_ref_id);
end;
$$;

revoke all on function public.log_health_access(uuid, text, uuid) from public, anon;
grant execute on function public.log_health_access(uuid, text, uuid) to authenticated;

-- ── Verify (run after) ─────────────────────────────────────────────────────
-- 1. RLS is on:                       expect relrowsecurity = true
-- select relrowsecurity from pg_class where oid = 'public.health_access_log'::regclass;
--
-- 2. Table grants: authenticated has SELECT only, anon nothing.   expect exactly one row: authenticated | SELECT
-- select grantee, privilege_type from information_schema.role_table_grants
--  where table_schema = 'public' and table_name = 'health_access_log' and grantee in ('anon', 'authenticated') order by 1, 2;
--
-- 3. The function: SECURITY DEFINER, executable by authenticated, not by anon.   expect t | t | f
-- select p.prosecdef,
--        has_function_privilege('authenticated', 'public.log_health_access(uuid, text, uuid)', 'execute'),
--        has_function_privilege('anon', 'public.log_health_access(uuid, text, uuid)', 'execute')
--   from pg_proc p where p.oid = 'public.log_health_access(uuid, text, uuid)'::regprocedure;
--
-- 4. The policy is SELECT-only and owner-scoped.   expect one row: health_access_log_owner_select | SELECT
-- select policyname, cmd from pg_policies where schemaname = 'public' and tablename = 'health_access_log';
--
-- 5. The index on (tenant_id, created_at) exists.   expect 1
-- select count(*) from pg_indexes where schemaname = 'public' and tablename = 'health_access_log'
--    and indexname = 'health_access_log_tenant_created_idx';
--
-- 6. Smoke (on the DEMO tenant only, signed in as its owner in the dashboard): open a client card that has allergies,
--    then:  select kind, viewer_email, created_at from public.health_access_log
--            where tenant_id = '<demo tenant id>' order by created_at desc limit 5;
--    expect one 'health_fields' row; reopening the card within 10 minutes adds none.
