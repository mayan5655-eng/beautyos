// lib/gapAutopilotRepo.ts
//
// SERVER ONLY. The real GapRepo (lib/gapAutopilot.ts) over the service-role Supabase client. Every read is filtered by the tenant id
// the route resolved (the cron: each enabled business; the owner routes: her session), and every method throws on a database error
// so the engine never mistakes "could not read" for "nothing there".

import { readAllRows } from './pagedRead.js';
import { teamCalendarEnabled } from './teamFlag.ts';
import { readTeam } from './teamRepo.ts';
import { activeStaff, teamOn } from './team.ts';
import { phoneKey } from './waitlistMatch.js';
import { toWhatsAppNumber, normalizeIsraeliMobile } from './phone.ts';
import { recipientHash } from './waCloud/send.ts';
import { suppressionHash } from './clientData.ts';
import { enforceRecipientCap, recipientCap, RECIPIENT_TYPES } from './outboundCap.js';
import type { GapRepo, QueueRow, SettingsRow } from './gapAutopilot.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the supabase client's builder types are not worth carrying here
type Db = any;

const SETTINGS_COLUMNS = 'tenant_id, business_name, business_hours, working_hours_start, working_hours_end, working_days, branding, automations, business_fields';
const QUEUE_COLUMNS = 'id, tenant_id, gap_date, start_minute, end_minute, staff_id, client_id, client_name, service, duration, reason, reason_detail, score, message_preview, status, created_at';
const OFFER_TYPES = ['gap_offer', 'waitlist_offer'];

const fail = (e: { message?: string } | null, where: string): never => { throw new Error(`${where}: ${e?.message || 'failed'}`); };

async function all(db: Db, table: string, columns: string, filter: (q: Db) => Db) {
  const r = await readAllRows(db, table, { columns, filter });
  if (r.error) fail(r.error, table);
  return r.data || [];
}

export function supabaseGapRepo(db: Db): GapRepo {
  return {
    async settings(tenantId) {
      const { data, error } = await db.from('settings').select(SETTINGS_COLUMNS).eq('tenant_id', tenantId).maybeSingle();
      if (error) fail(error, 'settings');
      return (data || null) as SettingsRow | null;
    },
    async enabledTenants() {
      return (await all(db, 'settings', SETTINGS_COLUMNS, (q) => q.eq('automations->>gap_autopilot', 'true'))) as SettingsRow[];
    },
    async team(tenantId) {
      if (!teamCalendarEnabled()) return null;
      const t = await readTeam(db, tenantId);
      if (!t.available || !teamOn(t.staff)) return null;
      return activeStaff(t.staff);
    },
    async services(tenantId) {
      const { data, error } = await db.from('service_prices').select('*').eq('tenant_id', tenantId);
      if (error) fail(error, 'service_prices');
      return data || [];
    },
    async appointmentsBetween(tenantId, fromDate, toDate) {
      return await all(db, 'appointments', '*', (q) => q.eq('tenant_id', tenantId).gte('date', fromDate).lte('date', toDate));
    },
    async history(tenantId) {
      return await all(db, 'appointments', 'id, client_id, date, start_minute, hour, service, confirmation_status, kind', (q) => q.eq('tenant_id', tenantId).not('client_id', 'is', null));
    },
    async clients(tenantId) {
      return await all(db, 'clients', 'id, name, phone, status, marketing_consent, marketing_opted_out_at', (q) => q.eq('tenant_id', tenantId));
    },
    async client(tenantId, clientId) {
      const { data, error } = await db.from('clients').select('id, name, phone, status, marketing_consent, marketing_opted_out_at').eq('tenant_id', tenantId).eq('id', clientId).maybeSingle();
      if (error) fail(error, 'client');
      return data || null;
    },
    async clientAppointments(tenantId, clientId) {
      const { data, error } = await db.from('appointments').select('client_id, date, start_minute, hour, service, confirmation_status, kind').eq('tenant_id', tenantId).eq('client_id', clientId);
      if (error) fail(error, 'client appointments');
      return data || [];
    },
    async waitlist(tenantId) {
      const { data, error } = await db.from('waitlist').select('*').eq('tenant_id', tenantId).eq('status', 'waiting');
      if (error) fail(error, 'waitlist');
      return data || [];
    },
    async liveOffers(tenantId, nowIso) {
      const { data, error } = await db.from('slot_offers').select('token, slot_date, slot_start_minute, slot_hour, duration, service, staff_id')
        .eq('tenant_id', tenantId).eq('status', 'sent').gt('expires_at', nowIso);
      if (error) fail(error, 'slot_offers');
      return data || [];
    },
    async recentOffers(tenantId, sinceIso, clientId) {
      let q = db.from('slot_offers').select('client_id, phone').eq('tenant_id', tenantId).gte('created_at', sinceIso);
      if (clientId) q = q.eq('client_id', clientId);
      const { data, error } = await q;
      if (error) fail(error, 'recent offers');
      return data || [];
    },
    async queueBlocking(tenantId, sinceIso) {
      const { data, error } = await db.from('gap_offer_queue').select('client_id, status, decided_at, created_at').eq('tenant_id', tenantId)
        .or(`status.in.(pending,approved),and(status.in.(sent,queued),decided_at.gte.${sinceIso})`);
      if (error) fail(error, 'gap_offer_queue');
      return data || [];
    },
    async optedOutPhones(tenantId, clients) {
      const out = new Set<string>();
      const withDigits = clients.map((c) => ({ c, digits: toWhatsAppNumber(c.phone ?? '') })).filter((x) => x.digits);
      if (!withDigits.length) return out;
      const byHash = new Map(withDigits.map((x) => [recipientHash(String(x.digits)), phoneKey(x.c.phone)]));
      const { data, error } = await db.from('wa_auto_optouts').select('recipient_hash').eq('tenant_id', tenantId).in('recipient_hash', [...byHash.keys()]);
      if (error) fail(error, 'wa_auto_optouts');
      for (const r of data || []) { const k = byHash.get(String(r.recipient_hash)); if (k) out.add(k); }
      // The "הסר" record that outlives a deleted card (lib/clientData.ts suppressionHash).
      const sup = new Map<string, string>();
      for (const x of withDigits) { const n = normalizeIsraeliMobile(String(x.c.phone)); if (n.ok) sup.set(suppressionHash(tenantId, n.e164), phoneKey(x.c.phone)); }
      if (sup.size) {
        const s = await db.from('marketing_suppressions').select('phone_hash').eq('tenant_id', tenantId).in('phone_hash', [...sup.keys()]);
        if (s.error) fail(s.error, 'marketing_suppressions');
        for (const r of s.data || []) { const k = sup.get(String(r.phone_hash)); if (k) out.add(k); }
      }
      return out;
    },
    async cappedPhones(tenantId, phones) {
      const out = new Set<string>();
      if (phones.length > 3) {
        // The scan (every client): one read of this business's day, counted per number against the per-business ceiling. The send
        // checks each chosen number again with the full rule (the cross-business guard too).
        const since = new Date(Date.now() - 24 * 3600_000).toISOString();
        const rows = await all(db, 'whatsapp_messages', 'id, recipient_phone', (q) => q.eq('tenant_id', tenantId).eq('status', 'sent').in('message_type', [...RECIPIENT_TYPES, 'gap_offer']).gte('created_at', since));
        const n = new Map<string, number>();
        for (const r of rows) { const k = phoneKey(r.recipient_phone); if (k) n.set(k, (n.get(k) || 0) + 1); }
        const ceiling = recipientCap();
        for (const [k, c] of n) if (c >= ceiling) out.add(k);
        return out;
      }
      for (const p of phones) {
        const digits = toWhatsAppNumber(p);
        if (!digits) continue;
        const v = await enforceRecipientCap({ db, digits, type: 'gap_offer', tenantId, countTypes: [...RECIPIENT_TYPES, 'gap_offer'] });
        if (!v.allowed) out.add(phoneKey(p));
      }
      return out;
    },
    async offersSince(tenantId, sinceIso) {
      const { count, error } = await db.from('whatsapp_messages').select('id', { count: 'exact', head: true })
        .eq('tenant_id', tenantId).in('message_type', OFFER_TYPES).neq('status', 'failed').gte('created_at', sinceIso);
      if (error) fail(error, 'whatsapp_messages');
      return Number(count) || 0;
    },
    async pendingQueue(tenantId) {
      const { data, error } = await db.from('gap_offer_queue').select(QUEUE_COLUMNS).eq('tenant_id', tenantId).eq('status', 'pending').order('gap_date').order('start_minute').limit(200);
      if (error) fail(error, 'gap_offer_queue');
      return (data || []) as QueueRow[];
    },
    async queueByIds(tenantId, ids) {
      if (!ids.length) return [];
      const { data, error } = await db.from('gap_offer_queue').select(QUEUE_COLUMNS).eq('tenant_id', tenantId).in('id', ids);
      if (error) fail(error, 'gap_offer_queue');
      return (data || []) as QueueRow[];
    },
    async insertQueue(rows) {
      if (!rows.length) return 0;
      // The unique key (tenant, gap_date, start_minute, client_id): a second scan of the same gap adds nothing.
      const { data, error } = await db.from('gap_offer_queue').upsert(rows, { onConflict: 'tenant_id,gap_date,start_minute,client_id', ignoreDuplicates: true }).select('id');
      if (error) fail(error, 'gap_offer_queue insert');
      return (data || []).length;
    },
    async moveQueue(tenantId, id, from, patch) {
      const { data, error } = await db.from('gap_offer_queue').update(patch).eq('tenant_id', tenantId).eq('id', id).eq('status', from).select('id');
      if (error) fail(error, 'gap_offer_queue update');
      return Array.isArray(data) && data.length > 0;
    },
    async insertOffer(row) {
      const { data, error } = await db.from('slot_offers').insert(row).select('id').maybeSingle();
      if (error) fail(error, 'slot_offers insert');
      return { id: String(data?.id) };
    },
    async cancelOffer(tenantId, token) {
      const { error } = await db.from('slot_offers').update({ status: 'cancelled' }).eq('tenant_id', tenantId).eq('token', token).eq('status', 'sent');
      if (error) fail(error, 'slot_offers cancel');
    },
  };
}
