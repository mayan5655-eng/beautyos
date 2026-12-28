# Kalmea daily operations runbook

Short and practical. Read it top to bottom on the first day, then use the headings. Written 2026-12-28 from the code as it
is on main. Tables are in Supabase project `bpenguefwgygxiydabmk`; admin screens are under `/dashboard/admin` (platform admin only).

## 0. Every morning (2 minutes)

1. `npm run smoke` (or GitHub → Actions → **Smoke** → last run). Nine anonymous checks of the live site: health with the
   scheduled jobs, the dashboard sends a stranger to /login, a real business page, the demo page, booking and availability,
   and that the GreenAPI and Grow webhooks **refuse** an unsigned call. It also runs after every production deploy and hourly.
2. `https://kalmea.app/api/health?deep=1` must be `200` with `"ok":true`. `503` = the database is unreachable or a scheduled
   job is late (the watchdog itself included).
3. `/dashboard/admin` → **SystemHealth** (scheduled jobs, missing SQL) and **OpsEvents** (the alert log, `ops_events`).
   The hourly watchdog (`/api/watchdog`, `lib/watchdog.js`) already alerts once per new problem: late or failed crons,
   today's reminders not handled, the demo page down, the WhatsApp session logged out (`wa-session`), failed sends piling
   up in the last 3 hours (`wa-failures`).

## 1. "A client didn't get a message"

Look in this order:

1. **The row.** Table `whatsapp_messages`, filter `tenant_id` and `recipient_phone` (any format: 050-..., 97250...).
   - `status = sent`: GreenAPI accepted it. Delivery is `delivery_status` / `delivered_at` / `read_at`, filled by the GreenAPI
     status callback. `sent` without `delivered_at` = the phone never got it (number not on WhatsApp, phone off).
   - `status = pending_manual`: **it was never sent.** It waits in the owner's queue for her tap (dashboard → "ממתינה"). This is
     the normal path while the central number is not connected for her. Tell her to send it from the queue.
   - `status = failed`: the send errored; `error_detail` says why. The dashboard shows it under "הודעות אוטומטיות שלא נשלחו".
   - `status = dismissed`: replaced by a newer message for the same appointment (`lib/queueSupersede.js`). Expected.
   - No row at all: the message was never created. For a reminder, check the reminder job (below).
2. **The WhatsApp session.** `/dashboard/admin` shows a loud GreenAPI banner when the central instance is not authorized.
   `lib/greenApi/health.ts` asks GreenAPI for `stateInstance` directly, because `/sendMessage` answers 200 even when logged
   out. Logged out = scan the QR again in the GreenAPI console; until then reminders fall back to her manual queue.
3. **The reminder job.** `cron_runs` row `send-reminders` (and `wa-auto-messages` if the official API is on): last run, `last_ok`.
   The daily runs (vercel.json, times in UTC) send the reminders; a claim row in `reminder_claims` stops a second copy.
4. **Marketing opt-out never blocks a reminder or a booking confirmation** (`lib/marketingConsent.js`). If a reminder is
   missing, opt-out is not the reason; look at 1–3.
5. **What the client wrote back** is in `whatsapp_inbound` (kept six months, then deleted by `/api/wa-inbound/purge`).

## 2. "I think a client / a business was charged twice"

Do **not** refund anything until the duplicate is confirmed in Grow's own report.

1. **Client payments (Grow, for her clients):** table `grow_payments`, filter `tenant_id` + the client's phone or the
   appointment. Two rows with `status = paid` for the same appointment is the signal. Card charges on a saved card are in
   `grow_token_charges`: `unique_identifier` is written **before** Grow is called and Grow error 1010 (duplicate) is never
   retried (`lib/grow/tokenCharge.ts`), so a true double needs two different identifiers.
   Admin: **GrowRequests**, **GrowUnmatched** (a Grow payment we could not match to a booking: often the "double" is one
   payment plus one unmatched webhook, not two charges).
2. **Kalmea's own subscription billing (businesses):** tables `billing_subscriptions`, `billing_payments`. Protections: the
   compare-and-set claim on `billing_subscriptions.last_attempt_at`, the unique index `billing_payments_one_success_per_period`,
   `billing_payments.request_id` for add-on purchases. Admin: **BillingAdmin**, **AddonPurchasesAdmin**. The charge job is
   `/api/billing/charge-due` (05:00 UTC daily).
3. **Client memberships:** `client_memberships.charge_lock_at` holds a lock while a charge is running; two `paid` rows for the
   same membership and period is the signal.
4. **Gift vouchers:** `gift_vouchers.sale_key` is unique per sale.
5. **Nightly checks:** `/api/invariants` (01:00 UTC) reports, among others, `missing_money_indexes`, `grow_paid_without_receipt`,
   `grow_paid_without_document`. It has **no** direct "same client charged twice" check yet, so a report from a business owner
   is checked by hand as above.
6. Refund only from the Grow dashboard or the product's refund flow (`/api/grow/refund`, `void-refund`), never by editing rows.

## 3. Rolling back a bad deploy

Production deploys from `main` on Vercel. The smoke workflow goes red within minutes of a bad production deploy.

1. **Fastest (no code):** Vercel → project **beautyos** → Deployments → the last good production deployment → **⋯ → Promote to
   Production** (Instant Rollback). Takes seconds, no build. Only the owner's Vercel login can do this.
2. **Then fix main:** `git revert -m 1 <merge-commit>` for the bad merge, push to `main`, wait for the Vercel status to be
   `success`, then `npm run smoke`. Do not force-push `main`.
3. **A feature misbehaving but the deploy is fine:** turn its flag off and redeploy instead of reverting, e.g.
   `WA_CLOUD_ENABLED=false` / `WA_AUTO_ENABLED` unset (official WhatsApp), `NEXT_PUBLIC_IMPORT_TOOL`, `NEXT_PUBLIC_REFERRALS`,
   `NEXT_PUBLIC_DESIGN_RENDERER`, `NEXT_PUBLIC_CESDK_POC`, or the per-business `settings.automations` switches.
   `NEXT_PUBLIC_*` flags are baked in at build time: change them in Vercel and **redeploy**.
4. **Database:** migrations are additive by rule. A migration is never "rolled back" by dropping data without the owner's
   written OK; write a new forward migration instead. Each file in `supabase/migrations` has its verify queries at the bottom.

## 4. Who can do what

- Anyone with the repo: smoke checks, reading logs, `git revert`, new migrations (run through Supabase, verified).
- Only the owner: Vercel promote/rollback and environment variables, GreenAPI QR scan, Grow dashboard refunds, Meta.
