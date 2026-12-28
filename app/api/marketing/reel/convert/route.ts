// app/api/marketing/reel/convert/route.ts
//
// POST { path, seconds? } -> { success, url, path, bytes, seconds } | { success: false, code }
// Converts a reel she recorded as webm (already uploaded by her browser to <tenant>/reels-convert/<id>-src.webm in the
// private bucket) into an Instagram mp4 with the ffmpeg-static binary. Signed-in owner only; her tenant comes from her
// session; rate limited ('reel-convert'). All the logic: lib/design/reelConvertServer.ts; the why: lib/design/reelConvert.js.

import { createClient } from '@/lib/supabase/server'
import { requireActiveTenant } from '@/lib/planGuard'
import { PRIVATE_BUCKET } from '@/lib/clientImages'
import { handleReelConvert, type ConvertStorage } from '@/lib/design/reelConvertServer'
import { ffmpegBinary, runFfmpeg } from '@/lib/design/ffmpegRun'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// A 60 s 1080x1920 reel at -preset veryfast takes roughly 30-120 s of CPU on a function; ffmpeg is killed at 240 s so
// she gets an honest answer before the platform cuts the request.
export const maxDuration = 300

export async function POST(request: Request) {
  return handleReelConvert(request, {
    async session() {
      const supabase = await createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return { userId: null, tenantId: null, storage: null }
      const { data: tenantId } = await supabase.rpc('get_user_tenant_id')
      return {
        userId: user.id,
        tenantId: typeof tenantId === 'string' ? tenantId : null,
        storage: supabase.storage.from(PRIVATE_BUCKET) as unknown as ConvertStorage,
        active: async () => { const g = await requireActiveTenant(supabase); return g.ok ? null : g.response },
      }
    },
    ffmpegBin: ffmpegBinary,
    runFfmpeg,
    transcodeTimeoutMs: 240_000,
  })
}
