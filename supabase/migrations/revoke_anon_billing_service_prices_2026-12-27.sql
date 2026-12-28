-- STATUS: APPLIED 2026-12-28 (owner pre-approved). Verified live: grants, storage policies, bucket limits, rate_limit_hit.
--
-- revoke_anon_billing_service_prices_2026-12-27.sql  (audit 2026-12-27, LO-09)
--
-- Read live 2026-12-27: anon still held DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE on
-- public.billing_recurring_addons and SELECT on public.service_prices. RLS blocks it today (every policy on both tables is
-- for `authenticated`), but TRUNCATE is not subject to RLS at all, and a future permissive policy for PUBLIC would open
-- the rest.
--
-- Nothing logged-out reads them directly:
--   service_prices    the public pages read services through get_public_services / get_public_page (SECURITY DEFINER,
--                     run as owner, unaffected). Every other reader is a signed-in session (app/beautyos.jsx) or a
--                     service-role route (claim, confirm/reschedule, waitlist/join, whatsapp-webhook, vouchers, rebook).
--   billing_recurring_addons  read only by app/api/billing/charge-due (service role) and platform_tenant_metrics (definer).
--
-- Risk: very low. anon only; authenticated keeps its grants (governed by RLS).
-- Rollback: grant select on public.service_prices to anon;  (billing_recurring_addons should never go back to anon)

begin;
revoke all on table public.billing_recurring_addons from anon;
revoke all on table public.service_prices from anon;
commit;

-- ── verify ──────────────────────────────────────────────────────────────────
-- select table_name, privilege_type from information_schema.role_table_grants
--  where table_schema='public' and grantee='anon' and table_name in ('billing_recurring_addons','service_prices');   -> 0 rows
-- the public booking page still lists services (anon key):
-- select count(*) from public.get_public_services('00000000-0000-0000-0000-000000000001');   -> > 0
