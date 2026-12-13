// test-protocol-book.ts
//
// The Protocol Book ("ספר הפרוטוקולים", /dashboard/protocols):
//   * access: foundations + protocols 1-10 open to everyone; chapters 11+ locked unless unlocked; fails CLOSED on any read error
//   * a locked protocol's content never reaches the page list or the client props
//   * the locked-page CTA opens WhatsApp to the right number with the exact Hebrew text
//   * SECURITY (static half): the migration keeps protocol_book_unlocked away from the browser roles (column revoke + trigger),
//     is idempotent, has a rollback, and NO code in app/ components/ lib/ writes the flag. The live half runs against a real
//     throwaway Postgres: supabase/tests/protocol_book_unlocked_security.sql.
//   * not shown while not active: no content -> the "עוד" entry renders nothing and the page calls notFound() first
//   * the menu's tiny ready flag equals bookReady(BOOK) (so the menu never disagrees with the page)
//   * equipment rule: no power / energy / depth numbers anywhere in the book's text
//   * treatment_protocols is not touched by any of it
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { BOOK, bookReady, LANGS, LANG_DIR, type Book, type Protocol, type L } from './lib/protocol-book/content.ts';
import {
  FREE_PROTOCOLS, protocolOpen, chapterOpen, buildPages, openProtocols, readUnlocked, unlockWhatsappUrl,
  UNLOCK_WHATSAPP_NUMBER, UNLOCK_WHATSAPP_TEXT,
} from './lib/protocol-book/access.ts';
import { PROTOCOL_BOOK_READY } from './lib/protocol-book/ready.ts';

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };
const l = (s: string): L => ({ he: s, ar: s, en: s });

// A fixture book: 12 chapters, one protocol each (protocol N in chapter N), 2 foundations.
const proto = (num: number): Protocol => ({
  number: num, id: `p${num}`, chapter: num, title: l(`פרוטוקול ${num}`), intro: l('i'),
  map: { kind: 'face', zones: ['cheeks'] }, steps: [{ icon: 'cleanse', title: l('s'), text: l('SECRET-' + num) }],
  contraindications: [l('c')], aftercare: [l('a')],
});
const FIX: Book = {
  ...BOOK,
  title: l('ספר'),
  chapters: Array.from({ length: 21 }, (_, i) => ({ number: i + 1, title: l(`פרק ${i + 1}`) })),
  foundations: [
    { id: 'f1', drawing: 'skin-layers', title: l('f1'), paragraphs: [l('x')], labels: [l('a')] },
    { id: 'f2', drawing: 'treatment-depth', title: l('f2'), paragraphs: [l('x')], labels: [l('a')] },
  ],
  protocols: Array.from({ length: 12 }, (_, i) => proto(i + 1)),
};

ok('protocols 1-10 are free, 11+ locked; everything open when unlocked', () => {
  assert.equal(FREE_PROTOCOLS, 10);
  for (let i = 1; i <= 10; i++) assert.equal(protocolOpen({ number: i, chapter: i }, false), true);
  assert.equal(protocolOpen({ number: 11, chapter: 11 }, false), false);
  assert.equal(protocolOpen({ number: 12, chapter: 12 }, true), true);
  assert.equal(chapterOpen(10, false), true);
  assert.equal(chapterOpen(11, false), false);
  assert.equal(chapterOpen(21, true), true);
});

ok('a free number placed in a locked chapter stays locked (no leak by mis-numbering)', () => {
  assert.equal(protocolOpen({ number: 3, chapter: 14 }, false), false);
});

ok('readUnlocked fails CLOSED', () => {
  assert.equal(readUnlocked({ data: { protocol_book_unlocked: true }, error: null }), true);
  assert.equal(readUnlocked({ data: { protocol_book_unlocked: false } }), false);
  assert.equal(readUnlocked({ data: { protocol_book_unlocked: 'true' } }), false);
  assert.equal(readUnlocked({ data: null, error: null }), false);
  assert.equal(readUnlocked({ data: { protocol_book_unlocked: true }, error: { code: '42703' } }), false); // column not migrated
  assert.equal(readUnlocked(null), false);
});

ok('pages: cover, contents, 2 foundations, 10 protocols, then one locked page per locked chapter', () => {
  const pages = buildPages(FIX, false);
  assert.deepEqual(pages.slice(0, 4).map((p) => p.kind), ['cover', 'contents', 'foundation', 'foundation']);
  assert.equal(pages.filter((p) => p.kind === 'protocol').length, 10);
  const locked = pages.filter((p) => p.kind === 'locked').map((p) => (p as { chapter: number }).chapter);
  assert.deepEqual(locked, [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]);
  const all = buildPages(FIX, true);
  assert.equal(all.filter((p) => p.kind === 'locked').length, 0);
  assert.equal(all.filter((p) => p.kind === 'protocol').length, 12);
});

ok('a locked protocol is never sent to the browser', () => {
  const sent = openProtocols(FIX, false);
  assert.deepEqual(sent.map((p) => p.number), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.ok(!JSON.stringify(sent).includes('SECRET-11'));
  const page = readFileSync('app/dashboard/protocols/page.tsx', 'utf8');
  assert.match(page, /protocols:\s*openProtocols\(BOOK,\s*unlocked\)/);
});

ok('locked CTA: WhatsApp to 972507321978 with the exact prefilled text, and a Grow TODO', () => {
  assert.equal(UNLOCK_WHATSAPP_NUMBER, '972507321978');
  assert.equal(UNLOCK_WHATSAPP_TEXT, 'אני רוצה לפתוח את ספר הפרוטוקולים המלא');
  const u = new URL(unlockWhatsappUrl());
  assert.equal(u.origin + u.pathname, 'https://wa.me/972507321978');
  assert.equal(u.searchParams.get('text'), 'אני רוצה לפתוח את ספר הפרוטוקולים המלא');
  assert.match(readFileSync('lib/protocol-book/access.ts', 'utf8'), /TODO\(grow\)/);
  assert.match(readFileSync('components/protocol-book/ProtocolBook.tsx', 'utf8'), /TODO\(grow\)/);
});

ok('languages: he/ar RTL, en LTR; the flip and arrow keys follow the direction', () => {
  assert.deepEqual([...LANGS], ['he', 'ar', 'en']);
  assert.equal(LANG_DIR.he, 'rtl'); assert.equal(LANG_DIR.ar, 'rtl'); assert.equal(LANG_DIR.en, 'ltr');
  const c = readFileSync('components/protocol-book/ProtocolBook.tsx', 'utf8');
  assert.match(c, /prefers-reduced-motion/);
  assert.match(c, /ArrowLeft[\s\S]*dir === 'rtl'\) next\(\)/);
  assert.match(c, /onTouchStart/);
});

// ── SECURITY ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
const MIG = readFileSync('supabase/migrations/add_protocol_book_unlocked.sql', 'utf8');
const MIG_CODE = MIG.replace(/--.*$/gm, '');

ok('migration: idempotent boolean not null default false', () => {
  assert.match(MIG_CODE, /add column if not exists protocol_book_unlocked boolean not null default false/);
  assert.match(MIG_CODE, /create or replace function public\.guard_protocol_book_unlocked/);
  assert.match(MIG_CODE, /drop trigger if exists tenants_guard_protocol_book_unlocked/);
  assert.ok(readFileSync('supabase/migrations/add_protocol_book_unlocked_rollback.sql', 'utf8').includes('drop column if exists protocol_book_unlocked'));
});

ok('migration: the browser roles can never set the flag (revoke + trigger), and nothing is granted', () => {
  assert.match(MIG_CODE, /revoke update \(protocol_book_unlocked\) on public\.tenants from authenticated/);
  assert.match(MIG_CODE, /revoke update \(protocol_book_unlocked\) on public\.tenants from anon/);
  assert.match(MIG_CODE, /current_user in \('authenticated', 'anon'\)/);
  assert.match(MIG_CODE, /before insert or update of protocol_book_unlocked on public\.tenants/);
  assert.doesNotMatch(MIG_CODE, /\bgrant\b/i, 'the migration must not grant anything');
  assert.doesNotMatch(MIG_CODE, /security definer/i, 'the guard must run as the caller, not as the owner');
  assert.doesNotMatch(MIG_CODE, /treatment_protocols/);
});

ok('no code writes protocol_book_unlocked (only the SQL editor / a future service-role webhook may)', () => {
  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const f of readdirSync(dir)) {
      const p = path.join(dir, f);
      if (f === 'node_modules' || f.startsWith('.')) continue;
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(t|j)sx?$/.test(f)) {
        const s = readFileSync(p, 'utf8');
        if (/protocol_book_unlocked/.test(s) && /\.(update|upsert|insert)\s*\(/.test(s) && /protocol_book_unlocked\s*:/.test(s)) offenders.push(p);
      }
    }
  };
  for (const d of ['app', 'components', 'lib']) walk(d);
  assert.deepEqual(offenders, []);
  // The page reads it with her own session (RLS: her row only) and never writes.
  const page = readFileSync('app/dashboard/protocols/page.tsx', 'utf8');
  assert.match(page, /\.select\('protocol_book_unlocked'\)/);
  assert.doesNotMatch(page, /from\('treatment_protocols'\)/);
});

// ── Not shown while not active ─────────────────────────────────────────────────────────────────────────────────────────────
ok('the menu ready flag equals bookReady(BOOK)', () => {
  assert.equal(PROTOCOL_BOOK_READY, bookReady(BOOK));
  assert.equal(bookReady(FIX), true);
});

ok('no content -> no menu entry, and the page 404s before touching the session', () => {
  const entry = readFileSync('app/ProtocolBookNavEntry.jsx', 'utf8');
  assert.match(entry, /if \(!PROTOCOL_BOOK_READY\) return null;/);
  assert.doesNotMatch(entry, /protocol-book\/content/, 'the menu must not pull the whole book into the app bundle');
  const page = readFileSync('app/dashboard/protocols/page.tsx', 'utf8');
  const nf = page.indexOf('if (!bookReady()) notFound();');
  assert.ok(nf > 0 && nf < page.indexOf('await createClient()'));
  const app = readFileSync('app/beautyos.jsx', 'utf8');
  assert.match(app, /<ProtocolBookNavEntry onOpen=\{\(\)=>\{setShowMoreSheet\(false\);router\.push\("\/dashboard\/protocols"\);\}\}\/>/);
  // Nothing removed from the "עוד" sheet: the Academy entry and search are still there.
  assert.match(app, /<AcademyNavEntry variant="more"/);
  assert.match(app, /data-testid="more-search"/);
});

ok('equipment rule: no power / energy / depth numbers in the book text', () => {
  const text = JSON.stringify(BOOK);
  assert.doesNotMatch(text, /\d+(\.\d+)?\s*(J\/cm|J\b|W\b|mW|kHz|MHz|nm\b|mm\b|ג׳ול|ואט|מ"מ|מ״מ|מילימטר)/);
});

ok('every protocol is complete in all three languages', () => {
  const full = (s: L) => LANGS.every((g) => typeof s[g] === 'string' && s[g].trim().length > 0);
  for (const p of BOOK.protocols) {
    assert.ok(full(p.title) && full(p.intro), `protocol ${p.number} title/intro`);
    for (const s of p.steps) assert.ok(full(s.title) && full(s.text), `protocol ${p.number} step`);
    for (const c of [...p.contraindications, ...p.aftercare]) assert.ok(full(c), `protocol ${p.number} list`);
  }
  const nums = BOOK.protocols.map((p) => p.number);
  assert.equal(new Set(nums).size, nums.length, 'protocol numbers are unique');
});

console.log(`\n${n} protocol book checks passed`);
