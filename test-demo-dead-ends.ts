// Demo dead ends and silent cards (demo screens audit 2026-12-28, B1, B2, B13, B14).
//   * Products and gift vouchers in the demo: no dimmed button with no explanation. The buttons look and tap as they do for her,
//     and a tap says, in a friendly line, that in the demo nothing is written. Nothing is sent to the server.
//   * The settings and home cards that load their own data show a small skeleton while loading and a line with a retry when the
//     read failed, instead of nothing. Only where the feature is known to be on.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rd = (f: string) => readFileSync(f, 'utf8');
let n = 0;
const ok = async (name: string, fn: () => unknown) => { await fn(); n++; console.log(`ok - ${name}`); };
const { importApp, renderApp } = await import('./testkit/render.mjs' as string);
const DEMO_LINE = 'בדמו אפשר להסתכל, במערכת שלך זה נשמר באמת';

await ok('products: no button is disabled for the demo; every write button goes through the demo note', () => {
  const src = rd('app/ProductsPanel.jsx');
  assert.ok(!/disabled=\{isDemo/.test(src), 'no disabled={isDemo...}');
  // (The test view reads tr("X") as "X".)
  const gate = src.match(/const demoGate = \(fn\) => \(\.\.\.args\) => \{ if \(isDemo\) \{ toast\?\.\(([^;]+)\); return; \} fn\(\.\.\.args\); \};/);
  assert.ok(gate && gate[1].includes(DEMO_LINE), 'the gate shows the demo note and writes nothing');
  for (const id of ['product-first', 'product-new', 'product-adjust']) assert.match(src, new RegExp(`data-testid="${id}"[^>]*onClick=\\{demoGate\\(`), id);
  assert.equal((src.match(/onClick=\{demoGate\(/g) || []).length, 6, 'first, new, adjust, edit, archive, unarchive');
});

await ok('gift vouchers: the sell button is not dimmed for the demo, and a demo tap shows the note before any request', () => {
  const src = rd('app/GiftVouchersPanel.jsx');
  const can = src.match(/const canSell = ([^;]+);/)?.[1] || '';
  assert.ok(can && !can.includes('isDemo'), 'canSell does not depend on the demo');
  const sell = src.slice(src.indexOf('const sell = async'), src.indexOf("fetch('/api/vouchers', { method: 'POST'"));
  const note = sell.match(/if \(isDemo\) \{ toast\?\.\(([^;]+)\); return; \}/);
  assert.ok(note && note[1].includes(DEMO_LINE), 'the note, and no request');
  for (const f of ['lib/i18n/strings/owner.en.json', 'lib/i18n/strings/owner.ar.json']) assert.ok(JSON.parse(rd(f))[DEMO_LINE], `${f} translates the note`);
});

await ok('the skeleton and the retry line render', async () => {
  const m = await importApp('app/CardLoadState.jsx');
  const sk = renderApp(m.CardSkeleton, { lines: 3, testid: 'x' });
  assert.equal((sk.match(/class="skel"/g) || []).length, 4, 'a title bar and three lines');
  assert.match(sk, /aria-busy="true"/);
  let retried = 0;
  const err = renderApp(m.CardLoadError, { title: 'כותרת', onRetry: () => { retried++; }, testid: 'y' });
  assert.ok(err.includes('לא הצלחנו לטעון את זה כרגע.') && err.includes('לנסות שוב') && err.includes('כותרת') && err.includes('role="alert"'));
  assert.ok(!renderApp(m.CardLoadError, {}).includes('<button'), 'no retry button without a retry');
  assert.equal(retried, 0);
});

await ok('each card shows a skeleton while loading and a retry on a failed read, and stays hidden for a switch that is off', async () => {
  const uses = (f: string, re: RegExp) => assert.match(rd(f), re, f);
  // Known on before any request: the bot card (home, bot connected and on), the waitlist line, the WhatsApp connect screen, the cancel policy (Grow connected).
  uses('app/BotResultsCard.jsx', /if \(!s\) return <CardSkeleton[^\n]*\n\s*if \(s\.failed\) return <CardLoadError[^\n]*onRetry/);
  uses('app/WaitlistActivity.jsx', /if \(!data\) return <CardSkeleton[^\n]*\n\s*if \(data\.failed\) return <CardLoadError[^\n]*onRetry/);
  uses('app/WhatsAppConnect.jsx', /if \(!status\) return <CardSkeleton[^\n]*\n\s*if \(status\.failed\) return <CardLoadError[^\n]*onRetry/);
  uses('app/CancelPolicyCard.jsx', /if \(!state\) return <CardSkeleton[^\n]*\n\s*if \(state\.failed\) return <CardLoadError[^\n]*onRetry/);
  uses('app/CancelPolicyCard.jsx', /setState\(j\?\.hidden \? \{ hidden: true \} : \{ failed: true \}\)/);
  // Behind a deployment switch: the skeleton only once the switch is known to be on.
  uses('app/BillingCard.jsx', /if \(!s\) return billingOn \? <CardSkeleton[^\n]* : null;/);
  uses('app/GrowCard.jsx', /if \(!s\) return growOn \? <CardSkeleton[^\n]* : null;\n\s*if \(s\.failed\) return growOn \? <CardLoadError[^\n]*onRetry[^\n]* : null;/);
  uses('app/GrowCard.jsx', /setS\(r\.ok && j && j\.success \? j : j\?\.hidden \? \{ hidden: true \} : \{ failed: true \}\)/);
  uses('app/BusinessReferralCard.jsx', /if \(on && !s\) return <CardSkeleton/);
  uses('app/BusinessReferralCard.jsx', /setTries\(\(t\) => t \+ 1\)/);
  // The first render, before any answer: the cards whose feature is known on draw the skeleton.
  for (const [f, props] of [['app/WaitlistActivity.jsx', {}], ['app/BotResultsCard.jsx', {}], ['app/WhatsAppConnect.jsx', { pc: '#000' }]] as const) {
    const mod = await importApp(f);
    assert.match(renderApp(mod.default, props), /class="skel"/, `${f}: skeleton on first render`);
  }
  // The switched-off ones draw nothing on first render (the deploy flags are not known yet).
  for (const f of ['app/GrowCard.jsx', 'app/BillingCard.jsx']) {
    const mod = await importApp(f);
    assert.equal(renderApp(mod.default, { pc: '#000', pcTint: '#eee', toast: () => {}, isDemo: false }), '', f);
  }
});

console.log(`test-demo-dead-ends: ${n} ok`);
