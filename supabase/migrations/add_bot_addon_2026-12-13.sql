-- add_bot_addon_2026-12-13.sql
--
-- STATUS: pending (run by hand in the Supabase SQL editor; nothing here is applied automatically).
--
-- WHY: the WhatsApp bot as a paid monthly add-on, 149 ₪ (lib/pricing.ts BOT_ADDON). One row per business says until when the bot is paid
-- and whether it renews; every charge itself is a billing_payments row of kind 'addon' with note 'bot' (lib/billing/service.ts
-- buyBotAddon, renewBotAddons).
--
-- NEEDS FIRST: add_billing_addons.sql and add_addon_request_id_2026-11-10.sql (the 'addon' kind and request_id).
-- SAFE: one new table, one index, RLS read-only for her own row. No existing data is changed. Safe to run twice.
-- Before it runs the purchase screen does not appear, and no connected bot is affected.

create table if not exists public.billing_recurring_addons (
  tenant_id          uuid not null references public.tenants(id) on delete cascade,
  addon              text not null check (addon in ('bot')),
  status             text not null check (status in ('active', 'canceled', 'lapsed')),
  price              numeric(10,2) not null check (price > 0),
  -- The first Israel calendar day that is NOT paid any more (the bot works while today < current_period_end).
  current_period_end date not null,
  started_at         timestamptz not null default now(),
  canceled_at        timestamptz,
  updated_at         timestamptz not null default now(),
  primary key (tenant_id, addon)
);

create index if not exists billing_recurring_addons_due on public.billing_recurring_addons (addon, status, current_period_end);

alter table public.billing_recurring_addons enable row level security;
drop policy if exists billing_recurring_addons_read_own on public.billing_recurring_addons;
create policy billing_recurring_addons_read_own on public.billing_recurring_addons for select to authenticated
  using (tenant_id = public.get_user_tenant_id());
-- No insert/update/delete policy: only the service role writes (app/api/billing/bot, the daily billing run).

-- ── VERIFY ─────────────────────────────────────────────────────────────────
--   select count(*) from public.billing_recurring_addons;  -- 0
