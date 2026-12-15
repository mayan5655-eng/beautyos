-- add_tracking_pixels.sql
--
-- STATUS: pending (run by hand in the Supabase SQL editor; nothing here is applied automatically).
--
-- WHAT: three nullable columns on settings for a cosmetician's own ad pixels, plus a narrow public function that returns ONLY those three
-- values for one tenant, so her public page / booking page can load them. The existing get_public_branding function is not touched.
-- The IDs are not secrets (they are visible in any page's source). The format checks mirror lib/pixels/ids.ts.
-- Safe to run more than once.

alter table public.settings add column if not exists meta_pixel_id text;
alter table public.settings add column if not exists tiktok_pixel_id text;
alter table public.settings add column if not exists google_tag_id text;

do $$ begin
  alter table public.settings add constraint settings_meta_pixel_id_fmt   check (meta_pixel_id   is null or meta_pixel_id   ~ '^[0-9]{15,16}$');
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.settings add constraint settings_tiktok_pixel_id_fmt check (tiktok_pixel_id is null or tiktok_pixel_id ~ '^[A-Z0-9]{10,30}$');
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.settings add constraint settings_google_tag_id_fmt  check (google_tag_id    is null or google_tag_id    ~ '^(G|AW)-[A-Z0-9]{4,20}$');
exception when duplicate_object then null; end $$;

create or replace function public.get_tenant_pixels(p_tenant_id uuid)
returns table (meta_pixel_id text, tiktok_pixel_id text, google_tag_id text)
language sql
stable
security definer
set search_path = public
as $$
  select s.meta_pixel_id, s.tiktok_pixel_id, s.google_tag_id
  from public.settings s
  where s.tenant_id = p_tenant_id
  limit 1;
$$;

revoke all on function public.get_tenant_pixels(uuid) from public;
grant execute on function public.get_tenant_pixels(uuid) to anon, authenticated;

-- VERIFY 1: three columns exist (expect 3 rows)
-- select column_name from information_schema.columns where table_schema='public' and table_name='settings' and column_name in ('meta_pixel_id','tiktok_pixel_id','google_tag_id');
-- VERIFY 2: the function answers (expect one row, three nulls until a pixel is saved) - use a demo/test tenant id
-- select * from public.get_tenant_pixels('00000000-0000-0000-0000-000000000000'::uuid);
