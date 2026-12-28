-- STATUS: APPLIED 2026-12-28 (owner pre-approved). Verify below.
-- billing_recurring_addons is written and read only by the server (service role: app/api/billing/*, lib/billing/repo.ts via
-- admin(), lib/botNoticesRun.ts). No browser code touches it. `authenticated` still held INSERT/UPDATE/DELETE/TRUNCATE;
-- RLS covered the first three, nothing covers TRUNCATE. Take all writes away from signed-in users. No row changes.
revoke insert, update, delete, truncate on table public.billing_recurring_addons from authenticated;
-- verify: select privilege_type from information_schema.role_table_grants
--   where table_name='billing_recurring_addons' and grantee in ('anon','authenticated');   -> SELECT (authenticated) only
