// scripts/protocol-book-data.mjs
//
// Copies the 512-protocol book (written and maintained on branch feat/protocol-book, docs/protocol-book/) into the app:
//   lib/protocolBook/index.json        chapter and protocol TITLES only (he + en): the list the book screen shows to everyone
//   data/protocol-book/he/<id>.json    one protocol's content, Hebrew   } served only by /api/protocol-book/[id],
//   data/protocol-book/en/<id>.json    one protocol's content, English  } which checks the plan first (lib/protocolBook.ts)
//   data/protocol-book/forms.json      form names for {{form:id}} references (he + en)
//
// The content is never imported by client code, so a locked protocol cannot reach a trial account's browser.
// Re-run after the book changes:
//   node scripts/protocol-book-data.mjs <path to docs/protocol-book>
//   e.g. node scripts/protocol-book-data.mjs ../beautyos-protocol-book/docs/protocol-book
//
// English: protocols-en/ is the UK edition. A protocol it has no file for, or that uk_scope.json (keyed by number, "11.18") marks
// "not-for-therapists", has no English content; the screen then shows the Hebrew.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import path from 'node:path';

const SRC = process.argv[2];
if (!SRC || !existsSync(path.join(SRC, 'protocols'))) {
  console.error('usage: node scripts/protocol-book-data.mjs <docs/protocol-book directory>');
  process.exit(1);
}
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const OUT = path.join(ROOT, 'data', 'protocol-book');
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));

const scope = existsSync(path.join(SRC, 'uk_scope.json')) ? read(path.join(SRC, 'uk_scope.json')) : {};
const excludedEn = new Set(Object.entries(scope).filter(([k, v]) => k !== '_meta' && v && v.uk === 'not-for-therapists').map(([k]) => k));

// Only what the screen renders. Dropped: status, reviewed, sources (research notes, not for the treatment room).
const KEEP = ['id', 'chapter', 'number', 'title', 'subtitle', 'tags', 'glance', 'purpose', 'what', 'suits', 'contra', 'prerequisites',
  'prereq', 'adjust', 'prep', 'equipment', 'forms', 'steps', 'after', 'doctor', 'series', 'mistakes', 'say', 'tip', 'glossary'];
const trim = (j) => Object.fromEntries(KEEP.filter((k) => j[k] !== undefined).map((k) => [k, j[k]]));

// The Arabic edition (data/protocol-book/ar/, chapters-ar.json and the "ar" form names) is translated in the app repo, not in
// docs/protocol-book, so it is kept here: only he/, en/ and forms.json are rebuilt.
const oldForms = existsSync(path.join(OUT, 'forms.json')) ? read(path.join(OUT, 'forms.json')) : {};
rmSync(path.join(OUT, 'he'), { recursive: true, force: true });
rmSync(path.join(OUT, 'en'), { recursive: true, force: true });
mkdirSync(path.join(OUT, 'he'), { recursive: true });
mkdirSync(path.join(OUT, 'en'), { recursive: true });

const files = readdirSync(path.join(SRC, 'protocols')).filter((f) => f.endsWith('.json')).sort();
const protocols = [];
for (const f of files) {
  const he = read(path.join(SRC, 'protocols', f));
  const enFile = path.join(SRC, 'protocols-en', f);
  const en = existsSync(enFile) && !excludedEn.has(he.id) && !excludedEn.has(String(he.number)) ? read(enFile) : null;
  writeFileSync(path.join(OUT, 'he', `${he.id}.json`), JSON.stringify(trim(he)));
  if (en) writeFileSync(path.join(OUT, 'en', `${he.id}.json`), JSON.stringify(trim(en)));
  const arFile = path.join(OUT, 'ar', `${he.id}.json`);
  const ar = existsSync(arFile) ? read(arFile) : null;
  protocols.push({ id: he.id, ch: he.chapter, n: he.number, he: he.title, en: en ? en.title : null, ar: ar ? ar.title : null });
}

// Chapter titles: chapters.json (Hebrew) and chapter-titles-en.json (English), when present.
const chaptersHe = read(path.join(SRC, 'chapters.json'));
const enTitles = existsSync(path.join(SRC, 'chapter-titles-en.json')) ? read(path.join(SRC, 'chapter-titles-en.json')) : {};
const enTitle = (n) => (Array.isArray(enTitles) ? (enTitles.find((c) => c.chapter === n) || {}).title : enTitles[n] || enTitles[String(n)]) || null;
const arChapters = existsSync(path.join(OUT, 'chapters-ar.json')) ? read(path.join(OUT, 'chapters-ar.json')) : {};
const chapters = chaptersHe
  .filter((c) => protocols.some((p) => p.ch === c.chapter))
  .map((c) => ({ n: c.chapter, he: c.title, en: typeof enTitle(c.chapter) === 'string' ? enTitle(c.chapter) : null, ar: arChapters[String(c.chapter)] || null }));

mkdirSync(path.join(ROOT, 'lib', 'protocolBook'), { recursive: true });
writeFileSync(path.join(ROOT, 'lib', 'protocolBook', 'index.json'), JSON.stringify({ chapters, protocols }));

const forms = {};
for (const dir of ['forms', 'forms-en']) {
  if (!existsSync(path.join(SRC, dir))) continue;
  for (const f of readdirSync(path.join(SRC, dir)).filter((x) => x.endsWith('.json'))) {
    const j = read(path.join(SRC, dir, f));
    forms[j.id] = { ...(forms[j.id] || {}), [dir === 'forms' ? 'he' : 'en']: j.title };
  }
}
for (const [id, f] of Object.entries(oldForms)) if (forms[id] && f && f.ar) forms[id].ar = f.ar;
writeFileSync(path.join(OUT, 'forms.json'), JSON.stringify(forms));

console.log(`protocol book: ${protocols.length} protocols (${protocols.filter((p) => p.en).length} with English), ${chapters.length} chapters, ${Object.keys(forms).length} forms`);
