// Scale pass, 2026-12-26 ("100 businesses"): reads that stopped at the server's 1,000-row page, a booking cap that refused real
// clients during a promo, a public-message ceiling the bot could use up, a per-recipient ceiling shared across businesses, and
// replies to the central number that were dropped when two businesses had written to the same client.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RATE_POLICIES, checkIpLimit, checkTenantBudget, recordTenantHit } from './lib/rateLimit.ts';
import {
  enforcePublicCap, enforceRecipientCap, botDailyCap, DEFAULT_BOT_DAILY_CAP, DEFAULT_DAILY_CAP,
  DEFAULT_RECIPIENT_CAP, DEFAULT_RECIPIENT_GLOBAL_CAP, recipientGlobalCap,
} from './lib/outboundCap.js';
import { readAllRows } from './lib/pagedRead.js';

const raw = (f: string) => (readFileSync(f, { encoding: 'utf8', raw: true } as never) as unknown as string).replace(/\r\n/g, '\n');
let n = 0;
const ok = async (name: string, fn: () => unknown) => { await fn(); n++; console.log(`ok - ${name}`); };
const quiet: any = { warn() {}, error() {} };

// ── 1-6. every read named in the pass is paged to the end, and incomplete is an error ─────────────────────────────────────────
await ok('no capped one-shot reads left in the routes of this pass', () => {
  const files = [
    'app/api/availability/route.ts', 'app/api/confirm/reschedule/route.ts', 'app/api/intake/route.ts',
    'app/api/reviews/summary/route.js', 'app/api/bot/stats/route.ts', 'app/api/leads/send-bulk/route.js',
    'app/api/clients/lapsed/mark/route.js',
  ];
  for (const f of files) {
    const s = raw(f);
    assert.ok(!/\.limit\((2000|5000|10000)\)/.test(s), `${f}: no .limit(2000/5000/10000)`);
    assert.match(s, /readAllRows\(/, `${f}: paged with readAllRows`);
  }
  const app = raw('app/beautyos.jsx');
  const load = app.slice(app.indexOf('const loadLoyaltyRows = useCallback'), app.indexOf('const loyaltyFor = useCallback'));
  assert.match(load, /readAllRows\(supabase, "loyalty_redemptions"/);
  assert.match(load, /readAllRows\(supabase, "loyalty_adjustments"/);
  assert.match(load, /rq\.complete === false \|\| aq\.complete === false/, 'a cut-short ledger is unknown, never a wrong count');
});

await ok('send-bulk: an opt-out list that could not be read in full stops the batch', () => {
  const s = raw('app/api/leads/send-bulk/route.js');
  assert.match(s, /readAllRows\(admin, "clients", \{ columns: "id, phone", filter: \(q\) => q\.eq\("tenant_id", tenantId\)\.not\("marketing_opted_out_at", "is", null\)/);
  assert.match(s, /readAllRows\(admin, "leads", \{ columns: "id", filter: \(q\) => q\.eq\("tenant_id", tenantId\)\.not\("marketing_opted_out_at", "is", null\)/);
  assert.match(s, /r\.complete \? null : \{ message: `opt-out list not fully read/);
  assert.ok(s.indexOf('opt-out read failed') < s.indexOf('for (const c of ocErr ? [] : oc || [])'), 'the refusal comes before the list is used');
});

await ok('bot stats reads the real column and counts bookings without rows', () => {
  const s = raw('app/api/bot/stats/route.ts');
  assert.match(s, /\.eq\('message_type', 'ai_agent_reply'\)/);
  assert.ok(!/\.eq\('type',/.test(s));
  assert.match(s, /select\('id', \{ count: 'exact', head: true \}\)/);
  assert.match(s, /\.or\('confirmation_status\.is\.null,confirmation_status\.neq\.cancelled'\)/, 'a NULL status is not cancelled');
});

await ok('readAllRows reads past the 1,000-row page and says when it could not', async () => {
  const rows = Array.from({ length: 2500 }, (_, i) => ({ id: i + 1, tenant_id: 't' }));
  const db = {
    from() {
      let from = 0, to = 0, count = false;
      const q: any = {
        select(_c: string, o?: { count?: string }) { count = !!o?.count; return q; },
        eq() { return q; }, order() { return q; },
        range(a: number, b: number) { from = a; to = Math.min(b, a + 999); return q; },
        then(res: (v: unknown) => unknown) { return Promise.resolve({ data: rows.slice(from, to + 1), error: null, count: count ? rows.length : null }).then(res); },
      };
      return q;
    },
  };
  const r = await readAllRows(db, 'appointments', { filter: (q: any) => q.eq('tenant_id', 't') });
  assert.equal(r.data!.length, 2500); assert.equal(r.complete, true);
  const capped = await readAllRows(db, 'appointments', { ceiling: 1500 });
  assert.equal(capped.complete, false, 'past the ceiling: not complete, so callers refuse');
});

// ── 7. public booking: only a successful booking spends the business's bucket; per-address keys carry the business ──────────
await ok('booking per-business cap counts successes only, and holds against real bookings', () => {
  const T = 'tenant-scale-1';
  assert.equal(RATE_POLICIES['book-appointment'].perTenant.limit, 40);
  // Slot-taken retries: checked many times, never recorded -> never refused.
  for (let i = 0; i < 200; i++) assert.equal(checkTenantBudget(T, 'book-appointment'), null);
  // Forty real bookings fill it; the next attempt is refused before any work.
  for (let i = 0; i < 40; i++) { assert.equal(checkTenantBudget(T, 'book-appointment'), null); recordTenantHit(T, 'book-appointment'); }
  const events: unknown[] = [];
  const blocked = checkTenantBudget(T, 'book-appointment', (e) => events.push(e));
  assert.ok(blocked && blocked.status === 429);
  checkTenantBudget(T, 'book-appointment', (e) => events.push(e));
  assert.equal((events as { first: boolean }[]).filter((e) => e.first).length, 1, 'one alert per window');
  assert.equal(checkTenantBudget('tenant-scale-2', 'book-appointment'), null, 'another business is untouched');
});

await ok('per-address caps are per address AND business; a looser cap on the address itself', () => {
  const req = () => new Request('http://x/api/book-appointment', { method: 'POST', headers: { 'x-forwarded-for': '100.64.0.9' } });
  for (let i = 0; i < 8; i++) assert.equal(checkIpLimit(req(), 'book-appointment', undefined, 'biz-a'), null);
  assert.ok(checkIpLimit(req(), 'book-appointment', undefined, 'biz-a'), 'the 9th at one business is refused');
  assert.equal(checkIpLimit(req(), 'book-appointment', undefined, 'biz-b'), null, 'the same carrier address at another business is not');
  assert.ok(RATE_POLICIES['book-appointment-ip-global'].perIp.limit > RATE_POLICIES['book-appointment'].perIp.limit);
  assert.equal(RATE_POLICIES.availability.perTenant.limit, 2000);
  assert.ok(RATE_POLICIES['availability-ip-global'].perIp.limit > RATE_POLICIES.availability.perIp.limit);
  const b = raw('app/api/book-appointment/route.js');
  assert.match(b, /checkIpLimit\(request, "book-appointment-ip-global"/);
  assert.match(b, /checkIpLimit\(request, "book-appointment", logBlock\(tenantId \|\| null\), tenantId \? String\(tenantId\) : null\)/);
  assert.ok(!/checkTenantLimit\(activeTenantId, "book-appointment"/.test(b));
  const rec = b.indexOf('recordTenantHit(activeTenantId, "book-appointment")');
  assert.ok(rec > b.indexOf('from("appointments").insert(row)') && rec > b.indexOf('appointment insert failed'), 'recorded only after the insert succeeded');
  assert.ok(b.indexOf('checkTenantBudget(activeTenantId, "book-appointment"') < b.indexOf('code: "slot_taken"'), 'checked before any work');
  const a = raw('app/api/availability/route.ts');
  assert.match(a, /checkIpLimit\(request, 'availability-ip-global'\)/);
  assert.match(a, /checkIpLimit\(request, 'availability', undefined, tenantId\)/);
});

// ── 8. the bot has its own budget; the recipient ceiling is per business with a cross-business guard ─────────────────────────
function makeDb(rows: Record<string, unknown>[]) {
  return {
    from() {
      let f = [...rows];
      const c: any = {
        select() { return c; },
        eq(k: string, v: unknown) { f = f.filter((r) => r[k] === v); return c; },
        in(k: string, vs: unknown[]) { f = f.filter((r) => vs.includes(r[k])); return c; },
        gte(k: string, v: string) { f = f.filter((r) => String(r[k]) >= v); return c; },
        then(res: (v: unknown) => unknown) { return Promise.resolve({ count: f.length, error: null }).then(res); },
      };
      return c;
    },
  };
}
const NOW = Date.parse('2026-12-26T10:00:00Z');
const at = new Date(NOW - 60_000).toISOString();
const msg = (type: string, over: Record<string, unknown> = {}) => ({ tenant_id: 'T', status: 'sent', message_type: type, recipient_phone: '972501234567', created_at: at, ...over });
const send = async () => ({ ok: true });

await ok('a busy bot day never pushes a booking confirmation to the manual queue', async () => {
  assert.equal(DEFAULT_DAILY_CAP, 120); assert.equal(DEFAULT_BOT_DAILY_CAP, 300); assert.equal(botDailyCap({ WHATSAPP_BOT_DAILY_CAP: '50' } as any), 50);
  const db = makeDb(Array.from({ length: 300 }, () => msg('ai_agent_reply')));
  assert.equal((await enforcePublicCap({ db, tenantId: 'T', type: 'booking_confirm', send, now: NOW, log: quiet })).allowed, true);
  assert.equal((await enforcePublicCap({ db, tenantId: 'T', type: 'owner_alert', send, now: NOW, log: quiet })).allowed, true);
  assert.equal((await enforcePublicCap({ db, tenantId: 'T', type: 'ai_agent_reply', send, now: NOW, log: quiet })).allowed, false, 'the bot itself is still capped');
  const busy = makeDb(Array.from({ length: 120 }, () => msg('booking_confirm')));
  assert.equal((await enforcePublicCap({ db: busy, tenantId: 'T', type: 'ai_agent_reply', send, now: NOW, log: quiet })).allowed, true, 'and confirmations do not use up the bot');
  assert.equal((await enforcePublicCap({ db: busy, tenantId: 'T', type: 'booking_confirm', send, now: NOW, log: quiet })).allowed, false);
});

await ok('a client of two businesses gets both confirmations; one phone is still guarded across businesses', async () => {
  assert.equal(DEFAULT_RECIPIENT_CAP, 4); assert.equal(DEFAULT_RECIPIENT_GLOBAL_CAP, 10); assert.equal(recipientGlobalCap({} as any), 10);
  const four = makeDb(Array.from({ length: 4 }, () => msg('booking_confirm', { tenant_id: 'A' })));
  assert.equal((await enforceRecipientCap({ db: four, digits: '972501234567', type: 'booking_confirm', tenantId: 'B', now: NOW, log: quiet })).allowed, true, 'business B is not refused for A\'s four');
  assert.equal((await enforceRecipientCap({ db: four, digits: '972501234567', type: 'booking_confirm', tenantId: 'A', now: NOW, log: quiet })).allowed, false, 'A\'s fifth waits');
  const ten = makeDb(Array.from({ length: 10 }, (_, i) => msg('booking_confirm', { tenant_id: `X${i}` })));
  const v = await enforceRecipientCap({ db: ten, digits: '972501234567', type: 'booking_confirm', tenantId: 'NEW', now: NOW, log: quiet });
  assert.equal(v.allowed, false); assert.equal(v.cap, 10);
  assert.match(raw('lib/whatsapp.js'), /enforceRecipientCap\(\{ db: supabaseLog, digits, type: options\.type, tenantId: options\.tenantId \|\| null \}\)/);
});

// ── 9. the central number: several businesses -> the most recent within 48 hours; "הסר" only for that one (2026-12-27 LO-08) ──
await ok('central-number replies go to the business that wrote last (48h); an opt-out is for the business she answers only', async () => {
  const s = raw('app/api/whatsapp-webhook/route.js');
  assert.match(s, /\.order\("created_at", \{ ascending: false \}\)\.limit\(200\)/);
  const { CENTRAL_RECENT_MS, routeCentralReply } = await import('./lib/waInbound.js');
  assert.equal(CENTRAL_RECENT_MS, 48 * 3600 * 1000);
  assert.ok(!s.includes('for (const t of centralTenants) await recordOptOut(t'), 'no longer removed from every business');
  const routed = s.indexOf('routeCentralReply(');
  assert.ok(routed > 0 && routed < s.indexOf('if (isOptOutReply(text)) {') && routed < s.indexOf('ignored: "unknown tenant"'));
  const now = Date.parse('2026-12-27T10:00:00Z');
  const r = routeCentralReply([{ tenant_id: 'b', created_at: '2026-12-27T08:00:00Z' }, { tenant_id: 'a', created_at: '2026-12-20T08:00:00Z' }], { now });
  assert.equal(r.tenantId, 'b');
});

console.log(`scale data 2026-12-26: ${n} checks ok`);
