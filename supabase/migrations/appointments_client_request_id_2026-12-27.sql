-- STATUS: APPLIED 2026-12-28 (owner pre-approved). Verified live (a,b,d,e).
--
-- appointments.client_request_id (2026-12-27 audit MD-02): idempotency for the public booking.
--
-- The booking page (app/BookingPage.jsx) makes one id per booking attempt (crypto.randomUUID) and sends the SAME id again when it retries
-- after a lost answer. /api/book-appointment stores it here and answers a repeat with the appointment the first request made
-- (lib/bookingRequestId.js), instead of "that time was just taken" on the client's own booking, or a second booking.
--
-- Additive only: a new nullable column and a partial unique index. No existing row is changed (every existing row stays NULL, which the
-- index ignores). The code works before this runs: the lookup finds nothing and the insert is retried without the column.

alter table public.appointments
  add column if not exists client_request_id text;

-- The shape the page sends (a UUID, or the page's fallback id of the same shape); the route checks it too (cleanRequestId).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'appointments_client_request_id_shape') then
    alter table public.appointments
      add constraint appointments_client_request_id_shape
      check (client_request_id is null or client_request_id ~ '^[0-9a-f-]{8,64}$');
  end if;
end $$;

-- One booking per request id per business. A cancelled booking keeps its id on purpose: a late retry of the same request must find it
-- and not book again.
create unique index if not exists appointments_tenant_client_request_uniq
  on public.appointments (tenant_id, client_request_id)
  where client_request_id is not null;

-- ── verify ──────────────────────────────────────────────────────────────────
-- 1. The column exists, as text, nullable. Expect one row: client_request_id | text | YES
-- select column_name, data_type, is_nullable from information_schema.columns
--  where table_schema = 'public' and table_name = 'appointments' and column_name = 'client_request_id';
--
-- 2. The partial unique index exists. Expect one row whose indexdef has (tenant_id, client_request_id) and WHERE (client_request_id IS NOT NULL)
-- select indexname, indexdef from pg_indexes where tablename = 'appointments' and indexname = 'appointments_tenant_client_request_uniq';
--
-- 3. The shape check exists. Expect one row.
-- select conname, pg_get_constraintdef(oid) from pg_constraint where conname = 'appointments_client_request_id_shape';
--
-- 4. No existing row was touched. Expect 0.
-- select count(*) from public.appointments where client_request_id is not null;
