// app/dashboard/admin/page.tsx
// Phase 4: the platform admin panel. Lists every tenant with its plan state and
// lets an admin extend a trial, activate, or pause.
//
// GATING, in layers, outermost first:
//   1. proxy.ts -> lib/supabase/middleware.ts: /dashboard/* is not public, so
//      an anonymous visitor is redirected to /login before this file runs.
//   2. app/dashboard/layout.tsx: re-checks the session and redirects.
//   3. requirePlatformAdmin() below: the real gate. Everything above only
//      proves you are SOMEBODY; this proves you are an admin.
//
// A non-admin gets notFound() -> a plain 404, deliberately not a 403 and not a
// "you are not allowed" screen. A tenant poking at /dashboard/admin should not
// learn that an admin panel exists at all.
//
// This page only READS. Every mutation goes through /api/admin/tenants, which
// repeats the admin check, because a route handler is reachable over HTTP and
// never sees this file's check.

import { notFound } from 'next/navigation'
import { requirePlatformAdmin, createAdminClient } from '@/lib/adminGuard'
import { createClient as createSessionClient } from '@/lib/supabase/server'
import { checkInstanceState } from '@/lib/greenApi/health'
import AdminClient, { type AdminTenantRow } from './AdminClient'
import OpsEvents from './OpsEvents'
import SystemHealth from './SystemHealth'
import GrowOnboarding from './GrowOnboarding'
import GrowUnmatched from './GrowUnmatched'
import GrowRequests from './GrowRequests'
import BillingAdmin from './BillingAdmin'
import ReferralsAdmin from './ReferralsAdmin'
import WaCloudCosts from './WaCloudCosts'
import ShareEvents from './ShareEvents'
import { firstBookingScore } from '@/lib/firstBooking'

// Never cache or prerender an admin listing: it is per-request, privileged, and
// must reflect the database as it is right now.
export const dynamic = 'force-dynamic'
export const revalidate = 0

// Trial-start/end are still read straight off `tenants` even in the rich
// path below: platform_tenant_metrics() returns trial_ends_at but not
// trial_started_at (the panel's extend action never needed it as a metric,
// only as an input), so that one column still comes from the plain table.
const TENANT_FALLBACK_FIELDS =
  'id, name, plan_status, trial_started_at, trial_ends_at, plan_price, signup_source'

// "צעדים": how many of the 3 first-booking steps each business has done (lib/firstBooking.js firstBookingScore). The client and
// appointment counts already come from platform_tenant_metrics(); this adds the two things it does not carry, in two narrow reads:
// which tenants have an active treatment (tenant_id only, paged), and each settings row's automations->>link_shared_at (one
// timestamp, not the automations bag). Never a client row. Any read that fails leaves the column as "—", not as 0.
type AdminDb = ReturnType<typeof createAdminClient>
async function loadFirstSteps(db: AdminDb): Promise<{ withService: Set<string>; linkAt: Map<string, string | null> } | null> {
  try {
    const withService = new Set<string>()
    const PAGE = 1000
    for (let from = 0; from < 50 * PAGE; from += PAGE) {
      const { data, error } = await db.from('service_prices').select('tenant_id').or('active.is.null,active.eq.true').order('tenant_id').range(from, from + PAGE - 1)
      if (error) return null
      for (const r of data || []) if ((r as { tenant_id: string | null }).tenant_id) withService.add((r as { tenant_id: string }).tenant_id)
      if (!data || data.length < PAGE) break
    }
    const linkAt = new Map<string, string | null>()
    const s = await db.from('settings').select('tenant_id, link_shared_at:automations->>link_shared_at')
    if (s.error) return null
    for (const r of (s.data || []) as unknown as { tenant_id: string | null; link_shared_at: string | null }[]) if (r.tenant_id) linkAt.set(r.tenant_id, r.link_shared_at || null)
    return { withService, linkAt }
  } catch {
    return null
  }
}

export default async function AdminPage() {
  const admin = await requirePlatformAdmin()
  if (!admin.ok) notFound()

  const db = createAdminClient()

  // The rich path: platform_tenant_metrics() (supabase/migrations/pending/
  // platform-admin-view.sql), metadata-only by construction - client and
  // appointment COUNTS come out, never a client row. Degrades to the plain
  // tenants select if the function has not been applied yet (the standing
  // rule in that migration's own README: code that depends on a new database
  // object must degrade rather than break), so this page never goes down
  // over a migration nobody has run by hand yet.
  const rich = await db.rpc('platform_tenant_metrics')

  let rows: AdminTenantRow[]
  const trialStartById = new Map<string, string | null>()

  if (!rich.error && rich.data) {
    // trial_started_at only lives on `tenants`, so one lightweight extra read
    // to fill it in - never a client-bearing table, never select('*').
    const started = await db.from('tenants').select('id, trial_started_at')
    for (const row of started.data || []) {
      trialStartById.set((row as { id: string }).id, (row as { trial_started_at: string | null }).trial_started_at)
    }
    const steps = await loadFirstSteps(db)
    rows = (rich.data as AdminTenantRow[]).map((r) => ({
      ...r,
      trial_started_at: trialStartById.get(r.id) ?? null,
      first_steps: steps
        ? firstBookingScore({ hasActiveService: steps.withService.has(r.id), clientCount: r.client_count ?? null, appointmentCount: r.appointment_count ?? null, linkSharedAt: steps.linkAt.get(r.id) ?? null })
        : null,
    }))
  } else {
    if (rich.error) {
      console.error('[admin] platform_tenant_metrics unavailable, falling back to plain tenants read:', rich.error.message)
    }
    const { data, error } = await db.from('tenants').select(TENANT_FALLBACK_FIELDS)
    if (error) {
      return (
        <div style={{ direction: 'rtl', fontFamily: "'Heebo','Assistant',sans-serif" }}>
          <h1 style={{ fontSize:"var(--t-3xl)", fontWeight: 600, marginBottom: 12 }}>ניהול מנויים</h1>
          <p style={{ color: '#B4453C', fontSize:"var(--t-md)" }}>
            שגיאה בטעינת רשימת העסקים: {error.message}
          </p>
        </div>
      )
    }
    rows = (data || []) as AdminTenantRow[]
  }

  // "שולם עד" for a manually activated plan (tenants.paid_until, pending SQL money-server-2026-12-15.sql). Its own read, so a missing
  // column leaves every row without a date (shown as "—") instead of taking the panel down.
  {
    const pu = await db.from('tenants').select('id, paid_until')
    if (!pu.error) {
      const byId = new Map<string, string | null>()
      for (const r of (pu.data || []) as { id: string; paid_until: string | null }[]) byId.set(r.id, r.paid_until)
      rows = rows.map((r) => ({ ...r, paid_until: byId.get(r.id) ?? null }))
    }
  }

  // Which tenant is the admin's own, so the UI can flag it before she pauses
  // herself by accident. Read on the SESSION client, not the service-role one.
  let ownTenantId: string | null = null
  try {
    const session = await createSessionClient()
    const { data: tid } = await session.rpc('get_user_tenant_id')
    ownTenantId = typeof tid === 'string' ? tid : null
  } catch {
    // Non-fatal: the panel simply will not badge her own row.
  }

  // Checked live, every load, not cached: this asks GreenAPI itself whether
  // the shared WhatsApp session is actually logged in. Found 2026-10-01 by
  // hand, the hard way - instance 7107629829 read notAuthorized while 12
  // consecutive nightly alerts sat logged "sent" and none arrived, because
  // GreenAPI's /sendMessage returns 200 regardless of whether anything is on
  // the other end. This is the loud, WhatsApp-independent way to catch that
  // going forward: a WhatsApp alert about WhatsApp being down is exactly the
  // message that wouldn't arrive either.
  const greenApiState = await checkInstanceState()

  return (
    <>
      <AdminClient
        initialTenants={rows}
        ownTenantId={ownTenantId}
        metricsAvailable={!rich.error}
        greenApiState={greenApiState}
      />
      {/* Is everything working: scheduled jobs, missing SQL, recent errors. */}
      <SystemHealth db={db} />
      {/* The alert log: written before WhatsApp is attempted, so it still exists
          when WhatsApp is the thing that is down. */}
      <OpsEvents db={db} />
      {/* Grow merchant-onboarding updates from /api/grow/webhook: read-only, masked ids. */}
      <GrowOnboarding db={db} />
      {/* The unmatched ones, each attachable to a business picked by search (/api/admin/grow-onboarding). */}
      <GrowUnmatched db={db} />
      <GrowRequests db={db} />
      <BillingAdmin db={db} />
      {/* "חברה מביאה חברה": renders nothing while NEXT_PUBLIC_REFERRALS is off. */}
      <ReferralsAdmin db={db} />
      {/* WhatsApp Cloud API (Meta) cost log: read-only; the route itself is behind WA_CLOUD_ENABLED. */}
      <WaCloudCosts db={db} />
      {/* Can tenants get their finished posts onto their phones (the save/share panel's outcomes). */}
      <ShareEvents db={db} />
    </>
  )
}
