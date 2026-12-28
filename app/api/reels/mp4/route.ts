// app/api/reels/mp4/route.ts
//
// POST { path } -> { success, path, url }    Convert a reel that the browser could only record as WebM into an MP4 that
// Instagram and WhatsApp take (lib/reelMp4.ts). Signed in; the tenant is the session's; `path` must be her own
// "<tenant>/reels-tmp/<uuid>.webm" upload. The MP4 lands at "<tenant>/reels/<uuid>.mp4", the WebM is removed, and a
// one-hour signed link comes back for the download and the share sheet. Costs no API money: ffmpeg runs in the function.
import { NextRequest, NextResponse } from 'next/server';
import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import ffmpegPath from 'ffmpeg-static';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/adminGuard';
import { requireActiveTenant } from '@/lib/planGuard';
import { checkIpLimit, checkTenantLimit } from '@/lib/rateLimit';
import { PRIVATE_BUCKET } from '@/lib/clientImages';
import { ffmpegArgs, mp4PathFor, MP4_MAX_BYTES } from '@/lib/reelMp4';

export const runtime = 'nodejs';
export const maxDuration = 300;

const json = (body: unknown, status = 200) => NextResponse.json(body, { status });
const FAILED_HE = 'לא הצלחנו להמיר את הסרטון ל-MP4. אפשר להוריד אותו כמו שהוא, או לנסות שוב בכרום או בספארי מעודכן.';

function run(bin: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { timeout: 240_000, maxBuffer: 4 * 1024 * 1024 }, (err, _out, stderr) => {
      if (err) reject(new Error(String(stderr || err.message).slice(0, 400)));
      else resolve();
    });
  });
}

export async function POST(request: NextRequest) {
  const limited = checkIpLimit(request, 'reel-mp4');
  if (limited) return limited;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ success: false, error: 'לא מחוברת' }, 401);
  const guard = await requireActiveTenant(supabase);
  if (!guard.ok) return guard.response;
  const { data: tid } = await supabase.rpc('get_user_tenant_id');
  const tenantId = typeof tid === 'string' ? tid : null;
  if (!tenantId) return json({ success: false, error: 'לא זוהה עסק' }, 400);
  const tenantLimited = checkTenantLimit(tenantId, 'reel-mp4');
  if (tenantLimited) return tenantLimited;

  const body = (await request.json().catch(() => ({}))) as { path?: unknown };
  const src = typeof body.path === 'string' ? body.path : '';
  const dest = mp4PathFor(src, tenantId);
  if (!dest) return json({ success: false, error: 'קובץ לא תקין' }, 400);
  if (!ffmpegPath) return json({ success: false, error: FAILED_HE }, 500);

  const db = createAdminClient();
  const dir = await mkdtemp(path.join(tmpdir(), 'reel-'));
  try {
    const dl = await db.storage.from(PRIVATE_BUCKET).download(src);
    if (dl.error || !dl.data) return json({ success: false, error: 'הסרטון לא נמצא. נסי ליצור אותו שוב.' }, 404);
    if (dl.data.size > MP4_MAX_BYTES) return json({ success: false, error: 'הסרטון גדול מדי להמרה.' }, 413);
    const input = path.join(dir, 'in.webm');
    const output = path.join(dir, 'out.mp4');
    await writeFile(input, Buffer.from(await dl.data.arrayBuffer()));
    await run(ffmpegPath as unknown as string, ffmpegArgs(input, output));
    const mp4 = await readFile(output);
    const up = await db.storage.from(PRIVATE_BUCKET).upload(dest, mp4, { contentType: 'video/mp4', upsert: true });
    if (up.error) throw new Error(up.error.message);
    await db.storage.from(PRIVATE_BUCKET).remove([src]);
    const signed = await db.storage.from(PRIVATE_BUCKET).createSignedUrl(dest, 3600);
    if (signed.error || !signed.data?.signedUrl) throw new Error(signed.error?.message || 'no signed url');
    return json({ success: true, path: dest, url: signed.data.signedUrl });
  } catch (e) {
    console.error('[reels/mp4] failed:', (e as Error)?.message);
    return json({ success: false, error: FAILED_HE }, 500);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
