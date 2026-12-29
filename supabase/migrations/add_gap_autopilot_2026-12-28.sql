-- STATUS: APPLIED 2026-12-28. Verified: columns exist, anon has no access, authenticated cannot insert the queue, decide_gap_offer not executable by anon.
-- add_gap_autopilot_2026-12-28.sql
--
-- The header is not proof of anything: check the live database with the verify queries at the bottom.
--
-- WHAT IT IS. The Smart Gap & Drop-off Autopilot (lib/gapAutopilot.ts, behind automations.feature_flags.gap_autopilot AND
-- automations.gap_autopilot, both off by default):
--   1. public.gap_offer_queue: the offers the daily scan PROPOSES (one row per gap and client, with the exact message), waiting for
--      her approval. Nothing is sent from here: the send route (her session) sends the rows she approved and writes what happened.
--   2. public.decide_gap_offer(id, decision): her "דלגי" from the card. SECURITY DEFINER, checks she is the owner (or an admin) of the
--      row's business. Only 'skip' is accepted; sending is the route's job.
--   3. The 10-minute claim hold (lib/claimHold.ts): appointments.hold_expires_at and slot_offers.hold_appointment_id. A hold is the
--      deposit hold's own representation (an appointments row with confirmation_status 'pending', released as 'cancelled' by
--      'system_hold'), so the existing exclusion constraint appointments_no_overlap (WHERE coalesce(confirmation_status,'') <>
--      'cancelled') and uniq_appt_slot_active already block every clashing booking. NO constraint is changed.
--
-- WHAT IT TOUCHES LIVE. One new table, one new function, two new NULLABLE columns (no default, no rewrite, no backfill), two partial
-- indexes. No existing row is read or changed. appointments and slot_offers keep every constraint, policy, trigger and grant.
--
-- WHAT HAPPENS UNTIL IT RUNS. The scan answers needs_migration, the queue route answers an empty list with needs_migration, the send
-- route sends nothing. With both flags off (the default) none of that code runs at all. The claim hold path is used only by gap
-- offers (token prefix 'ga'), which cannot exist before this runs; every other claim link is unchanged.
--
-- Idempotent: safe to run twice.

begin;

-- ── 1. the queue ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.gap_offer_queue (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null references public.tenants(id) on delete cascade,
  gap_date         text not null check (gap_date ~ '^\d{4}-\d{2}-\d{2}$'),
  start_minute     integer not null check (start_minute between 0 and 1439),
  end_minute       integer not null check (end_minute between 1 and 1440 and end_minute > start_minute),
  -- the staff member whose time this is; NULL = the owner (appointments.staff_id's own rule)
  staff_id         uuid,
  client_id        uuid not null references public.clients(id) on delete cascade,
  client_name      text check (client_name is null or char_length(client_name) <= 120),
  service          text not null check (char_length(service) between 1 and 120),
  duration         integer not null check (duration between 5 and 600),
  reason           text not null check (reason in ('waitlist', 'overdue', 'winback', 'preferred_time')),
  reason_detail    jsonb not null default '{}'::jsonb,
  score            integer not null default 0,
  message_preview  text not null check (char_length(message_preview) <= 2000),
  status           text not null default 'pending'
                     check (status in ('pending', 'approved', 'skipped', 'sent', 'queued', 'expired', 'failed')),
  decided_by       uuid,
  decided_at       timestamptz,
  slot_offer_id    uuid references public.slot_offers(id) on delete set null,
  message_log_id   uuid,
  error_detail     text check (error_detail is null or char_length(error_detail) <= 200),
  created_at       timestamptz not null default now(),
  constraint gap_offer_queue_one_per_gap_client unique (tenant_id, gap_date, start_minute, client_id)
);

create index if not exists gap_offer_queue_tenant_status_date on public.gap_offer_queue (tenant_id, status, gap_date);

alter table public.gap_offer_queue enable row level security;
revoke all on public.gap_offer_queue from anon, authenticated;
-- She reads her own rows (the card reads through the route, which uses the service role, but RLS is the second wall).
grant select on public.gap_offer_queue to authenticated;
drop policy if exists gap_offer_queue_owner_select on public.gap_offer_queue;
create policy gap_offer_queue_owner_select on public.gap_offer_queue for select to authenticated
  using (public.is_tenant_owner(tenant_id));

-- The trial gate, same restrictive read policy and name pattern as every tenant table (add_products_inventory_2026-11-08.sql).
do $$
begin
  if to_regprocedure('public.is_tenant_active()') is null then
    raise notice 'SKIPPED the trial gate on gap_offer_queue: public.is_tenant_active() does not exist.';
    return;
  end if;
  execute 'drop policy if exists gap_offer_queue_require_active_select on public.gap_offer_queue';
  execute 'create policy gap_offer_queue_require_active_select on public.gap_offer_queue as restrictive for select to authenticated using ('
          '(select public.is_tenant_active()) '
          'or (select public.get_user_tenant_id()) in (''00000000-0000-0000-0000-000000000001''::uuid, ''00000000-0000-0000-0000-000000000002''::uuid))';
end $$;

-- ── 2. her "skip" ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.decide_gap_offer(p_id uuid, p_decision text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tenant uuid;
  v_status text;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_decision is distinct from 'skip' then
    raise exception 'unsupported decision' using errcode = '22023';
  end if;
  select q.tenant_id, q.status into v_tenant, v_status from public.gap_offer_queue q where q.id = p_id for update;
  -- Not found and not hers look the same: nothing about another business leaks.
  if v_tenant is null or not exists (
    select 1 from public.tenant_members tm
     where tm.user_id = auth.uid() and tm.tenant_id = v_tenant and tm.role in ('owner', 'admin')
  ) then
    return 'not_found';
  end if;
  if v_status <> 'pending' then
    return v_status;
  end if;
  update public.gap_offer_queue
     set status = 'skipped', decided_by = auth.uid(), decided_at = now()
   where id = p_id and status = 'pending';
  return 'skipped';
end;
$$;

revoke all on function public.decide_gap_offer(uuid, text) from public, anon;
grant execute on function public.decide_gap_offer(uuid, text) to authenticated;

-- ── 3. the claim hold ───────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Set only on a claim hold (lib/claimHold.ts); deposit holds keep their expiry on appointment_policy_consents and leave this NULL.
alter table public.appointments add column if not exists hold_expires_at timestamptz;
create index if not exists appointments_hold_expires_idx on public.appointments (hold_expires_at)
  where hold_expires_at is not null;

alter table public.slot_offers add column if not exists hold_appointment_id uuid references public.appointments(id) on delete set null;
create index if not exists slot_offers_hold_appointment_idx on public.slot_offers (hold_appointment_id)
  where hold_appointment_id is not null;

commit;

-- VERIFY (run after; each line says what it must return):
-- select to_regclass('public.gap_offer_queue');                                                                 -- gap_offer_queue
-- select relrowsecurity from pg_class where oid = 'public.gap_offer_queue'::regclass;                           -- true
-- select has_table_privilege('anon', 'public.gap_offer_queue', 'select');                                       -- false
-- select has_table_privilege('authenticated', 'public.gap_offer_queue', 'insert');                              -- false
-- select has_table_privilege('authenticated', 'public.gap_offer_queue', 'update');                              -- false
-- select count(*) from pg_policy where polrelid = 'public.gap_offer_queue'::regclass;                           -- 2
-- select conname from pg_constraint where conrelid = 'public.gap_offer_queue'::regclass and contype = 'u';      -- gap_offer_queue_one_per_gap_client
-- select prosecdef from pg_proc where proname = 'decide_gap_offer';                                             -- true
-- select has_function_privilege('anon', 'public.decide_gap_offer(uuid,text)', 'execute');                       -- false
-- select has_function_privilege('authenticated', 'public.decide_gap_offer(uuid,text)', 'execute');              -- true
-- select data_type, is_nullable from information_schema.columns
--  where table_schema = 'public' and table_name = 'appointments' and column_name = 'hold_expires_at';           -- timestamp with time zone | YES
-- select data_type, is_nullable from information_schema.columns
--  where table_schema = 'public' and table_name = 'slot_offers' and column_name = 'hold_appointment_id';        -- uuid | YES
-- select pg_get_constraintdef(oid) from pg_constraint where conname = 'appointments_no_overlap';                -- unchanged (WHERE ... <> 'cancelled')
-- select count(*) from public.appointments where hold_expires_at is not null;                                    -- 0 right after running
