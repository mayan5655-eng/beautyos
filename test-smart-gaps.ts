// Stage 4 (2026-12-28): Smart Gap - never-booked time in the coming week, and who may be offered it (canMarket only).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freeWindows, findSmartGaps, gapSuggestions, gapLabelHe, gapMessageHe } from './lib/smartGaps.ts';
import { withMarketingFooter, withAdLabel, MARKETING_FOOTER, AD_LABEL } from './lib/marketingConsent.js';

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };
const raw = (p: string) => readFileSync(p, { encoding: 'utf8', raw: true } as never) as unknown as string;

// Monday 2026-12-28 08:00 local. Hours: Sun-Thu 9-18 via the legacy fields.
const NOW = new Date(2026, 11, 28, 8, 0);
const HOURS = { working_hours_start: 9, working_hours_end: 18, working_days: '0,1,2,3,4' };

ok('freeWindows: busy ranges taken out, overlaps merged, edges clipped', () => {
  assert.deepEqual(freeWindows(540, 1080, []), [[540, 1080]]);
  assert.deepEqual(freeWindows(540, 1080, [[600, 660], [630, 700], [1000, 1200]]), [[540, 600], [700, 1000]]);
  assert.deepEqual(freeWindows(540, 1080, [[500, 1100]]), []);
});

ok('a day full of appointments has no gap; an empty open day is one gap; closed days are skipped', () => {
  const full = [{ date: '2026-12-28', start_minute: 540, duration: 540 }];
  const gaps = findSmartGaps(full, HOURS, NOW, { daysAhead: 2 });
  assert.deepEqual(gaps, [{ date: '2026-12-29', start: 540, end: 1080, minutes: 540 }]);
  const friday = findSmartGaps([], HOURS, new Date(2027, 0, 1, 8, 0), { daysAhead: 2 });
  assert.equal(friday.length, 0, 'Friday and Saturday are closed in these hours');
});

ok('buffer and lunch are busy; a window shorter than her shortest treatment is not a gap', () => {
  const appts = [
    { date: '2026-12-28', start_minute: 540, duration: 60, buffer_minutes: 15 },   // 9:00-10:00 +15
    { date: '2026-12-28', start_minute: 630, duration: 150 },                       // 10:30-13:00
    { date: '2026-12-28', start_minute: 810, duration: 270 },                       // 13:30-18:00
  ];
  const gaps = findSmartGaps(appts, HOURS, NOW, { daysAhead: 1, minMinutes: 30 });
  assert.deepEqual(gaps.map((g) => [g.start, g.end]), [[780, 810]], '10:15-10:30 is too short; 13:00-13:30 is a gap');
  const withLunch = findSmartGaps(appts, HOURS, NOW, { daysAhead: 1, minMinutes: 30, lunch: { startMinute: 780, minutes: 30 } });
  assert.deepEqual(withLunch, []);
});

ok('a window that touches a cancelled appointment is a cancellation gap: left to the gap-fill', () => {
  const appts = [
    { date: '2026-12-28', start_minute: 540, duration: 240 },
    { date: '2026-12-28', start_minute: 780, duration: 60, confirmation_status: 'cancelled' },
    { date: '2026-12-28', start_minute: 900, duration: 180 },
  ];
  assert.deepEqual(findSmartGaps(appts, HOURS, NOW, { daysAhead: 1 }), []);
});

ok('today starts at the next quarter hour, never in the past', () => {
  const gaps = findSmartGaps([], HOURS, new Date(2026, 11, 28, 14, 7), { daysAhead: 1 });
  assert.deepEqual(gaps.map((g) => [g.start, g.end]), [[855, 1080]]);
});

ok('personal blocks are busy too (her time is not a gap)', () => {
  const appts = [{ date: '2026-12-28', start_minute: 540, duration: 540, kind: 'personal' }];
  assert.deepEqual(findSmartGaps(appts, HOURS, NOW, { daysAhead: 1 }), []);
});

ok('suggestions: consent only, never opted out, with a phone, not booked ahead, 21-180 days away, longest first', () => {
  const clients = [
    { id: 1, name: 'רונית כהן', phone: '0501111111', marketing_consent: true },
    { id: 2, name: 'דנה', phone: '0502222222', marketing_consent: false },
    { id: 3, name: 'מיכל', phone: '0503333333', marketing_consent: true, marketing_opted_out_at: '2026-10-01' },
    { id: 4, name: 'יעל', phone: '', marketing_consent: true },
    { id: 5, name: 'נועה', phone: '0505555555', marketing_consent: true },
    { id: 6, name: 'שירה', phone: '0506666666', marketing_consent: true },
    { id: 7, name: 'ליאת', phone: '0507777777', marketing_consent: true },
  ];
  const last = new Map([['1', '2026-11-01'], ['2', '2026-10-01'], ['3', '2026-10-01'], ['4', '2026-10-01'], ['5', '2026-12-20'], ['6', '2026-09-01'], ['7', '2026-10-01']]);
  const s = gapSuggestions(clients, last, new Set(['7']), NOW);
  assert.deepEqual(s.map((c) => c.id), [6, 1], 'no consent, opted out, no phone, too recent and booked-ahead are all out');
  assert.equal(s[0].daysAway, 118);
});

ok('the message is warm, names her client, carries the footer and the ad label', () => {
  const g = { date: '2026-12-29', start: 840, end: 960, minutes: 120 };
  assert.equal(gapLabelHe(g, NOW), 'מחר 14:00-16:00');
  const msg = withAdLabel(withMarketingFooter(gapMessageHe('רונית', 'סטודיו נועה', g, NOW)));
  assert.match(msg, /היי רונית! 🌸/);
  assert.match(msg, /יש לי מקום פנוי מחר בשעה 14:00/);
  assert.ok(msg.includes(MARKETING_FOOTER));
  assert.ok(msg.startsWith(AD_LABEL));
  assert.doesNotMatch(msg, /₪|הנחה/, 'no price, no discount promise');
});

ok('the advisor shows the cards; nothing is sent by the server', () => {
  const app = raw('app/beautyos.jsx');
  assert.match(app, /\{historyReady&&<SmartGapCards /);
  const cards = raw('app/SmartGapCards.jsx');
  assert.match(cards, /waMsgLink\(c\.phone, msg\)/);
  assert.doesNotMatch(cards, /fetch\(/, 'no route call: her own WhatsApp only');
  assert.match(cards, /canMarket\(c\) && c\.phone/);
});

console.log(`\n${n} passed`);
