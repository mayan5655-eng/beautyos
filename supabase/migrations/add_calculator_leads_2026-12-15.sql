-- applied, verified live 2026-12-26: public.calculator_leads exists with all 14 columns, types, defaults and the 10 check constraints as written; both indexes; RLS on, 0 policies; anon/authenticated hold no privileges
-- add_calculator_leads_2026-12-15.sql
--
-- STATUS (historical, superseded by the first line): NOT YET APPLIED (written 2026-12-15). Run by hand in the Supabase SQL
-- editor. The header is not proof of anything - check with the verify queries
-- at the bottom.
--
-- WHAT IT IS. Leads from the public "money waiting in your calendar" calculator
-- (kalmea.app/calculator, /calculator/ar, /calculator/en). A beautician types her own numbers,
-- sees the amount, and leaves her name and WhatsApp number to see the full
-- result. One row per submission, written only by /api/calculator-lead with
-- the service role. Never anything about her clients: only her own counts.
--
-- WHO CAN SEE IT. Nobody but the service role. RLS is on, no policy exists, and
-- anon/authenticated hold no privileges, the same as prospects.
--
-- WHAT HAPPENS UNTIL IT RUNS. The page still shows the full result (she is
-- never punished for our missing table), the route logs "table missing", and
-- the owner still gets the WhatsApp ping with the lead's name and number.

begin;

create table if not exists public.calculator_leads (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null check (char_length(name) between 1 and 80),
  -- 9725XXXXXXXX (lib/phone.ts normalizeIsraeliMobile)
  phone_e164         text not null check (phone_e164 ~ '^9725[0-9]{8}$'),
  lang               text not null default 'he' check (lang in ('he', 'ar', 'en')),
  clients            integer not null check (clients between 1 and 100000),
  lapsed             integer not null check (lapsed between 0 and 100000),
  avg_price          integer not null check (avg_price between 1 and 100000),
  rhythm_weeks       integer not null check (rhythm_weeks between 1 and 52),
  -- what the page showed her, in whole shekels
  waiting_ils        integer not null check (waiting_ils >= 0),
  monthly_ils        integer not null check (monthly_ils >= 0),
  -- optional: "you may send me tips and updates on WhatsApp" (Israeli anti-spam law, section 30A)
  marketing_consent  boolean not null default false,
  -- utm_source / ?ref= of the visit, e.g. "instagram", "reel-ar"
  source             text check (char_length(source) <= 60),
  status             text not null default 'new'
                       check (status in ('new', 'contacted', 'trial', 'paying', 'not_interested', 'opted_out')),
  created_at         timestamptz not null default now()
);

create index if not exists calculator_leads_created_idx on public.calculator_leads (created_at desc);
create index if not exists calculator_leads_phone_idx on public.calculator_leads (phone_e164);

alter table public.calculator_leads enable row level security;

revoke all on public.calculator_leads from public;
revoke all on public.calculator_leads from anon, authenticated;
grant select, insert, update on public.calculator_leads to service_role;

commit;

-- ── verify ────────────────────────────────────────────────────────────────
-- 1. The table exists with RLS on (expect one row, rowsecurity = true):
--    select tablename, rowsecurity from pg_tables where schemaname = 'public' and tablename = 'calculator_leads';
-- 2. No policies (expect zero rows):
--    select * from pg_policies where tablename = 'calculator_leads';
-- 3. Leads so far, newest first:
--    select created_at, name, phone_e164, lang, lapsed, avg_price, waiting_ils, monthly_ils, marketing_consent, source
--    from public.calculator_leads order by created_at desc;
