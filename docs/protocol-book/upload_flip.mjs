// Uploads the flipbook page pictures (out/flip/p-NNNN.webp from render_flip.sh) to Cloudflare R2, next to the videos.
// Usage: CF_ACCOUNT_ID=... node upload_flip.mjs   (token injected by the proxy in the cloud session, else CF_API_TOKEN)
// Each book build gets its own folder (hash of book.pdf), so readers never see a mix of old and new pages.
// Writes flip-base.txt with the public address; gen_web.mjs shows the reader only when that file exists.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const DIR = path.dirname(new URL(import.meta.url).pathname);
const SRC = path.join(DIR, 'out', 'flip');
const ACCOUNT = (process.env.CF_ACCOUNT_ID || '').trim();
const BUCKET = (process.env.R2_BUCKET || 'kalmea-book-videos').trim();
const TOKEN = process.env.CF_API_TOKEN || 'proxy-injected';
if (!/^[0-9a-f]{32}$/.test(ACCOUNT)) { console.error('CF_ACCOUNT_ID missing or malformed'); process.exit(1); }
const PREFIX = readFileSync(path.join(DIR, 'video-key.txt'), 'utf8').trim();
const PUB = readFileSync(path.join(DIR, 'video-base.txt'), 'utf8').trim().replace(/[^/]+\/$/, ''); // r2.dev root
const VER = createHash('sha1').update(readFileSync(path.join(DIR, 'out', 'book.pdf'))).digest('hex').slice(0, 10);
const FOLDER = `${PREFIX}/flip-${VER}`;
const files = readdirSync(SRC).filter(f => /^p-\d{4}\.webp$/.test(f)).sort();
const DONEF = path.join(SRC, `uploaded-${VER}.json`);
const done = existsSync(DONEF) ? JSON.parse(readFileSync(DONEF, 'utf8')) : {};
const todo = files.filter(f => !done[f]);
console.log(`${files.length} pages, ${todo.length} to upload -> ${FOLDER}/`);

async function put(f) {
  const url = `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/r2/buckets/${BUCKET}/objects/${FOLDER}/${f}`;
  for (let a = 1; a <= 4; a++) {
    try {
      const { stdout } = await run('curl', ['-sS', '--fail-with-body', '-X', 'PUT', url, '-H', `Authorization: Bearer ${TOKEN}`, '-H', 'Content-Type: image/webp',
        '-H', 'Cache-Control: public, max-age=31536000, immutable', '--data-binary', `@${path.join(SRC, f)}`], { maxBuffer: 1 << 20 });
      if (!/"success"\s*:\s*true/.test(stdout)) throw new Error(stdout.slice(0, 300));
      done[f] = 1; return;
    } catch (e) {
      if (a === 4) throw new Error(`${f}: ${(e.stdout || e.message || '').toString().slice(0, 300)}`);
      await new Promise(r => setTimeout(r, 1000 * 2 ** a));
    }
  }
}
let n = 0, failed = 0; const queue = [...todo];
const save = () => writeFileSync(DONEF, JSON.stringify(done));
await Promise.all(Array.from({ length: 8 }, async () => {
  while (queue.length) { const f = queue.shift(); try { await put(f); } catch (e) { failed++; console.error(e.message); } if (++n % 200 === 0) { save(); console.log(`${n}/${todo.length}`); } }
}));
save();
if (failed) { console.log(`${failed} failed, flip-base.txt not written`); process.exit(1); }
writeFileSync(path.join(DIR, 'flip-base.txt'), `${PUB}${FOLDER}/\n`);
console.log(`done: ${files.length} pages at ${PUB}${FOLDER}/ (flip-base.txt)`);
