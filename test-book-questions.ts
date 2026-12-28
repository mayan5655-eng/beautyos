// Public question pages from the book for Google (lib/bookQuestions.ts, app/protocols/q, app/protocols/ar/q), owner approval
// 2026-12-23. The answer is the book's own words, so it cannot disagree with the book; the rest of the protocol stays locked.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BOOK_QUESTIONS, questionBySlug, questionPath, bookPlain } from './lib/bookQuestions.ts';

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };
const read = (ed: string, id: string) => JSON.parse(fs.readFileSync(`data/protocol-book/${ed}/${id}.json`, 'utf8'));

ok('20 or more questions, unique slugs, each in Hebrew and Arabic', () => {
  assert.ok(BOOK_QUESTIONS.length >= 20);
  assert.equal(new Set(BOOK_QUESTIONS.map((q) => q.slug)).size, BOOK_QUESTIONS.length);
  for (const q of BOOK_QUESTIONS) {
    assert.match(q.slug, /^[a-z0-9-]+$/);
    assert.match(q.q.he, /[\u05D0-\u05EA].*\?$/);
    assert.match(q.q.ar, /[\u0600-\u06FF].*؟$/);
    assert.equal(questionBySlug(q.slug), q);
  }
});

ok('every question points at a real protocol, and the "when not to treat" line is the same line in both editions', () => {
  for (const q of BOOK_QUESTIONS) {
    const he = read('he', q.id);
    const ar = read('ar', q.id);
    assert.ok(he.subtitle && ar.subtitle, q.slug);
    if (q.contra !== null) {
      assert.equal(he.contra.items.length, ar.contra.items.length, q.slug);
      assert.ok(he.contra.items[q.contra] && ar.contra.items[q.contra], q.slug);
    }
  }
  // spot checks: the line answers the question
  const line = (slug: string) => { const q = questionBySlug(slug)!; return bookPlain(read('he', q.id).contra.items[q.contra!]); };
  assert.match(line('peeling-pregnancy'), /הריון/);
  assert.match(line('waxing-diabetes'), /רגליים/);
  assert.match(line('waxing-pregnancy'), /דליות/);
  assert.match(line('retinol-start'), /הריון/);
});

ok('plain text: no glossary or form marks reach the page', () => {
  assert.equal(bookPlain('[[רטינול]] לפי {{form:x}} .', () => 'טופס'), 'רטינול לפי טופס.');
});

ok('the pages show only the answer and section NAMES, and 404 while the book is not on sale', () => {
  const content = fs.readFileSync('app/protocols/q/content.ts', 'utf8');
  assert.doesNotMatch(content, /p\.steps\.map|p\.after\.items|p\.say|p\.mistakes\.map/, 'no locked text is read out');
  for (const f of ['app/protocols/q/page.tsx', 'app/protocols/q/[slug]/page.tsx', 'app/protocols/ar/q/page.tsx', 'app/protocols/ar/q/[slug]/page.tsx']) {
    assert.match(fs.readFileSync(f, 'utf8'), /if \(!bookSaleEnabled\(\)\) notFound\(\);/, f);
  }
  const page = fs.readFileSync('app/protocols/q/QuestionPage.tsx', 'utf8');
  assert.match(page, /FAQPage/);
  assert.match(page, /ולא ייעוץ רפואי/);
  assert.match(page, /utm_source=book_question/);
});

ok('paths, sitemap, sale-page link and file tracing', () => {
  assert.equal(questionPath('he', 'x'), '/protocols/q/x');
  assert.equal(questionPath('ar'), '/protocols/ar/q');
  const sm = fs.readFileSync('app/sitemap.ts', 'utf8');
  assert.match(sm, /if \(bookSaleEnabled\(\)\)/);
  assert.match(sm, /BOOK_QUESTIONS/);
  assert.match(fs.readFileSync('app/protocols/SalePage.tsx', 'utf8'), /lang !== 'en' && [\s\S]{0,200}book-sale-questions/);
  const cfg = fs.readFileSync(fs.readdirSync('.').find((f) => /^next\.config\./.test(f))!, 'utf8');
  assert.match(cfg, /'\/protocols\/q\/\[slug\]'/);
  assert.match(cfg, /'\/protocols\/ar\/q\/\[slug\]'/);
});

console.log(`\n${n} checks passed`);
