// Map 2026-12-28, round 5: Back closes sheets, empty states with a real next step, consent copy that says what it means.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rd = (p: string) => readFileSync(p, { encoding: 'utf8', raw: true } as never) as unknown as string;
let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };

ok('Back closes the open sheet (one history entry per opening, refused while busy, serialised with a closing sheet)', () => {
  const s = rd('app/Sheet.tsx');
  assert.match(s, /window\.history\.pushState\(mark, '', window\.location\.href\)/, 'same address: screen links see no change');
  assert.match(s, /if \(busyRef\.current\) \{ window\.history\.pushState\(mark/);
  assert.match(s, /if \(backPending\) backPending\.then\(start\); else start\(\);/);
  assert.match(s, /kalmeaSheet === id\) \{\n\s+backPending = new Promise/);
  assert.match(s, /\}, \[open\]\);/, 'pushed once per opening, not per render');
});

ok('empty states: the primary step is a real button in the action colour', () => {
  const app = rd('app/beautyos.jsx');
  assert.equal((app.match(/<EmptyState [^>]*primaryBg=\{actionBg\}/g) || []).length, (app.match(/<EmptyState /g) || []).length);
  assert.match(rd('app/EmptyState.jsx'), /background: primaryBg \|\| accent/);
  const card = rd('app/MyDayCard.jsx');
  assert.match(card, /data-testid="my-day-new" style=\{\{ \.\.\.btn, marginTop: 6 \}\}/);
  assert.match(card, /background: "var\(--action\)", color: "var\(--action-contrast\)"/);
});

ok('booking consent: whole sentences, marketing marked optional with how to stop', () => {
  const b = rd('app/BookingPage.jsx');
  assert.match(b, /tr\("אני מאשרת שהשם והטלפון שלי יישמרו אצל \{0\} לצורך ניהול התור, ושאקבל עליו הודעות בוואטסאפ\."/);
  assert.match(b, /tr\("מקדמה של ₪\{0\} לתיאום התור", \[bookingRules\.depositAmount\]\)/);
  assert.match(b, /tr\("אפשר לבטל עד \{0\} שעות לפני התור\.", \[bookingRules\.cancelWindowHours\]\)/);
  assert.match(b, /<b>\{tr\("לא חובה:"\)\}<\/b> \{tr\("אשמח לקבל עדכונים ומבצעים"\)\}/);
  assert.match(b, /תזכורות לתורים ימשיכו להגיע/);
  assert.ok(!b.includes('{tr("אני מאשרת שהשם והטלפון שלי יישמרו אצל")}'));
});

console.log(`map round 5: ${n} passed`);
