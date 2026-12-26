-- applied, verified live 2026-12-26: cancellation_fee_items_kind_check includes 'deposit_duplicate'; grow_payments.till_adjustments jsonb and tenants.paid_until timestamptz exist with comments; authenticated/anon hold no UPDATE on tenants.paid_until
-- STATUS (historical, superseded by the first line): NOT YET APPLIED. Hand this to Supabase's SQL editor and run it.
-- Safe to run more than once (every statement is guarded). Only ADDS: no table, column or row is dropped or deleted.
--
-- money-server-2026-12-15.sql (money audit 2026-12-15, branch fix/audit1215-money-server)
--
-- The code works BEFORE this runs (every part has a fallback); each part below switches one fix fully on:
--
--   1. cancellation_fee_items.kind may be 'deposit_duplicate'.
--      A second paid deposit for the same booking is refunded automatically under its own kind (lib/grow/cancelFees.ts onDepositPaid).
--      Before this runs the insert is refused, and the extra payment is flagged on the payment (error 'duplicate_deposit:...') and
--      alerted to the operator instead, so it is never kept silently; she refunds it from Grow by hand.
--
--   2. grow_payments.till_adjustments (jsonb).
--      The client credit and booking deposit the till took off a Grow payment link, stored WITH the payment, so the server marks them
--      used when Grow says the link was paid (lib/grow/tillAdjustments.ts). Before this runs the column is dropped from the insert and the
--      till's browser stays the only one that marks them (as before).
--
--   3. tenants.paid_until (timestamptz).
--      A plan activated by hand from the admin panel is paid through this date (a month per activation); the daily run closes it 7 days
--      after (lib/manualPlans.ts). NULL = no end: every business already active stays exactly as it is (nobody is locked out by this).
--      Written only with the service role (the admin route, the billing run), like plan_status.

begin;

-- 1 ─────────────────────────────────────────────────────────────────────────
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'cancellation_fee_items') then
    alter table public.cancellation_fee_items drop constraint if exists cancellation_fee_items_kind_check;
    alter table public.cancellation_fee_items add constraint cancellation_fee_items_kind_check
      check (kind in ('late_cancel', 'no_show', 'deposit_return', 'deposit_duplicate'));
  end if;
end $$;

-- 2 ─────────────────────────────────────────────────────────────────────────
alter table public.grow_payments add column if not exists till_adjustments jsonb;
comment on column public.grow_payments.till_adjustments is
  'Till link: {credit:{client_id,amount}, deposit:{appointment_id,used}} taken off this payment; consumed server-side when it is paid (lib/grow/tillAdjustments.ts).';

-- 3 ─────────────────────────────────────────────────────────────────────────
alter table public.tenants add column if not exists paid_until timestamptz;
comment on column public.tenants.paid_until is
  'Paid through, for a plan activated by hand (admin panel). NULL = no end. The daily billing cron closes an active plan 7 days after it (lib/manualPlans.ts).';
-- The session client must not be able to give itself time (gate.sql granted UPDATE on tenants back for (name) only, so a new column is
-- already not updatable by `authenticated`; this makes it explicit and is harmless if it already holds).
revoke update (paid_until) on public.tenants from authenticated, anon;

commit;

-- Check (read only):
--   select conname, pg_get_constraintdef(oid) from pg_constraint where conname = 'cancellation_fee_items_kind_check';
--   select column_name from information_schema.columns where table_schema = 'public' and table_name in ('grow_payments','tenants')
--     and column_name in ('till_adjustments','paid_until');
