// "512 פרוטוקולים" in the app (lib/protocolBook.ts, app/api/protocol-book/[id], app/ProtocolBook512.jsx, app/BookCountdownCard.jsx):
//   * a paying business opens everything; the free month, a closed account and an unreadable row open only the 12 samples
//   * the samples exist, are varied (a different chapter each) and every one has its content on disk
//   * the API route checks the plan on the server before reading a file, and refuses ids that are not in the index
//   * no client code imports the protocol content (only the titles)
//   * the countdown card shows with 3 and 2 days left, to a trial only, and stays in the app (no WhatsApp, no email)
//   * book text: only <b>, [[term]] and {{form:id}} become markup, everything else is escaped
//   * every new word on the screens has Arabic and English
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SAMPLE_IDS, bookAccess, protocolOpen, isSample, validProtocolId, editionFor, bookHtml, bookCountdownDays, bookCountdownStorageKey, BOOK_COUNT,
} from './lib/protocolBook.ts';

const INDEX = JSON.parse(fs.readFileSync('lib/protocolBook/index.json', 'utf8')) as { chapters: Array<{ n: number; he: string; en: string | null }>; protocols: Array<{ id: string; ch: number; n: string; he: string; en: string | null }> };
let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };
const now = new Date('2026-12-15T10:00:00Z');

ok('the index has all 512 protocols, unique ids, every one with a Hebrew title and a content file', () => {
  assert.equal(INDEX.protocols.length, BOOK_COUNT);
  assert.equal(new Set(INDEX.protocols.map((p) => p.id)).size, BOOK_COUNT);
  for (const p of INDEX.protocols) {
    assert.ok(p.he && p.he.trim(), p.id);
    assert.ok(validProtocolId(p.id), p.id);
    assert.ok(fs.existsSync(path.join('data/protocol-book/he', `${p.id}.json`)), p.id);
    if (p.en) assert.ok(fs.existsSync(path.join('data/protocol-book/en', `${p.id}.json`)), p.id);
    assert.ok(INDEX.chapters.some((c) => c.n === p.ch), `chapter of ${p.id}`);
  }
});

ok('12 samples, each in the index, each from a different chapter, each with English', () => {
  assert.equal(SAMPLE_IDS.length, 12);
  const chapters = SAMPLE_IDS.map((id) => {
    const p = INDEX.protocols.find((x) => x.id === id);
    assert.ok(p, `sample ${id} is in the index`);
    assert.ok(p!.en, `sample ${id} has an English title`);
    return p!.ch;
  });
  assert.equal(new Set(chapters).size, 12, 'one sample per chapter');
});

ok('access: paying = full; trial, expired, paused and an unreadable row = sample', () => {
  assert.equal(bookAccess({ plan_status: 'active' }, now), 'full');
  assert.equal(bookAccess({ plan_status: 'trial', trial_ends_at: '2026-12-30T00:00:00Z' }, now), 'sample');
  assert.equal(bookAccess({ plan_status: 'trial', trial_ends_at: '2026-12-01T00:00:00Z' }, now), 'sample', 'elapsed trial');
  assert.equal(bookAccess({ plan_status: 'expired' }, now), 'sample');
  assert.equal(bookAccess({ plan_status: 'paused' }, now), 'sample');
  assert.equal(bookAccess(null, now), 'sample', 'fails closed');
  const locked = INDEX.protocols.find((p) => !isSample(p.id))!.id;
  assert.equal(protocolOpen(locked, 'sample'), false);
  assert.equal(protocolOpen(locked, 'full'), true);
  assert.equal(protocolOpen(SAMPLE_IDS[0], 'sample'), true);
  assert.equal(INDEX.protocols.filter((p) => protocolOpen(p.id, 'sample')).length, 12);
});

ok('ids: only "NN-NN-words" pass (no path tricks)', () => {
  for (const bad of ['../../.env', '03-01-x/../../a', '03-01-X', '3-1-a', '', null, '03-01-a.json']) assert.equal(validProtocolId(bad), false, String(bad));
  assert.equal(validProtocolId('03-01-classic-deep-cleansing'), true);
});

ok('edition: English for an English app, Hebrew for Hebrew and Arabic', () => {
  assert.equal(editionFor('en'), 'en');
  assert.equal(editionFor('he'), 'he');
  assert.equal(editionFor('ar'), 'he');
});

ok('book text: <b>, [[term]], {{form:id}} only; anything else escaped', () => {
  assert.equal(bookHtml('<b>למה:</b> [[אנמנזה]] {{form:general}}', (id) => `F-${id}`),
    '<b>למה:</b> <span class="pb-term">אנמנזה</span> <span class="pb-form">F-general</span>');
  assert.equal(bookHtml('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
  assert.equal(bookHtml('[[<script>]]'), '<span class="pb-term">&lt;script&gt;</span>');
  assert.equal(bookHtml(null), '');
});

ok('the API route reads the plan from the session business and checks access before reading any file', () => {
  const src = fs.readFileSync('app/api/protocol-book/[id]/route.ts', 'utf8');
  assert.match(src, /resolveViewer/);
  assert.match(src, /\.eq\('id', viewer\.tenantId\)/);
  assert.match(src, /IDS\.has\(id\)/);
  const check = src.indexOf('protocolOpen(id, bookAccess(row))');
  assert.ok(check > 0);
  assert.ok(src.indexOf('readFile(') > check, 'no file is read before the plan check');
  assert.match(src, /status: 403/);
  const cfg = fs.readFileSync('next.config.ts', 'utf8');
  assert.match(cfg, /outputFileTracingIncludes:.*'\/api\/protocol-book\/\[id\]': \['\.\/data\/protocol-book\/\*\*\/\*'\]/);
});

ok('no client file imports the protocol content', () => {
  for (const f of ['app/ProtocolBook512.jsx', 'app/BookCountdownCard.jsx', 'app/bookContinue.js', 'app/beautyos.jsx']) {
    assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /data\/protocol-book/, f);
  }
});

ok('countdown: 3 and 2 days left, trial only', () => {
  const end = '2026-12-18T09:00:00Z';
  assert.equal(bookCountdownDays({ status: 'trial', trialEndsAt: end, now: new Date('2026-12-15T10:00:00Z') }), 3);
  assert.equal(bookCountdownDays({ status: 'trial', trialEndsAt: end, now: new Date('2026-12-16T10:00:00Z') }), 2);
  assert.equal(bookCountdownDays({ status: 'trial', trialEndsAt: end, now: new Date('2026-12-17T10:00:00Z') }), null, '1 day left: the urgent banner speaks');
  assert.equal(bookCountdownDays({ status: 'trial', trialEndsAt: end, now: new Date('2026-12-10T10:00:00Z') }), null);
  assert.equal(bookCountdownDays({ status: 'active', trialEndsAt: end, now: new Date('2026-12-15T10:00:00Z') }), null);
  assert.equal(bookCountdownDays({ status: 'trial', trialEndsAt: null }), null);
  assert.equal(bookCountdownDays({ status: 'trial', trialEndsAt: 'nope' }), null);
  assert.notEqual(bookCountdownStorageKey('a'), bookCountdownStorageKey('b'));
});

ok('the countdown card and the book stay in the app: no WhatsApp send, no email', () => {
  for (const f of ['app/BookCountdownCard.jsx', 'app/ProtocolBook512.jsx']) {
    const s = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(s, /fetch\(["'`]\/api\/(send|whatsapp|wa-|email)/, f);
  }
});

ok('every new word has Arabic and English', () => {
  const ar = JSON.parse(fs.readFileSync('lib/i18n/strings/owner.ar.json', 'utf8'));
  const en = JSON.parse(fs.readFileSync('lib/i18n/strings/owner.en.json', 'utf8'));
  for (const f of ['app/ProtocolBook512.jsx', 'app/BookCountdownCard.jsx', 'app/bookContinue.js']) {
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/\btr\("([^"]+)"/g)) {
      assert.ok(ar[m[1]], `ar: ${m[1]}`);
      assert.ok(en[m[1]], `en: ${m[1]}`);
    }
  }
  assert.ok(ar['512 פרוטוקולים'] && en['512 פרוטוקולים']);
});

console.log(`\n${n} protocol-book trial checks passed`);
