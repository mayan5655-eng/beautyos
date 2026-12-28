-- STATUS: APPLIED 2026-12-28. Verified live: the demo guard is in claim_tenant_slug, anon cannot execute it, authenticated can.
-- demo_slug_lock_2026-12-28.sql
--
-- 2026-12-27 audit HI-04: the public demo (/demo/<field>) hands any visitor a signed-in session, and claim_tenant_slug let that
-- session move the demo's public page to any free kalmea.app address. The demo businesses keep demo-cosmetics / demo-nails.
-- Same function otherwise (add_slug_claim_rpc.sql). No data is changed.

create or replace function public.claim_tenant_slug(p_slug text)
returns table (id uuid, slug text)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tenant uuid := public.get_user_tenant_id();
begin
  if v_tenant is null then
    raise exception 'no business for this session' using errcode = '42501';
  end if;
  if v_tenant in ('00000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000002'::uuid) then
    raise exception 'the demo address cannot be changed' using errcode = '42501';
  end if;
  return query
    update public.tenants t
       set slug = p_slug
     where t.id = v_tenant
    returning t.id, t.slug;
end;
$$;

revoke all on function public.claim_tenant_slug(text) from public;
revoke all on function public.claim_tenant_slug(text) from anon;
grant execute on function public.claim_tenant_slug(text) to authenticated;

-- ── VERIFY ─────────────────────────────────────────────────────────────────
-- 1) the demo guard is in the function:
--      select position('demo address' in pg_get_functiondef('public.claim_tenant_slug(text)'::regprocedure)) > 0;
-- 2) anon still cannot call it, authenticated can:
--      select has_function_privilege('anon', 'public.claim_tenant_slug(text)', 'execute'),
--             has_function_privilege('authenticated', 'public.claim_tenant_slug(text)', 'execute');
