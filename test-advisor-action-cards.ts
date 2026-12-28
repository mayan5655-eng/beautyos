// The business advisor's action cards (lib/advisor/actionCards.ts, lib/advisor/messagesStore.ts, app/AdvisorActionCards.jsx):
//   * the block is parsed and validated against an allowlist: four kinds, a fixed set of screens, short plain texts; the target is
//     built on the server from the kind (the model never chooses a link, a message or a phone); everything else is dropped
//   * the marker and the block never reach the text she watches stream in, or the saved answer
//   * counts come from the screens' own rules; an empty list drops its card; an unknown count leaves the card without a number
//   * advisor_messages.cards missing (migration not run): the history still loads and the answer is still saved
//   * the component never sends: it only calls onOpen(kind, card), and is not wired into beautyos.jsx here
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  CARDS_MARKER, CardStreamFilter, parseCardsBlock, splitAnswer, validateCards, withCounts, OPEN_SCREEN_TABS, GAP_QUEUE_PATH,
} from './lib/advisor/actionCards.ts';
import { readAdvisorHistory, insertAssistantMessage } from './lib/advisor/messagesStore.ts';

let n = 0;
const ok = async (name: string, fn: () => void | Promise<void>) => { await fn(); n++; console.log('ok -', name); };

await ok('the allowlist: four kinds, targets built here, open_screen only to an allowed tab', () => {
  const cards = validateCards([
    { kind: 'winback', title: 'להחזיר לקוחות רדומות', reason: '14 לקוחות לא הגיעו 60+ יום', url: 'https://evil.example', message: 'שלום!', phone: '0501234567' },
    { kind: 'rebook', title: 'תזכורת לתור הבא', reason: 'יש לקוחות שהגיע זמנן' },
    { kind: 'open_screen', title: 'לפתוח את היומן', tab: 'calendar' },
  ]);
  assert.equal(cards.length, 3);
  assert.deepEqual(cards[0], { kind: 'winback', title: 'להחזיר לקוחות רדומות', reason: '14 לקוחות לא הגיעו 60+ יום', target: { tab: 'clients', modal: 'lapsed' } });
  assert.deepEqual(cards[1].target, { tab: 'settings', settingsGroup: 'messages' });
  assert.deepEqual(cards[2].target, { tab: 'calendar' });
  assert.ok(!JSON.stringify(cards).includes('evil') && !JSON.stringify(cards).includes('0501234567'), 'extra properties never pass');
});

await ok('dropped: unknown kinds, tabs outside the list, no title, links in text, duplicates, past 3', () => {
  assert.deepEqual(validateCards([{ kind: 'send_whatsapp', title: 'לשלוח לכולן' }]), []);
  assert.deepEqual(validateCards([{ kind: 'open_screen', title: 'הגדרות', tab: 'settings' }]), []);
  assert.deepEqual(validateCards([{ kind: 'open_screen', title: 'קהילה', tab: 'community' }]), []);
  assert.deepEqual(validateCards([{ kind: 'open_screen', title: 'x', tab: 'javascript:alert(1)' }]), []);
  assert.deepEqual(validateCards([{ kind: 'winback' }, { kind: 'winback', title: '' }, { kind: 'winback', title: 7 }]), []);
  assert.deepEqual(validateCards([{ kind: 'winback', title: 'ראו https://x.co' }]), []);
  assert.equal(validateCards([{ kind: 'winback', title: 'אחת' }, { kind: 'winback', title: 'שתיים' }]).length, 1);
  const many = OPEN_SCREEN_TABS.map((tab) => ({ kind: 'open_screen', title: `מסך ${tab}`, tab }));
  assert.equal(validateCards(many).length, 3);
  assert.deepEqual(validateCards('not an array'), []);
  assert.deepEqual(validateCards(null), []);
  assert.deepEqual(validateCards([null, 5, 'x', []]), []);
});

await ok('texts are plain and bounded', () => {
  const [c] = validateCards([{ kind: 'winback', title: '<b>**להחזיר**</b>\u202E לקוחות' + 'א'.repeat(200), reason: 'ב'.repeat(500) }]);
  assert.doesNotMatch(c.title, /[<>*\u202E]/);
  assert.ok(c.title.length <= 60 && c.reason.length <= 180);
  // { cards: [...] } is accepted too.
  assert.equal(validateCards({ cards: [{ kind: 'gap_fill', title: 'למלא חורים' }] }).length, 1);
});

await ok('gap_fill: the calendar until the queue exists, then the queue', () => {
  assert.deepEqual(validateCards([{ kind: 'gap_fill', title: 'למלא חורים' }])[0].target, { tab: 'calendar' });
  assert.deepEqual(validateCards([{ kind: 'gap_fill', title: 'למלא חורים' }], { gapQueueAvailable: true })[0].target, { tab: 'calendar', queue: GAP_QUEUE_PATH });
});

await ok('parsing: a code fence, words around it, broken JSON', () => {
  assert.deepEqual(parseCardsBlock('\n```json\n[{"kind":"winback","title":"x"}]\n```'), [{ kind: 'winback', title: 'x' }]);
  assert.equal(parseCardsBlock('[{"kind": "winback", '), null);
  assert.equal(parseCardsBlock('אין כרטיסים'), null);
});

await ok('splitAnswer strips the marker and the block from the text she reads', () => {
  const full = `הנה התוכנית:\n- להחזיר לקוחות\n${CARDS_MARKER}\n[{"kind":"winback","title":"להחזיר לקוחות","reason":"14 רדומות"}]`;
  const r = splitAnswer(full);
  assert.equal(r.text, 'הנה התוכנית:\n- להחזיר לקוחות');
  assert.equal(r.cards.length, 1);
  // No marker: the answer as it was, no cards.
  assert.deepEqual(splitAnswer('  תשובה רגילה  '), { text: 'תשובה רגילה', cards: [] });
  // A broken block: still stripped, no cards.
  assert.deepEqual(splitAnswer(`תשובה\n${CARDS_MARKER}\n[{oops`), { text: 'תשובה', cards: [] });
});

await ok('the stream never shows the marker or the block, even when the marker is split across chunks', () => {
  const full = `שלום, הנה מה לעשות.\nצעד ראשון [[ב]] סוגריים.\n${CARDS_MARKER}\n[{"kind":"winback","title":"x"}]`;
  for (const size of [1, 2, 3, 5, 7, 13, 1000]) {
    const f = new CardStreamFilter();
    let shown = '';
    for (let i = 0; i < full.length; i += size) shown += f.push(full.slice(i, i + size));
    shown += f.flush();
    assert.equal(shown, full.slice(0, full.indexOf(CARDS_MARKER)), `chunk ${size}`);
  }
  // A false alarm ("[[K" that is not the marker) is shown in the end.
  const f = new CardStreamFilter();
  let s = f.push('טקסט [[K');
  s += f.push('');
  s += f.flush();
  assert.equal(s, 'טקסט [[K');
});

await ok('counts: from the counters, once per kind; empty list drops the card; unknown leaves it without a number', async () => {
  const cards = validateCards([
    { kind: 'winback', title: 'להחזיר רדומות' }, { kind: 'rebook', title: 'תור הבא' }, { kind: 'open_screen', title: 'יומן', tab: 'calendar' },
  ]);
  let wb = 0;
  const out = await withCounts(cards, { winback: async () => { wb++; return 14; }, rebook: async () => 0 });
  assert.equal(wb, 1);
  assert.deepEqual(out.map((c) => [c.kind, c.count]), [['winback', 14], ['open_screen', undefined]]);
  const unknown = await withCounts(cards, { winback: async () => null, rebook: async () => { throw new Error('db'); } });
  assert.deepEqual(unknown.map((c) => [c.kind, c.count]), [['winback', undefined], ['rebook', undefined], ['open_screen', undefined]]);
  // No winback / rebook card: no counter runs at all.
  let ran = false;
  await withCounts(validateCards([{ kind: 'gap_fill', title: 'חורים' }]), { winback: async () => { ran = true; return 1; } });
  assert.equal(ran, false);
});

// ── Degrade: the cards column missing ───────────────────────────────────────────────────────────────────────────────────────
const MISSING = { code: 'PGRST204', message: "Could not find the 'cards' column of 'advisor_messages' in the schema cache" };
function fakeDb({ hasCards }: { hasCards: boolean }) {
  const inserts: any[] = [];
  const selects: string[] = [];
  const db = {
    from(_t: string) {
      return {
        insert: async (row: any) => {
          if ('cards' in row && !hasCards) return { error: MISSING };
          inserts.push(row);
          return { error: null };
        },
        select(cols: string) {
          selects.push(cols);
          const q: any = { eq: () => q, order: () => q, limit: async () => (cols.includes('cards') && !hasCards ? { data: null, error: MISSING } : { data: [{ id: 1, role: 'assistant', content: 'x' }], error: null }) };
          return q;
        },
      };
    },
  };
  return { db, inserts, selects };
}
const T = '00000000-0000-0000-0000-00000000test';
const someCards = validateCards([{ kind: 'winback', title: 'להחזיר רדומות' }]);

await ok('column present: the answer is saved with its cards, and the history reads them', async () => {
  const w = fakeDb({ hasCards: true });
  const r = await insertAssistantMessage(w.db, T, 'תשובה', someCards);
  assert.deepEqual(r, { error: null, cardsSaved: true });
  assert.deepEqual(w.inserts[0].cards, someCards);
  const h = await readAdvisorHistory(w.db, T);
  assert.equal(h.error, null);
  assert.deepEqual(w.selects, ['id, role, content, created_at, cards']);
});

await ok('column missing: the answer is still saved (without cards), and the history still loads', async () => {
  const w = fakeDb({ hasCards: false });
  const r = await insertAssistantMessage(w.db, T, 'תשובה', someCards);
  assert.deepEqual(r, { error: null, cardsSaved: false });
  assert.deepEqual(w.inserts, [{ tenant_id: T, role: 'assistant', content: 'תשובה' }]);
  const h = await readAdvisorHistory(w.db, T);
  assert.equal(h.error, null);
  assert.equal(h.data?.length, 1);
  assert.deepEqual(w.selects, ['id, role, content, created_at, cards', 'id, role, content, created_at']);
  // No cards: one plain insert, never the cards column.
  const w2 = fakeDb({ hasCards: false });
  await insertAssistantMessage(w2.db, T, 'תשובה', []);
  assert.equal(w2.inserts.length, 1);
});

await ok('the route: filter on the stream, cards stripped before saving, cards in the done event', () => {
  const src = fs.readFileSync('app/api/advisor/route.ts', 'utf8');
  assert.match(src, /const show = filter\.push\(text\)/);
  assert.doesNotMatch(src, /controller\.enqueue\(line\(\{ t: 'd', x: text \}\)\)/, 'raw deltas are never streamed');
  assert.match(src, /splitAnswer\(full, /);
  assert.match(src, /insertAssistantMessage\(supabase, tenantId, reply, cards\)/);
  assert.match(src, /t: 'done', \.\.\.\(cards\.length \? \{ cards \} : \{\}\)/);
  assert.match(src, /\$\{CARDS_INSTRUCTION\}`/, 'the instruction is in the cached system text');
  assert.match(fs.readFileSync('supabase/migrations/advisor_messages_cards_2026-12-28.sql', 'utf8'), /^-- STATUS: (WRITTEN, NOT RUN|APPLIED [^\n]*)\n[\s\S]*add column if not exists cards jsonb/);
});

await ok('the component never sends, only opens through onOpen, and is not wired into beautyos.jsx here', () => {
  const ui = fs.readFileSync('app/AdvisorActionCards.jsx', 'utf8');
  const code = ui.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n'); // the code, without its header comment
  assert.doesNotMatch(code, /fetch\(|\/api\/|supabase|sendWhats|wa\.me|XMLHttpRequest/);
  assert.match(ui, /onClick=\{\(\) => onOpen\(c\.kind, c\)\}/);
  assert.match(ui, /if \(typeof onOpen !== "function"/, 'no handler, no buttons');
  assert.match(ui, /isDemo \? (tr\()?"בתצוגה לא נשלח כלום/);
});

console.log(`\n${n} passed`);
