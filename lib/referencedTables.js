// lib/referencedTables.js
//
// Every table the CODE references, by name, in one place.
//
// Three times a feature shipped whose table did not exist in production, or
// existed with another name or shape - facebook_webhook_events (old shape,
// no readers), facebook_pages (missing columns), owner_questions (created as
// next_questions by a hand-run migration). Every one passed the build,
// because the build cannot see the database, and every write sat behind a
// deliberate catch-and-continue, so the failure was invisible until someone
// looked at the actual database.
//
// This list is guarded from BOTH sides, which is what makes it a check that
// runs rather than a comment that rots:
//
//   * test-referenced-tables.js greps the source for .from('...') calls and
//     fails the suite if the code references a table this list does not
//     carry. So the list cannot fall behind the code. (The list MAY carry a
//     table no .from() call names - tenant_members is here because the RLS
//     resolver functions read it inside the database, where no grep sees.)
//   * lib/invariants.js (nightly cron) asks the database, via the
//     service-role schema_objects() RPC, whether every table here exists.
//     So the database cannot fall behind the list - a missing table becomes
//     a WhatsApp message that night, not a discovery weeks later.
//
// When adding a table: create the migration, reference it from code, and add
// it here. The test tells you if you forget; the cron tells you if the
// migration never actually ran in prod.

// Critical COLUMNS per table - the shape half of the guard. Existence alone
// missed the second failure mode twice: facebook_pages existed but lacked the
// columns the OAuth callback writes, and owner_questions existed (renamed
// from next_questions) without status/result, so every insert and read
// failed behind catch-and-continue. Listed here: the columns whose absence
// silently kills a feature. Not every column - the ones writes and filters
// depend on.
export const REFERENCED_COLUMNS = {
  owner_questions: ['kind', 'payload', 'status', 'result', 'answered_at'],
  ops_events: ['source', 'severity', 'message', 'whatsapp_delivery'],
  content_plans: ['tenant_id', 'week_start', 'status'],
  content_items: ['tenant_id', 'plan_id', 'template_key', 'values', 'planned_for', 'status', 'reminder_sent_at'],
  content_item_platforms: ['item_id', 'tenant_id', 'platform', 'caption', 'hashtags', 'edited'],
  content_preferences: ['tenant_id', 'posting_days', 'post_hour', 'items_per_week', 'platforms', 'reminders'],
  publish_jobs: ['tenant_id', 'item_id', 'platform', 'page_id', 'run_at', 'state', 'attempts', 'container_id', 'idempotency_key'],
  publish_events: ['job_id', 'tenant_id', 'event'],
  cron_runs: ['job', 'last_run_at', 'last_finished_at', 'last_ok', 'last_status', 'last_ms', 'last_summary', 'last_error'], // cron_runs_finish_2026-12-26.sql
  admin_tenant_contacts: ['tenant_id', 'status', 'note', 'follow_up_on', 'contacted_at', 'updated_at'],
  calculator_leads: ['id', 'name', 'phone_e164', 'lang', 'clients', 'lapsed', 'avg_price', 'rhythm_weeks', 'waiting_ils', 'monthly_ils', 'marketing_consent', 'source', 'created_at'],
  prospects: ['id', 'name', 'phone_e164', 'instagram', 'treatment', 'source', 'status', 'last_contacted_at', 'contact_count'],
  facebook_pages: ['page_id', 'page_access_token_encrypted', 'is_active', 'long_lived_token_expires_at'],
  facebook_webhook_events: ['leadgen_id', 'payload', 'processed', 'error_message'],
  facebook_oauth_states: ['state', 'user_id', 'tenant_id'],
  service_prices: ['name', 'price', 'duration', 'active', 'description', 'requires_deposit'],
  slot_offers: ['token', 'slot_date', 'slot_start_minute', 'status', 'expires_at', 'claimed_at', 'duration', 'client_id', 'phone'],
  appointments: ['date', 'start_minute', 'duration', 'client_id', 'client_phone', 'confirmation_status', 'confirmation_sent', 'self_booked'],
  leads: ['source', 'external_id', 'status', 'ai_score', 'email', 'raw_form_data', 'received_at'],
  settings: ['lead_api_key_hash'],
  receipts: ['grow_payment_id', 'legal_status', 'legal_provider', 'legal_doc_id', 'legal_doc_number', 'legal_doc_type', 'legal_doc_url', 'legal_issued_at', 'legal_error', 'legal_attempts', 'legal_attempted_at'],
  receipt_voids: ['credit_status', 'credit_doc_id', 'credit_doc_number', 'credit_doc_url', 'credit_issued_at', 'credit_error', 'credit_attempts', 'credit_attempted_at'],
  legal_receipt_accounts: ['provider', 'credentials_encrypted', 'environment', 'needs_reconnect'],
  ad_spend: ['tenant_id', 'day', 'source', 'amount', 'origin'],
  staff_members: ['tenant_id', 'name', 'color', 'active', 'is_owner', 'hours', 'services', 'sort_order'],
  grow_accounts: ['tenant_id', 'user_id', 'enabled'],
  // Every column lib/grow/repo.ts SELECTs (a missing one makes every callback 500), plus transaction_token: without it a payment is
  // recorded with nothing a refund can use, silently (repo.markPaid falls back).
  grow_payments: ['tenant_id', 'status', 'amount', 'process_id', 'notify_token', 'receipt_id', 'invoice_url', 'updated_at', 'payer_phone', 'created_at', 'transaction_id', 'paid_at', 'transaction_token', 'client_id', 'client_name', 'appointment_id', 'description',
    // add_loyalty_2026-11-05.sql: the loyalty reward of a till charge, read on its own by repo.loyaltyIntentOf (never in SELECT).
    'loyalty_redemption',
    // money-server-2026-12-15.sql: the till's credit/deposit adjustments, marked used by the server when Grow confirms.
    'till_adjustments'],
  grow_signup_requests: ['tenant_id', 'name', 'phone', 'business_name', 'business_id', 'status'],
  grow_cancel_policies: ['tenant_id', 'policy'],
  appointment_policy_consents: ['tenant_id', 'appointment_id', 'mode', 'snapshot', 'token_id', 'status'],
  grow_card_tokens: ['tenant_id', 'appointment_id', 'token_ref', 'token_encrypted', 'card_last4'],
  grow_card_consents: ['tenant_id', 'appointment_id', 'client_id', 'consent_text', 'consent_version', 'consented_at', 'mode', 'process_id', 'process_token', 'status', 'token_id'],
  grow_token_charges: ['tenant_id', 'client_id', 'appointment_id', 'token_id', 'unique_identifier', 'group_identifier', 'amount', 'purpose', 'status', 'grow_error_id', 'error', 'transaction_id', 'transaction_token', 'asmachta', 'looked_up'],
  cancellation_fee_items: ['tenant_id', 'appointment_id', 'kind', 'amount', 'status', 'grow_payment_id', 'receipt_id'],
  // supabase/migrations/add_gift_vouchers_2026-11-08.sql - lib/giftVoucherRepo.ts, app/api/vouchers. Until it runs the feature says so.
  gift_vouchers: ['tenant_id', 'code', 'token', 'kind', 'initial_amount', 'balance', 'status', 'expires_at', 'sold_via', 'grow_payment_id', 'receipt_id', 'sale_key'],
  gift_voucher_ledger: ['tenant_id', 'voucher_id', 'kind', 'amount', 'balance_after', 'receipt_id', 'reverses_id', 'idem_key'],
  // supabase/migrations/add_products_inventory_2026-11-08.sql - lib/productRepo.ts, app/api/products. Until it runs the feature says so.
  products: ['tenant_id', 'name', 'brand', 'price', 'cost_price', 'sku', 'stock', 'low_stock_threshold', 'routine_types', 'archived_at'],
  product_stock_ledger: ['tenant_id', 'product_id', 'kind', 'delta', 'stock_after', 'receipt_id', 'line_no', 'reverses_id', 'idem_key', 'reason'],
  client_credits: ['tenant_id', 'client_id', 'amount', 'used_at'],
  billing_subscriptions: ['tenant_id', 'price', 'status', 'next_charge_at', 'token_ref', 'card_last4', 'failed_attempts', 'past_due_since', 'last_attempt_at', 'canceled_at', 'ends_at'],
  billing_payments: ['unique_identifier', 'tenant_id', 'subscription_id', 'kind', 'status', 'amount', 'period_start', 'period_end', 'invoice_status', 'invoice_number', 'invoice_url'],
  billing_card_consents: ['tenant_id', 'consent_text', 'consent_version', 'accepted_at'],
  // add_billing_addons.sql (paid add-on packs, behind NEXT_PUBLIC_ADDON_PACKS). Until it is run the nightly check reports it missing.
  billing_addons: ['tenant_id', 'pack', 'units', 'usd_allowance', 'price', 'period_month', 'payment_id'],
  // add_bot_addon_2026-12-13.sql (the WhatsApp bot as a monthly add-on, behind NEXT_PUBLIC_BOT_ADDON). Pending until run by hand.
  billing_recurring_addons: ['tenant_id', 'addon', 'status', 'price', 'current_period_end', 'started_at', 'canceled_at'],
  grow_onboarding_updates: ['user_id', 'tracking_code', 'match_state', 'matched_tenant_id', 'had_api_key'],
  wa_cloud_messages: ['tenant_id', 'mode', 'status', 'reason', 'wa_message_id', 'recipient_hash', 'cost_estimate_usd', 'delivery_status', 'billable'],
  // add_wa_auto_messages.sql - lib/waCloud/auto.ts: the automatic reminders' idempotency claims and opt-outs. Pending until run by hand.
  wa_auto_claims: ['idempotency_key', 'tenant_id', 'appointment_id', 'kind', 'mode', 'status', 'wa_message_id'],
  wa_auto_optouts: ['tenant_id', 'recipient_hash', 'source'],
  grow_onboarding_pending: ['tenant_id', 'tracking_code', 'consumed_at'],
  grow_account_secrets: ['tenant_id', 'api_key_encrypted'],
  treatment_results: ['service_id', 'service_name', 'before_url', 'after_url', 'caption', 'sessions', 'consent_name', 'consent_given_on', 'consent_confirmed', 'consent_confirmed_at', 'published', 'client_id'],
  // add_client_pages_2026-10-25.sql - lib/clientPageData.ts, app/api/client-page: the client's personal results page.
  client_pages: ['tenant_id', 'client_id', 'token_id', 'aftercare', 'expires_at', 'revoked_at', 'first_opened_at', 'last_opened_at', 'open_count'],
  // add_loyalty_2026-11-05.sql - lib/loyalty.js, lib/clientPageData.ts, app/beautyos.jsx: the loyalty stamp card ledgers.
  loyalty_redemptions: ['tenant_id', 'client_id', 'receipt_id', 'reward', 'every', 'stamps_used'],
  loyalty_adjustments: ['tenant_id', 'client_id', 'delta', 'reason'],
  // whatsapp-manual-mode.sql (live) - see
  // lib/platformSettings.js, lib/ownerNotify.js, app/api/admin/whatsapp-mode,
  // app/api/push/subscribe.
  platform_settings: ['whatsapp_auto_utility_enabled', 'phone_verify_signup', 'phone_verify_existing', 'phone_verify_since'],
  // add_owner_phone_verification.sql - lib/phoneVerify/store.ts: one verified mobile per account, and every code sent.
  owner_phones: ['phone_e164', 'user_id', 'tenant_id'],
  phone_otp: ['phone_e164', 'purpose', 'user_id', 'ip_hash', 'code_hash', 'expires_at', 'attempts', 'consumed_at', 'send_status'],
  push_subscriptions: ['tenant_id', 'endpoint', 'p256dh', 'auth'],
  owner_notifications: ['tenant_id', 'kind', 'title', 'body', 'read_at'],
  whatsapp_inbound: ['tenant_id', 'phone', 'body', 'source'],
  // money-server-2026-12-15.sql: a manually activated plan's end date (admin, manual-plan sweep).
  tenants: ['paid_until'],
  // whatsapp-messages-appointment-id.sql: lets a moved/deleted booking supersede its queued reminders.
  whatsapp_messages: ['appointment_id'],
};

// Unique indexes the money code relies on to refuse a duplicate: a second receipt for one card charge, a second successful
// subscription charge for one period, a reused Grow identifier. Without them the code still runs, so nothing else would notice.
export const REQUIRED_INDEXES = [
  'receipts_grow_payment_uniq',
  'billing_payments_one_success_per_period',
  'billing_payments_unique_identifier_key',
];

export const REFERENCED_TABLES = [
  'ad_spend',
  // supabase/migrations/add_wa_cloud.sql - lib/waCloud/send.ts, app/api/wa-cloud/webhook, the admin cost log.
  'wa_cloud_messages',
  // supabase/migrations/add_wa_auto_messages.sql - lib/waCloud/auto.ts, lib/waCloud/autoRun.ts, the Cloud webhook's button taps.
  'wa_auto_claims',
  'wa_auto_optouts',
  // supabase/migrations/add_whatsapp_inbound.sql - lib/waConversation.js: the WhatsApp bot's memory.
  'whatsapp_inbound',
  // supabase/migrations/wa_inbound_central_2026-12-27.sql - lib/waInbound.js: the inbound webhook's (instance, message id) dedupe.
  'whatsapp_webhook_seen',
  'marketing_suppressions',
  'grow_accounts',
  'grow_payments',
  'grow_cancel_policies',
  'appointment_policy_consents',
  'grow_card_tokens',
  'grow_card_consents',
  'grow_token_charges',
  'cancellation_fee_items',
  // supabase/migrations/add_gift_vouchers_2026-11-08.sql - gift vouchers (lib/giftVouchers.ts).
  'gift_vouchers',
  'gift_voucher_ledger',
  // supabase/migrations/add_products_inventory_2026-11-08.sql - products and inventory (lib/products.ts).
  'products',
  'product_stock_ledger',
  'client_credits',
  'grow_signup_requests',
  'billing_subscriptions',
  'book_purchases',
  'billing_payments',
  'billing_card_consents',
  'billing_addons',
  'billing_recurring_addons',
  'grow_onboarding_updates',
  'grow_onboarding_pending',
  'grow_account_secrets',
  'ad_actions', 'landing_funnel',            // supabase/migrations/add_ad_actions.sql (campaign templates, stage 3)
  'advisor_messages',
  'admin_tenant_contacts',
  'ai_usage',
  'appointments',
  'auto_reminders_log',
  'campaign_posts',
  'campaigns',
  'client_photos',
  'clients',
  'content_item_platforms',
  'content_items',
  'content_plans',
  'content_preferences',
  'community_posts',
  'designs',
  'expenses',
  'facebook_oauth_states',
  'facebook_pages',
  'facebook_webhook_events',
  'forms',
  'leads',
  'legal_receipt_accounts',
  'ops_events',
  'cron_runs',
  'owner_notifications',
  'owner_phones',
  'owner_questions',
  'package_entries',
  'package_offerings',
  'packages',
  'phone_otp',
  'platform_admins',
  'platform_settings',
  'publish_events',
  'publish_jobs',
  'product_feedback', // add_product_feedback_2026-10-30.sql; the nightly check reports it missing until that SQL runs
  'calculator_leads', // add_calculator_leads_2026-12-15.sql (live); the public money calculator's leads
  'quiz_leads', // add_quiz_leads_2026-12-21.sql (live); call-back requests from the public clinic check (/bdika)
  'kalmea_leads', // add_kalmea_leads_2026-12-21.sql (live); Kalmea's own Meta lead-form leads
  'prospects', // add_prospects_2026-11-09.sql; the owner's outreach list. The nightly check reports it missing until that SQL runs
  'push_subscriptions',
  'receipt_voids',
  'receipts',
  'reminder_claims', // add_audit_round2_2026-10-20.sql; the nightly check reports it missing until that SQL runs
  'reviews',
  'service_prices',
  'settings',
  'share_events', // add_share_events.sql; the nightly check reports it missing until that SQL runs
  'facebook_groups', // add_facebook_groups_2026-11-16.sql; "my groups" list. The nightly check reports it missing until that SQL runs
  'skin_scans',
  'slot_offers',
  'support_messages',
  'tenant_members',
  'tenants',
  'treatment_protocols',
  'treatment_results',
  // add_client_pages_2026-10-25.sql (pending, handed over by hand) - the client's personal results page.
  'client_pages',
  // add_loyalty_2026-11-05.sql (pending, handed over by hand) - the loyalty stamp card: rewards given and manual corrections (lib/loyalty.js).
  'loyalty_redemptions',
  'loyalty_adjustments',
  // add_referrals_annual_2026-11-08.sql (pending, handed over by hand) - "חברה מביאה חברה" (lib/referral.ts); the nightly check reports
  // them missing until that SQL runs.
  'referral_codes',
  'referrals',
  'referral_rewards',
  'visit_feedback', // add_visit_feedback_2026-11-09.sql; the nightly check reports it missing until that SQL runs
  // add_client_memberships_2026-11-11.sql (pending, handed over by hand) - client memberships (lib/memberships.ts, behind
  // NEXT_PUBLIC_CLIENT_MEMBERSHIPS); the nightly check reports them missing until that SQL runs.
  'membership_plans',
  'client_memberships',
  'membership_periods',
  'membership_redemptions',
  // add_team_calendar_2026-11-12.sql (pending, handed over by hand) - the team calendar (lib/team.ts, behind NEXT_PUBLIC_TEAM_CALENDAR);
  // the nightly check reports it missing until that SQL runs.
  'staff_members',
  // Kalmea Academy (add_academy_2026-11-11.sql); the nightly check reports them missing until that SQL runs
  'academy_courses',
  'academy_lessons',
  'academy_course_access',
  'academy_lesson_progress',
  'waitlist',
  // add_gap_autopilot_2026-12-28.sql (written, not run): the Smart Gap Autopilot's approval queue (lib/gapAutopilot.ts); the nightly
  // check reports it missing until that SQL runs. Its hold columns (appointments.hold_expires_at, slot_offers.hold_appointment_id)
  // are read only on the gap-offer path and degrade to needs_migration, so they are not listed as critical columns.
  'gap_offer_queue',
  'whatsapp_messages',
  // health_access_log_2026-12-28.sql (written, not run yet) - who viewed a client's health data (Amendment 13,
  // lib/healthAccessLog.js); the nightly check reports it missing until that SQL runs.
  'health_access_log',
  // add_follow_ups_2026-12-29.sql (written, not run): "רשימת מעקב" (lib/followUps.ts, behind automations.feature_flags.followups);
  // the nightly check reports it missing until that SQL runs.
  'follow_ups',
];
