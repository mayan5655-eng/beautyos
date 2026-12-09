-- supabase/tests/protocol_book_unlocked_security.sql
--
-- Proves a business owner cannot unlock the full Protocol Book from the browser. Runs against a THROWAWAY local Postgres
-- (never Supabase, never a real tenant): it builds a minimal stand-in for public.tenants with the same grants the trial gate
-- leaves (trial-gate-policies.sql section 2), applies supabase/migrations/add_protocol_book_unlocked.sql TWICE (idempotent),
-- and checks every path. Any failed check raises and psql exits non-zero (ON_ERROR_STOP).
--
--   createdb pbtest && psql -v ON_ERROR_STOP=1 -d pbtest -f supabase/tests/protocol_book_unlocked_security.sql
--
-- The roles authenticated / anon / service_role mirror Supabase's.
\set ON_ERROR_STOP 1
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

drop table if exists public.tenants cascade;
create table public.tenants (id uuid primary key, name text, plan_status text default 'trial');
grant select, insert on public.tenants to authenticated;
grant all on public.tenants to service_role;
-- The trial gate's state: she may rename her business and nothing else.
revoke update on public.tenants from authenticated, anon;
grant update (name) on public.tenants to authenticated;
insert into public.tenants (id, name) values ('00000000-0000-4000-8000-0000000000aa', 'בדיקה');

\ir ../migrations/add_protocol_book_unlocked.sql
\ir ../migrations/add_protocol_book_unlocked.sql

-- 1. Default is false.
do $$ begin
  if (select protocol_book_unlocked from public.tenants limit 1) then raise exception 'FAIL: default is not false'; end if;
  raise notice 'ok - default false';
end $$;

-- 2. No column privilege for the browser roles.
do $$ begin
  if has_column_privilege('authenticated', 'public.tenants', 'protocol_book_unlocked', 'update') then raise exception 'FAIL: authenticated can update the column'; end if;
  if has_column_privilege('anon', 'public.tenants', 'protocol_book_unlocked', 'update') then raise exception 'FAIL: anon can update the column'; end if;
  if not has_column_privilege('authenticated', 'public.tenants', 'name', 'update') then raise exception 'FAIL: rename broke'; end if;
  raise notice 'ok - column privileges closed, rename still allowed';
end $$;

-- 3. As the browser: update is refused; renaming still works.
set role authenticated;
do $$ begin
  begin
    update public.tenants set protocol_book_unlocked = true;
    raise exception 'FAIL: authenticated set protocol_book_unlocked';
  exception when insufficient_privilege then raise notice 'ok - authenticated update refused (%)', sqlerrm;
  end;
  update public.tenants set name = 'שם חדש';
  raise notice 'ok - authenticated can still rename';
  begin
    insert into public.tenants (id, name, protocol_book_unlocked) values ('00000000-0000-4000-8000-0000000000bb', 'x', true);
    raise exception 'FAIL: authenticated inserted an unlocked tenant';
  exception when insufficient_privilege then raise notice 'ok - authenticated insert with unlocked=true refused';
  end;
end $$;
reset role;

-- 4. Regression guard: even if a future migration re-grants table-wide UPDATE, the trigger still refuses.
grant update on public.tenants to authenticated;
set role authenticated;
do $$ begin
  begin
    update public.tenants set protocol_book_unlocked = true;
    raise exception 'FAIL: trigger did not stop authenticated after a table-wide grant';
  exception when insufficient_privilege then raise notice 'ok - trigger refuses even with a table-wide grant';
  end;
  update public.tenants set plan_status = plan_status; -- unrelated update still passes the trigger
end $$;
reset role;
revoke update on public.tenants from authenticated;
grant update (name) on public.tenants to authenticated;

-- 5. Kalmea (service role / SQL editor) can unlock and lock again.
set role service_role;
update public.tenants set protocol_book_unlocked = true where id = '00000000-0000-4000-8000-0000000000aa';
reset role;
do $$ begin
  if not (select protocol_book_unlocked from public.tenants where id = '00000000-0000-4000-8000-0000000000aa') then raise exception 'FAIL: service_role could not unlock'; end if;
  raise notice 'ok - service_role unlocks';
end $$;
update public.tenants set protocol_book_unlocked = false;

-- 6. Rollback works and is re-runnable.
\ir ../migrations/add_protocol_book_unlocked_rollback.sql
\ir ../migrations/add_protocol_book_unlocked_rollback.sql
do $$ begin
  if exists (select 1 from information_schema.columns where table_name = 'tenants' and column_name = 'protocol_book_unlocked') then raise exception 'FAIL: rollback left the column'; end if;
  raise notice 'ok - rollback removes column and trigger';
end $$;

drop table public.tenants;
\echo ALL PROTOCOL BOOK SECURITY CHECKS PASSED
