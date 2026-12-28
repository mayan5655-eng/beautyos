-- STATUS: APPLIED 2026-12-28 (owner pre-approved). Verified live: grants, storage policies, bucket limits, rate_limit_hit.
--
-- rate_limit_counters_2026-12-27.sql  (audit 2026-12-27, MD-03)
--
-- lib/rateLimit.ts counted in a Map inside each serverless instance, so the real ceiling was `limit x warm instances`.
-- This adds the shared counter it now also writes to: one row per (key, fixed window), incremented atomically by
-- rate_limit_hit(). The app keeps its in-memory Map as the fast path and the fallback; until this file is run the RPC
-- is missing and the app behaves exactly as before (lib/rateLimit.ts turns the shared counter off for a few minutes after
-- a failed call and keeps counting in memory).
--
-- Keys are hashed in the app before they are sent (sha256 of "<policy>:<scope>:<ip or id>"), so no IP address or phone
-- number is stored here; only "<policy>:" stays readable.
--
-- Access: the table has RLS on and no policy, and every privilege is revoked from anon/authenticated. The function is
-- SECURITY DEFINER with an empty search_path and is executable by service_role only (the routes call it with the service key).
--
-- Rows are short-lived: each call deletes, now and then (1 in 50 calls), counters whose window ended over an hour ago.
-- Those are the function's own transient counters, never business data.
--
-- Risk: low. New table and function only; nothing existing is changed.
-- Rollback: drop function public.rate_limit_hit(text, integer, integer); drop table public.rate_limit_counters;

begin;

create table if not exists public.rate_limit_counters (
  key          text        not null,
  window_start timestamptz not null,
  hits         integer     not null default 0,
  expires_at   timestamptz not null,
  primary key (key, window_start)
);
create index if not exists rate_limit_counters_expires_idx on public.rate_limit_counters (expires_at);

alter table public.rate_limit_counters enable row level security;
revoke all on table public.rate_limit_counters from public, anon, authenticated;

create or replace function public.rate_limit_hit(p_key text, p_window_ms integer, p_n integer default 1)
returns table (hits integer, reset_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_ms    bigint := greatest(coalesce(p_window_ms, 60000), 1000);
  v_start timestamptz := to_timestamp((floor(extract(epoch from clock_timestamp()) * 1000 / v_ms) * v_ms) / 1000.0);
  v_end   timestamptz := v_start + make_interval(secs => v_ms / 1000.0);
begin
  if p_key is null or length(p_key) = 0 or length(p_key) > 200 then
    raise exception 'rate_limit_hit: bad key';
  end if;
  insert into public.rate_limit_counters as c (key, window_start, hits, expires_at)
  values (p_key, v_start, greatest(coalesce(p_n, 1), 0), v_end)
  on conflict (key, window_start) do update set hits = c.hits + excluded.hits
  returning c.hits, c.expires_at into hits, reset_at;

  if random() < 0.02 then
    delete from public.rate_limit_counters where expires_at < clock_timestamp() - interval '1 hour';
  end if;
  return next;
end
$$;

revoke all on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;

commit;

-- ── verify ──────────────────────────────────────────────────────────────────
-- 1. the function exists, is SECURITY DEFINER, and only service_role may run it
-- select p.proname, p.prosecdef, has_function_privilege('anon', p.oid, 'execute') anon,
--        has_function_privilege('authenticated', p.oid, 'execute') authed, has_function_privilege('service_role', p.oid, 'execute') svc
--   from pg_proc p where p.proname = 'rate_limit_hit';                    -> true, false, false, true
-- 2. nobody but the owner/service role touches the table
-- select grantee, privilege_type from information_schema.role_table_grants
--  where table_schema='public' and table_name='rate_limit_counters' and grantee in ('anon','authenticated');   -> 0 rows
-- 3. it counts (a throwaway key; it expires on its own within the hour)
-- select * from public.rate_limit_hit('verify:once', 60000);   -> hits 1
-- select * from public.rate_limit_hit('verify:once', 60000);   -> hits 2
