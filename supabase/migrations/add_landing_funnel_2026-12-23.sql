-- add_landing_funnel_2026-12-23.sql
--
-- STATUS: applied to production on 2026-12-23 by Claude at the owner's request. This header is not proof: run the verify
-- queries at the bottom.
--
-- WHAT IT IS. One row per step a visitor takes on Kalmea's own public pages, so the owner can see where people stop between
-- the ad and a signup (owner, 2026-12-23: ~1,000 landing page views from the launch ads and not one signup attempt):
--   landing_view  -> cta_click -> signup_view -> signup_submit -> signup_ok / signup_error
-- plus the side paths: quiz_click, demo_click, wa_click (the WhatsApp question link), wa_lead_open / wa_lead_ok (the
-- "leave your number" form) and scroll_50 (she read half the page).
--
-- NO PERSONAL DATA. session_id is a random id the browser keeps for the tab only (sessionStorage), never tied to an account,
-- an IP or a cookie. No IP, no user agent, no email, no phone. Written only by app/api/funnel (service role).
--
-- WHO CAN SEE IT. Nobody but the service role: RLS on, no policy, no privileges for anon/authenticated.

begin;

create table if not exists public.landing_funnel (
  id            bigint generated always as identity primary key,
  created_at    timestamptz not null default now(),
  session_id    text not null check (session_id ~ '^[a-z0-9]{8,32}$'),
  step          text not null check (step in (
                  'landing_view', 'scroll_50', 'cta_click', 'quiz_click', 'demo_click', 'wa_click',
                  'wa_lead_open', 'wa_lead_ok', 'signup_view', 'signup_submit', 'signup_ok', 'signup_error')),
  lang          text not null default 'he' check (lang in ('he', 'ar', 'en')),
  path          text check (char_length(path) <= 80),
  detail        text check (char_length(detail) <= 60),
  utm_source    text check (char_length(utm_source) <= 60),
  utm_campaign  text check (char_length(utm_campaign) <= 120),
  utm_content   text check (char_length(utm_content) <= 120),
  from_ad       boolean not null default false
);

create index if not exists landing_funnel_created on public.landing_funnel (created_at);
create index if not exists landing_funnel_step_created on public.landing_funnel (step, created_at);

alter table public.landing_funnel enable row level security;
revoke all on public.landing_funnel from anon, authenticated;

commit;

-- VERIFY:
-- select count(*) from public.landing_funnel;                                  -- 0 right after creating it
-- select relrowsecurity from pg_class where relname = 'landing_funnel';        -- true
-- select has_table_privilege('anon', 'public.landing_funnel', 'insert');       -- false
--
-- THE REPORT (last 7 days, one row per step, unique tabs):
-- select step, count(distinct session_id) tabs from public.landing_funnel
--  where created_at > now() - interval '7 days' group by step order by tabs desc;
