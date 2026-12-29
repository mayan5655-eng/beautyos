// The Smart Gap Autopilot's 10-minute claim hold (lib/claimHold.ts): two claims at once (one gets the 23P01 and SLOT_GONE_HE), the
// confirm as one guarded update, the release of an expired hold, and that every other claim link keeps its one tap.
// The fake database enforces what appointments_no_overlap does live: no two non-cancelled rows of one person may overlap.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { placeHold, confirmHold, releaseExpiredClaimHolds, isHoldToken, supabaseHoldRepo, CLAIM_HOLD_MINUTES, SLOT_GONE_HE, type HoldRepo, type HoldOffer } from './lib/claimHold.ts';

let passed = 0;
const t = async (name: string, fn: () => Promise<void> | void) => { try { await fn(); passed++; } catch (e) { console.error('FAIL', name); throw e; } };

type Appt = { id: string; tenant_id: string; date: string; start_minute: number; duration: number; buffer_minutes?: number; staff_id?: string | null; confirmation_status: string; hold_expires_at?: string | null; cancelled_by?: string | null };

function makeRepo() {
  const appts: Appt[] = [];
  const offers = new Map<string, HoldOffer>();
  let seq = 0;
  const live = (a: Appt) => a.confirmation_status !== 'cancelled';
  const clash = (a: Appt, b: Appt) => a.tenant_id === b.tenant_id && a.date === b.date && (a.staff_id || null) === (b.staff_id || null)
    && a.start_minute < b.start_minute + b.duration + (b.buffer_minutes || 0) && b.start_minute < a.start_minute + a.duration + (a.buffer_minutes || 0);
  // Every write is synchronous inside one call, like one statement: the exclusion check and the insert cannot interleave.
  const insert = (row: Record<string, unknown>) => {
    const a = { id: `ap${++seq}`, ...row } as unknown as Appt;
    if (appts.some((b) => live(b) && clash(a, b))) return { ok: false as const, taken: true as const }; // 23P01
    appts.push(a);
    return { ok: true as const, id: a.id };
  };
  const tick = () => new Promise((r) => setImmediate(r));
  const repo: HoldRepo = {
    async offer(token) { await tick(); const o = offers.get(token); return o ? { ...o } : null; },
    async hold(_t, id) { await tick(); const a = appts.find((x) => x.id === id); return a ? { id: a.id, confirmation_status: a.confirmation_status, hold_expires_at: a.hold_expires_at ?? null } : null; },
    async insertHold(row) { await tick(); return insert(row); },
    async attachHold(token, id, prev) {
      await tick();
      const o = offers.get(token);
      if (!o || o.status !== 'sent' || (o.hold_appointment_id || null) !== prev) return false;
      o.hold_appointment_id = id; return true;
    },
    async releaseHold(_t, id, nowIso) {
      const a = appts.find((x) => x.id === id && x.confirmation_status === 'pending');
      if (!a) return false;
      Object.assign(a, { confirmation_status: 'cancelled', cancelled_by: 'system_hold', hold_expires_at: null, cancelled_at: nowIso }); return true;
    },
    async confirmHold(_t, id, nowIso) {
      await tick();
      // The one guarded statement: pending AND not expired.
      const a = appts.find((x) => x.id === id && x.confirmation_status === 'pending' && x.hold_expires_at && x.hold_expires_at > nowIso);
      if (!a) return false;
      Object.assign(a, { confirmation_status: 'confirmed', hold_expires_at: null }); return true;
    },
    async markClaimed(token, nowIso) {
      const o = offers.get(token);
      if (!o || o.status !== 'sent') return 'gone';
      o.status = 'claimed'; (o as unknown as { claimed_at: string }).claimed_at = nowIso; return 'ok';
    },
    async releaseExpired(nowIso) {
      const ids: string[] = [];
      for (const a of appts) if (a.confirmation_status === 'pending' && a.hold_expires_at && a.hold_expires_at < nowIso) { Object.assign(a, { confirmation_status: 'cancelled', cancelled_by: 'system_hold', hold_expires_at: null }); ids.push(a.id); }
      return ids;
    },
    async detachHolds(ids) { for (const o of offers.values()) if (o.status === 'sent' && o.hold_appointment_id && ids.includes(o.hold_appointment_id)) o.hold_appointment_id = null; },
  };
  const addOffer = (token: string, extra: Partial<HoldOffer> = {}) => offers.set(token, {
    id: `of-${token}`, tenant_id: 'T', slot_date: '2027-01-06', slot_hour: 10, slot_start_minute: 600, service: 'לק ג׳ל', duration: 60,
    client_id: `c-${token}`, client_name: 'נטע', phone: '0521234567', status: 'sent', expires_at: '2027-01-05T10:00:00Z', staff_id: null, hold_appointment_id: null, ...extra,
  });
  return { repo, appts, offers, addOffer, insert };
}

const NOW = new Date('2027-01-04T10:00:00Z');
const later = (min: number) => new Date(NOW.getTime() + min * 60_000);
const booking = { price: 120, buffer: 15, staffId: null };

await t('only gap-offer tokens take the hold path', () => {
  assert.equal(isHoldToken('ga0123'), true);
  assert.equal(isHoldToken('wl0123'), false, 'the waiting list keeps its one tap');
  assert.equal(isHoldToken('0a1b2c'), false, 'the "offer it?" card keeps its one tap');
  assert.equal(isHoldToken(undefined), false);
});

await t('"אני רוצה" holds the slot for 10 minutes, as a pending appointment', async () => {
  const f = makeRepo(); f.addOffer('ga1');
  const r = await placeHold({ repo: f.repo, token: 'ga1', booking, now: NOW });
  assert.equal(r.state, 'held');
  assert.equal(f.appts.length, 1);
  assert.equal(f.appts[0].confirmation_status, 'pending', 'the deposit hold\'s own representation');
  assert.equal(f.appts[0].hold_expires_at, later(CLAIM_HOLD_MINUTES).toISOString());
  assert.equal(f.appts[0].buffer_minutes, 15, 'her buffer is held too');
  assert.equal(f.offers.get('ga1')!.hold_appointment_id, f.appts[0].id);
  const again = await placeHold({ repo: f.repo, token: 'ga1', booking, now: later(2) });
  assert.equal(again.state, 'held');
  assert.equal(f.appts.length, 1, 'a second tap is the same hold, never a second row');
});

await t('two claims at once: one holds, the other gets 23P01 and SLOT_GONE_HE', async () => {
  const f = makeRepo(); f.addOffer('gaA'); f.addOffer('gaB');
  const [a, b] = await Promise.all([placeHold({ repo: f.repo, token: 'gaA', booking, now: NOW }), placeHold({ repo: f.repo, token: 'gaB', booking, now: NOW })]);
  const states = [a.state, b.state].sort();
  assert.deepEqual(states, ['held', 'taken']);
  const lost = a.state === 'taken' ? a : b;
  assert.equal((lost as { message: string }).message, SLOT_GONE_HE);
  assert.equal(f.appts.filter((x) => x.confirmation_status !== 'cancelled').length, 1, 'one hold in the calendar');
  // The loser's offer is not cancelled: if the hold runs out, the slot is hers to try again.
  assert.equal(f.offers.get(a.state === 'taken' ? 'gaA' : 'gaB')!.status, 'sent');
});

await t('while held, a booking from anywhere else is refused by the database', async () => {
  const f = makeRepo(); f.addOffer('ga1');
  await placeHold({ repo: f.repo, token: 'ga1', booking, now: NOW });
  const publicBooking = f.insert({ tenant_id: 'T', date: '2027-01-06', start_minute: 630, duration: 30, confirmation_status: 'confirmed' });
  assert.equal(publicBooking.ok, false);
});

await t('"אישור" turns the hold into her appointment in one guarded update', async () => {
  const f = makeRepo(); f.addOffer('ga1');
  await placeHold({ repo: f.repo, token: 'ga1', booking, now: NOW });
  const r = await confirmHold({ repo: f.repo, token: 'ga1', now: later(5) });
  assert.equal(r.state, 'won');
  assert.equal(f.appts.length, 1, 'converted, not deleted and inserted again');
  assert.equal(f.appts[0].confirmation_status, 'confirmed');
  assert.equal(f.appts[0].hold_expires_at, null);
  assert.equal(f.offers.get('ga1')!.status, 'claimed');
  const twice = await confirmHold({ repo: f.repo, token: 'ga1', now: later(6) });
  assert.equal(twice.state, 'won');
  assert.equal((twice as { already: boolean }).already, true, 'a second confirm changes nothing');
});

await t('a confirm after the 10 minutes is refused; the release frees the slot; another client can then take it', async () => {
  const f = makeRepo(); f.addOffer('gaA'); f.addOffer('gaB');
  await placeHold({ repo: f.repo, token: 'gaA', booking, now: NOW });
  assert.equal((await placeHold({ repo: f.repo, token: 'gaB', booking, now: later(3) })).state, 'taken');
  assert.equal((await confirmHold({ repo: f.repo, token: 'gaA', now: later(11) })).state, 'hold_expired');
  const rel = await releaseExpiredClaimHolds({ repo: f.repo, now: later(12) });
  assert.equal(rel.released, 1);
  assert.equal(f.appts[0].confirmation_status, 'cancelled');
  assert.equal(f.appts[0].cancelled_by, 'system_hold', 'the same audit pair as a deposit hold');
  assert.equal(f.offers.get('gaA')!.hold_appointment_id, null, 'the offer forgets the hold');
  assert.equal((await placeHold({ repo: f.repo, token: 'gaB', booking, now: later(13) })).state, 'held');
  assert.equal((await confirmHold({ repo: f.repo, token: 'gaB', now: later(14) })).state, 'won');
  assert.equal((await placeHold({ repo: f.repo, token: 'gaA', booking, now: later(15) })).state, 'taken', 'the slot went: SLOT_GONE_HE');
});

await t('confirm and release race: whichever statement runs first wins, never both', async () => {
  const f = makeRepo(); f.addOffer('ga1');
  await placeHold({ repo: f.repo, token: 'ga1', booking, now: NOW });
  const at = later(CLAIM_HOLD_MINUTES); // exactly the expiry: not > now, so the confirm loses and the release (<) does not fire either
  assert.equal((await confirmHold({ repo: f.repo, token: 'ga1', now: at })).state, 'hold_expired');
  const rel = await releaseExpiredClaimHolds({ repo: f.repo, now: new Date(at.getTime() + 1000) });
  assert.equal(rel.released, 1);
  assert.equal(f.appts.filter((a) => a.confirmation_status === 'confirmed').length, 0);
});

await t('an expired offer cannot be held', async () => {
  const f = makeRepo(); f.addOffer('ga1', { expires_at: '2027-01-04T09:00:00Z' });
  assert.equal((await placeHold({ repo: f.repo, token: 'ga1', booking, now: NOW })).state, 'expired');
  assert.equal(f.appts.length, 0);
});

await t('a release that cannot run before the migration says so and does nothing', async () => {
  const f = makeRepo();
  f.repo.releaseExpired = async () => { throw new Error('releaseExpired: column appointments.hold_expires_at does not exist'); };
  assert.deepEqual(await releaseExpiredClaimHolds({ repo: f.repo, now: NOW }), { released: 0, skipped: 'needs_migration' });
});

// ── the real repository's statements carry the guards ──
await t('supabaseHoldRepo: confirm is guarded by status AND expiry; release by expiry; detach only open offers', async () => {
  const calls: string[] = [];
  const builder = (table: string) => {
    const b: Record<string, unknown> = {};
    for (const m of ['select', 'update', 'insert', 'eq', 'gt', 'lt', 'is', 'in', 'not', 'maybeSingle']) {
      b[m] = (...a: unknown[]) => { calls.push(`${table}.${m}(${a.map((x) => JSON.stringify(x)).join(',')})`); return b; };
    }
    b.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: [{ id: 'x' }], error: null }).then(res);
    return b;
  };
  const repo = supabaseHoldRepo({ from: builder });
  await repo.confirmHold('T', 'ap1', '2027-01-04T10:00:00.000Z');
  const c = calls.join(' ');
  assert.match(c, /appointments\.update\(\{"confirmation_status":"confirmed"/);
  assert.match(c, /eq\("confirmation_status","pending"\)/);
  assert.match(c, /gt\("hold_expires_at","2027-01-04T10:00:00.000Z"\)/);
  assert.match(c, /eq\("tenant_id","T"\)/);
  calls.length = 0;
  await repo.releaseExpired('2027-01-04T10:00:00.000Z');
  assert.match(calls.join(' '), /"cancelled_by":"system_hold"/);
  assert.match(calls.join(' '), /lt\("hold_expires_at"/);
  assert.match(calls.join(' '), /eq\("confirmation_status","pending"\)/);
});

// ── the claim route keeps every other link on its one tap ──
await t('the claim route: the hold path only for gap tokens, the one-tap claim untouched for the rest', () => {
  const src = readFileSync('app/api/claim/route.ts', { encoding: 'utf8', raw: true } as never) as unknown as string;
  assert.match(src, /if \(isHoldToken\(token\)\) return holdOrConfirm\(/);
  assert.match(src, /\.update\(\{ status: "claimed", claimed_at: nowIso \}\)/, 'the one-tap claim is still there');
  assert.ok(src.indexOf('isHoldToken(token)) return holdOrConfirm') < src.indexOf('.update({ status: "claimed", claimed_at: nowIso })'), 'the branch comes before the one-tap claim');
  const rel = readFileSync('app/api/grow/release-holds/route.ts', 'utf8');
  assert.match(rel, /releaseClaimHolds\(\);\n\s+if \(!growUiEnabled\(\)\)/, 'claim holds are released before the Grow switch is checked');
});

console.log(`test-gap-hold: passed ${passed} failed 0`);
