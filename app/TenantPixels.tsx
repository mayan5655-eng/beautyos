// app/TenantPixels.tsx
//
// A cosmetician's OWN pixels, on HER public page and booking page only (server component: looks the IDs up, renders nothing when none are set).
// Never rendered in the dashboard or admin screens. Nothing loads before her visitor agrees (app/PixelScripts.tsx).
import { fetchTenantPixels } from '@/lib/tenantPixels'
import PixelScripts from './PixelScripts'

export default async function TenantPixels({ tenantId, lang = 'he' }: { tenantId: string; lang?: string }) {
  const ids = await fetchTenantPixels(tenantId)
  if (!ids.meta_pixel_id && !ids.tiktok_pixel_id && !ids.google_tag_id) return null
  return <PixelScripts meta={ids.meta_pixel_id} tiktok={ids.tiktok_pixel_id} google={ids.google_tag_id} lang={lang} />
}
