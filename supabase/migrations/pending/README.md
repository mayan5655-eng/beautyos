# What is still in pending/ — read this before running anything here

> **This note is not the source of truth.** Run `npm run migrations:status`,
> or query the live database. A STATUS header in a file has been wrong more
> than once, always claiming NOT APPLIED while the object was live.

**Swept 2026-12-26 against the live database** (to_regclass,
information_schema.columns, pg_proc prosrc md5, pg_policies, pg_indexes,
grants). Every file whose objects were all live in the shape it defines moved
up to `supabase/migrations/` with a first line `-- applied, verified live
2026-12-26: <evidence>`. 21 files moved. What is left here is only what is
NOT fully live, and each one is left on purpose:

| File | Live state (2026-12-26) | What it does / safety |
|---|---|---|
| `receipts-created-at-timestamptz.sql` | **Not applied**: `receipts.created_at` and `clients.created_at` are still `timestamp without time zone` | Changes existing data in place: `alter column ... type timestamptz using created_at at time zone 'UTC'` rewrites both tables. Not additive. Optional; `lib/dbTime.js` already reads both shapes. Ask before running. |
| `revoke-anon-grants.sql` | **Partially, decayed**: applied 2026-09-02, but `billing_recurring_addons` (created later) has every privilege granted to anon again (RLS on, one authenticated-only SELECT policy, so anon still reads nothing). Sequences `advisor_messages_id_seq`, `expenses_id_seq`, `publish_events_id_seq`, `landing_funnel_id_seq` have USAGE for anon. | Revokes privileges, deletes no rows. **Do NOT re-run as written**: its loop re-grants SELECT on `tenants` to anon, which would undo `tenants-anon-read.sql` (applied, now in `migrations/`). Drop `tenants` from `keep_select` first. |
| `tenant-resolution-rollback.sql` | **Not applied, by design** (live `get_user_tenant_id()` has the `order by`) | 🔒 Rollback artefact. Holds the only capture of the pre-fix function (2026-07-30). Never run in a normal pass. DO NOT DELETE. |
| `encrypt-green-api-token-rollback.sql` | **Not applied, by design** (`settings.green_api_token_encrypted` exists) | 🔒 Rollback artefact: drops `green_api_token_encrypted`, i.e. destroys every stored WhatsApp token. Never run in a normal pass. |

`add_appointment_no_overlap.sql` (in `migrations/`) is the exclusion
constraint that makes the public booking race safe —
`app/api/book-appointment/route.js` catches its `23P01` and returns a 409.

---


## Why `tenant-resolution-fix.sql` was parked, and why it no longer is

It adds `order by created_at asc, id asc` to `public.get_user_tenant_id()`, whose
`LIMIT 1` currently has no ordering.

**Latent, not live.** As of 2026-07-30 no user held more than one
`tenant_members` row, so the ordered and unordered versions return the same row.

**Trigger: run it BEFORE anyone is ever added to a second tenant** — for example
before the owner adds herself to a customer's tenant to do support work. After
that point her own dashboard could non-deterministically resolve to the
customer's tenant, and every RLS policy plus `is_tenant_active()` keys on that
function.

Worth weighing: because there are zero duplicates today, running it **now** is
provably a no-op for every existing user and cannot change what any current
session resolves to. Running it **later**, once a second membership exists, is
the version that changes behaviour for somebody. Earliest is safest.

**Un-parked, then found already applied, both on 2026-09-02.** Membership was
re-checked first: the owner holds exactly one `tenant_members` row (`448e9e45`,
joined 2026-05-06), so the "latent, not live" premise still held. Reading the
live definition before running it showed the `order by` already there.

So this file described itself as parked while the change it describes was live
in production — the second stale status header found this week, after
`add_appointment_no_overlap.sql`. Both were caught by asking the database rather
than reading the file. **Read the live object before trusting a STATUS line**;
one query settles what a header can only claim.

The trigger was not a second membership. It was a day spent investigating why
the dashboard appeared to disagree with the database, which ended in a
mislabelled tenant id — `b09637c8` annotated "(yours)" in `STAGE_SUMMARY.md` and
copied into two scripts, two migrations and a doc comment. Different mechanism,
same consequence: something answered "which business is this?" with the wrong
tenant, and every tool in the loop held the service-role key and could not tell
tenants apart, so nothing contradicted it. One line of `order by` removes the
version of that question this function can still answer unstably. Waiting for
the trigger to arrive is a worse plan than removing the trap.

`tenant-resolution-rollback.sql` embeds the real production definition of
`get_user_tenant_id()` captured on 2026-07-30. That snapshot exists nowhere else
— do not delete that file.

---

## The anon revoke decays — re-run it after adding a table

`revoke-anon-grants.sql` is applied, but its **section 3 is still commented
out**, by the original decision recorded in the file. That section is the
`alter default privileges` block, and without it Supabase keeps granting anon
every privilege on each *newly created* table in `public`. So the 29 tables that
existed are fixed; the 30th will arrive with the hole open.

The migration is idempotent and driven off `pg_class`, so the fix is to run it
again after any `create table` in `public`, then re-run VERIFY (b). **But since
`tenants-anon-read.sql` went live, anon must hold nothing on `tenants`**: remove
`'tenants'` from `keep_select` before re-running, or the loop re-grants it and
reopens the tenant directory to the public. Expect one row (`service_prices`)
after that. Found decayed 2026-12-26 on `billing_recurring_addons`.

---

## The standing rule

Until a migration is verified live, **code that depends on a new database
object must degrade rather than break** (the settings insert in
`app/onboarding/page.tsx`, which retries with the seed stripped, is the
pattern). An insert or select naming one column that does not exist fails the
whole statement, and on a signup path that means nobody can create an account.

Once the migration is verified live and moved out of this folder, remove the
fallback branch (as was done 2026-12-26 for the cancel audit columns,
`get_public_page`, `get_public_services`, `claim_tenant_slug`,
`whatsapp_messages.appointment_id` and `tenants.paid_until`). Keep any branch
that also answers a transient error, and check that the branch is really dead:
the hold release in `lib/grow/cancelFees.ts` looked like a missing-column
fallback but is taken on every call, because `cancelled_by = 'system_hold'` is
refused by `appointments_cancelled_by_check`.
