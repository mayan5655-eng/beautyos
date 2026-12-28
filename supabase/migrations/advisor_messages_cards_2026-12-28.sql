-- STATUS: APPLIED 2026-12-28 (together with add_gap_autopilot). Verified: column exists and is readable by authenticated.

-- advisor_messages_cards_2026-12-28.sql  (advisor action cards)
--
-- WHY. The business advisor (app/api/advisor/route.ts) may end an answer with 0 to 3 action cards (lib/advisor/actionCards.ts):
-- "להחזיר לקוחות רדומות", "לקוחות שהגיע הזמן לתור הבא", "למלא חורים ביומן", "לפתוח מסך". Each card only opens an existing screen
-- where she approves; nothing is sent from a card. This column keeps the cards with the answer they belong to, so they are
-- still there when she comes back to the conversation.
--
-- ADDITIVE ONLY: one nullable column, no default, no backfill. Existing rows keep cards = null (an answer without cards).
-- The code works before and after: until this runs, the route reads the old columns and saves an answer without its cards
-- (isMissingColumnError fallback in app/api/advisor/route.ts), so nothing breaks.
-- RLS: unchanged. The table's existing tenant policies cover the new column.
-- Safe to run more than once.

alter table public.advisor_messages
  add column if not exists cards jsonb;

comment on column public.advisor_messages.cards is
  'Advisor action cards of an assistant message: [{kind, title, reason, target, count?}], validated by lib/advisor/actionCards.ts. null = none.';

-- Verify (expect one row: cards | jsonb | YES):
-- select column_name, data_type, is_nullable from information_schema.columns
--  where table_schema = 'public' and table_name = 'advisor_messages' and column_name = 'cards';
-- Verify nothing else changed (expect the same count as before; no row is touched):
-- select count(*) filter (where cards is not null) as with_cards from public.advisor_messages;
