-- manual_facebook_test_business.sql
--
-- STATUS: manual, optional. Run by hand in the Supabase SQL editor, ONLY to test the Facebook features on ONE test business.
--
-- WHY: Facebook features (My ads, campaign templates) are off for everyone until NEXT_PUBLIC_FB_CONNECT_ENABLED=1.
-- These two switches turn them on for a single business, so the owner can test while nobody else sees anything:
--   facebook_connect   -> "תוכן" > "קמפיינים בפייסבוק" and the Facebook connection in Settings
--   campaign_templates -> "+ קמפיין חדש מתבנית" and the "עצרי" button (needs add_ad_actions.sql first)
-- It never touches the owner's real business (refused below).

-- STEP 1: find the test business id (name + id). Pick the test one; never 448e9e45-....
select tenant_id, business_name from public.settings
 where tenant_id <> '448e9e45-2251-4572-b665-886c5bc7a4c8'
 order by business_name;

-- STEP 2: put that id in place of TEST_TENANT_ID (once below, and in UNDO later) and run this block.
do $$
declare t uuid := 'TEST_TENANT_ID';
begin
  if t = '448e9e45-2251-4572-b665-886c5bc7a4c8' then raise exception 'not on the real business'; end if;
  update public.settings s
     set automations = jsonb_set(x.base, '{feature_flags}',
                         coalesce(x.base->'feature_flags', '{}'::jsonb) || '{"facebook_connect": true, "campaign_templates": true}'::jsonb, true)
    from (select tenant_id, case when jsonb_typeof(automations) = 'object' then automations else '{}'::jsonb end as base
            from public.settings where tenant_id = t) x
   where s.tenant_id = x.tenant_id;
  if not found then raise exception 'no settings row for %', t; end if;
end $$;

-- VERIFY: both should be true for the test business only.
select tenant_id, business_name, automations->'feature_flags'->'facebook_connect' as facebook_connect,
       automations->'feature_flags'->'campaign_templates' as campaign_templates
  from public.settings
 where automations->'feature_flags' ? 'facebook_connect' or automations->'feature_flags' ? 'campaign_templates';

-- UNDO (after the test): replace TEST_TENANT_ID and run.
-- update public.settings
--    set automations = jsonb_set(automations, '{feature_flags}', (automations->'feature_flags') - 'facebook_connect' - 'campaign_templates')
--  where tenant_id = 'TEST_TENANT_ID';
