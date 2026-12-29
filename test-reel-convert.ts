// Reels the browser recorded as webm, converted to an Instagram mp4 on the server (POST /api/marketing/reel/convert).
//
// Four parts: the pure decisions (lib/design/reelConvert.js), the route's gate against fakes (auth, tenant folder,
// demo, plan, limits, container), the panel's choice (convert only a webm), and a REAL transcode with the ffmpeg-static
// binary the route ships with: a webm made by that same binary goes through the handler and the mp4 that comes out is
// read back and checked for H.264 High / yuv420p / AAC / 1080x1920 / moov before mdat. ffmpeg-static is a dependency,
// so a missing binary FAILS here rather than skipping.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  MAX_BYTES, MAX_SECONDS, parseSourcePath, sourcePathFor, outputPathFor, sniffContainer, buildFfmpegArgs, durationOk, sizeOk,
  parseProbe, lastEncodedSeconds, moovBeforeMdat, convertPlan, containerOfMime, probeArgs,
} from './lib/design/reelConvert.js';
import { handleReelConvert, type ConvertDeps, type ConvertStorage } from './lib/design/reelConvertServer.ts';
import { ffmpegBinary, runFfmpeg } from './lib/design/ffmpegRun.ts';

const T = '11111111-2222-4333-8444-555555555555';
const OTHER = '99999999-2222-4333-8444-555555555555';
const DEMO = '00000000-0000-0000-0000-000000000001';
const ID = 'abcdef01-2345-4678-89ab-cdef01234567';

// ── 1. pure ────────────────────────────────────────────────────────────────
assert.equal(sourcePathFor(T, ID, 'webm'), `${T}/reels-convert/${ID}-src.webm`);
assert.equal(sourcePathFor(T, ID, 'mp4'), `${T}/reels-convert/${ID}-src.mp4`);
assert.deepEqual(parseSourcePath(`${T}/reels-convert/${ID}-src.webm`, T), { ok: true, id: ID, container: 'webm', outPath: outputPathFor(T, ID) });
assert.equal(parseSourcePath(`${T}/reels-convert/${ID}-src.mp4`, T).ok, true);
for (const bad of [
  `${OTHER}/reels-convert/${ID}-src.webm`,           // another business's folder
  `${T}/designs/${ID}-src.webm`,                      // another folder of hers
  `${T}/reels-convert/../${OTHER}/x-src.webm`,         // traversal
  `${T}/reels-convert/${ID}.mp4`,                     // a result, not a source
  `${T}/reels-convert/${ID}-src.mov`,                 // not a container we take
  `${T}/reels-convert/${ID}-src.webm/x`,
  `/${T}/reels-convert/${ID}-src.webm`,
  `${T}/reels-convert/not-a-uuid-src.webm`,
  '', null, 42,
]) assert.deepEqual(parseSourcePath(bad, T), { ok: false, code: 'bad_path' }, `refused: ${String(bad)}`);
assert.equal(parseSourcePath(`${T}/reels-convert/${ID}-src.webm`, null).ok, false, 'no tenant: nothing is hers');
assert.equal(parseSourcePath(`${T}/reels-convert/${ID}-src.webm`, 'x').ok, false);

assert.equal(sniffContainer(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0])), 'webm');
assert.equal(sniffContainer(new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])), 'mp4');
assert.equal(sniffContainer(new TextEncoder().encode('<html><body>not a video</body></html>')), null);
assert.equal(sniffContainer(new Uint8Array([0x1a, 0x45])), null, 'too short to tell');

assert.equal(containerOfMime('video/webm;codecs=vp9,opus'), 'webm');
assert.equal(containerOfMime('video/mp4;codecs=vp9,opus'), 'mp4');
assert.equal(containerOfMime(''), 'webm');

// limits
assert.equal(MAX_SECONDS, 60);
assert.equal(MAX_BYTES, 100 * 1024 * 1024);
assert.equal(durationOk(null), true, 'unknown length: decided by the -t cap');
assert.equal(durationOk(30), true);
assert.equal(durationOk(60.4), true);
assert.equal(durationOk(61), false);
assert.equal(sizeOk(MAX_BYTES), true);
assert.equal(sizeOk(MAX_BYTES + 1), false);
assert.equal(sizeOk(0), false);

// the arguments
const exact = buildFfmpegArgs({ input: '/t/in.webm', output: '/t/out.mp4', width: 1080, height: 1920 });
const joined = exact.join(' ');
for (const want of ['-c:v libx264', '-preset veryfast', '-crf 23', '-pix_fmt yuv420p', '-c:a aac', '-b:a 128k', '-movflags +faststart', '-t 61.5', '-profile:v high', '-fps_mode cfr -r 30', '-map 0:a:0?'])
  assert.ok(joined.includes(want), `ffmpeg args carry ${want}`);
assert.ok(!exact.includes('-vf'), 'a 1080x1920 source is kept as it is');
assert.equal(exact[exact.length - 1], '/t/out.mp4');
assert.equal(exact[exact.indexOf('-i') + 1], '/t/in.webm');
const odd = buildFfmpegArgs({ input: 'a', output: 'b', width: 721, height: 1281 });
assert.ok(odd.includes('-vf') && /force_divisible_by=2/.test(odd[odd.indexOf('-vf') + 1]) && /min\(1080,iw\)/.test(odd[odd.indexOf('-vf') + 1]), 'other sizes: fitted, even, never upscaled');
assert.ok(buildFfmpegArgs({ input: 'a', output: 'b' }).includes('-vf'), 'unknown size: fitted');
assert.deepEqual(probeArgs('x'), ['-hide_banner', '-nostdin', '-i', 'x']);

const banner = `Input #0, matroska,webm, from 'in.webm':
  Duration: 00:00:14.53, start: 0.000000, bitrate: 2000 kb/s
  Stream #0:0(eng): Video: vp9 (Profile 0), yuv420p(tv, progressive), 1080x1920, SAR 1:1 DAR 9:16, 30 fps, 30 tbr, 1k tbn (default)
  Stream #0:1(eng): Audio: opus, 48000 Hz, stereo, fltp (default)`;
assert.deepEqual(parseProbe(banner), { durationSec: 14.53, hasVideo: true, hasAudio: true, videoCodec: 'vp9', width: 1080, height: 1920, pixFmt: 'yuv420p', audioCodec: 'opus' });
const noDur = parseProbe(`Input #0, matroska,webm, from 'x':\n  Duration: N/A, start: 0.000000, bitrate: N/A\n  Stream #0:0: Video: vp8, yuv420p(progressive), 1080x1920, SAR 1:1 DAR 9:16, 30 fps\n`);
assert.equal(noDur.durationSec, null, 'MediaRecorder webm: no duration in the header');
assert.equal(noDur.hasAudio, false);
assert.equal(parseProbe('garbage').hasVideo, false);
assert.equal(lastEncodedSeconds('frame=1 time=00:00:01.00 x\nframe=2 time=00:01:00.50 x'), 60.5);
assert.equal(lastEncodedSeconds('nothing'), null);

// ── 2. the panel converts only a webm ──────────────────────────────────────
assert.equal(convertPlan({ ext: 'mp4', tenantId: T, bytes: 10 }), 'none', 'an Instagram mp4 is left alone');
assert.equal(convertPlan({ ext: 'webm', tenantId: T, bytes: 10 }), 'convert');
assert.equal(convertPlan({ ext: 'webm', tenantId: DEMO, bytes: 10, demo: true }), 'demo', 'the demo never uploads');
assert.equal(convertPlan({ ext: 'mp4', tenantId: DEMO, demo: true }), 'none');
assert.equal(convertPlan({ ext: 'webm', tenantId: null, bytes: 10 }), 'unavailable');
assert.equal(convertPlan({ ext: 'webm', tenantId: T, bytes: 10, readOnly: true }), 'unavailable', 'plan on hold: nothing attempted');
assert.equal(convertPlan({ ext: 'webm', tenantId: T, bytes: MAX_BYTES + 1 }), 'too_big', 'refused before uploading');
{
  const src = readFileSync('app/design/ReelMp4Convert.jsx', 'utf8');
  assert.ok(/convertPlan\(/.test(src) && /plan !== 'convert'/.test(src), 'the panel converts only when convertPlan says so');
  for (const f of ['app/design/ReelRender.jsx', 'app/design/OwnReel.jsx', 'app/design/ReelTemplates.jsx']) {
    const s = readFileSync(f, 'utf8');
    assert.ok(/<ReelMp4Convert /.test(s), `${f} shows the conversion`);
    assert.ok(!/הדפדפן הזה שומר את הסרטון בפורמט שאינסטגרם לא מקבלת/.test(s), `${f}: the old dead-end note lives only in ReelMp4Convert now`);
  }
}

// ── 3. the route's gate, against fakes ─────────────────────────────────────
type Obj = { bytes: Uint8Array; type: string };
function memStorage(files: Record<string, Obj> = {}) {
  const calls: string[] = [];
  const store: ConvertStorage & { files: Record<string, Obj>; calls: string[] } = {
    files, calls,
    async download(p) { calls.push(`download ${p}`); const f = files[p]; return f ? { data: new Blob([f.bytes as BlobPart], { type: f.type }), error: null } : { data: null, error: { message: 'Object not found' } }; },
    async upload(p, body, o) { calls.push(`upload ${p}`); if (files[p] && !o.upsert) return { error: { message: 'exists' } }; files[p] = { bytes: body instanceof Blob ? new Uint8Array(await body.arrayBuffer()) : body, type: o.contentType }; return { error: null }; },
    async remove(ps) { for (const p of ps) { calls.push(`remove ${p}`); delete files[p]; } return { data: [], error: null }; },
    async createSignedUrl(p, s) { calls.push(`sign ${p} ${s}`); return files[p] ? { data: { signedUrl: `https://signed.example/${p}?t=${s}` }, error: null } : { data: null, error: { message: 'nf' } }; },
  };
  return store;
}
let ipN = 0;
const req = (body: unknown, ip = `10.0.0.${++ipN % 250}`) => new Request('https://x/api/marketing/reel/convert', { method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': ip }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const noFfmpeg = { ffmpegBin: () => '/nonexistent', runFfmpeg: async () => { throw new Error('ffmpeg must not run'); } };
const deps = (over: Partial<ConvertDeps> & { tenantId?: string | null; userId?: string | null; storage?: ConvertStorage | null; blocked?: Response | null }): ConvertDeps => ({
  session: async () => ({ userId: over.userId === undefined ? 'u1' : over.userId, tenantId: over.tenantId === undefined ? T : over.tenantId, storage: over.storage === undefined ? memStorage() : over.storage, active: async () => over.blocked ?? null }),
  ...noFfmpeg,
  ...over,
});
const codeOf = async (r: Response) => ({ status: r.status, code: (await r.json()).code });
const srcPath = `${T}/reels-convert/${ID}-src.webm`;

{
  assert.deepEqual(await codeOf(await handleReelConvert(req({ path: srcPath }), deps({ userId: null }))), { status: 401, code: 'auth' }, 'signed out: 401');
  assert.deepEqual(await codeOf(await handleReelConvert(req({ path: srcPath }), deps({ tenantId: null }))), { status: 400, code: 'no_tenant' });
  assert.deepEqual(await codeOf(await handleReelConvert(req({ path: `${DEMO}/reels-convert/${ID}-src.webm` }), deps({ tenantId: DEMO }))), { status: 403, code: 'demo' }, 'the demo converts nothing');
  const held = await handleReelConvert(req({ path: srcPath }), deps({ blocked: Response.json({ success: false }, { status: 402 }) }));
  assert.equal(held.status, 402, 'a plan on hold is refused before any work');

  // her session, another business's path: refused without touching storage
  const st = memStorage({ [`${OTHER}/reels-convert/${ID}-src.webm`]: { bytes: new Uint8Array(16), type: 'video/webm' } });
  assert.deepEqual(await codeOf(await handleReelConvert(req({ path: `${OTHER}/reels-convert/${ID}-src.webm` }), deps({ storage: st }))), { status: 400, code: 'bad_path' });
  assert.deepEqual(st.calls, [], 'another tenant\'s file is never read, signed or removed');
  assert.deepEqual(await codeOf(await handleReelConvert(req('not json'), deps({}))), { status: 400, code: 'bad_request' });

  // declared too long: refused and the source removed
  const st2 = memStorage({ [srcPath]: { bytes: new Uint8Array(16), type: 'video/webm' } });
  assert.deepEqual(await codeOf(await handleReelConvert(req({ path: srcPath, seconds: 75 }), deps({ storage: st2 }))), { status: 413, code: 'too_long' });
  assert.ok(!st2.files[srcPath], 'source removed after a refusal');

  // too big: refused from the stored size, source removed
  const big: ConvertStorage = { ...memStorage(), download: async () => ({ data: { size: MAX_BYTES + 1, arrayBuffer: async () => { throw new Error('must not read'); } } as unknown as Blob, error: null }) };
  let removed: string[] = [];
  big.remove = async (ps: string[]) => { removed = ps; return {}; };
  assert.deepEqual(await codeOf(await handleReelConvert(req({ path: srcPath }), deps({ storage: big }))), { status: 413, code: 'too_big' });
  assert.deepEqual(removed, [srcPath]);

  // not a video container: refused, source removed
  const st3 = memStorage({ [srcPath]: { bytes: new TextEncoder().encode('<html>this is not a webm at all</html>'), type: 'video/webm' } });
  assert.deepEqual(await codeOf(await handleReelConvert(req({ path: srcPath }), deps({ storage: st3 }))), { status: 415, code: 'bad_container' });
  assert.ok(!st3.files[srcPath]);

  // missing source
  assert.deepEqual(await codeOf(await handleReelConvert(req({ path: srcPath }), deps({}))), { status: 404, code: 'not_found' });

  // no binary on this deployment: an honest 503
  const st4 = memStorage({ [srcPath]: { bytes: new Uint8Array(16), type: 'video/webm' } });
  assert.deepEqual(await codeOf(await handleReelConvert(req({ path: srcPath }), deps({ storage: st4, ffmpegBin: () => null }))), { status: 503, code: 'unavailable' });
  assert.ok(!st4.files[srcPath]);

  // rate limit: the 11th call from one address in ten minutes is refused before the session is read
  let sessions = 0;
  const counting: ConvertDeps = { ...deps({ userId: null }), session: async () => { sessions++; return { userId: null, tenantId: null, storage: null }; } };
  for (let i = 0; i < 10; i++) assert.equal((await handleReelConvert(req({ path: srcPath }, '203.0.113.9'), counting)).status, 401);
  assert.equal((await handleReelConvert(req({ path: srcPath }, '203.0.113.9'), counting)).status, 429, 'per-address cap');
  assert.equal(sessions, 10);
}

// ── 4. a real transcode with the shipped binary ────────────────────────────
const bin = ffmpegBinary();
assert.ok(bin, 'ffmpeg-static binary present (it is a dependency; npm install fetches it)');
const work = mkdtempSync(join(tmpdir(), 'reel-convert-test-'));
const ff = (args: string[]) => { const r = spawnSync(bin!, args, { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr.slice(-800)); return r.stderr; };
const reelTmpDirs = () => readdirSync(tmpdir()).filter((d) => d.startsWith('reel-') && !d.startsWith('reel-convert-test-'));
try {
  // what a Chromium/Firefox MediaRecorder writes: VP9 + Opus in WebM, 1080x1920
  const webm = join(work, 'in.webm');
  ff(['-hide_banner', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1080x1920:rate=30', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000',
    '-t', '1.5', '-c:v', 'libvpx-vp9', '-b:v', '1M', '-deadline', 'realtime', '-cpu-used', '8', '-c:a', 'libopus', webm]);
  const st = memStorage({ [srcPath]: { bytes: new Uint8Array(readFileSync(webm)), type: 'video/webm' } });
  const before = new Set(reelTmpDirs());
  const res = await handleReelConvert(req({ path: srcPath, seconds: 1.5 }), deps({ storage: st, ffmpegBin: ffmpegBinary, runFfmpeg }));
  const body = await res.json();
  assert.equal(res.status, 200, JSON.stringify(body));
  assert.equal(body.success, true);
  assert.equal(body.path, outputPathFor(T, ID));
  assert.ok(body.url.startsWith('https://signed.example/') && body.url.endsWith('?t=600'), 'a short-lived signed URL');
  assert.ok(!st.files[srcPath], 'the source webm is removed');
  assert.deepEqual(reelTmpDirs().filter((d) => !before.has(d)), [], 'the temp folder is removed');
  const out = st.files[body.path];
  assert.equal(out.type, 'video/mp4');
  const mp4 = join(work, 'out.mp4');
  writeFileSync(mp4, out.bytes);
  const info = parseProbe(spawnSync(bin!, probeArgs(mp4), { encoding: 'utf8' }).stderr);
  assert.equal(info.videoCodec, 'h264');
  assert.equal(info.pixFmt, 'yuv420p');
  assert.equal(info.audioCodec, 'aac');
  assert.equal(info.width, 1080); assert.equal(info.height, 1920);
  assert.ok(Math.abs((info.durationSec ?? 0) - 1.5) < 0.2, `duration kept: ${info.durationSec}`);
  assert.ok(/Video: h264 \(High\)/.test(spawnSync(bin!, probeArgs(mp4), { encoding: 'utf8' }).stderr), 'H.264 High profile');
  assert.ok(moovBeforeMdat(out.bytes), 'faststart: moov before mdat');

  // a webm whose header has NO duration (a live WebM with no Cues and no Duration, as MediaRecorder writes it) and that runs past a minute:
  // only the encode can measure it, and it is refused rather than handed back cut off. Small frame to keep the suite fast.
  const longWebm = join(work, 'long.webm');
  const piped = spawnSync(bin!, ['-hide_banner', '-f', 'lavfi', '-i', 'testsrc2=size=108x192:rate=10', '-t', '62', '-c:v', 'libvpx', '-b:v', '100k', '-deadline', 'realtime', '-cpu-used', '8', '-f', 'webm', '-live', '1', 'pipe:1'], { maxBuffer: 64 * 1024 * 1024 });
  assert.equal(piped.status, 0);
  writeFileSync(longWebm, piped.stdout);
  assert.equal(parseProbe(spawnSync(bin!, probeArgs(longWebm), { encoding: 'utf8' }).stderr).durationSec, null, 'header without a duration, like MediaRecorder');
  const st5 = memStorage({ [srcPath]: { bytes: new Uint8Array(piped.stdout), type: 'video/webm' } });
  assert.deepEqual(await codeOf(await handleReelConvert(req({ path: srcPath }), deps({ storage: st5, ffmpegBin: ffmpegBinary, runFfmpeg }))), { status: 413, code: 'too_long' });
  assert.deepEqual(Object.keys(st5.files), [], 'nothing left in storage');

  // a non-9:16 odd-sized MP4 box around VP9 (the Chromium "video/mp4" case): converted, even sides, not upscaled
  const vp9mp4 = join(work, 'vp9.mp4');
  ff(['-hide_banner', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=361x641:rate=30', '-t', '1', '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', vp9mp4]);
  const mp4Src = `${T}/reels-convert/${ID}-src.mp4`;
  const st6 = memStorage({ [mp4Src]: { bytes: new Uint8Array(readFileSync(vp9mp4)), type: 'video/mp4' } });
  const r6 = await handleReelConvert(req({ path: mp4Src }), deps({ storage: st6, ffmpegBin: ffmpegBinary, runFfmpeg }));
  assert.equal(r6.status, 200);
  const o6 = join(work, 'o6.mp4');
  writeFileSync(o6, st6.files[outputPathFor(T, ID)].bytes);
  const i6 = parseProbe(spawnSync(bin!, probeArgs(o6), { encoding: 'utf8' }).stderr);
  assert.equal(i6.videoCodec, 'h264');
  assert.ok(i6.width! % 2 === 0 && i6.height! % 2 === 0 && i6.width! <= 361 && i6.height! <= 641, `even, not upscaled: ${i6.width}x${i6.height}`);
  assert.equal(i6.hasAudio, false, 'no audio in, no audio out (the optional map)');
} finally {
  rmSync(work, { recursive: true, force: true });
}

console.log('reel convert: all assertions passed');
