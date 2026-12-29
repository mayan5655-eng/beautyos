// lib/design/reelConvertServer.ts
//
// POST /api/marketing/reel/convert, with everything it touches handed in (session, storage, ffmpeg), so the suite runs
// the real decision path against fakes and against the real binary (test-reel-convert.ts). The route file only wires the
// real ones. The why and the flow: lib/design/reelConvert.js.
//
// Every refusal answers { success: false, code } and the browser words it (app/design/ReelMp4Convert.jsx, through tr()),
// so this file holds no copy of its own.

import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { checkIpLimit, checkTenantLimit } from '../rateLimit.ts';
import { isDemoTenantId } from '../demoTenants.ts';
import {
  SIGNED_URL_SECONDS, parseSourcePath, sniffContainer, sizeOk, durationOk,
  buildFfmpegArgs, probeArgs, parseProbe, lastEncodedSeconds,
} from './reelConvert.js';
import type { FfmpegResult } from './ffmpegRun.ts';

/** The private bucket, through HER session (so storage's tenant-folder policies apply on top of the path check). */
export type ConvertStorage = {
  download(path: string): Promise<{ data: Blob | null; error: { message: string } | null }>;
  upload(path: string, body: Blob | Uint8Array, opts: { contentType: string; upsert?: boolean }): Promise<{ error: { message: string } | null }>;
  remove(paths: string[]): Promise<unknown>;
  createSignedUrl(path: string, expiresIn: number): Promise<{ data: { signedUrl: string } | null; error: { message: string } | null }>;
};

export type ConvertDeps = {
  /** Her user and tenant from her session cookie; null user = not signed in. */
  session(): Promise<{ userId: string | null; tenantId: string | null; storage: ConvertStorage | null; active?: () => Promise<Response | null> }>;
  ffmpegBin(): string | null;
  runFfmpeg(bin: string, args: string[], timeoutMs: number): Promise<FfmpegResult>;
  /** Kill ffmpeg after this long; set below the route's maxDuration so she gets an answer, not a platform timeout. */
  transcodeTimeoutMs?: number;
};

export type ConvertCode =
  | 'auth' | 'no_tenant' | 'demo' | 'bad_request' | 'bad_path' | 'not_found' | 'too_big' | 'too_long'
  | 'bad_container' | 'no_video' | 'unavailable' | 'transcode_failed' | 'timeout' | 'store_failed';

const fail = (code: ConvertCode, status: number) => Response.json({ success: false, code }, { status });

export async function handleReelConvert(request: Request, deps: ConvertDeps): Promise<Response> {
  const ipLimited = checkIpLimit(request, 'reel-convert');
  if (ipLimited) return ipLimited;

  const { userId, tenantId, storage, active } = await deps.session();
  if (!userId) return fail('auth', 401);
  if (!tenantId || !storage) return fail('no_tenant', 400);
  // The demo never uploads (the panel skips it); a demo session that calls anyway costs nothing.
  if (isDemoTenantId(tenantId)) return fail('demo', 403);
  if (active) { const blocked = await active(); if (blocked) return blocked; }
  const tenantLimited = checkTenantLimit(tenantId, 'reel-convert');
  if (tenantLimited) return tenantLimited;

  let body: { path?: unknown; seconds?: unknown };
  try { body = await request.json(); } catch { return fail('bad_request', 400); }
  const src = parseSourcePath(body?.path, tenantId);
  if (!src.ok) return fail('bad_path', 400);
  const path = body.path as string;

  // From here on the source is hers and in her folder: it is removed whatever happens next.
  const removeSource = () => storage.remove([path]).catch(() => undefined);
  const declared = Number(body?.seconds);
  if (Number.isFinite(declared) && !durationOk(declared)) { await removeSource(); return fail('too_long', 413); }

  const bin = deps.ffmpegBin();
  if (!bin) { await removeSource(); return fail('unavailable', 503); }

  let dir: string | null = null;
  try {
    const got = await storage.download(path);
    if (got.error || !got.data) return fail('not_found', 404);
    if (!sizeOk(got.data.size)) return fail('too_big', 413);
    const bytes = new Uint8Array(await got.data.arrayBuffer());
    if (!sizeOk(bytes.length)) return fail('too_big', 413);
    const container = sniffContainer(bytes);
    if (!container) return fail('bad_container', 415);

    dir = await mkdtemp(join(tmpdir(), 'reel-'));
    const input = join(dir, `in.${container}`);
    const output = join(dir, 'out.mp4');
    await writeFile(input, bytes);

    const probe = parseProbe((await deps.runFfmpeg(bin, probeArgs(input), 20_000)).stderr);
    if (!probe.hasVideo) return fail('no_video', 415);
    if (!durationOk(probe.durationSec)) return fail('too_long', 413);

    const run = await deps.runFfmpeg(bin, buildFfmpegArgs({ input, output, width: probe.width, height: probe.height }), deps.transcodeTimeoutMs ?? 240_000);
    if (run.timedOut) return fail('timeout', 504);
    if (run.code !== 0) {
      console.error('[reel-convert] ffmpeg failed:', run.code, run.stderr.slice(-600));
      return fail('transcode_failed', 500);
    }
    // A header without a duration (MediaRecorder webm) is only measured here: a file that ran into the -t cap was longer
    // than the limit (the cap is a second past it), so it is refused rather than handed back cut off mid-scene.
    const encoded = lastEncodedSeconds(run.stderr);
    if (probe.durationSec == null && encoded != null && !durationOk(encoded)) return fail('too_long', 413);

    const mp4 = await readFile(output);
    const stored = await storage.upload(src.outPath, new Blob([new Uint8Array(mp4)], { type: 'video/mp4' }), { contentType: 'video/mp4', upsert: false });
    if (stored.error) { console.error('[reel-convert] store failed:', stored.error.message); return fail('store_failed', 500); }
    const signed = await storage.createSignedUrl(src.outPath, SIGNED_URL_SECONDS);
    if (signed.error || !signed.data?.signedUrl) {
      await storage.remove([src.outPath]).catch(() => undefined);
      return fail('store_failed', 500);
    }
    return Response.json({ success: true, path: src.outPath, url: signed.data.signedUrl, bytes: mp4.length, seconds: probe.durationSec ?? encoded });
  } finally {
    await removeSource();
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}
