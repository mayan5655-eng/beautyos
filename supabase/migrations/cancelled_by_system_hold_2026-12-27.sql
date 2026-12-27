-- supabase/migrations/cancelled_by_system_hold_2026-12-27.sql
--
-- STATUS: pending (needs the owner's go-ahead: it replaces a check constraint on appointments).
--
-- lib/grow/cancelFees.ts releaseAppointment writes cancelled_by = 'system_hold' when an unpaid deposit hold expires, but the
-- live check only allows 'business' | 'client', so every hold release fell back to saving no cancelled_at / cancelled_by
-- (found 2026-12-26 by the pending-migrations audit). This widens the check; no row is changed.

alter table public.appointments drop constraint if exists appointments_cancelled_by_check;
alter table public.appointments add constraint appointments_cancelled_by_check
  check (cancelled_by is null or cancelled_by = any (array['business'::text, 'client'::text, 'system_hold'::text]));

-- verify:
-- select pg_get_constraintdef(oid) from pg_constraint where conname = 'appointments_cancelled_by_check';
--   -> CHECK (((cancelled_by IS NULL) OR (cancelled_by = ANY (ARRAY['business'::text, 'client'::text, 'system_hold'::text]))))
