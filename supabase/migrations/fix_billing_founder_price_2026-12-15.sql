-- Founder card fix (2026-12-15). ALREADY APPLIED to production on 2026-12-15 (migration billing_subscriptions_allow_founder_price_zero).
--
-- A founder (lib/founder.ts: plan_status 'active', plan_price 0) saves a card for add-ons only, and saveCard
-- (lib/billing/service.ts) inserts her subscription with price FOUNDER_PRICE = 0. The original check from
-- add_kalmea_billing.sql (price > 0) refused that insert, so Grow's card token reached /api/billing/grow-notify,
-- saveCard failed with billing_subscriptions_price_check, and the card was never stored (nothing was charged).
-- A founder is never charged for the plan: runDue skips her and attempt() refuses her, so 0 is a safe value.
--
-- Safe to run again.

alter table public.billing_subscriptions drop constraint if exists billing_subscriptions_price_check;
alter table public.billing_subscriptions add constraint billing_subscriptions_price_check check (price >= 0);

-- Verify: should show CHECK ((price >= (0)::numeric))
select pg_get_constraintdef(oid) from pg_constraint where conname = 'billing_subscriptions_price_check';
