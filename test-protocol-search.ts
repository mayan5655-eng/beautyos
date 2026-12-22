// The smart search of "512 פרוטוקולים" (lib/protocolSearch.ts, app/api/protocol-book/search, app/ProtocolBook512.jsx), owner
// request 2026-12-20: "לא פותחת את הספר, אפילו כותבת את השאלה". Checked on the REAL book content:
//   * a question in her words finds the right protocol first, in Hebrew and in Arabic, and says where the answer is
//   * spelling variants (הריון / היריון), prefixes (בהריון) and synonyms (רואקוטן = איזוטרטינואין) meet
//   * a prefix never turns another word into the subject (הבהרה is not הרה)
//   * "מתי לא..." answers from "when not to treat"
//   * the route signs in first, and gives NO snippet of a protocol she may not open
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildDoc, searchDocs, queryTerms, plainText } from './lib/protocolSearch.ts';

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };
const forms = JSON.parse(fs.readFileSync('data/protocol-book/forms.json', 'utf8'));
const load = (ed: 'he' | 'ar') => {
  const dir = path.join('data/protocol-book', ed);
  return fs.readdirSync(dir).filter((f) => /^\d{2}-\d{2}-.+\.json$/.test(f))
    .map((f) => buildDoc(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), (id) => forms[id]?.[ed] || forms[id]?.he || ''));
};
const he = load('he');
const ar = load('ar');
const top = (docs: ReturnType<typeof load>, q: string, k = 3) => searchDocs(docs, q, k).map((h) => h.id);

ok('every protocol is indexed in both editions', () => {
  assert.equal(he.length, 512);
  assert.equal(ar.length, 512);
});

ok('questions in Hebrew find the right protocol first', () => {
  assert.equal(top(he, 'פילינג בהריון')[0], '13-17-pregnancy-nursing-exfoliation');
  assert.equal(top(he, 'לקוחה עם סוכרת פדיקור')[0], '20-08-diabetic-client-pedicure');
  assert.ok(top(he, 'עור כהה רטינול', 3).includes('13-22-dark-skin-pih-prevention'));
});

ok('questions in Arabic find the right protocol first', () => {
  assert.equal(top(ar, 'تقشير حمل')[0], '13-17-pregnancy-nursing-exfoliation');
  assert.equal(top(ar, 'واكس سكري')[0], '15-27-waxing-diabetes');
});

ok('spellings, prefixes and synonyms meet', () => {
  assert.ok(top(he, 'היריון', 5).every((id) => id.startsWith('13-')), 'היריון finds the pregnancy chapter');
  assert.ok(top(he, 'בהריון', 5).every((id) => id.startsWith('13-')));
  assert.ok(top(he, 'רואקוטן', 4).every((id) => /isotretinoin/.test(id)), 'רואקוטן finds the isotretinoin protocols');
});

ok('a stripped prefix never makes another word the subject', () => {
  const terms = queryTerms('הריון');
  assert.ok(!terms[0].has('הרה'), 'הבהרה must not answer a pregnancy question');
  assert.ok(!top(he, 'הריון', 8).includes('04-38-melasma-cool-brightening'));
});

ok('"מתי לא" answers from when-not-to-treat, with the line itself', () => {
  const hits = searchDocs(he, 'מתי לא לעשות שעווה', 5);
  assert.ok(hits.length > 0);
  assert.ok(hits.every((h) => h.sec === 'contra'));
  assert.ok(hits.every((h) => /שעווה/.test(h.snippet)));
});

ok('snippets are plain text, with form names and no marks', () => {
  for (const h of searchDocs(he, 'עור כהה רטינול', 10)) {
    assert.doesNotMatch(h.snippet, /\[\[|\{\{|<\w/);
    assert.ok(h.snippet.length <= 170);
  }
  assert.equal(plainText('לפי {{form:x}} .'), 'לפי.');
});

ok('an empty or stop-word-only question finds nothing, quickly', () => {
  assert.deepEqual(searchDocs(he, ''), []);
  assert.deepEqual(searchDocs(he, 'מה איך'), []);
  const t = Date.now();
  searchDocs(he, 'פילינג בהריון עור כהה רטינול שעווה סוכרת');
  assert.ok(Date.now() - t < 1500);
});

ok('the route signs in first and never sends a locked snippet', () => {
  const src = fs.readFileSync('app/api/protocol-book/search/route.ts', 'utf8');
  assert.ok(src.indexOf('bookAccessForSession()') < src.indexOf('searchDocs('));
  assert.match(src, /status: 401/);
  assert.match(src, /snippet: protocolOpen\(h\.id, access\) \? h\.snippet : ''/);
  assert.match(fs.readFileSync(fs.readdirSync('.').find((f) => /^next\.config\./.test(f))!, 'utf8'), /'\/api\/protocol-book\/search': \['\.\/data\/protocol-book\/\*\*\/\*'\]/);
});

ok('the book screen calls the search and labels where the answer is', () => {
  const ui = fs.readFileSync('app/ProtocolBook512.jsx', 'utf8');
  assert.match(ui, /\/api\/protocol-book\/search\?ed=/);
  assert.match(ui, /data-testid="book-smart"/);
  assert.match(ui, /contra: "מתי לא לטפל"/);
  assert.doesNotMatch(ui, /data\/protocol-book\//, 'no content import on the client');
});

ok('every example question under the search box finds an answer, in Hebrew and in Arabic', () => {
  const ui = fs.readFileSync('app/ProtocolBook512.jsx', 'utf8');
  assert.match(ui, /data-testid="book-suggest"/);
  const arT = JSON.parse(fs.readFileSync('lib/i18n/strings/owner.ar.json', 'utf8'));
  for (const q of ['פילינג בהריון', 'שעווה וסוכרת', 'רואקוטן', 'עור כהה ורטינול', 'רוזציאה']) {
    assert.ok(ui.includes(`"${q}"`), q);
    assert.ok(searchDocs(he, q, 3).length >= 3, q);
    assert.ok(arT[q] && searchDocs(ar, arT[q], 3).length >= 3, 'ar: ' + arT[q]);
  }
  assert.equal(top(he, 'שעווה וסוכרת')[0], '15-27-waxing-diabetes');
});

console.log(`\n${n} checks passed`);
