-- book_purchases_2026-12-16.sql
--
-- "512 פרוטוקולים" sold on its own (owner decisions 2026-12-16: a login to the app, 179 ₪ / launch 149 ₪, paid through Grow on
-- her own account, no credit toward a later Kalmea plan). One row per purchase. lib/bookSale.ts is the only code that writes it,
-- always with the service role: there are NO row-level policies, so the browser can never read or write it.
--
--   status  pending        the Grow payment page was opened, no confirmed payment yet
--           granted        paid (Grow confirmed: process id + amount + statusCode 2) or granted by her by hand; user_id may read the book
--           needs_review   Grow confirmed the payment but the account could not be linked: shown on her admin screen for a manual grant
--           failed         Grow reported a refused payment
--           revoked        she took the access back by hand
--
-- A NEW account made for a buyer gets a business from the sign-up trigger like every account; tenant_id records it, and the app treats
-- it as "book only" (lib/bookOnly.ts) until she chooses "try Kalmea" (converted_at).
--
-- Safe to run twice. Run it in Supabase > SQL Editor. Verify with the two queries at the bottom.

create table if not exists public.book_purchases (
  id              uuid primary key default gen_random_uuid(),
  created_at      timestamptz not null default now(),
  email           text not null,
  full_name       text,
  phone           text,
  lang            text not null default 'he' check (lang in ('he', 'ar', 'en')),
  amount          numeric(10,2) not null default 0,
  source          text not null default 'grow' check (source in ('grow', 'manual')),
  status          text not null default 'pending' check (status in ('pending', 'granted', 'needs_review', 'failed', 'revoked')),
  process_id      text unique,
  transaction_id  text,
  asmachta        text,
  user_id         uuid references auth.users(id) on delete set null,
  existing_user   boolean not null default false,
  -- The business the sign-up trigger (handle_new_user) made for a NEW account. While converted_at is empty that business is
  -- "book only": no calendar, no public booking page, not counted as a trial sign-up. "Try Kalmea" sets converted_at.
  tenant_id       uuid references public.tenants(id) on delete set null,
  converted_at    timestamptz,
  claim_hash      text,
  claimed_at      timestamptz,
  paid_at         timestamptz,
  granted_at      timestamptz,
  granted_by      uuid,
  note            text
);

create index if not exists book_purchases_email_idx on public.book_purchases (lower(email));
create index if not exists book_purchases_user_idx on public.book_purchases (user_id) where status = 'granted';
create index if not exists book_purchases_tenant_idx on public.book_purchases (tenant_id) where tenant_id is not null and converted_at is null;
create index if not exists book_purchases_created_idx on public.book_purchases (created_at desc);

alter table public.book_purchases enable row level security;
revoke all on public.book_purchases from anon, authenticated;

-- kalmea.app/protocols is now the book's sale page, and a route wins over a business address (app/[slug]): the database refuses
-- 'protocols' as a business address too (lib/slug.ts already does). The full list of add_reserved_slug_languages.sql plus 'protocols',
-- so it is safe before or after that file. If a business already uses the word, nothing here changes and it says so.
do $$
begin
  if exists (select 1 from public.tenants where slug = 'protocols') then
    raise notice 'a business already uses the address protocols: reserved-address list NOT changed, tell Claude';
    return;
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
        'ar', 'en', 'calculator', 'protocols'
      )
    ) not valid;
end $$;

-- Verify (each should return one row; the third says true):
-- select count(*) as rows_now from public.book_purchases;
-- select relrowsecurity from pg_class where relname = 'book_purchases';
-- select pg_get_constraintdef(oid) like '%protocols%' from pg_constraint where conname = 'tenants_slug_not_reserved';
