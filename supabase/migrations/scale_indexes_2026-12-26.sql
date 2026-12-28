-- scale_indexes_2026-12-26.sql
--
-- Scale pass (2026-12-26), second part. No row is written or removed; two INDEXES are dropped.
--  1. whatsapp_messages is searched by phone across all businesses on every confirmation / reminder (lib/outboundCap.js per-recipient
--     cap) and on every incoming message (app/api/whatsapp-webhook central-number routing). Without an index each call reads the
--     whole table; with 100 businesses it grows by hundreds of thousands of rows a year and would hit the 8s statement timeout.
--  2. idx_leads_external_unique made external_id unique ACROSS businesses. The lead import sets external_id to the phone, so when two
--     businesses in one town imported the same number, the second business's whole chunk was refused (23505). The per-business
--     rule the code relies on (onConflict tenant_id,source,external_id) is leads_tenant_source_external_key, which stays.
--  3. settings had two identical unique indexes on green_api_instance; one is kept, so the rule itself does not change.

create index if not exists whatsapp_messages_recipient_created_idx on public.whatsapp_messages (recipient_phone, created_at desc);
drop index if exists public.idx_leads_external_unique;
drop index if exists public.settings_green_api_instance_uniq;

-- Verify:
-- select indexname from pg_indexes where schemaname='public' and indexname in
--   ('whatsapp_messages_recipient_created_idx','idx_leads_external_unique','leads_tenant_source_external_key',
--    'settings_green_api_instance_key','settings_green_api_instance_uniq');
--   -> whatsapp_messages_recipient_created_idx, leads_tenant_source_external_key, settings_green_api_instance_key
