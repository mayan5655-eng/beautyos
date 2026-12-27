-- cron_runs_finish_2026-12-26.sql
--
-- STATUS: applied 2026-12-26 by Claude through the Supabase connector (verify below). Additive only: no row written or removed.
--
-- WHAT. public.cron_runs knew when each scheduled job STARTED (lib/cronHeartbeat.js markCronRun). It could not say whether the
-- run FINISHED, or finished well. These columns are written when a cron route returns (lib/cronHeartbeat.js withCronFinish):
--   last_finished_at  when the last run returned (a start newer than this and older than 15 minutes = killed mid-run)
--   last_ok           false when the route answered an error status, 207 (partial), or { success: false }
--   last_status       the HTTP status it answered
--   last_ms           how long it took
--   last_summary      the numeric/boolean top-level fields of its JSON answer (counts only: no names, phones or tenant ids)
--   last_error        the error text when it threw or said { error }
-- The hourly watchdog (/api/watchdog, lib/watchdog.js) reads them and alerts the operator once.
--
-- WHO CAN SEE IT. Unchanged: RLS on, no policy, service role only (add_cron_runs.sql).

alter table public.cron_runs add column if not exists last_finished_at timestamptz;
alter table public.cron_runs add column if not exists last_ok boolean;
alter table public.cron_runs add column if not exists last_status integer;
alter table public.cron_runs add column if not exists last_ms integer;
alter table public.cron_runs add column if not exists last_summary jsonb;
alter table public.cron_runs add column if not exists last_error text;

alter table public.cron_runs enable row level security;
revoke all on public.cron_runs from anon, authenticated;

-- ── verify ────────────────────────────────────────────────────────────────
--   select column_name from information_schema.columns where table_schema='public' and table_name='cron_runs' order by 1;
--     -> job, last_error, last_finished_at, last_ms, last_ok, last_run_at, last_status, last_summary
--   select relrowsecurity from pg_class where oid = 'public.cron_runs'::regclass;                     -- true
--   select count(*) from pg_policies where schemaname='public' and tablename = 'cron_runs';             -- 0
--   select has_table_privilege('anon','public.cron_runs','select'),
--          has_table_privilege('authenticated','public.cron_runs','select');                          -- false, false
--   select count(*) from public.cron_runs;                                                             -- unchanged (18 before)
