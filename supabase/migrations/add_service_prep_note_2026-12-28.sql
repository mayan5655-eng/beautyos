-- add_service_prep_note_2026-12-28.sql
--
-- "לפני הטיפול": per treatment, what the client should do before she comes (no retinol for three days, come without
-- makeup, no shaving the day before laser, ...). Shown on the booking confirmation card under the treatment
-- (app/BookingPage.jsx step 4) and edited in Settings > שירותים. Her own words; Kalmea writes nothing here.
--
-- STATUS: APPLIED 2026-12-28. Verified live (queries below).
--
-- What it adds: public.service_prices.prep_note  text, NULLABLE, at most 600 characters. Null or empty = nothing is shown.
-- Additive only: no row is rewritten. The public readers (get_public_page, get_public_services) return the whole row
-- (to_jsonb / SETOF service_prices), so the client's page sees it with no function change; authenticated keeps its
-- table-level grants (RLS by tenant).

alter table public.service_prices
  add column if not exists prep_note text;

alter table public.service_prices
  drop constraint if exists service_prices_prep_note_len;

alter table public.service_prices
  add constraint service_prices_prep_note_len
  check (prep_note is null or char_length(prep_note) <= 600);

notify pgrst, 'reload schema';

-- ── Verify ────────────────────────────────────────────────────────────────
-- a) EXPECT one row: prep_note | text | YES
--    select column_name, data_type, is_nullable from information_schema.columns
--     where table_schema = 'public' and table_name = 'service_prices' and column_name = 'prep_note';
-- b) EXPECT one row.
--    select conname from pg_constraint where conname = 'service_prices_prep_note_len';
-- c) The public read carries it. EXPECT true:
--    select (get_public_page('demo-cosmetics')->'services'->0) ? 'prep_note';
