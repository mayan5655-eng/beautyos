// The demo help chat: a fixed answer and the matching tutorial videos, never an AI call (owner decision 2026-12-28).
import assert from 'node:assert/strict';
import { demoHelpVideos, demoHelpAnswer } from './lib/ai/demoHelp.ts';
import { handleHelpChat } from './lib/ai/helpChat.ts';
import { TUTORIAL_TITLES } from './lib/helpSections.ts';

let failed = 0;
const ok = async (name: string, fn: () => unknown) => { try { await fn(); console.log('ok  ', name); } catch (e) { failed++; console.error('FAIL', name, e); } };
const ALL = Object.keys(TUTORIAL_TITLES);

await ok('keywords map to the right videos', () => {
  assert.equal(demoHelpVideos('איך שולחים תזכורת ללקוחה?', ALL)[0], 'reminders');
  assert.ok(demoHelpVideos('איך מוכרים שובר מתנה', ALL).includes('gift-vouchers'));
  assert.ok(demoHelpVideos('איך מוסיפים מוצר למלאי', ALL).includes('products'));
  assert.deepEqual(demoHelpVideos('שלום', ALL), ['tour', 'welcome']);
  assert.ok(demoHelpVideos('איך קובעים תור', ALL).length <= 2);
});
await ok('only allowed videos are offered', () => {
  assert.deepEqual(demoHelpVideos('מקדמה', ['tour']), ['tour']);
  assert.deepEqual(demoHelpVideos('מקדמה', []), []);
});
await ok('every mapped id is a real tutorial', async () => {
  const { DEMO_HELP_TOPICS, DEMO_HELP_FALLBACK } = await import('./lib/ai/demoHelp.ts');
  for (const id of [...DEMO_HELP_TOPICS.flatMap(([, ids]) => ids), ...DEMO_HELP_FALLBACK]) assert.ok(id in TUTORIAL_TITLES, id);
});
await ok('the answer is honest and says demo', () => {
  assert.match(demoHelpAnswer(['reminders']), /דמו/);
  assert.match(demoHelpAnswer([]), /דמו/);
});
await ok('a demo tenant gets the fixed answer and the model is never called', async () => {
  let called = 0;
  const session = async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u' } } }) },
    rpc: async () => ({ data: '00000000-0000-0000-0000-000000000001', error: null }),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: {}, error: null }), limit: () => ({ maybeSingle: async () => ({ data: {}, error: null }) }) }) }) }),
  });
  const req = new Request('http://x/api/help-chat', { method: 'POST', body: JSON.stringify({ message: 'איך שולחים תזכורת' }), headers: { 'content-type': 'application/json', 'x-forwarded-for': '9.9.9.' + Math.floor(Math.random() * 200) } });
  const res = await handleHelpChat(req, { session: session as any, anthropic: {} as any, track: (async () => { called++; return {}; }) as any });
  const j = await res.json();
  assert.equal(res.status, 200, JSON.stringify(j));
  assert.equal(called, 0);
  assert.equal(j.demo, true);
  assert.match(j.answer, /דמו/);
});

if (failed) { console.error(`${failed} failed`); process.exit(1); }
