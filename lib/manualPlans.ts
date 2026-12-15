// lib/manualPlans.ts
//
// A plan the platform admin activated by hand (payment by WhatsApp, app/api/admin/tenants 'activate') is paid through tenants.paid_until
// (pending SQL money-server-2026-12-15.sql). Before 2026-12-15 'activate' wrote no date and nothing ever closed such a plan: every business
// marked paid kept full access indefinitely (money audit finding 5).
//
// The daily run (app/api/billing/charge-due, which calls this BEFORE its "billing is off" stop, since manual payments do not depend on the
// billing switch) closes an 'active' plan whose paid_until plus PAID_UNTIL_GRACE_DAYS has passed: plan_status 'expired', the same closed
// state as an unpaid trial (the data is kept, she renews and it comes back). It is a conditional update on the same row and date, so a
// renewal written a moment before is never overwritten.
//
// Fails safe, never locks anyone out by surprise:
//   * paid_until NULL (every business active before the column existed, founders, billing-managed ones) never lapses;
//   * the column missing (the SQL has not run) -> nothing happens;
//   * a founder (active, price 0) is skipped even if a date was left on her row;
//   * a business with a live billing subscription is left to the billing run.
import { PAID_UNTIL_GRACE_DAYS, paidUntilLapsed } from './planState.ts';

const DAY = 24 * 60 * 60 * 1000;
const missingColumn = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42703' || e.code === 'PGRST204' || /paid_until|schema cache|does not exist/i.test(e.message || ''));

export type ManualPlanSweep = { checked: number; expired: number; skipped?: 'no-column' };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function expireLapsedManualPlans(db: any, now: Date = new Date()): Promise<ManualPlanSweep> {
  const cutoff = new Date(now.getTime() - PAID_UNTIL_GRACE_DAYS * DAY).toISOString();
  const { data, error } = await db.from('tenants').select('id, plan_status, plan_price, paid_until').eq('plan_status', 'active').not('paid_until', 'is', null).lt('paid_until', cutoff).limit(500);
  if (error) {
    if (missingColumn(error)) return { checked: 0, expired: 0, skipped: 'no-column' };
    throw new Error(error.message);
  }
  const out: ManualPlanSweep = { checked: (data || []).length, expired: 0 };
  for (const t of data || []) {
    if (!paidUntilLapsed(t, now)) continue; // founders, and anything the read and the rule disagree on, stay open
    // A business with a live Kalmea subscription is governed by the billing run (its own grace and block), never by this date.
    const sub = await db.from('billing_subscriptions').select('status').eq('tenant_id', t.id).in('status', ['active', 'trialing', 'past_due']).limit(1);
    if (!sub.error && sub.data && sub.data.length) continue;
    const { data: upd, error: e2 } = await db.from('tenants').update({ plan_status: 'expired' }).eq('id', t.id).eq('plan_status', 'active').eq('paid_until', t.paid_until).select('id');
    if (e2) { console.error('[manual-plans] closing a lapsed plan failed for tenant', t.id, e2.message); continue; }
    if (upd && upd.length) { out.expired++; console.log('[manual-plans] closed tenant', t.id, 'paid until', t.paid_until); }
  }
  return out;
}
