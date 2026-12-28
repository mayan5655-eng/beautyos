// Stage 6 (2026-12-28): a reel the browser could only record as WebM becomes a real H.264 + AAC MP4 on the server.
// Runs the actual bundled ffmpeg on a generated VP9/Opus WebM - the conversion itself is checked, not only its arguments.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ffmpegArgs, mp4PathFor, tmpPathFor } from './lib/reelMp4.ts';

const require = createRequire(import.meta.url);
const ffmpeg: string = require('ffmpeg-static');
const raw = (p: string) => readFileSync(p, { encoding: 'utf8', raw: true } as never) as unknown as string;
let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };

const T = '11111111-2222-3333-4444-555555555555';
const OTHER = '99999999-2222-3333-4444-555555555555';
const ID = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';

ok('only her own conversion upload is converted, into her reels folder', () => {
  assert.equal(tmpPathFor(T, ID), `${T}/reels-tmp/${ID}.webm`);
  assert.equal(mp4PathFor(tmpPathFor(T, ID), T), `${T}/reels/${ID}.mp4`);
  assert.equal(mp4PathFor(tmpPathFor(OTHER, ID), T), null, 'another business\'s file');
  assert.equal(mp4PathFor(`${T}/clients/x/${ID}.webm`, T), null, 'not a conversion upload');
  assert.equal(mp4PathFor(`${T}/reels-tmp/../../x.webm`, T), null);
  assert.equal(mp4PathFor('', T), null);
});

ok('a VP9/Opus WebM becomes H.264 + AAC MP4 with faststart', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'reeltest-'));
  try {
    const webm = path.join(dir, 'in.webm'), mp4 = path.join(dir, 'out.mp4');
    execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=541x961:rate=25:duration=2',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:v', 'libvpx-vp9', '-b:v', '300k', '-c:a', 'libopus', webm]);
    execFileSync(ffmpeg, ffmpegArgs(webm, mp4));
    assert.ok(statSync(mp4).size > 1000);
    const info = spawnSync(ffmpeg, ['-hide_banner', '-i', mp4], { encoding: 'utf8' }).stderr;
    assert.match(info, /Video: h264 \(High\)[\s\S]*yuv420p[\s\S]*540x960[\s\S]*30 fps/, 'odd sizes are made even, 30 fps');
    assert.match(info, /Audio: aac.*48000 Hz, stereo/);
    const head = readFileSync(mp4).subarray(0, 4096).toString('latin1');
    assert.ok(head.indexOf('moov') !== -1 && head.indexOf('moov') < (head.indexOf('mdat') === -1 ? Infinity : head.indexOf('mdat')), 'index before the data (faststart)');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

ok('a take with no sound converts too', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'reeltest-'));
  try {
    const webm = path.join(dir, 'in.webm'), mp4 = path.join(dir, 'out.mp4');
    execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=540x960:rate=30:duration=1', '-c:v', 'libvpx', webm]);
    execFileSync(ffmpeg, ffmpegArgs(webm, mp4));
    assert.doesNotMatch(spawnSync(ffmpeg, ['-hide_banner', '-i', mp4], { encoding: 'utf8' }).stderr, /Audio:/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

ok('the route: signed in, plan gate, rate limit, her tenant from the session, service role only after the path check', () => {
  const src = raw('app/api/reels/mp4/route.ts');
  const order = ['checkIpLimit(request', "auth.getUser()", 'requireActiveTenant(supabase)', "rpc('get_user_tenant_id')", "checkTenantLimit(tenantId, 'reel-mp4')", 'mp4PathFor(src, tenantId)', 'createAdminClient()'];
  let at = -1;
  for (const k of order) { const i = src.indexOf(k); assert.ok(i > at, `${k} in order`); at = i; }
  assert.match(src, /remove\(\[src\]\)/, 'the WebM is removed');
  assert.match(raw('next.config.ts'), /'\/api\/reels\/mp4': \['\.\/node_modules\/ffmpeg-static\/ffmpeg'\]/);
});

ok('all three reel makers hand a WebM to the conversion; an MP4 passes through', () => {
  for (const f of ['app/design/ReelRender.jsx', 'app/design/ReelTemplates.jsx', 'app/design/OwnReel.jsx']) assert.match(raw(f), /ensureMp4\(/, f);
  assert.match(raw('app/design/reelToMp4.js'), /if \(ext === 'mp4' \|\| !blob\) return \{ blob, ext, converted: false \}/);
});

console.log(`\n${n} passed`);
