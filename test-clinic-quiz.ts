// The public clinic check (kalmea.app/bdika, owner 2026-12-21): the owner's approved questions, scoring into three types
// (or "ok"), a hope line from question 7, never gated, an optional call-back that recomputes the result on the server.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { COPY, SCORES, QUESTION_COUNT, MULTI_Q, Q6_ALL, scoreOf, resultOf, wishOf, parseAnswers, ownerAlertText, sourceFrom, QUIZ_PATH } from './lib/clinicQuiz.ts';
import { RESERVED_SLUGS } from './lib/slug.ts';
import { META_PIXEL_PATHS } from './lib/metaPixel.ts';

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };

ok('7 questions in both languages, the same shape', () => {
  for (const l of ['he', 'ar'] as const) {
    assert.equal(COPY[l].questions.length, QUESTION_COUNT);
    COPY[l].questions.forEach((q, i) => assert.equal(q.options.length, COPY.he.questions[i].options.length, `${l} q${i + 1}`));
    for (const k of ['secretary', 'quietLoss', 'burnout', 'ok'] as const) assert.ok(COPY[l].results[k].title && COPY[l].results[k].body.length === 2);
  }
  SCORES.forEach((opts, i) => assert.equal(opts.length, COPY.he.questions[i].options.length, `scores for q${i + 1}`));
  assert.equal(COPY.he.questions[0].q, 'כמה פעמים ביום הטלפון קוטע אותך באמצע טיפול?');
  assert.equal(COPY.he.results.secretary.title, 'המזכירה של עצמך');
  assert.equal(COPY.he.cta, 'להתחיל בחינם');
});

ok('scoring: each type wins on its own questions; calm answers are "ok"', () => {
  assert.equal(resultOf([3, 3, 0, 0, 0, [0], 0]), 'secretary');
  assert.equal(resultOf([0, 0, 3, 3, 0, [2], 1]), 'quietLoss');
  assert.equal(resultOf([0, 1, 0, 0, 3, [2, 3], 3]), 'burnout');
  assert.equal(resultOf([0, 0, 0, 0, 0, [0], 0]), 'ok');
  assert.deepEqual(scoreOf([0, 0, 0, 0, 0, [0, 1, Q6_ALL], 0]), scoreOf([0, 0, 0, 0, 0, [Q6_ALL], 0]), '"all of it" stands for the rest');
  assert.equal(wishOf([0, 0, 0, 0, 0, [0], 2]), 'grow');
});

ok('answers from a caller are checked, never trusted', () => {
  assert.deepEqual(parseAnswers([1, 2, 3, 0, 1, [3, 1], 2]), [1, 2, 3, 0, 1, [1, 3], 2]);
  assert.equal(parseAnswers([1, 2, 3]), null);
  assert.equal(parseAnswers([9, 2, 3, 0, 1, [1], 2]), null);
  assert.equal(parseAnswers([1, 2, 3, 0, 1, [], 2]), null);
  assert.equal(parseAnswers([1, 2, 3, 0, 1, [7], 2]), null);
  assert.equal(parseAnswers([1, 2, 3, 0, 1, 2, 2]), null);
});

ok('the owner alert carries what she needs to call back', () => {
  const t = ownerAlertText({ name: 'נופר', phoneE164: '972504815485', lang: 'he', result: 'burnout', wish: 'rest', source: 'instagram', consent: false });
  assert.ok(t.includes('נופר') && t.includes('0504815485') && t.includes('עובדת עד שנשרפת') && t.includes('לנוח, סוף סוף') && t.includes('instagram'));
  assert.equal(sourceFrom('?utm_source=Reel-AR'), 'reel-ar');
});

ok('the page: result never gated, the form is optional and under it, no "how"', () => {
  const c = fs.readFileSync('app/bdika/ClinicQuiz.tsx', 'utf8');
  assert.ok(c.indexOf('data-testid="quiz-result"') < c.indexOf('<form'), 'result before the form');
  assert.ok(c.includes("fetch(\"/api/quiz-lead\""));
  assert.ok(c.includes('<MetaPixel lang={lang} />'));
  const r = fs.readFileSync('app/api/quiz-lead/route.ts', 'utf8');
  assert.ok(/const answers = parseAnswers\(body\.answers, lang\);/.test(r) && /const result = resultOf\(answers\);/.test(r), 'the server recomputes the result');
  assert.ok(!/sendWhatsApp\(phone|to: phone/.test(r), 'nothing is sent to the lead');
  assert.ok(fs.existsSync('supabase/migrations/pending/add_quiz_leads_2026-12-21.sql'));
});

ok('reachable: two pages, sitemap, pixel paths, the address reserved', () => {
  assert.deepEqual(QUIZ_PATH, { he: '/bdika', ar: '/bdika/ar' });
  assert.ok(fs.existsSync('app/bdika/page.tsx') && fs.existsSync('app/bdika/ar/page.tsx'));
  const sm = fs.readFileSync('app/sitemap.ts', 'utf8');
  assert.ok(sm.includes("['/bdika', 0.7]") && sm.includes("['/bdika/ar', 0.6]"));
  assert.ok((META_PIXEL_PATHS as readonly string[]).includes('/bdika') && (META_PIXEL_PATHS as readonly string[]).includes('/bdika/ar'));
  assert.ok(RESERVED_SLUGS.has('bdika'));
  // /bdika/ar has two segments, so the one-segment landing rule does not cover it: without the prefix it answered 307 -> /login
  assert.match(fs.readFileSync('lib/supabase/middleware.ts', 'utf8'), /^\s*'\/bdika',/m, '/bdika must be a public prefix in the middleware');
});

console.log(`clinic-quiz: ${n} ok`);
