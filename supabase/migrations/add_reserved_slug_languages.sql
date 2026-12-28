-- add_reserved_slug_languages.sql
--
-- STATUS: pending (run by hand in the Supabase SQL editor; nothing here is applied automatically).
--
-- WHY: kalmea.app/ar and kalmea.app/en are now the Arabic and English homepages, and kalmea.app/calculator is the public
-- money calculator. A route wins over app/[slug], so a business whose address is one of these words would lose her
-- booking page to it. lib/slug.ts already refuses all three in the app; this makes the database refuse them too.
--
-- WHAT: tenants_slug_not_reserved is recreated with 'ar', 'en' and 'calculator' added to the list of
-- add_reserved_slug_tutorials.sql, so it is safe to run before or after that file, and more than once. No data is
-- changed. If a business already uses one of the words, the block stops and changes nothing: tell Claude, her address
-- has to move first.

do $$
declare
  taken text;
begin
  select string_agg(slug, ', ') into taken from public.tenants where slug in ('ar', 'en', 'calculator', 'tutorials');
  if taken is not null then
    raise exception 'a business already uses the address(es) % - nothing was changed', taken;
  end if;

  if exists (select 1 from pg_constraint where conname = 'tenants_slug_not_reserved') then
    alter table public.tenants drop constraint tenants_slug_not_reserved;
  end if;
  alter table public.tenants
    add constraint tenants_slug_not_reserved
    check (
      slug is null
      or slug not in (
        'api', 'auth', 'book', 'claim', 'community', 'confirm', 'dashboard',
        'form', 'login', 'onboarding', 'privacy', 'reset-password', 'signup',
        'skin-scan', 'terms', 'review', 'reviews',
        'accessibility', 'data-deletion', 'demo', 'logo', 'og', 'tutorials',
        'admin', 'app', 'assets', 'blog', 'help', 'icons', 'images', 'new',
        'pricing', 'public', 'settings', 'splash', 'static', 'support',
        'www', '_next',
        'ar', 'en', 'calculator'
      )
    );
  raise notice 'tenants_slug_not_reserved now includes ar, en and calculator';
end $$;

-- ── VERIFY ─────────────────────────────────────────────────────────────────
-- 1) the constraint has the words (expect true, true, true):
--      select pg_get_constraintdef(oid) like '%''ar''%', pg_get_constraintdef(oid) like '%''en''%',
--             pg_get_constraintdef(oid) like '%calculator%'
--        from pg_constraint where conname = 'tenants_slug_not_reserved';
-- 2) nobody is on them (expect 0):
--      select count(*) from public.tenants where slug in ('ar', 'en', 'calculator');
