// app/api/admin/whatsapp-mode/route.ts
// Reads and flips platform_settings.whatsapp_auto_utility_enabled - the one
// live switch for whether utility WhatsApp types (reminder, booking_confirm,
// receipt, skin_report) may send automatically through the central number.
// A visible admin-panel toggle, not an env var, by explicit decision: she
// needs to flip it the instant the SIM is authorized, and flip it back
// instantly if the number gets restricted, without waiting on a redeploy.
//
// SECURITY: requirePlatformAdmin() first, same pattern as
// app/api/admin/tenants/route.ts. A non-admin gets 404, not 403.

import { NextResponse } from 'next/server'
import { requirePlatformAdmin, createAdminClient } from '@/lib/adminGuard'
import { invalidatePlatformSettingsCache } from '@/lib/platformSettings.js'

function notFound() {
  return NextResponse.json({ error: 'Not found' }, { status: 404 })
}

export async function GET() {
  const admin = await requirePlatformAdmin()
  if (!admin.ok) return notFound()

  const db = createAdminClient()
  const { data, error } = await db
    .from('platform_settings')
    .select('whatsapp_auto_utility_enabled, updated_at')
    .eq('id', true)
    .maybeSingle()

  if (error) {
    // The table is live (whatsapp-manual-mode.sql, verified 2026-12-26), so a failure here is a real read error:
    // say so plainly, and show the safe state (manual).
    console.error('[admin/whatsapp-mode] read failed:', error.message)
    return NextResponse.json(
      { error: 'לא הצלחנו לקרוא את מצב השליחה, אפשר לרענן', enabled: false },
      { status: 200 }
    )
  }

  return NextResponse.json({ enabled: data?.whatsapp_auto_utility_enabled === true, updatedAt: data?.updated_at ?? null })
}

export async function POST(request: Request) {
  const admin = await requirePlatformAdmin()
  if (!admin.ok) return notFound()

  const body = await request.json().catch(() => ({}))
  const enabled = body?.enabled === true

  const db = createAdminClient()
  const { data, error } = await db
    .from('platform_settings')
    .update({ whatsapp_auto_utility_enabled: enabled, updated_at: new Date().toISOString(), updated_by: admin.userId })
    .eq('id', true)
    .select('whatsapp_auto_utility_enabled')
    .maybeSingle()

  if (error) {
    console.error('[admin/whatsapp-mode] write failed:', error.message)
    return NextResponse.json({ error: 'העדכון נכשל, אפשר לנסות שוב' }, { status: 500 })
  }

  invalidatePlatformSettingsCache()
  console.log(`[admin/whatsapp-mode] ${admin.userId} set whatsapp_auto_utility_enabled=${enabled}`)

  return NextResponse.json({ enabled: data?.whatsapp_auto_utility_enabled === true })
}
