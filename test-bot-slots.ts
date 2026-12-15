// The WhatsApp bot's free times (lib/botSlots.ts): off unless the flag AND the business list allow it; the times follow her
// hours, yom tov, notice, how far ahead, busy time and buffers exactly as /book does; the prompt is unchanged when off.
import assert from 'node:assert/strict';
import {
  botBookingEnabled, nextFreeSlots, pickService, slotsBlockHe, slotLabelHe, slotLink, addDays, weekday,
} from './lib/botSlots.ts';
import { buildSystemPrompt } from './lib/botPrompt.ts';

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };

const T = '11111111-2222-3333-4444-555555555555';
// Sunday 13 Dec 2026, 08:00 in Israel (06:00 UTC)
const NOW = new Date('2026-12-13T06:00:00Z');
// Sunday to Thursday 9-17, closed Friday and Saturday
const HOURS = { business_hours: { 0: { open: 9, close: 17 }, 1: { open: 9, close: 17 }, 2: { open: 9, close: 17 }, 3: { open: 9, close: 17 }, 4: { open: 9, close: 17 }, 5: null, 6: null } };
const SVC = { name: 'פילינג כימי', duration: 60 };

ok('flag: off by default, on only for listed businesses', () => {
  assert.equal(botBookingEnabled({}, T), false);
  assert.equal(botBookingEnabled({ BOT_BOOKING_ENABLED: '1' }, T), false);
  assert.equal(botBookingEnabled({ BOT_BOOKING_TENANTS: T }, T), false);
  assert.equal(botBookingEnabled({ BOT_BOOKING_ENABLED: '1', BOT_BOOKING_TENANTS: `x, ${T.toUpperCase()} ` }, T), true);
  assert.equal(botBookingEnabled({ BOT_BOOKING_ENABLED: '1', BOT_BOOKING_TENANTS: T }, 'other'), false);
});

ok('calendar helpers', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(weekday('2026-12-13'), 0);
});

ok('one time per day, earliest first, after the 2 hour notice', () => {
  const s = nextFreeSlots({ settings: HOURS, branding: {}, busy: [], service: SVC, now: NOW });
  assert.deepEqual(s, [{ date: '2026-12-13', start: 600 }, { date: '2026-12-14', start: 540 }, { date: '2026-12-15', start: 540 }]);
});

ok('busy time and the treatment buffer push the time later', () => {
  const busy = [{ date: '2026-12-13', start: 600, end: 720 }];
  const s = nextFreeSlots({ settings: HOURS, branding: { booking_rules: { buffer_minutes: 15 } }, busy, service: SVC, now: NOW, count: 1 });
  assert.deepEqual(s, [{ date: '2026-12-13', start: 720 }]);
  // 10:30 to 11:30 plus 15 would touch 11:45? busy starts 12:00 in this one: 10:30 fits only if it ends with its buffer by 12:00
  const s2 = nextFreeSlots({ settings: HOURS, branding: { booking_rules: { buffer_minutes: 45 } }, busy: [{ date: '2026-12-13', start: 690, end: 900 }], service: SVC, now: NOW, count: 1 });
  assert.deepEqual(s2, [{ date: '2026-12-13', start: 900 }]);
});

ok('a full day, a closed day and a treatment longer than the day are skipped', () => {
  const busy = [{ date: '2026-12-13', start: 0, end: 1440 }];
  const s = nextFreeSlots({ settings: HOURS, branding: {}, busy, service: SVC, now: NOW, count: 1 });
  assert.deepEqual(s, [{ date: '2026-12-14', start: 540 }]);
  const fri = nextFreeSlots({ settings: HOURS, branding: {}, busy: [], service: SVC, now: new Date('2026-12-17T20:00:00Z'), count: 1 });
  assert.deepEqual(fri, [{ date: '2026-12-20', start: 540 }]);
  assert.deepEqual(nextFreeSlots({ settings: HOURS, branding: {}, busy: [], service: { name: 'x', duration: 600 }, now: NOW }), []);
});

ok('her notice and how far ahead are respected', () => {
  const s = nextFreeSlots({ settings: HOURS, branding: { booking_rules: { min_notice_hours: 48, max_days_ahead: 3 } }, busy: [], service: SVC, now: NOW });
  assert.deepEqual(s, [{ date: '2026-12-15', start: 480 + 60 }, { date: '2026-12-16', start: 540 }]);
});

ok('the treatment is found in her words, longest name first, ties ask', () => {
  const services = [{ name: 'פילינג' }, { name: 'פילינג כימי' }, { name: 'גבות', active: false }, { name: 'לק ג׳ל' }];
  assert.equal(pickService(services, ['אפשר תור לפילינג כימי?'])?.name, 'פילינג כימי');
  assert.equal(pickService(services, ['תור בבקשה', 'רציתי פילינג'])?.name, 'פילינג');
  assert.equal(pickService(services, ['גבות?']), null);
  assert.equal(pickService(services, ['לק גל מחר?'])?.name, 'לק ג׳ל');
  assert.equal(pickService([{ name: 'עיסוי' }, { name: 'עיסוי' }], ['עיסוי'])?.name, 'עיסוי');
});

ok('labels and links', () => {
  assert.equal(slotLabelHe({ date: '2026-12-15', start: 870 }), 'יום שלישי 15.12 בשעה 14:30');
  const u = new URL(slotLink('https://kalmea.app/', T, 'פילינג כימי', { date: '2026-12-15', start: 870 }));
  assert.equal(u.pathname, '/book');
  assert.deepEqual([u.searchParams.get('t'), u.searchParams.get('service'), u.searchParams.get('date'), u.searchParams.get('time')], [T, 'פילינג כימי', '2026-12-15', '14:30']);
});

ok('prompt block: times, no time, no treatment', () => {
  const b = slotsBlockHe({ appUrl: 'https://kalmea.app', tenantId: T, service: SVC, slots: [{ date: '2026-12-15', start: 870 }] });
  assert.match(b, /יום שלישי 15\.12 בשעה 14:30: https:\/\/kalmea\.app\/book\?/);
  assert.match(b, /אל תציעי שום שעה אחרת/);
  assert.match(slotsBlockHe({ appUrl: 'x', tenantId: T, service: SVC, slots: [] }), /אין כרגע שעה פנויה/);
  assert.match(slotsBlockHe({ appUrl: 'x', tenantId: T, service: null, slots: [] }), /שאלי אותה לאיזה טיפול/);
});

ok('the bot prompt is unchanged when the feature is off', () => {
  const args = { settings: { business_name: 'סטודיו', ...HOURS }, services: [SVC], tenantId: T, appUrl: 'https://kalmea.app' };
  const before = buildSystemPrompt(args);
  assert.equal(buildSystemPrompt({ ...args, slotsBlock: '' }), before);
  assert.match(before, /הפני אותה לקישור הקביעה/);
  const on = buildSystemPrompt({ ...args, slotsBlock: 'שעות פנויות אמיתיות' });
  assert.match(on, /שעות פנויות אמיתיות/);
  assert.match(on, /לעולם אל תכתבי שתור נקבע/);
});

console.log(`\n${n} passed`);
