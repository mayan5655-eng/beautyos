// lib/design/ffmpegRun.ts
//
// Running the ffmpeg-static binary from a Node route (server only). The binary is a static Linux x64 build (~80 MB) that
// ships inside the one function that uses it (next.config.ts: serverExternalPackages + outputFileTracingIncludes for
// /api/marketing/reel/convert), so no other route grows.

import { spawn } from 'node:child_process';
import { accessSync, constants, copyFileSync, chmodSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import ffmpegStatic from 'ffmpeg-static';

export type FfmpegResult = { code: number | null; stderr: string; timedOut: boolean };

/**
 * The binary's path, executable. A deployment can lose the execute bit on a traced file; then it is copied to /tmp
 * (the only writable place in a function) and made executable there, once per instance. null when there is none.
 */
export function ffmpegBinary(): string | null {
  const p: string | null = typeof ffmpegStatic === 'string' ? ffmpegStatic : null;
  if (!p || !existsSync(p)) return null;
  try { accessSync(p, constants.X_OK); return p; } catch { /* no execute bit: copy below */ }
  const copy = join(tmpdir(), 'kalmea-ffmpeg');
  try {
    if (!existsSync(copy)) { copyFileSync(p, copy); chmodSync(copy, 0o755); }
    accessSync(copy, constants.X_OK);
    return copy;
  } catch { return null; }
}

/** Runs ffmpeg with `args`; kills it after `timeoutMs`. stderr is kept (last 64 KB): ffmpeg reports everything there. */
export function runFfmpeg(bin: string, args: string[], timeoutMs: number): Promise<FfmpegResult> {
  return new Promise((resolve) => {
    let stderr = '';
    let timedOut = false;
    const child = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, timeoutMs);
    child.stderr.on('data', (d: Buffer) => { stderr = (stderr + d.toString('utf8')).slice(-65536); });
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: -1, stderr: stderr + String(e?.message || e), timedOut }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stderr, timedOut }); });
  });
}
