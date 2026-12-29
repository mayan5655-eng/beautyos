// Stage 2 (2026-12-28): double booking, the skin scanner's privacy, and messages that never reached the client.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { didNotReachClient, waStatusLabel } from './lib/waStatusLabel.js';

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };
const raw = (p: string) => readFileSync(p, { encoding: 'utf8', raw: true } as never) as unknown as string;

ok('a message that failed, or was sent and reported undelivered, did not reach her client', () => {
  assert.equal(didNotReachClient({ status: 'failed' }), true);
  assert.equal(didNotReachClient({ status: 'sent', delivery_status: 'undelivered' }), true);
  assert.equal(didNotReachClient({ status: 'sent', delivery_status: 'delivered' }), false);
  assert.equal(didNotReachClient({ status: 'sent', delivery_status: null }), false, 'no answer yet is not a failure');
  assert.equal(didNotReachClient({ status: 'pending_manual' }), false, 'waiting for her is not a failure');
  assert.equal(didNotReachClient({ status: 'dismissed' }), false);
  assert.equal(didNotReachClient(null), false);
  assert.equal(waStatusLabel({ status: 'sent', green_api_id: 'x', delivery_status: 'undelivered' }).text.includes('לא הגיעה'), true);
});

ok('the Today card lists both kinds, newest first', () => {
  const src = raw('app/beautyos.jsx');
  assert.match(src, /const failedAuto=\(waMessages\|\|\[\]\)\.filter\(m=>didNotReachClient\(m\)&&AUTO_TYPES\.has\(m\.message_type\)/);
  assert.match(src, /what:tr\("הודעות אוטומטיות שלא הגיעו ללקוחה"\)/);
});

ok('every appointment write maps the database overlap refusal (23P01) to "slot taken"', () => {
  for (const p of ['app/api/book-appointment/route.js', 'lib/booking.ts', 'app/api/confirm/reschedule/route.ts', 'lib/grow/cancelFees.ts']) {
    assert.match(raw(p), /23P01/, p);
  }
  const app = raw('app/beautyos.jsx');
  assert.match(app, /code === "23505" \|\| code === "23P01"/);
});

ok('the skin scanner never stores or logs the photo or the full report', () => {
  const src = raw('app/api/skin-scan/route.js');
  assert.doesNotMatch(src, /storage\.from\(/, 'no upload');
  assert.doesNotMatch(src, /RAW_FULL/, 'the full model output is not logged');
  assert.doesNotMatch(src, /console\.error\("Skin-scan error:", err\);/, 'not the whole error object');
  const scrub = raw('lib/sentryScrub.ts');
  assert.match(scrub, /delete event\.request\.data;/, 'Sentry drops request bodies (the photo travels in the body)');
});

console.log(`\n${n} passed`);

// Stage 3, the part main did not have (2026-12-29 merge): share and canonical links fall back to kalmea.app, never the
// *.vercel.app alias, and the WhatsApp routes use the one resolver instead of their own copy of the old literal.
{
  const raw = (p: string) => readFileSync(p, { encoding: 'utf8', raw: true } as never) as unknown as string;
  assert.match(raw('lib/appUrl.ts'), /const FALLBACK = 'https:\/\/kalmea\.app';/);
  for (const f of ['app/api/whatsapp-webhook/route.js', 'app/api/send-reminder-manual/route.js', 'app/api/skin-scan/link/route.js']) {
    assert.doesNotMatch(raw(f), /beautyos-theta\.vercel\.app/, f);
    assert.match(raw(f), /import \{ APP_URL \} from "[^"]*lib\/appUrl"/, f);
  }
  console.log('ok - links fall back to kalmea.app through lib/appUrl');
}
