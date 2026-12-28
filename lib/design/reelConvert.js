// lib/design/reelConvert.js
//
// Turning a reel the browser recorded as .webm into an .mp4 Instagram takes (H.264 + AAC, yuv420p, index at the front).
// Pure, so the suite pins every decision; the browser half is app/design/reelConvertClient.js, the server half is
// lib/design/reelConvertServer.ts behind POST /api/marketing/reel/convert, which runs the ffmpeg-static binary.
//
// When a reel comes out as webm at all (2026-12-28): the frame-exact WebCodecs path (app/design/reelEncoder.js) already
// writes a real MP4 in Chrome/Edge 94+, Safari 26+ (with music: needs AudioEncoder) and Firefox 130+. Only when it is
// missing or every preset fails does the MediaRecorder take run, and there Safari and recent Chrome record H.264 MP4
// themselves; Firefox, older Chromium and Chromium builds without an H.264 encoder record webm (VP8/VP9 + Opus), and a
// Chromium build may put VP9/Opus inside an MP4 box (lib/design/recorderMime.js). Those two cases come here.
//
// Why the browser uploads first: a Vercel function takes at most 4.5 MB in a request body, and a reel is 5-40 MB. So the
// browser puts the source in her own private folder (client-images, tenant-folder policies from
// supabase/migrations/client_images_tenant_folder_2026-12-27.sql, which already allow video/webm and video/mp4), and the
// route is handed only the path. The route reads, converts, stores the mp4 next to it, removes the source and answers with a
// short-lived signed URL; the browser fetches the mp4 and removes it from storage, so nothing piles up.

/** The source can be at most this big (Instagram's own reel limit is far above; a 60 s reel from the recorder is ~45 MB). */
export const MAX_BYTES = 100 * 1024 * 1024;
/** At most this long. Every reel Kalmea makes is under 60 s (templates ~15-30 s, own reel ~30 s). */
export const MAX_SECONDS = 60;
/** A file may run this much past MAX_SECONDS (a recorder's rounding) and still be taken. */
export const DURATION_SLACK = 0.5;
/**
 * The hard -t cap: one second past what is allowed, so a file with no duration in its header that is longer than the
 * limit shows up as encoded past it (ffmpeg's last time= is the last frame's start, a frame short of the end) and is
 * refused, while one inside the limit is never cut. At most one extra second of encoding is spent finding out.
 */
export const CAP_SECONDS = MAX_SECONDS + DURATION_SLACK + 1;
/** The folder under her tenant folder that holds sources and results while a conversion runs. */
export const CONVERT_DIR = 'reels-convert';
/** How long the link to the converted file works. The browser fetches it straight away. */
export const SIGNED_URL_SECONDS = 600;
/** The reel canvas: 9:16 at 1080 x 1920 (lib/design/contract.ts CANVAS.story). */
export const TARGET = { w: 1080, h: 1920, fps: 30 };

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const UUID_RE = new RegExp(`^${UUID}$`, 'i');

/** 'webm' or 'mp4': the CONTAINER a recorder's mime type says it wrote (not whether Instagram takes it). */
export function containerOfMime(mime) {
  return String(mime || '').toLowerCase().startsWith('video/mp4') ? 'mp4' : 'webm';
}

/** Where the browser puts the source: `<tenant>/reels-convert/<id>-src.<webm|mp4>`. */
export function sourcePathFor(tenantId, id, container) {
  return `${tenantId}/${CONVERT_DIR}/${id}-src.${container === 'mp4' ? 'mp4' : 'webm'}`;
}

/** Where the route puts the result, from a source path parseSourcePath accepted. */
export function outputPathFor(tenantId, id) {
  return `${tenantId}/${CONVERT_DIR}/${id}.mp4`;
}

/**
 * The path the browser hands the route, checked against HER tenant (from her session, never from the body). Anything
 * else - another tenant's folder, a different folder, `..`, a missing or odd extension - is refused before storage is
 * touched. Storage's own policies would refuse another tenant's file too; this keeps the route from even asking.
 * @returns {{ ok: true, id: string, container: 'webm' | 'mp4', outPath: string } | { ok: false, code: 'bad_path' }}
 */
export function parseSourcePath(path, tenantId) {
  if (typeof path !== 'string' || typeof tenantId !== 'string' || !UUID_RE.test(tenantId)) return { ok: false, code: 'bad_path' };
  const m = new RegExp(`^(${UUID})/${CONVERT_DIR}/(${UUID})-src\\.(webm|mp4)$`).exec(path);
  if (!m || m[1] !== tenantId) return { ok: false, code: 'bad_path' };
  return { ok: true, id: m[2].toLowerCase(), container: /** @type {'webm'|'mp4'} */ (m[3]), outPath: outputPathFor(tenantId, m[2].toLowerCase()) };
}

/**
 * What the first bytes say the file is: 'webm' (EBML header, Matroska/WebM), 'mp4' (an ISO-BMFF `ftyp` box) or null.
 * The extension and content type are the browser's word; these bytes are the file's.
 * @param {Uint8Array} b
 */
export function sniffContainer(b) {
  if (!b || b.length < 12) return null;
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'webm';
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return 'mp4'; // ....ftyp
  return null;
}

/** True when a length (seconds; null = unknown) is within the limit. Unknown passes here; the -t cap measures it. */
export function durationOk(seconds) {
  return seconds == null || !(Number(seconds) > MAX_SECONDS + DURATION_SLACK);
}

/** True when a size in bytes is within the limit. */
export const sizeOk = (bytes) => Number(bytes) > 0 && Number(bytes) <= MAX_BYTES;

/**
 * The ffmpeg arguments. Instagram's reel spec: H.264 (High), yuv420p, constant frame rate, AAC, moov at the front.
 * A 1080x1920 source is kept as it is; anything else is fitted inside 1080x1920 with even sides (yuv420p needs them),
 * never upscaled, never cropped. `-t` is a hard cap: a webm from MediaRecorder often has no duration in its header, so
 * the length is only known by decoding - the cap keeps an over-long file from costing more than the limit.
 * @param {{ input: string, output: string, width?: number | null, height?: number | null, capSeconds?: number }} o
 * @returns {string[]}
 */
export function buildFfmpegArgs({ input, output, width = null, height = null, capSeconds = CAP_SECONDS }) {
  const exact = Number(width) === TARGET.w && Number(height) === TARGET.h;
  const vf = exact ? [] : ['-vf', `scale=w='min(${TARGET.w},iw)':h='min(${TARGET.h},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`];
  return [
    '-hide_banner', '-nostdin', '-y',
    '-i', input,
    '-map', '0:v:0', '-map', '0:a:0?',
    '-t', String(capSeconds),
    ...vf,
    '-fps_mode', 'cfr', '-r', String(TARGET.fps),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-profile:v', 'high', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-ar', '48000',
    '-movflags', '+faststart',
    output,
  ];
}

/** Arguments that only read a file's header (`ffmpeg -i file` prints it and exits 1 for want of an output). */
export const probeArgs = (input) => ['-hide_banner', '-nostdin', '-i', input];

/**
 * What ffmpeg's banner says about a file: its duration (null when the header has none, as MediaRecorder webm often
 * does), the first video stream's codec and size, and whether it has audio.
 * @param {string} stderr
 */
export function parseProbe(stderr) {
  const s = String(stderr || '');
  const d = /Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(s);
  const durationSec = d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : null;
  const v = /Stream #\d+:\d+[^:]*: Video: (\w+)[^\n]*?,\s*(\d{2,5})x(\d{2,5})/.exec(s);
  return {
    durationSec,
    hasVideo: /Stream #\d+:\d+[^:]*: Video:/.test(s),
    hasAudio: /Stream #\d+:\d+[^:]*: Audio:/.test(s),
    videoCodec: v ? v[1] : null,
    width: v ? Number(v[2]) : null,
    height: v ? Number(v[3]) : null,
    pixFmt: (/Video: [^\n]*?\b(yuv\w+|nv12|rgba?|bgra)\b/.exec(s) || [])[1] || null,
    audioCodec: (/Audio: (\w+)/.exec(s) || [])[1] || null,
  };
}

/** The last `time=HH:MM:SS.xx` ffmpeg printed while encoding: how long the written file is. null if none. */
export function lastEncodedSeconds(stderr) {
  const all = [...String(stderr || '').matchAll(/time=(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/g)];
  if (!all.length) return null;
  const m = all[all.length - 1];
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

/** True when an MP4's `moov` box comes before its `mdat` box (what +faststart does; the Instagram API asks for it). */
export function moovBeforeMdat(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let off = 0, moov = -1, mdat = -1;
  while (off + 8 <= b.length) {
    const size = ((b[off] << 24) >>> 0) + (b[off + 1] << 16) + (b[off + 2] << 8) + b[off + 3];
    const type = String.fromCharCode(b[off + 4], b[off + 5], b[off + 6], b[off + 7]);
    if (type === 'moov' && moov < 0) moov = off;
    if (type === 'mdat' && mdat < 0) mdat = off;
    if (size < 8) break; // 0 (to end of file) or 1 (64-bit size): the top-level walk stops here
    off += size;
  }
  return moov >= 0 && mdat >= 0 && moov < mdat;
}

/**
 * What the reel panel does with a finished recording:
 *   'none'        it is already an MP4 Instagram takes
 *   'demo'        the demo tenant: no upload, no server work, a short note instead
 *   'unavailable' no tenant / read-only (plan on hold): the old honest note, nothing is attempted
 *   'too_big'     over MAX_BYTES: refused before uploading anything
 *   'convert'     upload and convert
 * @param {{ ext: string, bytes?: number, tenantId?: string | null, demo?: boolean, readOnly?: boolean }} o
 */
export function convertPlan({ ext, bytes = 0, tenantId = null, demo = false, readOnly = false }) {
  if (ext === 'mp4') return 'none';
  if (demo) return 'demo';
  if (!tenantId || readOnly) return 'unavailable';
  if (Number(bytes) > MAX_BYTES) return 'too_big';
  return 'convert';
}
