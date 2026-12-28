// lib/tenantActive.ts
//
// "Is this tenant's plan on hold?" for the paths that have NO session: the Facebook webhook and the
// API-key lead intake. requireActiveTenant (lib/planGuard.ts) asks the database through the caller's
// session; here there is only a tenant id and a service-role client, so the tenants row is read and run
// through the same planState() rule the UI uses.
//
// FAILS OPEN, like everything billing-related: an unreadable row, a missing table or a missing column is
// "not blocked". A billing check must never be the reason a paying tenant loses a lead.

import { planState, publicBookingClosedFor } from './planState.ts';
import { isDemoTenantId } from './demoTenants.ts';
import { isBookOnlyTenant } from './bookOnly.ts';

type Reader = { from: (table: string) => any };

export async function tenantIsBlocked(admin: Reader, tenantId: string): Promise<boolean> {
  // The demo is never closed, even if its nightly reset missed the trial roll-forward (lib/demoSeed.ts).
  if (isDemoTenantId(tenantId)) return false;
  try {
    const { data, error } = await admin
      .from('tenants')
      .select('plan_status, trial_started_at, trial_ends_at')
      .eq('id', tenantId)
      .maybeSingle();
    if (error || !data) return false;
    return planState(data).isBlocked;
  } catch {
    return false;
  }
}

/**
 * Is her PUBLIC booking page closed to new bookings? Like tenantIsBlocked, except a trial that ended in the last few days
 * (lib/planState publicGraceDays) keeps her page open, so her clients are not turned away the morning her trial ends.
 * Used by every path a stranger books through: the page itself, /api/book-appointment, the waitlist, and the client's own
 * "move my appointment" link. Fails open, like tenantIsBlocked.
 */
export async function tenantPublicClosed(admin: Reader, tenantId: string, now: Date = new Date()): Promise<boolean> {
  if (isDemoTenantId(tenantId)) return false;
  try {
    const { data, error } = await admin
      .from('tenants')
      .select('plan_status, trial_started_at, trial_ends_at')
      .eq('id', tenantId)
      .maybeSingle();
    if (error || !data) return false;
    if (publicBookingClosedFor(data, now)) return true;
    // A "book only" business (lib/bookOnly.ts: made for someone who bought the protocol book on its own) has no booking page.
    return await isBookOnlyTenant(admin as never, tenantId);
  } catch {
    return false;
  }
}

/**
 * The scheduled runs that message her clients or her (reminders, greetings, win-back, evening and weekly summaries) skip a business
 * whose plan is closed, like the manual send already does (2026-12-26 audit: they kept going indefinitely after a trial ended).
 * One read for many businesses. `grace`: the client's day-before reminder keeps the public page's few grace days after a trial ends, so
 * visits booked before the end are still reminded while she decides. Fails open: an unreadable row is "not blocked".
 */
export async function closedTenantIds(admin: Reader, tenantIds: string[], opts: { grace?: boolean; now?: Date } = {}): Promise<Set<string>> {
  const out = new Set<string>();
  const ids = [...new Set(tenantIds.filter((t) => t && !isDemoTenantId(t)))];
  if (!ids.length) return out;
  const now = opts.now || new Date();
  try {
    for (let i = 0; i < ids.length; i += 200) {
      let r = await admin.from('tenants').select('id, plan_status, trial_started_at, trial_ends_at, paid_until').in('id', ids.slice(i, i + 200));
      if (r.error) r = await admin.from('tenants').select('id, plan_status, trial_started_at, trial_ends_at').in('id', ids.slice(i, i + 200));
      if (r.error) return out;
      for (const row of (r.data || []) as Array<{ id: string }>) {
        const closed = opts.grace ? publicBookingClosedFor(row as never, now) : planState(row as never, now).isBlocked;
        if (closed) out.add(String(row.id));
      }
    }
  } catch { /* fail open */ }
  return out;
}
