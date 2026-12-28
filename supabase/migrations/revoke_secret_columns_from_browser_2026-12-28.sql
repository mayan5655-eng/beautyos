-- STATUS: APPLIED 2026-12-28 after the code deploy (owner pre-approved). Verified: secrets not readable, dashboard columns readable.
--
-- revoke_secret_columns_from_browser_2026-12-28.sql  (audit LO-10)
--
-- RUN ONLY AFTER the deploy that contains this commit's code is live. Before that deploy, the dashboard reads
-- settings with select('*'), which this migration makes fail ("permission denied for table settings"): run it early
-- and every dashboard load stops at "הגדרות העסק לא נטענו". The code is safe to deploy first (it names its columns
-- and works with or without this migration).
--
-- ── What this closes ───────────────────────────────────────────────────────
-- A signed-in browser (role `authenticated`) could read, on its own rows:
--   settings.green_api_token_encrypted        her GreenAPI token, encrypted
--   settings.facebook_page_token_encrypted    legacy Facebook Page token, encrypted
--   settings.lead_api_key_hash                the lead-intake key's hash
--   facebook_pages.page_access_token_encrypted
--   facebook_pages.user_access_token_encrypted
-- and the dashboard did read the first two on every load (select('*')). Only the server needs them, with the service role.
--
-- ── How ────────────────────────────────────────────────────────────────────
-- A column-level REVOKE does nothing while a table-level SELECT grant exists, so for each table: revoke the table-level
-- privilege, then grant SELECT back column by column on every column that is not a secret. The column list is taken from
-- information_schema at run time, inside a DO block, so it matches the live table exactly.
--   secret = the name ends in _encrypted, or it is settings.lead_api_key_hash   (lib/settingsReadColumns.ts isSecretColumn)
--
-- Writes: `authenticated` already has no INSERT/UPDATE/DELETE on settings (add_settings_write_guard.sql; every write goes
-- through app/api/settings/* with the service role). facebook_pages still had every privilege; nothing in the browser
-- writes it, and the only session-client write (the OAuth callback upsert) now uses the service role after checking the
-- same two conditions the policies checked, so all of its write privileges are revoked too.
--
-- ── After this, for every future migration ────────────────────────────────
-- A new column on settings or facebook_pages is NOT readable by `authenticated` until granted. A migration that adds a
-- non-secret column the dashboard reads must also run:   grant select (the_column) on public.settings to authenticated;
-- and add it to SETTINGS_DASHBOARD_COLUMNS (test-settings-read-columns.ts enforces both).
--
-- Risk: medium. A session-client read that still asks for '*' or for a secret column fails with 42501 after this runs.
-- Every such read in the code was changed in the same commit, and test-settings-read-columns.ts fails on a new one.
-- A browser tab opened before the deploy keeps the old bundle until it reloads.

begin;

-- ── settings ───────────────────────────────────────────────────────────────
revoke select on public.settings from authenticated;
revoke all on public.settings from anon;

do $$
declare
  c record;
  granted int := 0;
begin
  for c in
    select column_name from information_schema.columns
     where table_schema = 'public' and table_name = 'settings'
       and column_name !~ '_encrypted$'
       and column_name <> 'lead_api_key_hash'
     order by ordinal_position
  loop
    execute format('grant select (%I) on public.settings to authenticated', c.column_name);
    granted := granted + 1;
  end loop;
  if granted = 0 then raise exception 'settings: no column granted, aborting'; end if;
  raise notice 'settings: granted select on % columns to authenticated', granted;
end $$;

-- ── facebook_pages ─────────────────────────────────────────────────────────
revoke all on public.facebook_pages from authenticated;
revoke all on public.facebook_pages from anon;

do $$
declare
  c record;
  granted int := 0;
begin
  for c in
    select column_name from information_schema.columns
     where table_schema = 'public' and table_name = 'facebook_pages'
       and column_name !~ '_encrypted$'
     order by ordinal_position
  loop
    execute format('grant select (%I) on public.facebook_pages to authenticated', c.column_name);
    granted := granted + 1;
  end loop;
  if granted = 0 then raise exception 'facebook_pages: no column granted, aborting'; end if;
  raise notice 'facebook_pages: granted select on % columns to authenticated', granted;
end $$;

commit;

-- ── VERIFY ─────────────────────────────────────────────────────────────────
-- (a) No secret column is readable by authenticated (expect 0 rows):
--   select table_name, column_name from information_schema.columns
--    where table_schema='public' and table_name in ('settings','facebook_pages')
--      and (column_name ~ '_encrypted$' or (table_name='settings' and column_name='lead_api_key_hash'))
--      and has_column_privilege('authenticated', format('public.%I', table_name), column_name, 'SELECT');
--
-- (b) Every other column IS readable (expect 0 rows):
--   select table_name, column_name from information_schema.columns
--    where table_schema='public' and table_name in ('settings','facebook_pages')
--      and column_name !~ '_encrypted$' and not (table_name='settings' and column_name='lead_api_key_hash')
--      and not has_column_privilege('authenticated', format('public.%I', table_name), column_name, 'SELECT');
--
-- (c) No table-level privilege is left for authenticated or anon (expect 0 rows):
--   select table_name, grantee, privilege_type from information_schema.role_table_grants
--    where table_schema='public' and table_name in ('settings','facebook_pages') and grantee in ('authenticated','anon');
--
-- (d) The dashboard's exact read works as authenticated, and '*' is refused (run as one script; the DO block raises if
--     either expectation fails, and the transaction is rolled back so nothing changes):
--   begin;
--   set local role authenticated;
--   do $$ begin
--     perform id, business_name, therapist_name, primary_color, working_hours_start, working_hours_end, tenant_id,
--       business_phone, working_days, bot_active, bot_mode, review_url, business_tax_status, send_receipt_auto,
--       gap_fill_enabled, reminders_enabled, review_requests_enabled, winback_enabled, package_reminders_enabled,
--       business_hours, faq, green_api_instance, green_api_url, automations, branding, facebook_page_id,
--       facebook_page_name, facebook_connected_at, facebook_page_subscribed, ai_generation_cap, business_fields,
--       business_tax_status_set_at, meta_pixel_id, tiktok_pixel_id, google_tag_id
--     from public.settings limit 0;
--     perform page_id, page_name, is_active, instagram_business_id from public.facebook_pages limit 0;
--     begin
--       perform * from public.settings limit 0;
--       raise exception 'FAIL: select * on settings still allowed';
--     exception when insufficient_privilege then null;
--     end;
--     begin
--       perform page_access_token_encrypted from public.facebook_pages limit 0;
--       raise exception 'FAIL: page token still readable';
--     exception when insufficient_privilege then null;
--     end;
--   end $$;
--   rollback;
--
-- (e) In the app (preview, demo or test tenant): the dashboard loads with the business name and hours; Settings opens and
--     saves; the ads screen (המודעות שלי) loads for a tenant with a connected Page.
--
-- ── ROLLBACK ───────────────────────────────────────────────────────────────
--   grant select on public.settings to authenticated;
--   grant select, insert, update, delete on public.facebook_pages to authenticated;
-- (the column grants can stay; they are a subset of the table grant)
