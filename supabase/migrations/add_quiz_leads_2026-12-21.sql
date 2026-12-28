-- applied, verified live 2026-12-26: public.quiz_leads exists with all 11 columns and every check constraint as written; quiz_leads_phone_created index; RLS on, 0 policies; no anon/authenticated privileges
-- add_quiz_leads_2026-12-21.sql
--
-- STATUS (historical, superseded by the first line): APPLIED to production on 2026-12-20 (at the owner's request, verified: table exists, RLS on, no policy). The header is not proof of
-- anything - check with the verify queries at the bottom.
--
-- WHAT IT IS. "רוצה שאחזור אלייך?" from the public clinic check (kalmea.app/bdika, /bdika/ar): a beautician who finished
-- the 7 questions and asked to be called back. One row per request, written only by /api/quiz-lead with the service role.
-- Only her own answers about her own work; never anything about her clients.
--
-- WHO CAN SEE IT. Nobody but the service role: RLS on, no policy, no privileges for anon/authenticated.
--
-- WHAT HAPPENS UNTIL IT RUNS. The insert fails and is logged; the owner still gets the WhatsApp alert with the name,
-- the number and the result, marked "not saved".

begin;

create table if not exists public.quiz_leads (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null check (char_length(name) between 1 and 40),
  -- 9725XXXXXXXX (lib/phone.ts normalizeIsraeliMobile)
  phone_e164         text not null check (phone_e164 ~ '^9725[0-9]{8}$'),
  lang               text not null default 'he' check (lang in ('he', 'ar')),
  result_type        text not null check (result_type in ('secretary', 'quietLoss', 'burnout', 'ok')),
  wish               text check (wish in ('more', 'family', 'grow', 'rest')),
  answers            jsonb not null,
  -- optional: "you may send me tips and updates on WhatsApp" (Israeli anti-spam law, section 30A)
  marketing_consent  boolean not null default false,
  source             text check (char_length(source) <= 60),
  status             text not null default 'new'
                       check (status in ('new', 'contacted', 'trial', 'paying', 'not_interested', 'opted_out')),
  created_at         timestamptz not null default now()
);

create index if not exists quiz_leads_phone_created on public.quiz_leads (phone_e164, created_at desc);

alter table public.quiz_leads enable row level security;
revoke all on public.quiz_leads from anon, authenticated;

commit;

-- VERIFY (each should return one row):
-- select count(*) from public.quiz_leads;                                                -- 0 right after creating it
-- select relrowsecurity from pg_class where relname = 'quiz_leads';                      -- true
-- select has_table_privilege('anon', 'public.quiz_leads', 'select');                     -- false
