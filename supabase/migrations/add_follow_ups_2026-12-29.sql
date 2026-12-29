-- STATUS: APPLIED 2026-12-29 (verified: table, RLS, 2 policies, grants, SECURITY DEFINER RPCs)
-- add_follow_ups_2026-12-29.sql
--
-- The header is not proof of anything: check the live database with the verify queries at the bottom.
--
-- WHAT IT IS. "רשימת מעקב", the client follow-up chaser (lib/followUps.ts), behind automations.feature_flags.followups AND
-- automations.followups, both off by default (lib/followUpsFlag.js):
--   1. public.follow_ups: one row per thing to chase (a missed WhatsApp call, a client message she has not answered, a callback she
--      asked for, a prepared nudge). Written by the server (service role) only. She reads her own rows (RLS, owner only).
--   2. public.followup_action(id, action): her "קבעה" (done), "לוותר" (dismiss) and "אחר כך" (snooze 3 hours) on the card.
--      SECURITY DEFINER, checks she is the owner (or an admin) of the row's business; moves only an open row.
--   3. public.followup_create_callback(client_id, lead_id, due_at): "תזכירי לי לחזור אליה". SECURITY DEFINER, checks she owns the
--      client or lead and that both switches are on for her business, copies name and phone from the card (never from the caller),
--      and for a lead also sets leads.reminder_date (the lead's existing follow-up date) to that Israel day.
--
-- WHAT IT TOUCHES LIVE. One new table, two new functions. The only write to an EXISTING table is leads.reminder_date, and only inside
-- followup_create_callback, for the one lead she pressed it on (the same field her lead card's date picker already writes). No existing
-- row is read or changed by running this file. No constraint, policy, trigger or grant on another table changes.
--
-- WHAT HAPPENS UNTIL IT RUNS. The list route answers an empty list (the card stays hidden), the send/action/callback routes answer
-- 'off', the cron counts needsMigration, the webhook's follow-up writes fail quietly (logged) and the missed-call reply is not sent
-- (the row insert comes first). With either switch off (the default) none of that code runs at all.
--
-- Idempotent: safe to run twice.

begin;

-- ── 1. the table ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.follow_ups (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null references public.tenants(id) on delete cascade,
  client_id        uuid references public.clients(id) on delete set null,
  lead_id          uuid references public.leads(id) on delete set null,
  phone            text not null check (char_length(phone) between 5 and 40),
  name             text check (name is null or char_length(name) <= 120),
  kind             text not null check (kind in ('missed_call', 'unanswered_message', 'callback', 'nudge_1', 'nudge_2')),
  status           text not null default 'open' check (status in ('open', 'done', 'dismissed', 'sent', 'queued', 'failed')),
  due_at           timestamptz not null default now(),
  -- what made this row (GreenAPI's idMessage of the call or message, 'lead:<id>' / 'call:<id>' for nudges, 'cb:<uuid>' for a callback)
  source_ref       text not null check (char_length(source_ref) between 1 and 200),
  message_preview  text check (message_preview is null or char_length(message_preview) <= 2000),
  sent_at          timestamptz,
  created_at       timestamptz not null default now(),
  closed_at        timestamptz,
  closed_reason    text check (closed_reason is null or char_length(closed_reason) <= 60),
  -- when SHE was told (unanswered message, callback): set once, so a 15-minute cron never tells her twice
  notified_at      timestamptz,
  -- what happened to the automatic missed-call reply / the approved nudge: sent | queued | failed | paused | opted_out | cooldown
  send_status      text check (send_status is null or char_length(send_status) <= 30),
  constraint follow_ups_one_per_source unique (tenant_id, kind, source_ref)
);

create index if not exists follow_ups_tenant_status_due on public.follow_ups (tenant_id, status, due_at);
create index if not exists follow_ups_tenant_phone on public.follow_ups (tenant_id, phone);

alter table public.follow_ups enable row level security;
revoke all on public.follow_ups from anon, authenticated;
-- She reads her own rows (the card reads through the route with the service role; RLS is the second wall). No write grant at all.
grant select on public.follow_ups to authenticated;
drop policy if exists follow_ups_owner_select on public.follow_ups;
create policy follow_ups_owner_select on public.follow_ups for select to authenticated
  using (public.is_tenant_owner(tenant_id));

-- The trial gate, same restrictive read policy and name pattern as every tenant table (add_gap_autopilot_2026-12-28.sql).
do $$
begin
  if to_regprocedure('public.is_tenant_active()') is null then
    raise notice 'SKIPPED the trial gate on follow_ups: public.is_tenant_active() does not exist.';
    return;
  end if;
  execute 'drop policy if exists follow_ups_require_active_select on public.follow_ups';
  execute 'create policy follow_ups_require_active_select on public.follow_ups as restrictive for select to authenticated using ('
          '(select public.is_tenant_active()) '
          'or (select public.get_user_tenant_id()) in (''00000000-0000-0000-0000-000000000001''::uuid, ''00000000-0000-0000-0000-000000000002''::uuid))';
end $$;

-- ── 2. her actions on the card ──────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.followup_action(p_id uuid, p_action text)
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
  if p_action is null or p_action not in ('done', 'dismiss', 'snooze') then
    raise exception 'unsupported action' using errcode = '22023';
  end if;
  select f.tenant_id, f.status into v_tenant, v_status from public.follow_ups f where f.id = p_id for update;
  -- Not found and not hers look the same: nothing about another business leaks.
  if v_tenant is null or not exists (
    select 1 from public.tenant_members tm
     where tm.user_id = auth.uid() and tm.tenant_id = v_tenant and tm.role in ('owner', 'admin')
  ) then
    return 'not_found';
  end if;
  if v_status <> 'open' then
    return v_status;
  end if;
  if p_action = 'snooze' then
    update public.follow_ups set due_at = now() + interval '3 hours', notified_at = null where id = p_id and status = 'open';
    return 'snoozed';
  end if;
  update public.follow_ups
     set status = case when p_action = 'done' then 'done' else 'dismissed' end,
         closed_at = now(),
         closed_reason = case when p_action = 'done' then 'owner_done' else 'owner_dismissed' end
   where id = p_id and status = 'open';
  return case when p_action = 'done' then 'done' else 'dismissed' end;
end;
$$;

revoke all on function public.followup_action(uuid, text) from public, anon;
grant execute on function public.followup_action(uuid, text) to authenticated;

-- ── 3. "תזכירי לי לחזור אליה" ───────────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.followup_create_callback(p_client_id uuid, p_lead_id uuid, p_due_at timestamptz)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tenant uuid;
  v_name text;
  v_phone text;
  v_auto jsonb;
begin
  if auth.uid() is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if (p_client_id is null) = (p_lead_id is null) then
    raise exception 'exactly one of client or lead' using errcode = '22023';
  end if;
  if p_due_at is null or p_due_at < now() - interval '5 minutes' or p_due_at > now() + interval '60 days' then
    raise exception 'due time out of range' using errcode = '22023';
  end if;
  if p_client_id is not null then
    select c.tenant_id, c.name, c.phone into v_tenant, v_name, v_phone from public.clients c where c.id = p_client_id;
  else
    select l.tenant_id, l.name, l.phone into v_tenant, v_name, v_phone from public.leads l where l.id = p_lead_id;
  end if;
  if v_tenant is null or not exists (
    select 1 from public.tenant_members tm
     where tm.user_id = auth.uid() and tm.tenant_id = v_tenant and tm.role in ('owner', 'admin')
  ) then
    return 'not_found';
  end if;
  -- Both switches (lib/followUpsFlag.js), read from her settings: the platform's and hers.
  select s.automations into v_auto from public.settings s where s.tenant_id = v_tenant limit 1;
  if coalesce(v_auto -> 'feature_flags' ->> 'followups', '') <> 'true' or coalesce(v_auto ->> 'followups', '') <> 'true' then
    return 'off';
  end if;
  if v_phone is null or char_length(btrim(v_phone)) < 5 then
    return 'no_phone';
  end if;
  insert into public.follow_ups (tenant_id, client_id, lead_id, phone, name, kind, status, due_at, source_ref)
  values (v_tenant, p_client_id, p_lead_id, left(btrim(v_phone), 40), left(v_name, 120), 'callback', 'open', p_due_at,
          'cb:' || gen_random_uuid()::text);
  if p_lead_id is not null then
    -- The lead's own follow-up date (her lead card's date picker writes the same field), in Israel's calendar.
    update public.leads set reminder_date = to_char(p_due_at at time zone 'Asia/Jerusalem', 'YYYY-MM-DD')
     where id = p_lead_id and tenant_id = v_tenant;
  end if;
  return 'saved';
end;
$$;

revoke all on function public.followup_create_callback(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.followup_create_callback(uuid, uuid, timestamptz) to authenticated;

commit;

-- VERIFY (run after; each line says what it must return):
-- select to_regclass('public.follow_ups');                                                                      -- follow_ups
-- select relrowsecurity from pg_class where oid = 'public.follow_ups'::regclass;                                -- true
-- select has_table_privilege('anon', 'public.follow_ups', 'select');                                            -- false
-- select has_table_privilege('authenticated', 'public.follow_ups', 'insert');                                   -- false
-- select has_table_privilege('authenticated', 'public.follow_ups', 'update');                                   -- false
-- select has_table_privilege('authenticated', 'public.follow_ups', 'delete');                                   -- false
-- select count(*) from pg_policy where polrelid = 'public.follow_ups'::regclass;                                -- 2
-- select conname from pg_constraint where conrelid = 'public.follow_ups'::regclass and contype = 'u';           -- follow_ups_one_per_source
-- select indexname from pg_indexes where tablename = 'follow_ups' order by 1;                                   -- follow_ups_one_per_source, follow_ups_pkey, follow_ups_tenant_phone, follow_ups_tenant_status_due
-- select proname, prosecdef from pg_proc where proname in ('followup_action', 'followup_create_callback');      -- both true
-- select has_function_privilege('anon', 'public.followup_action(uuid,text)', 'execute');                        -- false
-- select has_function_privilege('anon', 'public.followup_create_callback(uuid,uuid,timestamptz)', 'execute');   -- false
-- select has_function_privilege('authenticated', 'public.followup_action(uuid,text)', 'execute');               -- true
-- select has_function_privilege('authenticated', 'public.followup_create_callback(uuid,uuid,timestamptz)', 'execute'); -- true
-- select count(*) from public.follow_ups;                                                                        -- 0 right after running
-- RPC auth, as no one (in the SQL editor, auth.uid() is null): both raise 42501 'not signed in'.
-- select public.followup_action(gen_random_uuid(), 'done');                                                      -- ERROR 42501
