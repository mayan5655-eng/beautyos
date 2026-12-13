// Uploads the step videos (out/video/*.mp4) and their poster frames to Cloudflare R2.
// Usage: CF_ACCOUNT_ID=... node upload_videos.mjs [--force]
// The API token is never stored here: in the cloud session the network proxy injects it for
// api.cloudflare.com; elsewhere pass it as CF_API_TOKEN.
// Object keys sit under a random folder name (video-key.txt), so a video address cannot be
// guessed without the link from inside the book.
import { existsSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { execFile, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const DIR = path.dirname(new URL(import.meta.url).pathname);
const VID = path.join(DIR, 'out', 'video');
const ACCOUNT = (process.env.CF_ACCOUNT_ID || '').trim();
const BUCKET = (process.env.R2_BUCKET || 'kalmea-book-videos').trim();
const TOKEN = process.env.CF_API_TOKEN || 'proxy-injected';
const FORCE = process.argv.includes('--force');
if (!/^[0-9a-f]{32}$/.test(ACCOUNT)) { console.error('CF_ACCOUNT_ID missing or malformed (32 hex chars)'); process.exit(1); }

const KEYF = path.join(DIR, 'video-key.txt');
if (!existsSync(KEYF)) writeFileSync(KEYF, randomBytes(9).toString('base64url') + '\n');
const PREFIX = readFileSync(KEYF, 'utf8').trim();

// Record of what was uploaded (name -> size), so a rerun only sends new or changed files.
const DONEF = path.join(VID, 'uploaded.json');
const done = existsSync(DONEF) ? JSON.parse(readFileSync(DONEF, 'utf8')) : {};
const save = () => writeFileSync(DONEF, JSON.stringify(done, null, 1));

const files = [];
for (const f of readdirSync(VID).filter((x) => /^[\w-]+\.mp4$/.test(x)).sort()) {
  const jpg = f.replace(/\.mp4$/, '.jpg');
  if (!existsSync(path.join(VID, jpg))) execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '1.5', '-i', path.join(VID, f), '-frames:v', '1', '-vf', 'scale=480:-2', '-q:v', '4', path.join(VID, jpg)]);
  files.push(f, jpg);
}
const todo = files.filter((f) => FORCE || done[f] !== statSync(path.join(VID, f)).size);
console.log(`${files.length} files, ${todo.length} to upload, prefix ${PREFIX}`);

async function put(f) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/r2/buckets/${BUCKET}/objects/${PREFIX}/${f}`;
  const type = f.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg';
  for (let a = 1; a <= 4; a++) {
    try {
      const { stdout } = await run('curl', ['-sS', '--fail-with-body', '-X', 'PUT', url, '-H', `Authorization: Bearer ${TOKEN}`, '-H', `Content-Type: ${type}`,
        '-H', 'Cache-Control: public, max-age=31536000, immutable', '--data-binary', `@${path.join(VID, f)}`], { maxBuffer: 1 << 20 });
      if (!/"success"\s*:\s*true/.test(stdout)) throw new Error(stdout.slice(0, 300));
      done[f] = statSync(path.join(VID, f)).size;
      return;
    } catch (e) {
      if (a === 4) throw new Error(`${f}: ${(e.stdout || e.message || '').toString().slice(0, 300)}`);
      await new Promise((r) => setTimeout(r, 1000 * 2 ** a));
    }
  }
}

let n = 0, failed = 0;
const queue = [...todo];
await Promise.all(Array.from({ length: 6 }, async () => {
  while (queue.length) {
    const f = queue.shift();
    try { await put(f); } catch (e) { failed++; console.error(e.message); }
    if (++n % 50 === 0) { save(); console.log(`${n}/${todo.length}`); }
  }
}));
save();
console.log(`done: ${n - failed} uploaded, ${failed} failed. VIDEO_BASE=<public r2.dev url>/${PREFIX}/`);
process.exit(failed ? 1 : 0);
