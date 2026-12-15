// The ready questions-and-answers library for the WhatsApp bot (lib/faqLibrary.ts, app/FaqLibrary.jsx; owner 2026-12-13:
// "תכין 50 שאלות לתשובות מוכנות שהקוסמטיקאית יכולה להוסיף ולערוך").
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FAQ_LIBRARY, FAQ_CATEGORIES, needsFilling, faqPairFor, alreadyAdded, faqLangOf } from './lib/faqLibrary.ts';
import { faqBlockHe } from './lib/botPrompt.ts';

assert.ok(FAQ_LIBRARY.length >= 50, `at least 50, got ${FAQ_LIBRARY.length}`);
const ids = FAQ_LIBRARY.map((t) => t.id);
assert.equal(new Set(ids).size, ids.length, 'ids unique');
const cats = new Set(FAQ_CATEGORIES.map((c) => c.key));
const brackets = (s: string) => (s.match(/\[[^\]\n]{1,80}\]/g) || []).length;
for (const t of FAQ_LIBRARY) {
  assert.ok(cats.has(t.cat), `${t.id}: category`);
  for (const l of ['he', 'ar', 'en'] as const) {
    assert.ok(t[l].q.trim() && t[l].a.trim(), `${t.id}.${l}: filled`);
    // Owner copy rules: no "!", no ellipsis, no emoji
    assert.ok(!/[!…]|\.\.\.|\p{Extended_Pictographic}/u.test(t[l].q + t[l].a), `${t.id}.${l}: style`);
  }
  assert.ok(!/[֐-׿]/.test(t.en.q + t.en.a + t.ar.q + t.ar.a), `${t.id}: no Hebrew in en/ar`);
  // a detail she must fill is marked in every language, or in none
  const n = brackets(t.he.a);
  assert.equal(brackets(t.ar.a), n, `${t.id}: ar placeholders`);
  assert.equal(brackets(t.en.a), n, `${t.id}: en placeholders`);
}
assert.ok(FAQ_LIBRARY.some((t) => needsFilling(t.he.a)), 'some answers need her details');

// Copied in her business language; already-added rows recognised in any language
const t0 = FAQ_LIBRARY[0];
assert.deepEqual(faqPairFor(t0, 'ar'), { q: t0.ar.q, a: t0.ar.a });
assert.deepEqual(faqPairFor(t0, 'xx'), { q: t0.he.q, a: t0.he.a });
assert.equal(faqLangOf('en'), 'en');
assert.equal(alreadyAdded(t0, [{ q: t0.en.q, a: 'x' }]), true);
assert.equal(alreadyAdded(t0, [{ q: 'other', a: 'x' }]), false);
assert.equal(alreadyAdded(t0, null), false);

// The bot never sends an answer that still holds [a placeholder]
const filled = FAQ_LIBRARY.find((t) => !needsFilling(t.he.a))!;
const open = FAQ_LIBRARY.find((t) => needsFilling(t.he.a))!;
const block = faqBlockHe({ faq: [faqPairFor(filled, 'he'), faqPairFor(open, 'he')] } as never);
assert.ok(block.includes(filled.he.a), 'a complete answer reaches the bot');
assert.ok(!block.includes(open.he.a), 'an answer with [..] does not');

// The screen: the library opens from the FAQ editor, unfinished rows are marked
const app = readFileSync('app/beautyos.jsx', 'utf8');
assert.match(app, /showFaqLibrary&&<FaqLibrary /);
assert.match(app, /needsFilling\(f\.a\)/);

console.log('ok - FAQ library');
