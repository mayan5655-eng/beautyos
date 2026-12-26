-- applied, verified live 2026-12-26: whatsapp_messages.appointment_id uuid exists; partial index idx_whatsapp_messages_pending_appt (tenant_id, appointment_id) where status = 'pending_manual' and appointment_id is not null exists
-- STATUS (historical, superseded by the first line): NOT YET APPLIED.
-- The folder name is not a status. See README.md in this directory.

-- whatsapp-messages-appointment-id.sql  (audit 2026-12-15, bugs-booking #1)
--
-- WHY. With automatic sending off, every reminder and booking confirmation waits in her queue as a `pending_manual`
-- row of free text. When the client cancels or moves the visit, the queued copy must leave the queue
-- (lib/queueSupersede.js). Today that works by finding the appointment's signed link in the text; a confirmation booked
-- inside her cancellation window carries no link, so it can only be matched by phone + slot text. This column ties the
-- row to its appointment directly.
--
-- The code works before and after: lib/whatsapp.js writes appointment_id only while the column exists (a missing-column
-- answer makes it write the row without it), and lib/queueSupersede.js falls back to the link / slot text.
--
-- No foreign key on purpose: a deleted appointment must not delete or block its message log.
-- Safe to run more than once.

alter table public.whatsapp_messages
  add column if not exists appointment_id uuid;

create index if not exists idx_whatsapp_messages_pending_appt
  on public.whatsapp_messages (tenant_id, appointment_id)
  where status = 'pending_manual' and appointment_id is not null;

notify pgrst, 'reload schema';
