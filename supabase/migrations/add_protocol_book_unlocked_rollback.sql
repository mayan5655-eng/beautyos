-- add_protocol_book_unlocked_rollback.sql
--
-- Undoes add_protocol_book_unlocked.sql. STATUS: NOT RUN. Run by hand in the Supabase SQL Editor ONLY if you need to undo it.
-- Safe to run more than once.
-- After this, /dashboard/protocols keeps working: the code treats a missing column as "not unlocked" (free part only).
-- WARNING: dropping the column forgets which businesses opened the full book. Export them first if any did:
--   select id, name from public.tenants where protocol_book_unlocked;

begin;

drop trigger if exists tenants_guard_protocol_book_unlocked on public.tenants;
drop function if exists public.guard_protocol_book_unlocked();
alter table public.tenants drop column if exists protocol_book_unlocked;

commit;

-- Verify: expect 0 rows.
select column_name from information_schema.columns
 where table_schema = 'public' and table_name = 'tenants' and column_name = 'protocol_book_unlocked';
