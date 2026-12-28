// Stage 5 (2026-12-28): the protocol book as context for the advisor, under the book's own lock; her saved protocols by
// name only; the hidden stub tab never advertised. Also: the advisor's money and counts match her screens (stage 1 rule).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { protocolContextHe, glanceOf, PROTOCOL_RULES_HE } from './lib/advisorProtocols.ts';
import { protocolOpen, SAMPLE_IDS } from './lib/protocolBook.ts';
import { buildDoc, searchDocs } from './lib/protocolSearch.ts';

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };
const raw = (p: string) => readFileSync(p, { encoding: 'utf8', raw: true } as never) as unknown as string;

ok('an open protocol gives its summary and glance; a locked one only its number and title', () => {
  const txt = protocolContextHe([
    { id: 'a', number: '2.1', title: 'שיחת ייעוץ', open: true, subtitle: 'הפגישה הראשונה', glance: [['זמן', '30 דקות']], snippet: 'שואלים על תרופות' },
    { id: 'b', number: '6.4', title: 'פילינג עמוק', open: false, subtitle: 'SECRET', snippet: 'SECRET' },
  ], []);
  assert.match(txt, /פרוטוקול 2\.1 "שיחת ייעוץ" \| תקציר: הפגישה הראשונה \| במבט: זמן: 30 דקות \| הקטע הרלוונטי: שואלים על תרופות/);
  assert.match(txt, /פרוטוקול 6\.4 "פילינג עמוק": נעול בחשבון הזה/);
  assert.doesNotMatch(txt, /SECRET/, 'no paid text for a locked protocol, even if the caller passed it');
});

ok('her own protocols: brand and name, at most twenty; nothing at all is an empty string', () => {
  const own = Array.from({ length: 25 }, (_, i) => ({ brand: 'Dermalogica', name: `טיפול ${i}` }));
  const txt = protocolContextHe([], own);
  assert.equal((txt.match(/^- Dermalogica - /gm) || []).length, 20);
  assert.equal(protocolContextHe([], []), '');
});

ok('glance pairs are read defensively', () => {
  assert.deepEqual(glanceOf({ glance: [['זמן', '30'], 'x', ['a']] }), [['זמן', '30']]);
  assert.deepEqual(glanceOf(null), []);
});

ok('the rules: cite by number, nothing from a locked protocol, no invented concentrations, no "protocols" tab', () => {
  assert.match(PROTOCOL_RULES_HE, /לפי פרוטוקול 4\.2/);
  assert.match(PROTOCOL_RULES_HE, /נעול" - אל תתארי את תוכנו/);
  assert.match(PROTOCOL_RULES_HE, /לעולם אל תמציאי ריכוזים/);
  assert.match(PROTOCOL_RULES_HE, /אל תפני אותה ללשונית "פרוטוקולים"/);
});

ok('the book\'s lock: a sample is open in the free month, others are not', () => {
  assert.equal(protocolOpen(SAMPLE_IDS[0], 'sample'), true);
  assert.equal(protocolOpen('05-01-not-a-sample', 'sample'), false);
  assert.equal(protocolOpen('05-01-not-a-sample', 'full'), true);
});

ok('a real question finds a real protocol in the Hebrew book', () => {
  const doc = JSON.parse(readFileSync('data/protocol-book/he/02-01-first-consultation.json', 'utf8'));
  const hits = searchDocs([buildDoc(doc)], 'שאלון בריאות', 3);
  assert.equal(hits[0]?.id, '02-01-first-consultation');
});

ok('the advisor route: context per question (not in the cached system block), access from the session, rules in the prompt', () => {
  const src = raw('app/api/advisor/route.ts');
  assert.match(src, /const protocolContextP = protocolContextFor\(supabase, tenantId, message, answerLang\)/);
  assert.match(src, /content: protocolContext \? \[\{ type: 'text', text: protocolContext \}, \{ type: 'text', text: message \}\] : message/);
  assert.match(src, /protocolOpen\(h\.id, access \|\| 'sample'\)/, 'unknown access reads as the sample, like the book (fails closed)');
  assert.match(src, /\$\{PROTOCOL_RULES_HE\}`/);
  assert.match(raw('next.config.ts'), /'\/api\/advisor': \['\.\/data\/protocol-book\/he\/\*\.json'/);
});

ok('the advisor\'s money and counts follow the screens: voids out, Israel months, booked visits only', () => {
  const src = raw('app/api/advisor/route.ts');
  assert.match(src, /const receipts = liveReceipts\(receiptsRes\.data \|\| \[\]/);
  assert.match(src, /timeZone: 'Asia\/Jerusalem'/);
  assert.match(src, /a\.date <= weekEnd && isBookedVisit\(a\)/);
});

console.log(`\n${n} passed`);
