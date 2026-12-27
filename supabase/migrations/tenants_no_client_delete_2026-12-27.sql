-- STATUS: APPLIED 2026-12-27 (owner approved in chat). Verify queries below.
--
-- Found by the 2026-12-27 audit: `authenticated` held DELETE and TRUNCATE on public.tenants, and the policy
-- tenants_delete_owner (USING is_tenant_owner(id)) let any owner session delete its whole tenant row. 67 foreign keys
-- cascade from tenants (clients, forms, receipts, payments...). The /demo route hands every visitor the demo owner
-- session, so any visitor could wipe the demo with one REST call. No code in app/ or lib/ deletes tenants.
-- Fix: take the privilege away (no row is read, changed or deleted). The policy is left in place; without the grant it
-- can never apply. Businesses are deactivated through plan_status, never deleted ("nothing gets deleted" rule).

revoke delete, truncate on table public.tenants from authenticated, anon;

-- verify: expect no DELETE / TRUNCATE for authenticated or anon
-- select grantee, privilege_type from information_schema.role_table_grants
--  where table_schema='public' and table_name='tenants' and grantee in ('authenticated','anon')
--    and privilege_type in ('DELETE','TRUNCATE');   -> 0 rows
