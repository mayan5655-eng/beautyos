// Money audit 2026-12-15 (server side, branch fix/audit1215-money-server). Everything here runs on mocks and in-memory repos: no network,
// no database, no Grow call. The duplicate deposit and applyDeposit compare-and-set are tested in test-grow-cancel.ts (its full world).
//   * client credit and the deposit on a Grow link are carried with the payment and consumed by the server, once, before the till sees
//     the receipt (lib/grow/tillAdjustments.ts, lib/grow/service.ts onReceipt, app/api/grow/charge)
//   * a voided sale gives back its deposit, credit, membership credit, and voids a gift voucher it sold (lib/grow/voidRestore.ts)
//   * a manually activated plan is paid through a date and closes after a grace; no date never closes (lib/planState.ts, lib/manualPlans.ts)
//   * a declined refund puts back the payment's earlier error mark (app/api/grow/refund)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveGrow, mockNotification } from './lib/grow/adapter.ts';
import { createCharge, applyNotificationByProcess } from './lib/grow/service.ts';
import type { GrowRepo, GrowPayment } from './lib/grow/service.ts';
import { parseTillRequest, validateTillAdjustments, readTillAdjustments, consumeTillAdjustments } from './lib/grow/tillAdjustments.ts';
import type { Deps as CancelDeps, ConsentRow, PaymentRow } from './lib/grow/cancelFees.ts';
import { restoreAfterVoid, VOID_MARK, VOUCHER_PARTLY_USED_HE, LEFTOVER_USED_HE } from './lib/grow/voidRestore.ts';
import type { VoidRestoreRepo, CreditRow, VoucherInfo } from './lib/grow/voidRestore.ts';
import { voucherItem } from './lib/giftVouchers.ts';
import { planState, paidUntilLapsed, nextPaidUntil, PAID_UNTIL_GRACE_DAYS } from './lib/planState.ts';
import { expireLapsedManualPlans } from './lib/manualPlans.ts';

const rd = (p: string) => readFileSync(p, 'utf8').split('\r\n').join('\n');
let n = 0;
const ok = async (name: string, fn: () => void | Promise<void>) => { await fn(); n++; console.log('ok -', name); };
const TENANT = '11111111-1111-1111-1111-111111111111';
const ORIGIN = 'https://preview.kalmea.test';
const DAY = 864e5;

// ── a small cancel world: credits, one deposit consent, one paid deposit ──────
function cancelWorld() {
  const credits: { id: string; client_id: string; amount: number; used_at: string | null; used_receipt_id: string | null; source: string; appointment_id: string | null }[] = [];
  const consent: ConsentRow = { id: 'cons1', tenant_id: TENANT, appointment_id: 'a1', client_id: 'c1', client_name: 'דנה', mode: 'deposit', consented_at: '', token_id: null, status: 'deposit_paid', hold_expires_at: null, snapshot: {} as never, deposit_applied_receipt_id: null };
  const dep: PaymentRow = { id: 'dep1', tenant_id: TENANT, status: 'paid', amount: 100, transaction_id: 'tx', receipt_id: 'rdep', appointment_id: 'a1' };
  let seq = 0;
  const repo = {
    async getConsent(_t: string, a: string) { return a === 'a1' ? consent : null; },
    async getDepositPayment(_t: string, a: string) { return a === 'a1' ? dep : null; },
    async claimDepositApplied(_t: string, _id: string, r: string) { if (consent.deposit_applied_receipt_id) return false; consent.deposit_applied_receipt_id = r; return true; },
    async updateConsent(_id: string, patch: Partial<ConsentRow>) { Object.assign(consent, patch); },
    async addCredit(row: { client_id: string; amount: number; appointment_id: string | null; source: string }) { credits.push({ id: `cr${++seq}`, used_at: null, used_receipt_id: null, ...row }); },
    async creditBalance(_t: string, c: string) { return credits.filter((x) => x.client_id === c && !x.used_at).reduce((s, x) => s + x.amount, 0); },
    // Once per receipt, like the real repo.
    async useCredit(_t: string, c: string, amount: number, receiptId: string | null) {
      const prior = credits.filter((x) => x.used_receipt_id === receiptId && x.used_at);
      if (receiptId && prior.length) return prior.reduce((s, x) => s + x.amount, 0);
      let left = amount, used = 0;
      for (const x of credits.filter((y) => y.client_id === c && !y.used_at)) {
        if (left <= 0) break;
        if (x.amount > left) { x.amount -= left; credits.push({ id: `cr${++seq}`, client_id: c, amount: left, used_at: 'now', used_receipt_id: receiptId, source: 'split_used', appointment_id: null }); used += left; left = 0; }
        else { x.used_at = 'now'; x.used_receipt_id = receiptId; used += x.amount; left -= x.amount; }
      }
      return used;
    },
  };
  const d = { repo } as unknown as CancelDeps;
  return { d, credits, consent, dep, addCredit: (amount: number, source = 'deposit_timely_cancel') => repo.addCredit({ client_id: 'c1', amount, appointment_id: null, source }) };
}

// ── 3. credit and deposit carried on a Grow link ─────────────────────────────
await ok('the charge request: credit and deposit parse as amounts; zero/absent is nothing; anything malformed is refused', () => {
  assert.deepEqual(parseTillRequest({}), { credit: null, depositUsed: null });
  assert.deepEqual(parseTillRequest({ credit: 50, deposit: { used: 100 } }), { credit: 50, depositUsed: 100 });
  assert.deepEqual(parseTillRequest({ credit: { amount: '20.505' }, deposit: 0 }), { credit: 20.51, depositUsed: null });
  assert.equal(parseTillRequest({ credit: -5 }), 'bad'); assert.equal(parseTillRequest({ credit: 'x' }), 'bad'); assert.equal(parseTillRequest({ deposit: { used: 999999 } }), 'bad');
});

await ok('validated on the server before the link exists: the credit must be there, the deposit paid and unused; otherwise refused, not dropped', async () => {
  const w = cancelWorld(); await w.addCredit(80);
  assert.deepEqual(await validateTillAdjustments(w.d, { tenantId: TENANT, clientId: 'c1', appointmentId: 'a1', credit: 50, depositUsed: 100 }), { ok: true, adjustments: { credit: { client_id: 'c1', amount: 50 }, deposit: { appointment_id: 'a1', used: 100 } } });
  const tooMuch = await validateTillAdjustments(w.d, { tenantId: TENANT, clientId: 'c1', appointmentId: null, credit: 90, depositUsed: null });
  assert.equal(tooMuch.ok, false); assert.equal(!tooMuch.ok && tooMuch.status, 409);
  assert.equal((await validateTillAdjustments(w.d, { tenantId: TENANT, clientId: null, appointmentId: null, credit: 10, depositUsed: null })).ok, false, 'credit needs a client');
  assert.equal((await validateTillAdjustments(w.d, { tenantId: TENANT, clientId: 'c1', appointmentId: 'a1', credit: null, depositUsed: 150 })).ok, false, 'not more than the deposit');
  w.consent.deposit_applied_receipt_id = 'r-old';
  assert.equal((await validateTillAdjustments(w.d, { tenantId: TENANT, clientId: 'c1', appointmentId: 'a1', credit: null, depositUsed: 100 })).ok, false, 'a deposit already used');
  assert.deepEqual(await validateTillAdjustments(null, { tenantId: TENANT, clientId: 'c1', appointmentId: null, credit: null, depositUsed: null }), { ok: true, adjustments: null }, 'an older till sends nothing: nothing to check');
  assert.equal((await validateTillAdjustments(null, { tenantId: TENANT, clientId: 'c1', appointmentId: null, credit: 5, depositUsed: null })).ok, false, 'Grow not configured: refused');
});

await ok('stored with the payment, re-read bound to the payment\'s own client and appointment', async () => {
  const rows: Record<string, unknown>[] = [];
  const grow = resolveGrow({}, ORIGIN);
  const repo = { async insertPayment(row: Record<string, unknown>) { const p = { id: 'p1', process_id: null, receipt_id: null, ...row }; rows.push(p); return p as never; }, async updatePayment() {} } as unknown as GrowRepo;
  const r = await createCharge({ tenantId: TENANT, userId: 'U', amount: 150, description: 'טיפול', clientName: 'דנה', phone: '0501234567', clientId: 'c1', appointmentId: 'a1', tillAdjustments: { credit: { client_id: 'c1', amount: 50 } } }, { repo, creds: grow.creds!, fetchImpl: grow.fetchImpl, appUrl: ORIGIN, newToken: () => 'x'.repeat(24) });
  assert.ok(r.ok);
  assert.deepEqual(rows[0].till_adjustments, { credit: { client_id: 'c1', amount: 50 } });
  assert.deepEqual(readTillAdjustments({ credit: { client_id: 'c1', amount: 50 }, deposit: { appointment_id: 'a1', used: 100 } }, { client_id: 'c1', appointment_id: 'a1' }), { credit: { client_id: 'c1', amount: 50 }, deposit: { appointment_id: 'a1', used: 100 } });
  assert.equal(readTillAdjustments({ credit: { client_id: 'OTHER', amount: 50 } }, { client_id: 'c1', appointment_id: null }), null, 'another client\'s credit is never used');
  assert.equal(readTillAdjustments({ deposit: { appointment_id: 'a2', used: 50 } }, { client_id: 'c1', appointment_id: 'a1' }), null);
  assert.equal(readTillAdjustments(null, { client_id: 'c1', appointment_id: 'a1' }), null);
  assert.ok(!/OPTIONAL_INSERT_COLUMNS[^\n]*'till_adjustments'/.test(rd('lib/grow/repo.ts')), 'the column is live (2026-12-26): no longer dropped from an insert');
});

await ok('when the link is paid the server uses them for the receipt BEFORE receipt_id is on the payment (the till fires only after it)', async () => {
  const grow = resolveGrow({}, ORIGIN);
  const order: string[] = [];
  const pay = { id: 'p9', tenant_id: TENANT, status: 'created', amount: 50, process_id: null as string | null, receipt_id: null, client_id: 'c1', client_name: 'דנה', appointment_id: 'a1', description: 'טיפול', notify_token: 't'.repeat(24) } as GrowPayment;
  const repo: GrowRepo = {
    async insertPayment() { throw new Error('unused'); },
    async updatePayment(_id, patch) { if ('receipt_id' in patch) order.push('receipt_id'); Object.assign(pay, patch); },
    async markPaid(_id, patch) { if (pay.status !== 'created') return null; Object.assign(pay, patch); return { ...pay }; },
    async findByToken() { return pay; },
    async findByProcessId() { return pay; },
    async insertReceipt() { order.push('receipt'); return { id: 'R1' }; },
    async setReceiptDocument() {},
  };
  pay.process_id = 'PROC1';
  const res = await applyNotificationByProcess(mockNotification(pay as never, 'success'), { repo, creds: grow.creds!, appUrl: ORIGIN, newToken: () => 'x', onReceipt: async (_p, rid) => { order.push(`consume:${rid}`); } });
  assert.equal(res.status, 'paid');
  assert.deepEqual(order, ['receipt', 'consume:R1', 'receipt_id']);
  // A failing consume never fails the receipt.
  const pay2 = { ...pay, id: 'p10', status: 'created', receipt_id: null } as GrowPayment;
  const repo2 = { ...repo, async markPaid() { return { ...pay2 }; }, async findByProcessId() { return pay2; }, async updatePayment() {} };
  const r2 = await applyNotificationByProcess(mockNotification(pay2 as never, 'success'), { repo: repo2, creds: grow.creds!, appUrl: ORIGIN, newToken: () => 'x', onReceipt: async () => { throw new Error('db down'); } });
  assert.equal(r2.status, 'paid');
});

await ok('consumed once per receipt: a retried callback and an older till\'s own write for the same receipt use nothing more', async () => {
  const w = cancelWorld(); await w.addCredit(80);
  const alerts: string[] = [];
  const p = { id: 'p1', tenant_id: TENANT, client_id: 'c1', appointment_id: 'a1' };
  const adj = { credit: { client_id: 'c1', amount: 50 }, deposit: { appointment_id: 'a1', used: 60 } };
  assert.deepEqual(await consumeTillAdjustments(w.d, p, 'R1', adj, async (m) => { alerts.push(m); }), { credit: 'used', deposit: 'applied' });
  assert.equal(await w.d.repo.creditBalance(TENANT, 'c1'), 30 + 40, '80-50 left, plus the deposit leftover 100-60');
  assert.deepEqual(await consumeTillAdjustments(w.d, p, 'R1', adj, async (m) => { alerts.push(m); }), { credit: 'used', deposit: 'applied' }, 'the retry is the same use');
  assert.equal(await w.d.repo.useCredit(TENANT, 'c1', 50, 'R1'), 50, 'the browser\'s later write for R1 finds it used');
  assert.equal(await w.d.repo.creditBalance(TENANT, 'c1'), 70, 'nothing more was taken');
  assert.equal(alerts.length, 0);
  // Spent elsewhere in the meantime: she is told.
  const v = cancelWorld(); await v.addCredit(20); v.consent.deposit_applied_receipt_id = 'R-other';
  assert.deepEqual(await consumeTillAdjustments(v.d, p, 'R2', adj, async (m) => { alerts.push(m); }), { credit: 'short', deposit: 'elsewhere' });
  assert.equal(alerts.length, 2);
});

await ok('wiring: the charge route validates and stores them and says whether the server consumes; the callbacks consume them', () => {
  const route = rd('app/api/grow/charge/route.ts');
  assert.ok(route.includes('parseTillRequest(b)') && route.includes('validateTillAdjustments(cancelDeps()') && route.includes('tillAdjustments,') && route.includes('serverConsumes'));
  for (const f of ['app/api/grow/notify/route.ts', 'app/api/grow/webhook/route.ts', 'app/api/grow/mock-pay/route.ts']) assert.ok(rd(f).includes('onReceipt: tillAdjustHook()'), f);
  assert.ok(rd('app/api/grow/_cancel.ts').includes('consumeTillAdjustments(deps, p, receiptId, adj'));
});

// ── 4. a voided sale gives back what it used or sold ─────────────────────────
function voidWorld(o: { voided?: boolean; receipt?: Record<string, unknown>; leftovers?: CreditRow[]; voucher?: VoucherInfo | null } = {}) {
  const consent = { id: 'cons1', appointment_id: 'a1', deposit_applied_receipt_id: 'R1' as string | null };
  const leftovers: CreditRow[] = o.leftovers || [{ id: 'L1', amount: 40, used_at: null, used_receipt_id: null }];
  const usedByR1: { id: string; amount: number; used: boolean }[] = [{ id: 'C1', amount: 30, used: true }];
  const voucher = o.voucher === undefined ? null : o.voucher;
  const memberships: string[] = [];
  const repo: VoidRestoreRepo = {
    async getReceipt(_t, id) { return id === 'R1' ? { id: 'R1', ...(o.receipt || { service: 'טיפול', items: '[]', appointment_id: 'a1' }) } : null; },
    async isVoided() { return o.voided !== false; },
    async findConsentByAppliedReceipt(_t, r) { return consent.deposit_applied_receipt_id === r ? consent : null; },
    async listDepositLeftovers() { return leftovers; },
    async clearAppliedDeposit(_t, _c, r) { if (consent.deposit_applied_receipt_id !== r) return false; consent.deposit_applied_receipt_id = null; return true; },
    async retireCredit(_t, id, marker) { const c = leftovers.find((x) => x.id === id)!; if (c.used_at) return false; c.used_at = 'now'; c.used_receipt_id = marker; return true; },
    async restoreCreditsOf() { const back = usedByR1.filter((c) => c.used); back.forEach((c) => { c.used = false; }); return back.reduce((s, c) => s + c.amount, 0); },
    async voucherSoldOn() { return voucher; },
    async voidVoucher(_t, _id) { if (!voucher || voucher.status !== 'active') return false; voucher.status = 'void'; return true; },
  };
  const membership = async (_t: string, r: string) => { if (memberships.includes(r)) return 'already' as const; memberships.push(r); return 'released' as const; };
  return { repo, membership, consent, leftovers, usedByR1, voucher };
}

await ok('void: the deposit is offered again (its old leftover credit retired), the credit and the membership credit come back; idempotent', async () => {
  const w = voidWorld();
  const r = await restoreAfterVoid(w.repo, w.membership, { tenantId: TENANT, receiptId: 'R1' });
  assert.equal(r.ok, true); assert.equal(r.deposit, 'released'); assert.equal(r.credit, 30); assert.equal(r.membership, 'released'); assert.equal(r.voucher, 'none');
  assert.equal(w.consent.deposit_applied_receipt_id, null, 'depositForCashier offers it again for the re-rung sale');
  assert.equal(w.leftovers[0].used_receipt_id, VOID_MARK('R1'), 'the old leftover leaves the balance (the new sale makes its own)');
  assert.equal(r.messages.length, 3);
  const again = await restoreAfterVoid(w.repo, w.membership, { tenantId: TENANT, receiptId: 'R1' });
  assert.equal(again.deposit, 'none'); assert.equal(again.credit, 0); assert.equal(again.membership, 'already');
});

await ok('void: refused for a receipt that is not voided or not hers; a spent leftover keeps the deposit applied, and she is told', async () => {
  assert.equal((await restoreAfterVoid(voidWorld({ voided: false }).repo, null, { tenantId: TENANT, receiptId: 'R1' })).code, 'not-voided');
  assert.equal((await restoreAfterVoid(voidWorld().repo, null, { tenantId: TENANT, receiptId: 'R-other' })).code, 'not-found');
  const w = voidWorld({ leftovers: [{ id: 'L1', amount: 40, used_at: 'x', used_receipt_id: 'R7' }] });
  const r = await restoreAfterVoid(w.repo, null, { tenantId: TENANT, receiptId: 'R1' });
  assert.equal(r.deposit, 'leftover-used'); assert.equal(w.consent.deposit_applied_receipt_id, 'R1'); assert.ok(r.messages.includes(LEFTOVER_USED_HE));
  assert.equal(r.membership, 'off', 'memberships off here: nothing to do');
  // A leftover retired by an EARLIER void does not block.
  const v = voidWorld({ leftovers: [{ id: 'L0', amount: 40, used_at: 'x', used_receipt_id: VOID_MARK('R0') }] });
  assert.equal((await restoreAfterVoid(v.repo, null, { tenantId: TENANT, receiptId: 'R1' })).deposit, 'released');
});

await ok('void of a gift voucher SALE (cash/Bit): the voucher stops working, unless it was already partly used (then she is told)', async () => {
  const sale = { service: 'שובר מתנה: ₪300', appointment_id: null, items: JSON.stringify([voucherItem({ title: '₪300', amount: 300, code: 'ABCD2345' })]) };
  const w = voidWorld({ receipt: sale, voucher: { id: 'v1', status: 'active', balance: 300, initial_amount: 300 } });
  const r = await restoreAfterVoid(w.repo, null, { tenantId: TENANT, receiptId: 'R1' });
  assert.equal(r.voucher, 'voided'); assert.equal(w.voucher!.status, 'void');
  assert.equal((await restoreAfterVoid(w.repo, null, { tenantId: TENANT, receiptId: 'R1' })).voucher, 'already');
  const p = voidWorld({ receipt: sale, voucher: { id: 'v2', status: 'active', balance: 100, initial_amount: 300 } });
  const rp = await restoreAfterVoid(p.repo, null, { tenantId: TENANT, receiptId: 'R1' });
  assert.equal(rp.voucher, 'partly-used'); assert.equal(p.voucher!.status, 'active'); assert.ok(rp.messages.includes(VOUCHER_PARTLY_USED_HE));
  // A visit receipt is never treated as a voucher sale.
  const visit = voidWorld({ voucher: { id: 'v3', status: 'active', balance: 300, initial_amount: 300 } });
  assert.equal((await restoreAfterVoid(visit.repo, null, { tenantId: TENANT, receiptId: 'R1' })).voucher, 'none');
});

await ok('void-restore route: her tenant from the session, demo refused, not behind the Grow switch, a failure alerts and is safe to retry', () => {
  const r = rd('app/api/grow/void-restore/route.ts');
  assert.ok(r.includes('callerTenant()') && !r.includes(' caller()'), 'a cash sale needs it with Grow off too');
  assert.ok(r.includes('isDemoTenantId(c.tenantId)') && r.includes("moneyAlert('till:void-restore'") && r.includes('releaseForVoidedReceipt'));
  assert.ok(rd('lib/grow/voidRestore.ts').includes(".eq('deposit_applied_receipt_id', receiptId)"), 'the deposit is released by compare-and-set');
});

// ── 5. a manually activated plan has a paid-through date ─────────────────────
await ok('paid_until: an active plan closes PAID_UNTIL_GRACE_DAYS after it; no date never closes; founders never close', () => {
  const now = new Date('2026-12-15T10:00:00Z');
  assert.equal(PAID_UNTIL_GRACE_DAYS, 7);
  const row = (until: string | null, extra = {}) => ({ plan_status: 'active', paid_until: until, plan_price: 349, ...extra });
  assert.equal(paidUntilLapsed(row(null), now), false, 'every business active before the column: unchanged');
  assert.equal(paidUntilLapsed(row('2026-12-10T00:00:00Z'), now), false, 'in the grace days');
  assert.equal(paidUntilLapsed(row('2026-12-07T00:00:00Z'), now), true);
  assert.equal(paidUntilLapsed(row('2026-12-07T00:00:00Z', { plan_price: 0 }), now), false, 'a founder');
  assert.equal(paidUntilLapsed({ plan_status: 'paused', paid_until: '2026-01-01T00:00:00Z' }, now), false);
  assert.equal(paidUntilLapsed(row('garbage'), now), false, 'unreadable: fails open');
  assert.equal(planState(row('2026-12-07T00:00:00Z'), now).status, 'expired');
  assert.equal(planState(row('2026-12-07T00:00:00Z'), now).isBlocked, true);
  assert.equal(planState(row(null), now).status, 'active');
  assert.equal(planState(row('2027-01-15T10:00:00Z'), now).paidUntil!.toISOString(), '2027-01-15T10:00:00.000Z');
});

await ok('activate: a month from today, or from the current date when it is later (never shortens); month ends clamp', () => {
  const now = new Date('2026-12-15T10:00:00Z');
  assert.equal(nextPaidUntil(null, now).toISOString(), '2027-01-15T10:00:00.000Z');
  assert.equal(nextPaidUntil('2027-01-10T10:00:00Z', now).toISOString(), '2027-02-10T10:00:00.000Z', 'activating again extends');
  assert.equal(nextPaidUntil('2026-11-01T00:00:00Z', now).toISOString(), '2027-01-15T10:00:00.000Z', 'a past date counts from today');
  assert.equal(nextPaidUntil(null, new Date('2027-01-31T08:00:00Z')).toISOString(), '2027-02-28T08:00:00.000Z');
  assert.equal(nextPaidUntil(null, now, 3).toISOString(), '2027-03-15T10:00:00.000Z');
});

await ok('the daily sweep closes only lapsed manual plans, conditionally; a live subscription, a founder, or no column change nothing', async () => {
  const now = new Date('2026-12-15T10:00:00Z');
  const tenants = [
    { id: 't-lapsed', plan_status: 'active', plan_price: 349, paid_until: '2026-12-01T00:00:00Z' },
    { id: 't-founder', plan_status: 'active', plan_price: 0, paid_until: '2026-12-01T00:00:00Z' },
    { id: 't-billing', plan_status: 'active', plan_price: 349, paid_until: '2026-12-01T00:00:00Z' },
  ];
  const updates: string[] = [];
  const q = (result: () => unknown) => { const b: Record<string, unknown> = {}; for (const m of ['select', 'eq', 'not', 'lt', 'in', 'limit', 'update']) b[m] = (...args: unknown[]) => { if (m === 'eq' && args[0] === 'id') (b as { _id?: unknown })._id = args[1]; return b; }; (b as { then: unknown }).then = (f: (v: unknown) => unknown) => Promise.resolve(result.call(b)).then(f); return b; };
  const db = {
    from(t: string) {
      if (t === 'billing_subscriptions') { let tid = ''; const b = q(() => ({ data: tid === 't-billing' ? [{ status: 'active' }] : [], error: null })); const eq = b.eq as (...a: unknown[]) => unknown; b.eq = (k: string, v: string) => { if (k === 'tenant_id') tid = v; return eq(k, v); }; return b; }
      const sel = q(() => ({ data: tenants, error: null }));
      sel.update = (patch: Record<string, unknown>) => { const u = q(function (this: { _id?: string }) { updates.push(`${this._id}:${patch.plan_status}`); return { data: [{ id: this._id }], error: null }; }); return u; };
      return sel;
    },
  };
  const r = await expireLapsedManualPlans(db, now);
  assert.deepEqual(r, { checked: 3, expired: 1 });
  assert.deepEqual(updates, ['t-lapsed:expired']);
  const failing = { from: () => q(() => ({ data: null, error: { code: '42703', message: 'column tenants.paid_until does not exist' } })) };
  await assert.rejects(() => expireLapsedManualPlans(failing, now), /paid_until/, 'the column is live (2026-12-26): a read error is an error, never a silent skip');
  const src = rd('lib/manualPlans.ts');
  assert.ok(src.includes(".eq('plan_status', 'active').eq('paid_until', t.paid_until)"), 'conditional: a renewal written a moment before wins');
  assert.ok(rd('app/api/billing/charge-due/route.ts').indexOf('expireLapsedManualPlans(admin())') < rd('app/api/billing/charge-due/route.ts').indexOf("skipped: 'billing-off'"), 'runs even while billing is off');
});

await ok('admin activate writes a paid-through date (months 1..12), founder clears it, a failed write is a 500; billing activation clears it', () => {
  const r = rd('app/api/admin/tenants/route.ts');
  assert.ok(r.includes('nextPaidUntil(') && r.includes('MAX_ACTIVATE_MONTHS = 12') && !r.includes('missingPaidUntil') && r.includes('paidUntilSaved: true'));
  assert.ok(/action === 'founder'[\s\S]{0,400}paidUntil = null/.test(r));
  assert.ok(rd('lib/billing/repo.ts').includes("update({ plan_status: status, paid_until: null })"));
  assert.ok(rd('app/dashboard/admin/AdminClient.tsx').includes('admin-paid-until'));
  const sql = rd('supabase/migrations/money-server-2026-12-15.sql');
  assert.ok(sql.includes('add column if not exists paid_until timestamptz') && sql.includes('add column if not exists till_adjustments jsonb') && sql.includes("'deposit_duplicate'"));
  assert.ok(!/\bdrop table\b|\bdelete from\b/i.test(sql), 'the SQL only adds');
});

// ── 6. a declined refund keeps the earlier mark ──────────────────────────────
await ok('refund route: a declined refund puts back what the error column said (a double-payment mark is never wiped)', () => {
  const r = rd('app/api/grow/refund/route.ts');
  assert.ok(r.includes("const priorError = refundPriorError((p as { error?: unknown }).error);"));
  assert.ok(r.includes("update({ error: priorError, updated_at: new Date().toISOString() })"));
  assert.ok(!r.includes("update({ error: null, updated_at: new Date().toISOString() }).eq('id', p.id).eq('tenant_id', c.tenantId).eq('error', REFUND_CLAIM)"));
});

console.log(`\n${n} money-server checks passed`);
