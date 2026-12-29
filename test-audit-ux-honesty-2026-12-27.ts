// test-audit-ux-honesty-2026-12-27.ts
//
// The 2026-12-27 audit, honest copy and small UX fixes: MD-11 (no "0% commission" / "no hidden costs" overclaim), HI-15 (the
// closed screen says when reminders stop), MD-18 (a price never splits from its ₪), MD-19 (44px tap targets), LO-12 (the help
// bubble and phone numbers), MD-16 (a truncated history read is said, not hidden), MD-17 (appointments per client from one Map).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { priceHe, NBSP } from './lib/pricing.ts';
import { BLOCKED_CLIENTS_NOTE_HE, blockedClientsNoteHe } from './lib/planCopy.ts';
import SITE_AR from './lib/i18n/strings/site.ar.json' with { type: 'json' };
import SITE_EN from './lib/i18n/strings/site.en.json' with { type: 'json' };

let n = 0;
const ok = async (name: string, fn: () => unknown) => { await fn(); n++; console.log('  ok -', name); };
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

await ok('MD-11: the landing says 0% to Kalmea, not 0% at all, and makes no "no hidden costs" promise', () => {
  const v2 = src('./app/landing/LandingV2.jsx');
  const v1 = src('./app/LandingPage.jsx');
  assert.ok(!/0% עמלה\)/.test(v2) && v2.includes('0% עמלה ל-Kalmea'), 'the hero names whose commission is 0%');
  assert.ok(!/עלויות נסתרות/.test(v1), 'no "no hidden costs" promise');
  for (const t of [SITE_AR, SITE_EN] as Array<Record<string, string>>) {
    assert.ok(!Object.values(t).some((v) => /0% عمولة\)|0% commission\)|hidden costs|تكاليف مخفية/.test(v)), 'no overclaim left in the translations');
  }
  // The clearing note shows only while Grow really takes payments for every business (the same switch as the deposit claim).
  assert.match(v2, /\{claims\.deposits && <p className="pay-note"/);
  assert.match(v1, /\{claims\.deposits && <p className="sb" data-testid="price-clearing-note"/);
});

await ok('HI-15: the closed screen says reminders stop after the grace, the grace note says until when they go on', () => {
  assert.match(BLOCKED_CLIENTS_NOTE_HE, /לא נשלחות תזכורות/);
  assert.ok(!/ממשיכות לקבל תזכורות כרגיל/.test(BLOCKED_CLIENTS_NOTE_HE));
  const NOW = new Date('2026-12-20T10:00:00Z');
  const g = blockedClientsNoteHe(new Date(NOW.getTime() + 3 * 86400000), NOW);
  assert.match(g, /עד אז גם הלקוחות שכבר קבעו תור ממשיכות לקבל תזכורות/);
  assert.match(g, /והתזכורות נעצרות/);
  // The code it describes: the daily reminders skip a business whose public grace is over.
  assert.match(src('./lib/reminders/dailyReminders.js'), /closedTenantIds\(db, .*\{ grace: true/);
});

await ok('MD-18: a price is glued to its ₪ with a no-break space, and isolated inside right-to-left sentences', () => {
  assert.equal(NBSP, '\u00a0');
  assert.equal(priceHe(349), '349\u00a0₪');
  assert.equal(priceHe(349.5), '349.5\u00a0₪');
  const v2 = src('./app/landing/LandingV2.jsx');
  assert.match(v2, /const priceIso = `\\u2068\$\{price\}\\u2069`/);
  assert.ok(!/\[price\]\)/.test(v2), 'no bare price inside a sentence');
  assert.match(src('./app/LandingPage.jsx'), /<bdi>\{priceHe\(PLAN_PRICES\.launch\)\}<\/bdi>/);
});

await ok('MD-19: the small controls get a 44px hit area without a new look', () => {
  const css = src('./app/globals.css');
  assert.match(css, /\.hit44::before \{[^}]*width: max\(100%, 44px\); height: max\(100%, 44px\)/);
  const app = src('./app/beautyos.jsx');
  assert.match(app, /className="hit44" data-testid="header-leads-badge"/);
  assert.match(app, /setCalView\("day"\)\} style=\{\{[^}]*minHeight:44/);
  assert.match(app, /setCalView\("week"\)\} style=\{\{[^}]*minHeight:44/);
  assert.match(app, /setQueueDismissed\([^]*?padding:"7px 12px",minHeight:44/);
  assert.match(app, /className="hit44" onClick=\{\(\)=>toggleOffering\(o\)\}/);
  assert.match(app, /className="hit44" onClick=\{\(\)=>toggleReviewHidden\(rv\)\}/);
  assert.match(app, /<a href="\/signup" style=\{\{flexShrink:0,padding:"8px 16px",minHeight:44,/);
  for (const f of ['./app/landing/LandingV2.jsx', './app/LandingPage.jsx']) assert.match(src(f), /<Link key=\{l\} className="hit44" href=\{sitePath\("\/", l\)\}/);
});

await ok('LO-12: the help bubble does not cover the last card; phone numbers are isolated left to right', () => {
  const app = src('./app/beautyos.jsx');
  assert.match(app, /className="app-main" style=\{\{[^}]*padding:"28px 30px 80px"/);
  // The week grid moved to app/WeekGrid.jsx (2026-12-28 performance pass) with its bottom padding.
  assert.match(app, /<WeekGrid [^>]*scrollRef=\{weekScrollRef\}/);
  assert.match(src('./app/WeekGrid.jsx'), /ref=\{scrollRef\} style=\{\{[^}]*paddingBottom: 64/);
  assert.match(app, /\{client\.phone&&<><bdi dir="ltr">\{fmtPhone\(client\.phone\)\}<\/bdi>/);
  assert.match(app, /\{lead\.phone&&<><bdi dir="ltr">\{fmtPhone\(lead\.phone\)\}<\/bdi>/);
  assert.ok(!/`\$\{fmtPhone\(/.test(app), 'no phone glued into a template string');
});

await ok('MD-16: a read stopped at the ceiling leaves a notice on screen, from the boot and from both background reads', () => {
  const app = src('./app/beautyos.jsx');
  assert.match(app, /const \[truncatedReads, setTruncatedReads\] = useState\(\[\]\)/);
  assert.match(app, /if \(res\?\.truncated\) noteTruncated\(\[name\]\)/, 'loadDeferred');
  assert.match(app, /noteTruncated\(\[oa\?\.truncated && "appointments", orc\?\.truncated && "receipts", ld\?\.truncated && "leads"\]\)/, 'loadHistory');
  assert.match(app, /noteTruncated\(partialReads\.filter\(\(n\) => res\[n\]\.truncated\)\)/, 'the boot');
  assert.match(app, /truncatedReads\.length>0&&\([\s\S]{0,40}data-testid="truncated-notice"/);
});

await ok('MD-17: appointments per client come from one Map; the advisor clock lives in its own bubble', async () => {
  const app = src('./app/beautyos.jsx');
  assert.match(app, /const apptsByClient = useMemo\(/);
  assert.match(app, /const getClientAppts = \(cid\) => \(apptsByClient\.get\(String\(cid\)\) \|\| \[\]\)\.slice\(\);/);
  assert.ok(!/appointments\.filter\(a=>String\(a\.client_id\)===String\(cid\)\)/.test(app));
  // The same answer as the filter it replaced, order kept, and a fresh array each time (callers sort in place).
  const appts = [{ id: 1, client_id: 'a' }, { id: 2, client_id: 7 }, { id: 3, client_id: 'a' }, { id: 4, client_id: '7' }, { id: 5, client_id: null }];
  const m = new Map<string, typeof appts>();
  for (const a of appts) { const k = String(a.client_id); const l = m.get(k); if (l) l.push(a); else m.set(k, [a]); }
  const get = (cid: unknown) => (m.get(String(cid)) || []).slice();
  for (const cid of ['a', 7, '7', 'none', null]) assert.deepEqual(get(cid), appts.filter((a) => String(a.client_id) === String(cid)));
  assert.notEqual(get('a'), get('a'));
  assert.match(app, /function AdvisorWaitBubble\(\) \{/);
  assert.match(app, /<AdvisorWaitBubble\/>/);
  assert.ok(!/setAdvisorWaitSec\(0\)/.test(app), 'the parent no longer holds the 1s clock');
});

console.log(`audit ux/honesty 2026-12-27: ${n} passed`);
