-- rls_initplan_and_fk_indexes_2026-12-26.sql
--
-- Scale pass (2026-12-26): what the Supabase performance advisor flags that grows with the number of businesses.
--  1. Eight RLS policies called auth.uid() once PER ROW. Same rule, now `(select auth.uid())`, evaluated once per query.
--     ALTER POLICY only: who may see what does not change, and no row is touched.
--  2. Indexes for foreign keys that are looked up by tenant / appointment / client, so a lookup or a cascading
--     delete does not scan the whole table once there are many businesses. CREATE INDEX IF NOT EXISTS only.
-- Nothing is dropped and no data is written.

alter policy tenants_see_own_pages on public.facebook_pages
  using (tenant_id in (select tm.tenant_id from public.tenant_members tm where tm.user_id = (select auth.uid())));
alter policy tenants_manage_own_pages on public.facebook_pages
  using (tenant_id in (select tm.tenant_id from public.tenant_members tm where tm.user_id = (select auth.uid()) and tm.role = any (array['owner'::text, 'admin'::text])));
alter policy tenants_see_own_activities on public.lead_activities
  using (tenant_id in (select tm.tenant_id from public.tenant_members tm where tm.user_id = (select auth.uid())));
alter policy users_see_own_notifications on public.notifications
  using (user_id = (select auth.uid()));
alter policy owner_phones_read_own on public.owner_phones
  using (user_id = (select auth.uid()));
alter policy tenants_insert_authenticated on public.tenants
  with check (owner_id = (select auth.uid()));
alter policy academy_progress_read_own on public.academy_lesson_progress
  using (tenant_id = (select public.get_user_tenant_id()) and user_id = (select auth.uid()));
alter policy academy_progress_insert_own on public.academy_lesson_progress
  with check (tenant_id = (select public.get_user_tenant_id()) and user_id = (select auth.uid()) and exists (
    select 1 from public.academy_lessons l join public.academy_courses c on c.id = l.course_id
     where l.id = academy_lesson_progress.lesson_id and l.published and c.published and public.academy_has_grant(l.course_id)));

create index if not exists notifications_tenant_id_idx          on public.notifications (tenant_id);
create index if not exists owner_notifications_appointment_idx  on public.owner_notifications (appointment_id);
create index if not exists slot_offers_appointment_idx          on public.slot_offers (appointment_id);
create index if not exists slot_offers_client_idx               on public.slot_offers (client_id);
create index if not exists wa_auto_claims_appointment_idx       on public.wa_auto_claims (appointment_id);
create index if not exists loyalty_adjustments_client_idx       on public.loyalty_adjustments (client_id);
create index if not exists loyalty_redemptions_client_idx       on public.loyalty_redemptions (client_id);
create index if not exists membership_redemptions_membership_idx on public.membership_redemptions (membership_id);
create index if not exists packages_offering_idx                on public.packages (offering_id);
create index if not exists product_stock_ledger_product_idx     on public.product_stock_ledger (product_id);
create index if not exists gift_voucher_ledger_receipt_idx      on public.gift_voucher_ledger (receipt_id);
create index if not exists gift_vouchers_receipt_idx            on public.gift_vouchers (receipt_id);
create index if not exists publish_jobs_tenant_idx              on public.publish_jobs (tenant_id);
create index if not exists publish_events_tenant_idx            on public.publish_events (tenant_id);
create index if not exists support_messages_tenant_idx          on public.support_messages (tenant_id);
create index if not exists tenants_owner_idx                    on public.tenants (owner_id);
create index if not exists leads_first_appointment_idx          on public.leads (first_appointment_id);

-- Verify:
-- select tablename, policyname, coalesce(qual, with_check) from pg_policies where schemaname='public'
--   and policyname in ('tenants_see_own_pages','tenants_manage_own_pages','tenants_see_own_activities','users_see_own_notifications',
--   'owner_phones_read_own','tenants_insert_authenticated','academy_progress_read_own','academy_progress_insert_own');
--   -> every auth.uid() reads "( SELECT auth.uid() AS uid)"
-- select count(*) from pg_indexes where schemaname='public' and indexname in ('notifications_tenant_id_idx','owner_notifications_appointment_idx',
--   'slot_offers_appointment_idx','slot_offers_client_idx','wa_auto_claims_appointment_idx','tenants_owner_idx','leads_first_appointment_idx'); -> 7
