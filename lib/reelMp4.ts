// lib/reelMp4.ts
//
// Server-side WebM -> MP4 for reels (stage 6, 2026-12-28). PURE: the rules; app/api/reels/mp4 runs them.
//
// Most reels never need this: the studio encodes a real H.264 + AAC MP4 in the browser (app/design/reelEncoder.js, WebCodecs).
// A browser without WebCodecs falls back to MediaRecorder, which gives WebM (VP8/VP9 + Opus) - and Instagram and WhatsApp
// refuse or mangle it. Then the take goes to HER private folder, the server converts it to an Instagram-ready MP4 next to it,
// and the WebM is deleted. A Vercel request body caps at 4.5 MB and a 30-second reel is 20-45 MB, which is why the file
// travels through storage and only its path through the route.

export const MP4_MAX_BYTES = 120 * 1024 * 1024;
export const MP4_MAX_SECONDS = 90;

/** "<tenant>/reels-tmp/<uuid>.webm": the only path the route converts, and only inside her own folder. */
export const TMP_PATH = /^([0-9a-f-]{36})\/reels-tmp\/([0-9a-f-]{36})\.webm$/;

export function tmpPathFor(tenantId: string, id: string): string {
  return `${tenantId}/reels-tmp/${id}.webm`;
}

/** The converted file's path, beside her other reels, or null when `path` is not hers or not a conversion upload. */
export function mp4PathFor(path: string, tenantId: string): string | null {
  const m = TMP_PATH.exec(String(path || ''));
  if (!m || m[1] !== tenantId) return null;
  return `${tenantId}/reels/${m[2]}.mp4`;
}

/**
 * ffmpeg arguments: H.264 High 4.1, yuv420p, 30 fps constant, AAC 48 kHz stereo, faststart (the index first, so Instagram and
 * WhatsApp can start it before the whole file arrives). Even dimensions are forced (libx264 refuses odd ones). A take with no
 * audio track simply has none: `-map 0:a?` makes the audio optional.
 */
export function ffmpegArgs(input: string, output: string): string[] {
  return [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-i', input,
    '-t', String(MP4_MAX_SECONDS),
    '-map', '0:v:0', '-map', '0:a?',
    '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2,fps=30',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-profile:v', 'high', '-level', '4.1', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2',
    '-movflags', '+faststart',
    output,
  ];
}
