// app/api/marketing/groups/route.ts
// API endpoint that suggests Facebook groups using AI
// POST /api/marketing/groups

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireActiveTenant } from '@/lib/planGuard'
import { suggestFacebookGroups } from '@/lib/ai/marketingAI'
import { loadBusinessProfile } from '@/lib/ai/loadBusinessProfile'
import { mapAiError } from '@/lib/ai/aiErrorResponse'

// A thinking model can take 20+ seconds; the platform default (10-15 s) would kill the request mid-thought.
export const maxDuration = 120

export async function POST(request: NextRequest) {
  try {
    // Step 1: Auth check
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    // Plan gate: a tenant whose trial has lapsed or whose account is paused
    // cannot spend or mutate. Placed before any AI call so a blocked tenant
    // never costs money. Fails open, so it cannot lock out a paying user.
    const guard = await requireActiveTenant(supabase)
    if (!guard.ok) return guard.response

    // Step 2: Get count from request (optional)
    const body = await request.json().catch(() => ({}))
    // Bounded: it is interpolated into the prompt and sets how long the answer is.
    const count = Math.min(15, Math.max(1, Number.parseInt(String(body?.count ?? ''), 10) || 10))

    // Step 3: Load the REAL business profile (settings + branding + service_prices)
    const { data: tenantId } = await supabase.rpc('get_user_tenant_id')
    // No business, no call (map 2026-12-28 round 2): with a null tenant the AI call ran with no monthly cap at all.
    if (!tenantId) return NextResponse.json({ success: false, error: 'לא זוהה עסק' }, { status: 403 })
    const profile = await loadBusinessProfile(supabase, tenantId)

    // Step 4: Call AI to suggest groups (default 10)
    const groups = await suggestFacebookGroups(profile, count, tenantId)

    // Step 5: Return to client
    return NextResponse.json({ groups })
  } catch (error) {
    const mapped = mapAiError(error)
    if (mapped) return NextResponse.json({ error: mapped.message }, { status: mapped.status })
    console.error('Error in /api/marketing/groups:', error)
    return NextResponse.json(
      { error: 'Failed to suggest groups' },
      { status: 500 }
    )
  }
}