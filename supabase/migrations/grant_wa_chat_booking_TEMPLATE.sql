-- grant_wa_chat_booking_TEMPLATE.sql
--
-- NOT A MIGRATION. A template for letting the WhatsApp bot of ONE business book appointments in the conversation
-- (lib/waBooking/gate.js chatBookingOn), while the feature is being proven on single businesses.
-- Replace the tenant id, run by hand, and run the VERIFY line.
--
-- It does nothing by itself. The bot books in the chat only when ALL of these hold:
--   1. the platform switch is on: the environment variable WA_CHAT_BOOKING=1 (Vercel);
--   2. this flag is true for the business (below);
--   3. the business's bot is on (settings.bot_active = true) and messages to her number reach the webhook.
-- feature_flags is a protected key: a business cannot set it from the app (lib/settingsColumns.ts), only this can.
--
-- Never run it for the founder's own tenant without deciding to. Start with the demo tenant or a test tenant.

update public.settings
   set automations = jsonb_set(
         coalesce(automations, '{}'::jsonb),
         '{feature_flags}',
         coalesce(automations -> 'feature_flags', '{}'::jsonb) || '{"wa_chat_booking": true}'::jsonb,
         true)
 where tenant_id = '00000000-0000-0000-0000-000000000000';   -- <- the business's tenant id

-- To take it back: replace true with false above.

-- VERIFY: should return true
--   select automations -> 'feature_flags' -> 'wa_chat_booking' from public.settings where tenant_id = '00000000-0000-0000-0000-000000000000';
