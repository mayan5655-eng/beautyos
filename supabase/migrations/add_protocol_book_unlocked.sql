-- add_protocol_book_unlocked.sql
--
-- "ספר הפרוטוקולים" (Protocol Book, /dashboard/protocols). One switch per business: has she opened the FULL book?
--   false (default) -> the foundations pages + protocols 1-10 are open, chapters 11+ show the locked page.
--   true            -> every chapter is open.
--
-- STATUS: NOT RUN. Written as a file only (standing rule). Run by hand in the Supabase SQL Editor.
-- Safe to run more than once. Adds one boolean column with a default; no existing row changes meaning (all false).
-- OPTIONAL for the code: app/dashboard/protocols/page.tsx reads this column and, while it does not exist, treats every
-- business as "not unlocked" (fails CLOSED), so the free part of the book works before this runs.
-- Does NOT touch public.treatment_protocols.
-- Rollback: add_protocol_book_unlocked_rollback.sql
--
-- ── SECURITY: she must not be able to unlock the book herself ──────────────────────────────────────────────────────────────
-- Same protection as plan_status / trial_ends_at (trial-gate-policies.sql section 2): `authenticated` holds UPDATE on
-- public.tenants for the column `name` ONLY. A column added later is NOT covered by that column grant, so out of the box
-- a browser `supabase.from('tenants').update({ protocol_book_unlocked: true })` is refused with "permission denied".
-- Below, that is made explicit (revoke on the column) AND backed by a trigger, so the flag stays closed even if some future
-- migration ever grants table-wide UPDATE on tenants again (the exact regression trial-gate-policies.sql was written to fix).
-- Only the service role (the admin panel / a future Grow payment webhook) or the SQL editor can set it.

begin;

alter table public.tenants
  add column if not exists protocol_book_unlocked boolean not null default false;

comment on column public.tenants.protocol_book_unlocked is
  'Protocol Book: true = the full book (chapters 11+) is open for this business. Set by service role only (payment / admin). Never from the browser.';

-- 1. Column privileges, the same tool the trial gate uses. Revoking a column privilege the role does not hold is a no-op,
--    so this is safe to re-run.
revoke update (protocol_book_unlocked) on public.tenants from authenticated;
revoke update (protocol_book_unlocked) on public.tenants from anon;
revoke insert (protocol_book_unlocked) on public.tenants from authenticated;
revoke insert (protocol_book_unlocked) on public.tenants from anon;

-- 2. Belt and braces: a trigger that refuses any change of the flag made as a browser role, whatever the grants say.
--    current_user inside a trigger is the role running the statement (authenticated / anon for a browser call;
--    postgres / service_role for the SQL editor, the admin panel and the signup trigger, which is SECURITY DEFINER).
create or replace function public.guard_protocol_book_unlocked()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' and coalesce(new.protocol_book_unlocked, false) then
      raise exception 'protocol_book_unlocked can only be set by Kalmea' using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and new.protocol_book_unlocked is distinct from old.protocol_book_unlocked then
      raise exception 'protocol_book_unlocked can only be set by Kalmea' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists tenants_guard_protocol_book_unlocked on public.tenants;
create trigger tenants_guard_protocol_book_unlocked
  before insert or update of protocol_book_unlocked on public.tenants
  for each row execute function public.guard_protocol_book_unlocked();

commit;


-- ===========================================================================
-- VERIFY. Run after the commit above; these read the live state.
-- ===========================================================================

-- V1. The column exists: expect one row, boolean, is_nullable = NO, default false.
select column_name, data_type, is_nullable, column_default
  from information_schema.columns
 where table_schema = 'public' and table_name = 'tenants' and column_name = 'protocol_book_unlocked';

-- V2. She cannot set it from the browser. Expect BOTH false (and can_update_name = true, unchanged).
select has_column_privilege('authenticated', 'public.tenants', 'name', 'update')                   as can_update_name,
       has_column_privilege('authenticated', 'public.tenants', 'protocol_book_unlocked', 'update') as can_update_protocol_book,
       has_column_privilege('anon',          'public.tenants', 'protocol_book_unlocked', 'update') as anon_can_update_protocol_book;

-- V3. The guard trigger is in place: expect one row, enabled = 'O'.
select tgname, tgenabled from pg_trigger
 where tgrelid = 'public.tenants'::regclass and tgname = 'tenants_guard_protocol_book_unlocked';

-- V4. Nobody is unlocked yet: expect 0.
select count(*) as unlocked_tenants from public.tenants where protocol_book_unlocked;

-- To open the full book for ONE business (after payment), from the SQL editor (runs as postgres, allowed):
--   update public.tenants set protocol_book_unlocked = true where id = '<tenant uuid>';
