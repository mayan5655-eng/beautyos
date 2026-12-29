// Smart Gap Autopilot, part 1 (lib/gapFinder.ts): which free time is a gap worth offering. Pure: plain arrays, a fixed clock.
import assert from 'node:assert/strict';
import { findGaps, freeRanges, shortestService, slotStillFree, israelNow } from './lib/gapFinder.ts';

let passed = 0;
const t = (name: string, fn: () => void) => { try { fn(); passed++; } catch (e) { console.error('FAIL', name); throw e; } };

// Monday 4 Jan 2027, 10:00 in Israel (UTC+2 in winter).
const NOW = new Date('2027-01-04T08:00:00Z');
const H = (o: number, c: number) => ({ open: o, close: c });
const settings = { business_hours: { 0: H(9, 17), 1: H(9, 17), 2: H(9, 17), 3: H(9, 17), 4: H(9, 17), 5: null, 6: null }, branding: {} };
const services = [
  { name: 'לק ג׳ל', duration: 60, buffer_minutes: 15, active: true },
  { name: 'פדיקור', duration: 45, buffer_minutes: 0, active: true },
  { name: 'ישן', duration: 20, buffer_minutes: 0, active: false },
];
const base = { settings, practitioners: [null], services, now: NOW, closedOn: () => false };
const on = (gaps: ReturnType<typeof findGaps>, date: string) => gaps.filter((g) => g.date === date).map((g) => [g.startMinute, g.endMinute]);

t('israel clock', () => assert.deepEqual(israelNow(NOW), { day: '2027-01-04', minute: 600 }));
t('shortest active service, buffer included; archived ones ignored', () => {
  assert.equal(shortestService(services), 45);
  assert.equal(shortestService([{ name: 'x', duration: 30, buffer_minutes: null, active: true }], 10), 40, 'the business default buffer');
  assert.equal(shortestService([]), null);
});
t('freeRanges', () => {
  assert.deepEqual(freeRanges(540, 1020, []), [[540, 1020]]);
  assert.deepEqual(freeRanges(540, 1020, [[600, 660], [650, 700]]), [[540, 600], [700, 1020]]);
  assert.deepEqual(freeRanges(540, 1020, [[500, 1100]]), []);
});

t('an empty week: from 24 hours ahead to 7 days, only open days', () => {
  const g = findGaps({ ...base, appointments: [] });
  // Tuesday starts at 10:00 (24 hours from now), not at 09:00.
  assert.deepEqual(on(g, '2027-01-05'), [[600, 1020]]);
  assert.deepEqual(on(g, '2027-01-06'), [[540, 1020]]);
  assert.deepEqual(on(g, '2027-01-08'), [], 'Friday: closed');
  assert.deepEqual(on(g, '2027-01-09'), [], 'Saturday: closed');
  assert.deepEqual(on(g, '2027-01-04'), [], 'today is under 24 hours');
  assert.deepEqual(on(g, '2027-01-11'), [[540, 1020]], 'next Monday 09:00 starts inside 7 days');
  assert.deepEqual(on(g, '2027-01-12'), [], 'past 7 days');
  assert.ok(g.every((x) => x.staffId === null));
});

t('appointments take their time plus their buffer', () => {
  const appts = [{ date: '2027-01-06', start_minute: 720, duration: 60, service: 'לק ג׳ל', confirmation_status: 'confirmed' }];
  assert.deepEqual(on(findGaps({ ...base, appointments: appts }), '2027-01-06'), [[540, 720], [795, 1020]]);
});
t('a stored buffer longer than the service buffer wins', () => {
  const appts = [{ date: '2027-01-06', start_minute: 720, duration: 60, service: 'לק ג׳ל', buffer_minutes: 30, confirmation_status: 'confirmed' }];
  assert.deepEqual(on(findGaps({ ...base, appointments: appts }), '2027-01-06'), [[540, 720], [810, 1020]]);
});
t('cancelled appointments free their time', () => {
  const appts = [{ date: '2027-01-06', start_minute: 720, duration: 60, service: 'פדיקור', confirmation_status: 'cancelled' }];
  assert.deepEqual(on(findGaps({ ...base, appointments: appts }), '2027-01-06'), [[540, 1020]]);
});
t('a personal block and a pending hold (deposit or claim) are busy', () => {
  const appts = [
    { date: '2027-01-06', start_minute: 540, duration: 120, kind: 'personal', service: 'חסימה', confirmation_status: 'confirmed' },
    { date: '2027-01-06', start_minute: 900, duration: 45, service: 'פדיקור', confirmation_status: 'pending' },
  ];
  assert.deepEqual(on(findGaps({ ...base, appointments: appts }), '2027-01-06'), [[660, 900], [945, 1020]]);
});
t('a slot already out in a live offer is not offered again', () => {
  const offered = [{ slot_date: '2027-01-06', slot_start_minute: 600, duration: 60, service: 'לק ג׳ל' }];
  assert.deepEqual(on(findGaps({ ...base, appointments: [], offered }), '2027-01-06'), [[540, 600], [675, 1020]]);
});
t('a gap shorter than the shortest treatment is not a gap', () => {
  const appts = [
    { date: '2027-01-06', start_minute: 540, duration: 180, service: 'x', confirmation_status: 'confirmed' },
    { date: '2027-01-06', start_minute: 750, duration: 270, service: 'x', confirmation_status: 'confirmed' },
  ];
  assert.deepEqual(on(findGaps({ ...base, appointments: appts }), '2027-01-06'), [], '12:00-12:30 is 30 minutes, under 45');
});
t('a gap start is rounded up to 5 minutes', () => {
  const appts = [{ date: '2027-01-06', start_minute: 540, duration: 62, service: 'x', confirmation_status: 'confirmed' }];
  assert.equal(on(findGaps({ ...base, appointments: appts }), '2027-01-06')[0][0], 605);
});
t('holiday: a closed day has no gaps (her own rule by default)', () => {
  const g = findGaps({ ...base, appointments: [], closedOn: (d) => d === '2027-01-06' });
  assert.deepEqual(on(g, '2027-01-06'), []);
  assert.ok(on(g, '2027-01-07').length > 0);
});
t('her lunch break is busy (the owner\'s)', () => {
  const s2 = { ...settings, branding: { lunch_break: { on: true, start_minute: 780, minutes: 30 } } };
  assert.deepEqual(on(findGaps({ ...base, settings: s2, appointments: [] }), '2027-01-06'), [[540, 780], [810, 1020]]);
});
t('no active treatment: nothing to offer', () => {
  assert.deepEqual(findGaps({ ...base, services: [{ name: 'x', duration: 30, active: false }], appointments: [] }), []);
});
t('team: each person by her own hours and her own appointments', () => {
  const owner = { id: 'o1', name: 'מאיה', color: '', active: true, is_owner: true, hours: null, services: null, sort_order: 0 };
  const dana = { id: 'd1', name: 'דנה', color: '', active: true, is_owner: false, hours: { 3: H(12, 16) }, services: ['פדיקור'], sort_order: 1 };
  const appts = [{ date: '2027-01-06', start_minute: 540, duration: 480, service: 'x', staff_id: null, confirmation_status: 'confirmed' }];
  const g = findGaps({ ...base, practitioners: [owner, dana], appointments: appts });
  const wed = g.filter((x) => x.date === '2027-01-06');
  assert.ok(wed.every((x) => x.staffId === 'd1'), 'the owner is fully booked, Dana is free');
  assert.deepEqual(wed.map((x) => [x.startMinute, x.endMinute]), [[720, 960]], 'Dana on her own hours');
  assert.ok(g.some((x) => x.date === '2027-01-07' && x.staffId === null), 'the owner has Thursday');
});

t('slotStillFree: the send route\'s re-check', () => {
  const appts = [{ date: '2027-01-06', start_minute: 720, duration: 60, service: 'לק ג׳ל', confirmation_status: 'confirmed' }];
  const q = { settings, p: null, services, date: '2027-01-06', duration: 60, service: 'לק ג׳ל', closedOn: () => false };
  assert.equal(slotStillFree({ ...q, appointments: appts, start: 600 }), true, '10:00-11:15 is free');
  assert.equal(slotStillFree({ ...q, appointments: appts, start: 660 }), false, '11:00 + 60 + 15 runs into 12:00');
  assert.equal(slotStillFree({ ...q, appointments: appts, start: 960 }), false, 'past closing with the buffer');
  assert.equal(slotStillFree({ ...q, appointments: [], start: 600, date: '2027-01-08' }), false, 'Friday: closed');
  assert.equal(slotStillFree({ ...q, appointments: [{ ...appts[0], confirmation_status: 'cancelled' }], start: 690 }), true);
});

console.log(`test-gap-finder: passed ${passed} failed 0`);
