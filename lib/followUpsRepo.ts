// lib/followUpsRepo.ts
//
// SERVER ONLY. The Supabase side of "רשימת מעקב" (lib/followUps.ts FollowUpRepo), with the service-role client. Every query carries
// the business's tenant_id; nothing here reads or writes another business's rows. Reads that fail throw (the engine decides), except
// the opt-out read, which answers null ("could not tell", treated as opted out).

import { phoneVariants, suppressionHash } from './clientData.ts';
import { toWhatsAppNumber, normalizeIsraeliMobile } from './phone.ts';
import { recipientHash } from './waCloud/send.ts';
import { bookingPath } from './clientPage.ts';
import type { FollowUpRepo, FollowUpRow, LeadRow, PersonCard } from './followUps.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

const TABLE = 'follow_ups';
const fail = (e: { message?: string } | null, what: string) => { throw new Error(`${what}: ${e?.message || 'failed'}`); };

/** Every stored spelling of a number (Israeli ones), else the number as given. */
export function variantsOf(phone: string): string[] {
  const v = phoneVariants(phone);
  return v.length ? v : [String(phone || '').trim()].filter(Boolean);
}

export function supabaseFollowUpRepo(db: Db): FollowUpRepo {
  return {
    async insert(row) {
      const { data, error } = await db.from(TABLE).insert(row).select('*').maybeSingle();
      if (error) {
        if (error.code === '23505') return { row: null, duplicate: true };
        fail(error, 'follow_ups insert');
      }
      return { row: (data as FollowUpRow) || null, duplicate: false };
    },
    async update(tenantId, id, patch, onlyIf) {
      let q = db.from(TABLE).update(patch).eq('tenant_id', tenantId).eq('id', id);
      if (onlyIf?.length) q = q.in('status', onlyIf);
      const { data, error } = await q.select('id');
      if (error) fail(error, 'follow_ups update');
      return Array.isArray(data) && data.length > 0;
    },
    async rows(tenantId, q) {
      let r = db.from(TABLE).select('*').eq('tenant_id', tenantId);
      if (q.statuses?.length) r = r.in('status', q.statuses);
      if (q.kinds?.length) r = r.in('kind', q.kinds);
      if (q.phone) r = r.in('phone', variantsOf(q.phone));
      if (q.sinceIso) r = r.gte('created_at', q.sinceIso);
      if (q.refs) { if (!q.refs.length) return []; r = r.in('source_ref', q.refs.slice(0, 300)); }
      const { data, error } = await r.order('created_at', { ascending: true }).limit(500);
      if (error) fail(error, 'follow_ups');
      return (data || []) as FollowUpRow[];
    },
    async get(tenantId, id) {
      const { data, error } = await db.from(TABLE).select('*').eq('tenant_id', tenantId).eq('id', id).maybeSingle();
      if (error) fail(error, 'follow_ups get');
      return (data as FollowUpRow) || null;
    },
    async clientByPhone(tenantId, phone) {
      const { data, error } = await db.from('clients').select('id, name, marketing_consent, marketing_opted_out_at').eq('tenant_id', tenantId).in('phone', variantsOf(phone)).limit(1);
      if (error) fail(error, 'clients');
      return (data?.[0] as PersonCard) || null;
    },
    async leadByPhone(tenantId, phone) {
      const { data, error } = await db.from('leads').select('id, name, marketing_opted_out_at').eq('tenant_id', tenantId).in('phone', variantsOf(phone)).order('created_at', { ascending: false }).limit(1);
      if (error) fail(error, 'leads');
      return (data?.[0] as PersonCard) || null;
    },
    async numberOptedOut(tenantId, phone) {
      try {
        const digits = toWhatsAppNumber(phone);
        if (!digits) return false;
        const a = await db.from('wa_auto_optouts').select('tenant_id').eq('tenant_id', tenantId).eq('recipient_hash', recipientHash(digits)).limit(1);
        if (a.error) return null;
        if ((a.data || []).length) return true;
        const n = normalizeIsraeliMobile(String(phone));
        if (!n.ok) return false;
        const s = await db.from('marketing_suppressions').select('phone_hash').eq('tenant_id', tenantId).eq('phone_hash', suppressionHash(tenantId, n.e164)).limit(1);
        if (s.error) return null;
        return (s.data || []).length > 0;
      } catch {
        return null;
      }
    },
    async ownerPhones(tenantId) {
      const { data, error } = await db.from('owner_phones').select('phone_e164').eq('tenant_id', tenantId).limit(5);
      if (error) return [];
      return (data || []).map((r: { phone_e164?: string }) => String(r.phone_e164 || '')).filter(Boolean);
    },
    async bookedSince(tenantId, phone, clientId, sinceIso) {
      const notCancelled = 'confirmation_status.is.null,confirmation_status.neq.cancelled';
      const byPhone = await db.from('appointments').select('id').eq('tenant_id', tenantId).in('client_phone', variantsOf(phone))
        .gte('created_at', sinceIso).or(notCancelled).limit(1);
      if (byPhone.error) fail(byPhone.error, 'appointments');
      if ((byPhone.data || []).length) return true;
      if (!clientId) return false;
      const byClient = await db.from('appointments').select('id').eq('tenant_id', tenantId).eq('client_id', clientId)
        .gte('created_at', sinceIso).or(notCancelled).limit(1);
      if (byClient.error) fail(byClient.error, 'appointments');
      return (byClient.data || []).length > 0;
    },
    async clientWroteSince(tenantId, phone, sinceIso) {
      const { data, error } = await db.from('whatsapp_inbound').select('id').eq('tenant_id', tenantId).in('phone', variantsOf(phone)).gt('created_at', sinceIso).limit(1);
      if (error) return false; // the table is optional here: the unanswered-message rows are the other signal
      return (data || []).length > 0;
    },
    async answeredSince(tenantId, phone, sinceIso, exceptType) {
      let q = db.from('whatsapp_messages').select('id').eq('tenant_id', tenantId).in('recipient_phone', variantsOf(phone)).eq('status', 'sent').gt('created_at', sinceIso);
      if (exceptType) q = q.neq('message_type', exceptType);
      const { data, error } = await q.limit(1);
      if (error) fail(error, 'whatsapp_messages');
      return (data || []).length > 0;
    },
    async recentLeads(tenantId, sinceIso) {
      const { data, error } = await db.from('leads')
        .select('id, name, phone, status, service_interest, source, created_at, received_at, converted_at, first_appointment_id, client_id, marketing_opted_out_at')
        .eq('tenant_id', tenantId).gte('created_at', sinceIso).order('created_at', { ascending: false }).limit(300);
      if (error) fail(error, 'leads');
      return (data || []) as LeadRow[];
    },
    async bookingPath(tenantId) {
      let slug = '';
      try {
        const { data } = await db.from('tenants').select('slug').eq('id', tenantId).maybeSingle();
        slug = String(data?.slug || '');
      } catch { slug = ''; }
      return bookingPath(slug, tenantId);
    },
  };
}
