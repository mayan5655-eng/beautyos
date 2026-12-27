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

console.log(`audit ux/honesty 2026-12-27: ${n} passed`);
