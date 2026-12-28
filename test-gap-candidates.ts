// Smart Gap Autopilot, part 2 (lib/gapCandidates.ts): who each gap is offered to. Every hard filter alone, the order, the caps.
import assert from 'node:assert/strict';
import { pickCandidates, exclusionOf, profileOf, MAX_PER_GAP } from './lib/gapCandidates.ts';
import { phoneKey } from './lib/waitlistMatch.js';

let passed = 0;
const t = (name: string, fn: () => void) => { try { fn(); passed++; } catch (e) { console.error('FAIL', name); throw e; } };

const today = '2027-01-04'; // Monday
const gap = { date: '2027-01-06', startMinute: 600, endMinute: 720, staffId: null, length: 120 }; // Wednesday 10:00-12:00
const gap2 = { date: '2027-01-07', startMinute: 600, endMinute: 720, staffId: null, length: 120 };
const services = [
  { name: 'לק ג׳ל', duration: 60, buffer_minutes: 0, active: true },
  { name: 'פדיקור', duration: 45, buffer_minutes: 0, active: true },
  { name: 'טיפול ארוך', duration: 150, buffer_minutes: 0, active: true },
  { name: 'עיצוב', duration: 60, buffer_minutes: 0, active: true, rebook_days: 35 },
];
let n = 0;
const phone = () => `05212345${String(++n).padStart(2, '0')}`;
const client = (id: string, extra: Record<string, unknown> = {}) => ({ id, name: `לקוחה ${id}`, phone: phone(), status: 'active', marketing_consent: true, marketing_opted_out_at: null, ...extra });
const visit = (client_id: string, date: string, service = 'לק ג׳ל', start_minute = 600) => ({ client_id, date, service, start_minute, confirmation_status: 'confirmed' });
// An overdue client: gel every 21 days, last time 43 days ago.
const overdueVisits = (id: string) => [visit(id, '2026-11-01'), visit(id, '2026-11-22')];
const base = { gaps: [gap], services, today, businessDefaultDays: 35, room: 6 };

t('profile: last treatment, rhythm dates, usual time and weekday', () => {
  const p = profileOf('a', [visit('a', '2026-11-04'), visit('a', '2026-11-25'), visit('a', '2027-02-01')], today);
  assert.equal(p.lastService, 'לק ג׳ל');
  assert.equal(p.lastDate, '2026-11-25', 'a future booking is not history');
  assert.equal(p.bucket, 'morning');
  assert.equal(p.weekday, 3);
});

t('an overdue client is offered her own treatment', () => {
  const c = client('a');
  const { picks } = pickCandidates({ ...base, clients: [c], appointments: overdueVisits('a') });
  assert.equal(picks.length, 1);
  assert.equal(picks[0].reason, 'overdue');
  assert.equal(picks[0].service, 'לק ג׳ל');
  assert.equal(picks[0].duration, 60);
  assert.equal(picks[0].detail.daysSince, 43);
  assert.equal(picks[0].detail.interval, 21);
});

t('a client who is not due is not offered anything', () => {
  const { picks } = pickCandidates({ ...base, clients: [client('a')], appointments: [visit('a', '2026-12-28')] });
  assert.equal(picks.length, 0);
});

t('a treatment that does not fit the gap is not offered', () => {
  const { picks } = pickCandidates({ ...base, clients: [client('a')], appointments: [visit('a', '2026-10-01', 'טיפול ארוך'), visit('a', '2026-11-01', 'טיפול ארוך')] });
  assert.equal(picks.length, 0, '150 minutes do not fit 120');
});

// ── each hard filter, alone ──
const filterCase = (name: string, expected: string, mk: () => { c: Record<string, unknown>; appts?: object[]; ex?: object; waitlist?: object[] }) => t(`filter alone: ${name}`, () => {
  const { c, appts = [], ex = {}, waitlist = [] } = mk();
  const id = String(c.id);
  const r = pickCandidates({ ...base, clients: [c as never], appointments: [...overdueVisits(id), ...appts] as never, exclusions: ex, waitlist: waitlist as never });
  assert.equal(r.picks.length, 0, `${name}: not offered`);
  assert.equal(r.skipped[expected], 1, `${name}: counted as ${expected}`);
});
filterCase('archived', 'archived', () => ({ c: client('f1', { status: 'archived' }) }));
filterCase('no phone', 'no_phone', () => ({ c: client('f2', { phone: '' }) }));
filterCase('junk phone', 'no_phone', () => ({ c: client('f3', { phone: 'abc' }) }));
filterCase('no marketing consent', 'no_consent', () => ({ c: client('f4', { marketing_consent: false }) }));
filterCase('opted out of marketing', 'no_consent', () => ({ c: client('f5', { marketing_opted_out_at: '2026-12-01T00:00:00Z' }) }));
filterCase('asked for no automatic messages', 'reminder_opt_out', () => { const c = client('f6'); return { c, ex: { reminderOptOutPhones: new Set([phoneKey(c.phone)]) } }; });
filterCase('a future appointment', 'future_appointment', () => ({ c: client('f7'), appts: [visit('f7', '2027-01-20')] }));
filterCase('an appointment today', 'future_appointment', () => ({ c: client('f8'), appts: [visit('f8', today)] }));
filterCase('an offer in the last 7 days (by client)', 'recent_offer', () => ({ c: client('f9'), ex: { recentClientIds: new Set(['f9']) } }));
filterCase('an offer in the last 7 days (by phone)', 'recent_offer', () => { const c = client('f10'); return { c, ex: { recentPhones: new Set([phoneKey(c.phone)]) } }; });
filterCase('the per-recipient cap', 'capped', () => { const c = client('f11'); return { c, ex: { cappedPhones: new Set([phoneKey(c.phone)]) } }; });
filterCase('a waiting-list client who opted out', 'opted_out', () => {
  const c = client('f12', { marketing_consent: false, marketing_opted_out_at: '2026-12-01T00:00:00Z' });
  return { c, waitlist: [{ client_id: 'f12', service: 'לק ג׳ל', status: 'waiting', phone: c.phone }] };
});
t('a cancelled future appointment does not block', () => {
  const c = client('f13');
  const r = pickCandidates({ ...base, clients: [c], appointments: [...overdueVisits('f13'), { ...visit('f13', '2027-01-20'), confirmation_status: 'cancelled' }] });
  assert.equal(r.picks.length, 1);
});
t('exclusionOf: a clean client passes', () => {
  assert.equal(exclusionOf(client('ok'), { today, appointments: [] }), null);
});

// ── order, caps, waiting list ──
t('the waiting list first, then overdue, then win-back, then preferred time; at most 3 per gap', () => {
  const wl = client('wl', { marketing_consent: false }); // she asked to be offered: consent is not needed, the opt-out is
  const od = client('od');
  const wb = client('wb');
  const pt = client('pt');
  const od2 = client('od2');
  const appts = [
    visit('wl', '2026-12-30'),
    ...overdueVisits('od'),
    visit('od2', '2026-11-01'), visit('od2', '2026-11-29'), // rhythm 28, 36 days: overdue by 8 (od is overdue by 22)
    visit('wb', '2026-08-01', 'פדיקור'), visit('wb', '2026-09-01', 'פדיקור'),
    // 35 days default... rhythm from her two visits = 35, last 30 days ago, always Wednesday mornings
    visit('pt', '2026-10-28', 'עיצוב'), visit('pt', '2026-12-02', 'עיצוב'), // every 35 days (her setting), 33 days now: nearly due
  ];
  const waitlist = [{ client_id: 'wl', service: 'פדיקור', status: 'waiting', phone: wl.phone, created_at: '2026-12-01' }];
  const all = pickCandidates({ ...base, maxPerGap: 10, clients: [pt, wb, od2, od, wl], appointments: appts, waitlist });
  assert.equal(all.picks.length, MAX_PER_GAP, 'never more than 3 per gap, even when asked for more');
  const rest = pickCandidates({ ...base, clients: [pt, wb, od2], appointments: appts });
  assert.deepEqual(rest.picks.map((p) => [p.clientId, p.reason]), [['od2', 'overdue'], ['wb', 'winback'], ['pt', 'preferred_time']]);
  const three = pickCandidates({ ...base, clients: [pt, wb, od2, od, wl], appointments: appts, waitlist });
  assert.deepEqual(three.picks.map((p) => p.clientId), ['wl', 'od', 'od2']);
  assert.equal(three.picks[0].service, 'פדיקור', 'the waiting-list client gets what she asked for');
});
t('the daily cap (room) is the ceiling across gaps', () => {
  const cs = ['a', 'b', 'c', 'd', 'e'].map((x) => client(x));
  const appts = cs.flatMap((c) => overdueVisits(c.id));
  const r = pickCandidates({ ...base, gaps: [gap, gap2], clients: cs, appointments: appts, room: 4 });
  assert.equal(r.picks.length, 4);
  assert.equal(r.picks.filter((p) => p.gap === gap).length, 3);
  assert.equal(r.picks.filter((p) => p.gap === gap2).length, 1);
  assert.equal(pickCandidates({ ...base, clients: cs, appointments: appts, room: 0 }).picks.length, 0);
});
t('one gap per client per run, and no duplicate between the waiting list and the overdue list', () => {
  const c = client('both');
  const r = pickCandidates({ ...base, gaps: [gap, gap2], clients: [c], appointments: overdueVisits('both'), waitlist: [{ client_id: 'both', service: 'לק ג׳ל', status: 'waiting', phone: c.phone }] });
  assert.equal(r.picks.length, 1);
  assert.equal(r.picks[0].reason, 'waitlist');
});
t('a waiting-list entry is matched to her card by phone when it has no client id', () => {
  const c = client('byphone', { marketing_consent: false });
  const r = pickCandidates({ ...base, clients: [c], appointments: [], waitlist: [{ client_id: null, service: 'לק ג׳ל', status: 'waiting', phone: c.phone }] });
  assert.equal(r.picks.length, 1);
  assert.equal(r.picks[0].clientId, 'byphone');
});
t('a waiting-list window that does not fit the gap is not a waiting-list match', () => {
  const c = client('ev', { marketing_consent: false });
  const r = pickCandidates({ ...base, clients: [c], appointments: [], waitlist: [{ client_id: 'ev', service: 'לק ג׳ל', status: 'waiting', phone: c.phone, pref_from_minute: 960, pref_to_minute: 1320 }] });
  assert.equal(r.picks.length, 0);
});
t('a team slot: only a treatment that person does', () => {
  const dana = { id: 'd1', name: 'דנה', color: '', active: true, is_owner: false, hours: null, services: ['פדיקור'], sort_order: 1 };
  const g = { ...gap, staffId: 'd1' };
  const c = client('tm');
  const r = pickCandidates({ ...base, gaps: [g], clients: [c], appointments: overdueVisits('tm'), staffById: new Map([['d1', dana]]) });
  assert.equal(r.picks.length, 0, 'Dana does not do gel');
});

console.log(`test-gap-candidates: passed ${passed} failed 0`);
