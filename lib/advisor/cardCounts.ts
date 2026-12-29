// lib/advisor/cardCounts.ts
//
// SERVER ONLY. The number on an advisor action card (lib/advisor/actionCards.ts withCounts), computed with the SAME rules as the
// list the card opens, so the card never promises a list that is not there:
//   * winback: app/api/clients/lapsed/route.js - clients with at least one real (non-cancelled) visit (computeLastVisits), who
//     agreed to promotions and have not opted out (canMarket), absent at least her win-back threshold (winbackDaysOf, the days
//     the lapsed list opens with in app/beautyos.jsx).
//   * rebook: app/api/rebook/today/route.js - lib/reminders/rebookPlan.js rebookToday's `ready` list. 0 while the row is hidden
//     on her screen (rebookVisible false), so no card leads to a list she cannot see.
// READ ONLY, scoped to the session's tenant (the caller passes it; never from the request). Paged reads (lib/pagedRead.js): a
// partial read returns null ("unknown"), never a smaller number.
// Called only after an answer that carries such a card, at most once per kind (withCounts), and never for a demo tenant (the
// advisor does not answer there).

import { readAllRows } from '../pagedRead.js';
import { computeLastVisits } from '../reminders/smartReminders.js';
import { canMarket } from '../marketingConsent.js';
import { winbackDaysOf } from '../clientActivity.ts';
import { businessFieldsOf } from '../businessFields.ts';
import { REBOOK_TYPE, defaultRebookDays } from '../reminders/rebook.js';
import { rebookToday } from '../reminders/rebookPlan.js';

const israelToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

/** Whole days between a YYYY-MM-DD date and today (Israel), as the lapsed list counts them. */
function daysSince(dateStr: string, today: string): number | null {
  const a = new Date(`${dateStr}T00:00:00Z`).getTime();
  const b = new Date(`${today}T00:00:00Z`).getTime();
  return Number.isFinite(a) && Number.isFinite(b) ? Math.floor((b - a) / 86400000) : null;
}

/** How many lapsed clients the win-back list shows her, or null when it cannot be read whole. */
export async function lapsedCount(db: any, tenantId: string): Promise<number | null> {
  const byTenant = (q: any) => q.eq('tenant_id', tenantId);
  const [st, cl, ap] = await Promise.all([
    db.from('settings').select('automations').eq('tenant_id', tenantId).maybeSingle(),
    readAllRows(db, 'clients', { columns: 'id, marketing_consent, marketing_opted_out_at', filter: byTenant }),
    readAllRows(db, 'appointments', { columns: 'client_id, date, confirmation_status', filter: byTenant }),
  ]);
  if (st?.error || cl.error || ap.error || !cl.complete || !ap.complete) return null;
  const days = winbackDaysOf(st?.data?.automations);
  const today = israelToday();
  const byId = new Map((cl.data || []).map((c: any) => [String(c.id), c]));
  let n = 0;
  for (const [clientId, last] of Object.entries(computeLastVisits(ap.data) as Record<string, string>)) {
    const c = byId.get(String(clientId));
    if (!c || !canMarket(c)) continue;
    const since = daysSince(last, today);
    if (since != null && since >= days) n++;
  }
  return n;
}

/** How many clients are ready for a "time for the next one" reminder today, or null when it cannot be read whole. */
export async function rebookReadyCount(db: any, tenantId: string): Promise<number | null> {
  const byTenant = (q: any) => q.eq('tenant_id', tenantId);
  const [st, cl, ap, sv, lg] = await Promise.all([
    // Only what rebookToday reads: the switch and flags (automations) and the default interval (business_fields).
    db.from('settings').select('automations, business_fields').eq('tenant_id', tenantId).maybeSingle(),
    readAllRows(db, 'clients', { columns: 'id, name, phone, status, marketing_consent, marketing_opted_out_at', filter: byTenant }),
    readAllRows(db, 'appointments', { columns: 'id, client_id, date, tenant_id, confirmation_status, service', filter: byTenant }),
    readAllRows(db, 'service_prices', { columns: '*', filter: byTenant }),
    readAllRows(db, 'auto_reminders_log', { columns: 'tenant_id, client_id, reminder_type, reference_id', order: ['client_id', 'reference_id'], filter: (q: any) => q.eq('tenant_id', tenantId).eq('reminder_type', REBOOK_TYPE) }),
  ]);
  if (st?.error || cl.error || ap.error || sv.error || lg.error || !cl.complete || !ap.complete || !sv.complete || !lg.complete) return null;
  const settings = st?.data || {};
  const plan = rebookToday({
    settings, clients: cl.data, appointments: ap.data, services: sv.data, logRows: lg.data,
    today: israelToday(), canMarket, defaultDays: defaultRebookDays(businessFieldsOf(settings)),
  });
  return plan.visible ? plan.ready.length : 0;
}
