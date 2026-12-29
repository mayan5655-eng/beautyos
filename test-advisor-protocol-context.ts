// "512 פרוטוקולים" as context for the business advisor (lib/advisor/protocolContext.ts, app/api/advisor/route.ts):
//   * only a treatment / technique / contraindication / aftercare question reaches the book; a business question never even
//     reads her access, and its prompt is exactly what it was
//   * the book's access rule holds: not signed in = nothing; sample access = only the open sample protocols' text
//   * the excerpts carry the protocol titles, are capped, and come with "cite the title, do not invent clinical facts"
//   * any failure = no block (the advisor answers as before)
//   * on the REAL book, "פילינג בהריון" puts 13.17 first
//   * the route adds the block AFTER the cached system block, and the build traces the book files for the route
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildDoc, type Doc } from './lib/protocolSearch.ts';
import { SAMPLE_IDS } from './lib/protocolBook.ts';
import {
  isTreatmentQuestion, pickProtocolExcerpts, renderProtocolContext, protocolContextForQuestion, MAX_CONTEXT_CHARS,
} from './lib/advisor/protocolContext.ts';

let n = 0;
const ok = async (name: string, fn: () => void | Promise<void>) => { await fn(); n++; console.log('ok -', name); };

// ── Fakes ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const SAMPLE = SAMPLE_IDS[0];
const LOCKED = '13-17-pregnancy-nursing-exfoliation';
assert.ok(!SAMPLE_IDS.includes(LOCKED));
const fakeDocs: Doc[] = [
  buildDoc({ id: LOCKED, number: '13.17', title: 'קילוף עדין בהריון ובהנקה', contra: { items: ['חומצות חזקות אסורות בהריון. SECRET-LOCKED-TEXT'] }, glance: ['פילינג עדין'] }),
  buildDoc({ id: SAMPLE, number: '2.1', title: 'שיחת ייעוץ ראשונה', contra: { items: ['הריון והנקה: פילינג רק בזהירות ואחרי שיחה'] }, glance: ['ייעוץ'] }),
  buildDoc({ id: '05-05-unrelated', number: '5.5', title: 'עיסוי כפות ידיים', steps: [{ title: 'עיסוי', text: 'תנועות עדינות' }] }),
];
const calls = { access: 0, docs: 0 };
const deps = (access: 'full' | 'sample' | null, docs: Doc[] = fakeDocs) => ({
  getAccess: async () => { calls.access++; return access; },
  getDocs: async () => { calls.docs++; return docs; },
});

await ok('a treatment question is recognised; a business question is not', () => {
  for (const q of ['מותר לעשות פילינג בהריון?', 'מה ההתוויות נגד לשעווה?', 'מה להגיד ללקוחה אחרי טיפול?', 'לקוחה עם רוזציאה', 'peel during pregnancy', 'تقشير حمل'])
    assert.equal(isTreatmentQuestion(q), true, q);
  for (const q of ['איך אעלה את ההכנסות החודש?', 'כמה לגבות על טיפול פנים?', 'רעיון לקמפיין לחודש חלש', 'איך אחזיר לקוחות שמזמן לא הגיעו?'])
    assert.equal(isTreatmentQuestion(q), false, q);
});

await ok('a business question never reads her access or the book, and adds nothing', async () => {
  calls.access = 0; calls.docs = 0;
  assert.equal(await protocolContextForQuestion('איך אעלה את ההכנסות החודש?', 'he', deps('full')), '');
  assert.deepEqual(calls, { access: 0, docs: 0 });
});

await ok('not signed in: nothing, and the book is not read', async () => {
  calls.access = 0; calls.docs = 0;
  assert.equal(await protocolContextForQuestion('פילינג בהריון', 'he', deps(null)), '');
  assert.equal(calls.docs, 0);
});

await ok('full access: the matching protocols, with their titles and the citation rule', async () => {
  const block = await protocolContextForQuestion('פילינג בהריון', 'he', deps('full'));
  assert.match(block, /\[13\.17 קילוף עדין בהריון ובהנקה\]/);
  assert.match(block, /\[2\.1 שיחת ייעוץ ראשונה\]/);
  assert.doesNotMatch(block, /עיסוי כפות ידיים/, 'a protocol that does not answer is not added');
  assert.match(block, /כתבי את שם הפרוטוקול/);
  assert.match(block, /אל תשלימי מהזיכרון/);
  // The protocol whose title IS the question comes first.
  assert.ok(block.indexOf('13.17') < block.indexOf('2.1 '));
});

await ok('sample access: a locked protocol\'s text never reaches the model', async () => {
  const block = await protocolContextForQuestion('פילינג בהריון', 'he', deps('sample'));
  assert.match(block, /שיחת ייעוץ ראשונה/);
  assert.doesNotMatch(block, /SECRET-LOCKED-TEXT/);
  assert.doesNotMatch(block, /13\.17/);
  // Only locked matches: nothing at all.
  assert.equal(await protocolContextForQuestion('פילינג בהריון', 'he', deps('sample', [fakeDocs[0]])), '');
});

await ok('no match: nothing (the prompt stays exactly as before)', async () => {
  assert.equal(await protocolContextForQuestion('לייזר טטו גבות מיקרובליידינג', 'he', deps('full', [fakeDocs[2]])), '');
  assert.equal(renderProtocolContext([]), '');
});

await ok('a failure reading the book or the access is no block, never an error', async () => {
  assert.equal(await protocolContextForQuestion('פילינג בהריון', 'he', { getAccess: async () => 'full', getDocs: async () => { throw new Error('disk'); } }), '');
  assert.equal(await protocolContextForQuestion('פילינג בהריון', 'he', { getAccess: async () => { throw new Error('db'); }, getDocs: async () => fakeDocs }), '');
});

await ok('the excerpts are capped, however long the protocols are', () => {
  const long = 'פילינג בהריון '.repeat(2000);
  const docs = [1, 2, 3, 4].map((i) => buildDoc({ id: `0${i}-0${i}-long`, number: `${i}.1`, title: `פילינג ${i}`, contra: { items: [long] }, glance: [long], steps: [{ title: 'x', text: long }] }));
  const ex = pickProtocolExcerpts(docs, 'פילינג בהריון', 'full');
  assert.equal(ex.length, 3, 'at most 3 protocols');
  const chars = ex.reduce((a, e) => a + e.title.length + e.text.length, 0);
  assert.ok(chars <= MAX_CONTEXT_CHARS + 60, `excerpts ${chars} chars`);
  assert.ok(renderProtocolContext(ex).length < MAX_CONTEXT_CHARS + 900, 'with the instructions, still about 1,500 tokens at most');
});

await ok('on the real book: "פילינג בהריון" brings 13.17 first, in Hebrew and in Arabic', () => {
  const forms = JSON.parse(fs.readFileSync('data/protocol-book/forms.json', 'utf8'));
  for (const [ed, q] of [['he', 'מותר לעשות פילינג בהריון?'], ['ar', 'تقشير حمل']] as const) {
    const dir = path.join('data/protocol-book', ed);
    const docs = fs.readdirSync(dir).filter((f) => /^\d{2}-\d{2}-.+\.json$/.test(f))
      .map((f) => buildDoc(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), (id) => forms[id]?.[ed] || forms[id]?.he || ''));
    const ex = pickProtocolExcerpts(docs, q, 'full');
    assert.equal(ex[0]?.id, LOCKED, ed);
  }
});

await ok('the route: block after the cached system block, from the session\'s book access, traced files', () => {
  const src = fs.readFileSync('app/api/advisor/route.ts', 'utf8');
  assert.match(src, /protocolContextForQuestion\(message, editionFor\(answerLang\), \{ getAccess: bookAccessForSession, getDocs: protocolDocsFor \}\)/);
  assert.match(src, /cache_control: \{ type: 'ephemeral' \} \},\s*\n\s*\.\.\.\(protocolBlock \? \[\{ type: 'text', text: protocolBlock \}\] : \[\]\)/);
  const cfg = fs.readFileSync(fs.readdirSync('.').find((f) => /^next\.config\./.test(f))!, 'utf8');
  assert.match(cfg, /'\/api\/advisor': \['\.\/data\/protocol-book\/he\/\*\.json'/);
  // The book search and the advisor read the book through one loader.
  assert.match(fs.readFileSync('app/api/protocol-book/search/route.ts', 'utf8'), /protocolDocsFor\(ed\)/);
});

console.log(`\n${n} passed`);
