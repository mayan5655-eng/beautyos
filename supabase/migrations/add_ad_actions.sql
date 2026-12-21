-- add_ad_actions.sql
--
-- STATUS: pending (run by hand in the Supabase SQL editor; nothing here is applied automatically).
--
-- WHY: "קמפיין חדש מתבנית" (campaign templates, stage 3 of "המודעות שלי") creates campaigns in a business's own Meta ad
-- account, and can switch them on and stop them. Every such act is recorded here: who, which business, which ad account and
-- campaign, what was done, and plain details (template, daily budget). Never a token.
-- The activate route also reads it: only a campaign Kalmea created for THIS business can be switched on from Kalmea.
-- Until this runs, the app still logs every act to the server log and says so; activation then falls back to checking the
-- campaign's name and ad account.
--
-- WHAT: public.ad_actions. RLS: members of the business may SELECT their own rows; writes only from the server.
-- Safe to run more than once.

create table if not exists public.ad_actions (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants(id) on delete cascade,
  user_id       uuid,
  action        text not null check (action in ('create', 'create_failed', 'activate', 'stop')),
  ad_account_id text not null,
  campaign_id   text,
  details       jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);

create index if not exists ad_actions_tenant_idx on public.ad_actions (tenant_id, created_at desc);
create index if not exists ad_actions_campaign_idx on public.ad_actions (tenant_id, campaign_id);

alter table public.ad_actions enable row level security;

drop policy if exists ad_actions_select_own on public.ad_actions;
create policy ad_actions_select_own on public.ad_actions
  for select to authenticated
  using (tenant_id = public.get_user_tenant_id());

revoke all on public.ad_actions from anon;
revoke insert, update, delete, truncate, references, trigger on public.ad_actions from authenticated;
grant select on public.ad_actions to authenticated;

-- ── VERIFY ─────────────────────────────────────────────────────────────────
-- 1) select count(*) from public.ad_actions;                                       -- 0 on a fresh run
-- 2) select has_table_privilege('authenticated', 'public.ad_actions', 'insert');  -- false
-- 3) after creating a campaign from a template: select action, campaign_id, details from public.ad_actions order by created_at desc limit 5;
