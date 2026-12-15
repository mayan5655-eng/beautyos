// lib/tenantPixels.ts
//
// A cosmetician's own tracking IDs, for her public page and booking page only. Read through get_tenant_pixels (a narrow SECURITY DEFINER function,
// supabase/migrations/add_tracking_pixels.sql) so the public branding function and its column allowlist stay untouched.
// Before that migration runs, or on any failure, this returns "no pixels": a public page never breaks over tracking.
import { createClient } from '@supabase/supabase-js'
import { safePixelIds, type PixelIds } from '@/lib/pixels/ids'

const NONE: PixelIds = { meta_pixel_id: null, tiktok_pixel_id: null, google_tag_id: null }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function fetchTenantPixels(tenantId: string): Promise<PixelIds> {
  if (!UUID.test(tenantId || '')) return NONE
  try {
    const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } })
    const { data, error } = await sb.rpc('get_tenant_pixels', { p_tenant_id: tenantId })
    if (error) return NONE
    return safePixelIds(Array.isArray(data) ? data[0] : data)
  } catch {
    return NONE
  }
}
