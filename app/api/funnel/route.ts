// app/api/funnel/route.ts
//
// One step of a visit to Kalmea's public pages (lib/funnel.ts). Public, no session, no personal data. Always answers 204:
// a visitor's page never waits on this or learns anything from it. A malformed body, a full rate limit or a missing table
// stores nothing and says nothing.

import { createClient as createServiceClient } from '@supabase/supabase-js'
import { checkIpLimit } from '@/lib/rateLimit'
import { parseFunnelBody } from '@/lib/funnel'

const done = () => new Response(null, { status: 204 })

export async function POST(request: Request) {
  if (checkIpLimit(request, 'funnel')) return done()
  const row = parseFunnelBody(await request.json().catch(() => null))
  if (!row) return done()
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return done()
  const db = createServiceClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error } = await db.from('landing_funnel').insert(row)
  if (error) console.error('[funnel] insert failed:', error.code, error.message)
  return done()
}
