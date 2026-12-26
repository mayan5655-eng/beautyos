-- applied, verified live 2026-12-26: public.kalmea_leads exists with all 22 columns and every check/unique constraint as written; the 4 indexes (reminder_due partial); RLS on, 0 policies; no anon/authenticated privileges
-- add_kalmea_leads_2026-12-21.sql
--
-- STATUS (historical, superseded by the first line): APPLIED to production on 2026-12-20 (at the owner's request, verified: table exists, RLS on, no policy). The header is not proof of
-- anything - check with the verify queries at the bottom.
--
-- WHAT IT IS. Leads from KALMEA'S OWN Meta ads (the Instant Form on Page 1311273198744196): cosmeticians who asked to
-- hear about Kalmea. One row per lead, written only by the Facebook webhook (lib/kalmeaLeadsWebhook.ts) and the hourly
-- job (/api/kalmea-leads/run) with the service role. Never a business's client, and never in any business's `leads`.
--
-- WHO CAN SEE IT. Nobody but the service role: RLS on, no policy, no privileges for anon/authenticated.
--
-- WHAT HAPPENS UNTIL IT RUNS. Kalmea's leads are not saved and nothing is sent; the webhook logs
-- "table kalmea_leads missing" and answers 5xx so Meta redelivers once the table exists.

begin;

create table if not exists public.kalmea_leads (
  id                uuid primary key default gen_random_uuid(),
  leadgen_id        text not null unique,
  page_id           text not null,
  form_id           text,
  ad_id             text,
  full_name         text check (char_length(full_name) <= 120),
  first_name        text check (char_length(first_name) <= 20),
  -- digits only, e.g. 9725XXXXXXXX (lib/phone.ts toWhatsAppNumber); null when the form had no usable phone
  phone_e164        text check (phone_e164 ~ '^[0-9]{7,15}$'),
  lang              text not null default 'he' check (lang in ('he', 'ar')),
  interest          text check (char_length(interest) <= 40),
  source            text check (char_length(source) <= 60),
  platform          text check (char_length(platform) <= 20),
  received_at       timestamptz not null default now(),
  -- the first WhatsApp message
  first_status      text not null default 'pending'
                      check (first_status in ('pending', 'manual', 'sending', 'sent', 'failed', 'expired', 'skipped_invalid_phone', 'skipped_signed_up')),
  first_attempts    integer not null default 0,
  first_sent_at     timestamptz,
  first_message_id  text,
  first_error       text,
  -- the one reminder ~24h later
  reminder_status   text check (reminder_status in ('sending', 'sent', 'failed', 'expired', 'skipped_signed_up')),
  reminder_sent_at  timestamptz,
  reminder_error    text,
  created_at        timestamptz not null default now()
);

create index if not exists kalmea_leads_first_due on public.kalmea_leads (first_status, received_at);
create index if not exists kalmea_leads_reminder_due on public.kalmea_leads (first_status, first_sent_at) where reminder_status is null;
create index if not exists kalmea_leads_first_sent_at on public.kalmea_leads (first_sent_at);
create index if not exists kalmea_leads_reminder_sent_at on public.kalmea_leads (reminder_sent_at);

alter table public.kalmea_leads enable row level security;
revoke all on public.kalmea_leads from anon, authenticated;

commit;

-- VERIFY (each should return one row):
-- select count(*) from public.kalmea_leads;                                              -- 0 right after creating it
-- select relrowsecurity from pg_class where relname = 'kalmea_leads';                    -- true
-- select has_table_privilege('anon', 'public.kalmea_leads', 'select');                   -- false
