-- STATUS: APPLIED 2026-12-28 (owner pre-approved). Verified live (a,b,d,e).
-- wa_inbound_central_2026-12-27.sql
--
-- Only ADDS or LOOSENS - drops nothing, deletes nothing, rewrites no row. Safe to run more than once.
--
-- WHY (2026-12-27 audit):
--   BL-01  A client's answer to the central WhatsApp number ("לא אגיע") was dropped before it was stored or shown to anyone.
--          app/api/whatsapp-webhook now keeps every inbound message on the central number in whatsapp_inbound and tells the
--          business owner. When the business cannot be told (no business wrote to that phone recently), the message is kept
--          WITHOUT a business (tenant_id null) and an ops alert is raised - so tenant_id must allow null.
--   MD-08  GreenAPI retries a delivery it did not see answered; the same message could be handled twice (two drafts, two AI
--          calls, two notifications). whatsapp_webhook_seen remembers each (instance, message id) once; the webhook skips a
--          repeat. Until this runs the webhook simply does not dedupe (as before).
--
-- Server only: RLS on, nothing granted to the browser roles.

-- ── 1. whatsapp_inbound: a message the business could not be determined for ──
alter table public.whatsapp_inbound alter column tenant_id drop not null;
create index if not exists whatsapp_inbound_unrouted on public.whatsapp_inbound (created_at desc) where tenant_id is null;

-- ── 2. Inbound webhook dedupe ──
create table if not exists public.whatsapp_webhook_seen (
  id_instance text not null,
  id_message  text not null,
  created_at  timestamptz not null default now(),
  primary key (id_instance, id_message)
);
create index if not exists whatsapp_webhook_seen_created on public.whatsapp_webhook_seen (created_at);

alter table public.whatsapp_webhook_seen enable row level security;
revoke all on public.whatsapp_webhook_seen from anon, authenticated;   -- only the server (service role) reads and writes it

-- ── VERIFY ───────────────────────────────────────────────────────────────────
-- (a) select is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'whatsapp_inbound' and column_name = 'tenant_id';   -- expect YES
-- (b) select to_regclass('public.whatsapp_webhook_seen');                                                     -- expect the table name, not null
-- (c) select conname from pg_constraint where conrelid = 'public.whatsapp_webhook_seen'::regclass and contype = 'p';   -- expect 1 row
-- (d) select relrowsecurity from pg_class where oid = 'public.whatsapp_webhook_seen'::regclass;               -- expect true
-- (e) select grantee from information_schema.role_table_grants where table_name = 'whatsapp_webhook_seen' and grantee in ('anon','authenticated');   -- expect no rows
-- (f) retention, by hand or on a schedule (GreenAPI retries within minutes; a week is plenty):
--     delete from public.whatsapp_webhook_seen where created_at < now() - interval '7 days';
