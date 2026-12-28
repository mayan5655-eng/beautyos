// The demo reset fills the screens that stood empty (demo screens audit 2026-12-28): products and stock, gift vouchers, packages,
// signed forms, expenses, the WhatsApp log and queue, visit feedback. Run against an in-memory fake database that keeps what was
// inserted and hands back ids, so every new table is checked for rows and for the columns the live schema requires.
import assert from 'node:assert/strict';
import { resetDemoTenant } from './lib/demoSeed.ts';
import { DEMO_TENANT_IDS } from './lib/demoTenants.ts';
import { demoExpenseRows, productLedgerRows, withProductSales, DEMO_PRODUCTS, isMissingTable } from './lib/demoSeedExtras.ts';
import { voucherStatus, isVoucherSaleReceipt, paidByVoucher } from './lib/giftVouchers.ts';
import { productShares, isLowStock } from './lib/products.ts';
import { answerRows } from './lib/formTemplates.ts';
import { staleReason } from './lib/queueSupersede.js';

let n = 0;
const ok = async (name: string, fn: () => unknown) => { await fn(); n++; console.log(`ok - ${name}`); };

type Row = Record<string, any>;
function memoryDb(opts: { missing?: string[]; ownerId?: string } = {}) {
  const tables = new Map<string, Row[]>();
  let seq = 0;
  const uuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;
  const rowsOf = (t: string) => { if (!tables.has(t)) tables.set(t, []); return tables.get(t)!; };
  const db = {
    tables,
    from(table: string) {
      let op = 'select';
      let payload: Row[] = [];
      const filters: Array<(r: Row) => boolean> = [];
      const run = () => {
        if (opts.missing?.includes(table)) return { data: null, error: { code: '42P01', message: `relation "public.${table}" does not exist` } };
        if (op === 'insert') {
          const out = payload.map((r) => ({ id: r.id ?? uuid(), ...r }));
          rowsOf(table).push(...out);
          return { data: out, error: null };
        }
        if (op === 'delete') { tables.set(table, rowsOf(table).filter((r) => !filters.every((f) => f(r)))); return { data: [], error: null }; }
        if (op === 'select') return { data: rowsOf(table).filter((r) => filters.every((f) => f(r))), error: null };
        return { data: [], error: null };
      };
      const api: any = {
        insert(rows: Row | Row[]) { op = 'insert'; payload = Array.isArray(rows) ? rows : [rows]; return api; },
        upsert() { op = 'upsert'; return api; },
        update() { op = 'update'; return api; },
        delete() { op = 'delete'; return api; },
        select() { return api; },
        eq(c: string, v: unknown) { filters.push((r) => r[c] === v); return api; },
        neq(c: string, v: unknown) { filters.push((r) => r[c] !== v); return api; },
        in(c: string, v: unknown[]) { filters.push((r) => v.includes(r[c])); return api; }, is() { return api; }, order() { return api; }, limit() { return api; },
        async maybeSingle() {
          if (table === 'tenants' && op === 'select') return { data: opts.ownerId ? { owner_id: opts.ownerId } : null, error: null };
          const r = run(); return { data: Array.isArray(r.data) ? r.data[0] ?? null : null, error: r.error };
        },
        then(res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) { return Promise.resolve(run()).then(res, rej); },
      };
      return api;
    },
    storage: { from: () => ({ list: async () => ({ data: [] }), remove: async () => ({ error: null }) }) },
    auth: { admin: { listUsers: async () => ({ data: { users: [] } }) } },
  };
  return db;
}

// Wednesday 2026-12-16, noon in Israel: mid-month, so this month has receipts to carry product lines.
const NOW = new Date('2026-12-16T10:00:00Z');

// NOT NULL columns without a default, per table, read from information_schema on 2026-12-28 (tenant_id everywhere).
const REQUIRED: Record<string, string[]> = {
  products: ['tenant_id', 'name', 'price'],
  product_stock_ledger: ['tenant_id', 'product_id', 'kind', 'delta', 'stock_after', 'idem_key'],
  gift_vouchers: ['tenant_id', 'code', 'token', 'initial_amount', 'balance', 'expires_at', 'sold_via'],
  gift_voucher_ledger: ['tenant_id', 'voucher_id', 'kind', 'amount', 'balance_after'],
  package_offerings: ['tenant_id', 'service', 'sessions'],
  packages: ['tenant_id'],
  package_entries: ['tenant_id', 'package_id', 'delta'],
  forms: ['tenant_id', 'form_type'],
  expenses: ['tenant_id', 'amount', 'expense_date'],
  whatsapp_messages: ['recipient_phone', 'message_body', 'status'],
  visit_feedback: ['tenant_id', 'appointment_id', 'mood'],
};

for (const field of ['cosmetics', 'nails'] as const) {
  const tenantId = DEMO_TENANT_IDS[field];
  const db = memoryDb({ ownerId: 'owner-1' });
  const res = await resetDemoTenant(db as never, field, NOW);
  const t = (name: string) => db.tables.get(name) || [];

  await ok(`${field}: the reset succeeds and every new table gets rows with its required columns`, () => {
    assert.deepEqual(res, { ok: true });
    for (const [table, cols] of Object.entries(REQUIRED)) {
      const rows = t(table);
      assert.ok(rows.length > 0, `${table} has rows`);
      for (const r of rows) {
        for (const c of cols) assert.ok(r[c] !== undefined && r[c] !== null && r[c] !== '', `${table}.${c} set`);
        if ('tenant_id' in r) assert.equal(r.tenant_id, tenantId, `${table} row belongs to the demo tenant`);
      }
    }
  });

  await ok(`${field}: products, one low and one out of stock, sold on this month's receipts with a ledger that adds up`, () => {
    const products = t('products');
    assert.equal(products.length, DEMO_PRODUCTS[field].length);
    assert.ok(products.some((p) => p.stock === 0), 'one out of stock');
    assert.ok(products.some((p) => p.stock > 0 && isLowStock(p as never)), 'one low');
    const sales = t('receipts').filter((r) => productShares(r).units > 0);
    assert.ok(sales.length >= 3, 'product lines ride on receipts');
    for (const r of sales) assert.equal(r.created_at.slice(0, 7), '2026-12', 'this month');
    const led = t('product_stock_ledger');
    for (const p of products) {
      const mine = led.filter((l) => l.product_id === p.id);
      assert.equal(mine.reduce((s, l) => s + l.delta, 0), p.stock, `${p.name}: ledger sums to stock`);
      assert.equal(mine[mine.length - 1].stock_after, p.stock);
      assert.ok(mine.every((l) => ['received', 'sale'].includes(l.kind)));
      assert.ok(mine.filter((l) => l.kind === 'received').every((l) => l.reason), 'a manual move has its reason (check constraint)');
    }
    for (const l of led.filter((x) => x.kind === 'sale')) {
      const r = t('receipts').find((x) => x.id === l.receipt_id);
      const items = JSON.parse(r!.items);
      assert.equal(l.idem_key, `sale:${r!.id}:${l.line_no}`, 'the database function\'s key');
      assert.equal(items[l.line_no - 1].product_id, l.product_id, 'line_no points at the product line');
    }
  });

  await ok(`${field}: gift vouchers active, partly used and used, with codes, tokens and their ledger`, () => {
    const v = t('gift_vouchers');
    assert.deepEqual(v.map((x) => voucherStatus(x as never, NOW)).sort(), ['active', 'active', 'used']);
    assert.ok(v.some((x) => x.balance > 0 && x.balance < x.initial_amount), 'one partly used');
    for (const x of v) {
      assert.match(x.code, /^[0-9A-HJKMNP-TV-Z]{8}$/);
      assert.match(x.token, /^[0-9a-f]{48}$/);
      assert.ok(x.receipt_id && t('receipts').some((r) => r.id === x.receipt_id && isVoucherSaleReceipt(r)), 'sold with a sale receipt');
      const led = t('gift_voucher_ledger').filter((l) => l.voucher_id === x.id);
      assert.equal(led.reduce((s, l) => s + l.amount, 0), x.balance, 'ledger sums to balance');
      for (const l of led.filter((y) => y.kind === 'redeem')) assert.ok(paidByVoucher(t('receipts').find((r) => r.id === l.receipt_id)), 'redemption names its visit');
    }
  });

  await ok(`${field}: two package offerings and two sold packages with sessions drawn`, () => {
    assert.equal(t('package_offerings').length, 2);
    const pk = t('packages');
    assert.equal(pk.length, 2);
    for (const p of pk) {
      const used = t('package_entries').filter((e) => e.package_id === p.id && e.delta === -1).length;
      assert.ok(used > 0 && used < p.total_sessions, 'sessions used, some left');
      assert.ok(p.offering_id, 'sold from an offering');
    }
    assert.equal(t('receipts').filter((r) => String(r.service).startsWith('חבילה: ')).length, 2, 'each sale has its receipt');
  });

  await ok(`${field}: two signed forms the answers sheet can read`, () => {
    const f = t('forms');
    assert.equal(f.length, 2);
    for (const x of f) {
      assert.equal(x.status, 'signed');
      assert.ok(x.signed_at && String(x.signature).startsWith('data:image/'));
      assert.ok(answerRows(x.form_type, x.form_data).every((r) => r.kind === 'question'), 'every key is a question of the template');
    }
  });

  await ok(`${field}: WhatsApp log with delivery statuses and one reminder in the queue that the queue keeps`, () => {
    const w = t('whatsapp_messages');
    assert.ok(w.filter((m) => m.status === 'sent').length >= 3);
    assert.ok(w.some((m) => m.delivery_status === 'read') && w.some((m) => m.delivery_status === 'delivered'));
    for (const m of w) assert.ok(m.delivery_status == null || ['delivered', 'read', 'undelivered'].includes(m.delivery_status), 'check constraint');
    const queued = w.filter((m) => m.status === 'pending_manual');
    assert.equal(queued.length, 1);
    const appt = t('appointments').find((a) => a.id === queued[0].appointment_id);
    assert.equal(staleReason(queued[0], appt), null, 'pruneStaleQueue would not dismiss it');
  });

  await ok(`${field}: three visit-feedback rows on past visits without a review, one private note`, () => {
    const fb = t('visit_feedback');
    assert.equal(fb.length, 3);
    assert.equal(new Set(fb.map((x) => x.appointment_id)).size, 3, 'unique per appointment');
    assert.ok(fb.every((x) => ['happy', 'unhappy'].includes(x.mood)));
    assert.equal(fb.filter((x) => x.mood === 'unhappy' && x.body).length, 1);
    const reviewed = new Set(t('reviews').map((r) => r.appointment_id));
    assert.ok(fb.every((x) => !reviewed.has(x.appointment_id)));
  });

  await ok(`${field}: eight expenses, this month never after today, in the allowed categories`, () => {
    const e = t('expenses');
    assert.equal(e.length, 8);
    assert.ok(e.every((x) => ['materials', 'equipment', 'marketing', 'rent', 'other'].includes(x.category)));
    assert.ok(e.every((x) => x.expense_date <= '2026-12-16'));
    assert.equal(e.filter((x) => x.expense_date.startsWith('2026-11')).length, 3);
  });

  await ok(`${field}: a second reset leaves the same counts (idempotent)`, async () => {
    const before = Object.fromEntries(Object.keys(REQUIRED).map((k) => [k, t(k).filter((r) => r.tenant_id === tenantId || k === 'whatsapp_messages').length]));
    assert.deepEqual(await resetDemoTenant(db as never, field, NOW), { ok: true });
    const after = Object.fromEntries(Object.keys(REQUIRED).map((k) => [k, t(k).filter((r) => r.tenant_id === tenantId || k === 'whatsapp_messages').length]));
    assert.deepEqual(after, before);
  });
}

await ok('a table missing on this install is skipped and the reset still succeeds', async () => {
  const missing = ['products', 'product_stock_ledger', 'gift_vouchers', 'gift_voucher_ledger', 'packages', 'visit_feedback', 'expenses'];
  const db = memoryDb({ ownerId: 'owner-1', missing });
  assert.deepEqual(await resetDemoTenant(db as never, 'cosmetics', NOW), { ok: true });
  assert.ok((db.tables.get('receipts') || []).length > 0, 'the core seed is still there');
  assert.ok((db.tables.get('forms') || []).length === 2, 'the parts whose tables exist still seed');
  const receipts = db.tables.get('receipts') || [];
  assert.ok(!receipts.some((r) => String(r.service).startsWith('שובר מתנה')), 'no voucher sale receipt without its voucher');
  assert.ok(!receipts.some((r) => productShares(r).units > 0), 'no product line without its product');
  assert.ok(!receipts.some((r) => String(r.service).startsWith('חבילה: ')), 'no package sale receipt without its package');
  assert.equal((db.tables.get('package_offerings') || []).length, 0, 'nothing of a part whose tables are not all there');
  assert.ok(isMissingTable({ code: '42P01' }) && isMissingTable({ message: 'Could not find the table public.x' }) && !isMissingTable({ code: '23505' }));
});

await ok('on the first of the month, this month\'s expenses are all dated today and no product line lands in another month', () => {
  const first = new Date('2026-12-01T08:00:00Z');
  const rows = demoExpenseRows('t', 'nails', first);
  assert.ok(rows.filter((r) => r.expense_date.startsWith('2026-12')).every((r) => r.expense_date === '2026-12-01'));
  const receipts = [{ amount: 100, items: '[]', created_at: '2026-11-30T10:00:00Z', client_id: 'c' }];
  assert.deepEqual(withProductSales(receipts, [{ id: 'p', name: 'x', brand: null, price: 10, stock: 1 }], 'nails', first), receipts);
  assert.equal(productLedgerRows('t', [{ id: 'p', name: 'x', brand: null, price: 10, stock: 1 }], [], first).length, 1, 'only the opening delivery');
});

console.log(`test-demo-seed-screens: ${n} ok`);
