// lib/demoSeedExtras.ts
//
// The rest of the demo clinic (demo screens audit 2026-12-28): the screens that stood empty in the demo because the hourly reset
// wiped their tables and seeded nothing. Called by resetDemoTenant (lib/demoSeed.ts) after the wipe and the core seed.
//
//   products / product_stock_ledger         six products with stock (one low, one out), sold on this month's receipts
//   gift_vouchers / gift_voucher_ledger     one active, one partly used, one used, each with its sale receipt and redemption
//   package_offerings / packages / _entries two offerings, two sold packages with sessions drawn
//   forms                                   two signed health declarations on sample clients
//   expenses                                eight, this month and last month
//   whatsapp_messages                       sent reminders and confirmations with delivery statuses, one waiting in the queue
//   visit_feedback                          three answers to "איך היה?"
//
// Every row is written the way the product writes it (same columns, same item shapes, same ledger keys), so the screens read
// it with no special case. All of it is sample data: invented product names and amounts, the same fake clients as the rest of
// the seed. Dates are relative to `now`, ids come from the database, codes and tokens are fixed per tenant.
//
// Each part is best-effort: a table missing on this install, or any failure, is logged and skipped, and never fails the reset.

import { createHash } from 'node:crypto';
import type { DemoField } from './demoTenants.ts';
import { israelDate, israelToUtcIso } from './demoWeek.ts';
import { voucherTitle, voucherItem, voucherRedeemNote, expiryFrom, VOUCHER_SERVICE_PREFIX, DEFAULT_VALIDITY_MONTHS } from './giftVouchers.ts';
import { PRODUCT_ITEM_KIND } from './products.ts';
import { hebrewDate, timeRange } from './messages.js';

type Db = { from: (table: string) => any };
type Row = Record<string, any>;

// ── Dates ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const addDays = (date: string, n: number) => { const [y, m, d] = date.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
/** `n` days before today (Israel), at `minutes` past midnight Israel time, as UTC ISO. */
const daysAgoIso = (now: Date, n: number, minutes = 12 * 60) => israelToUtcIso(addDays(israelDate(now), -n), minutes);
const ymOf = (iso: string) => israelDate(new Date(iso)).slice(0, 7);

/** A missing table (a migration not run here): skipped quietly, like the wipe does. */
export function isMissingTable(e: { code?: unknown; message?: unknown } | null | undefined): boolean {
  if (!e) return false;
  return /42P01|PGRST205/.test(String(e.code || '')) || /does not exist|Could not find the table/i.test(String(e.message || ''));
}
function logSkip(part: string, e: unknown) {
  const err = e as { message?: string } | null;
  if (isMissingTable(err as never)) console.warn(`[demo-seed] ${part} skipped: table not on this install`);
  else console.error(`[demo-seed] ${part} skipped:`, err?.message || String(e));
}
async function ins(db: Db, table: string, rows: Row[], cols = 'id'): Promise<Row[]> {
  if (!rows.length) return [];
  const { data, error } = await db.from(table).insert(rows).select(cols);
  if (error) throw Object.assign(new Error(`${table}: ${error.message}`), { code: error.code });
  return (data || []) as Row[];
}
/** Every table a part writes is there, checked BEFORE its first write, so a missing one never leaves half a part (a sale receipt
 *  with no voucher behind it). Throws the missing-table error, which the part's caller logs as a skip. */
async function probe(db: Db, tables: string[]): Promise<void> {
  for (const t of tables) {
    const { error } = await db.from(t).select('id').limit(1);
    if (error) throw Object.assign(new Error(`${t}: ${error.message}`), { code: error.code });
  }
}
/** Best-effort: receipts a part wrote before it failed (income with nothing behind it). The next reset wipes them anyway. */
async function dropReceipts(db: Db, tenantId: string, rows: Row[]): Promise<void> {
  const ids = rows.map((r) => r.id).filter(Boolean);
  if (!ids.length) return;
  try { await db.from('receipts').delete().eq('tenant_id', tenantId).in('id', ids); } catch { /* the next reset */ }
}
const itemsOf = (r: Row): Row[] => { let v = r?.items; if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = null; } } return Array.isArray(v) ? v : []; };

// ── 1. Products ─────────────────────────────────────────────────────────────────────────────────────────────────────
type ProductDef = { name: string; brand: string | null; category: string; price: number; cost: number; stock: number; low: number; routine: string[] };
// `stock` is what the screen shows after this month's sales; the opening delivery is worked out from the sales actually seeded.
export const DEMO_PRODUCTS: Record<DemoField, ProductDef[]> = {
  cosmetics: [
    { name: 'סרום ויטמין C', brand: 'קו הבית', category: 'טיפוח פנים', price: 189, cost: 85, stock: 8, low: 2, routine: ['serum', 'vitamin_c'] },
    { name: 'קרם הגנה SPF 50', brand: null, category: 'הגנה מהשמש', price: 149, cost: 62, stock: 1, low: 2, routine: ['spf'] },
    { name: 'ג׳ל ניקוי עדין', brand: 'קו הבית', category: 'ניקוי', price: 119, cost: 48, stock: 11, low: 2, routine: ['cleanser'] },
    { name: 'קרם לחות עם סרמידים', brand: null, category: 'טיפוח פנים', price: 169, cost: 70, stock: 6, low: 2, routine: ['moisturizer'] },
    { name: 'מסכת חימר מטהרת', brand: null, category: 'מסכות', price: 99, cost: 38, stock: 0, low: 1, routine: ['mask'] },
    { name: 'קרם עיניים', brand: 'קו הבית', category: 'טיפוח פנים', price: 159, cost: 66, stock: 5, low: 2, routine: ['eye'] },
  ],
  nails: [
    { name: 'שמן ציפורניים וקוטיקולה', brand: 'קו הבית', category: 'טיפוח ציפורניים', price: 59, cost: 18, stock: 13, low: 3, routine: [] },
    { name: 'קרם ידיים מזין', brand: null, category: 'טיפוח ידיים', price: 69, cost: 24, stock: 1, low: 2, routine: [] },
    { name: 'מחזק ציפורניים', brand: null, category: 'טיפוח ציפורניים', price: 79, cost: 30, stock: 7, low: 2, routine: [] },
    { name: 'לק ג׳ל לבית, ורוד עתיק', brand: null, category: 'לקים', price: 49, cost: 16, stock: 0, low: 1, routine: [] },
    { name: 'פצירה מקצועית', brand: null, category: 'אביזרים', price: 25, cost: 6, stock: 20, low: 5, routine: [] },
    { name: 'מסיר לק ללא אצטון', brand: null, category: 'אביזרים', price: 39, cost: 12, stock: 10, low: 3, routine: [] },
  ],
};
// [product index, units]: the product lines added to this month's treatment receipts (a client takes home what she was treated with).
const PRODUCT_SALES: Record<DemoField, Array<[number, number]>> = {
  cosmetics: [[0, 1], [1, 2], [4, 2], [2, 1], [1, 1]],
  nails: [[0, 2], [1, 2], [3, 1], [2, 1], [3, 2]],
};

export type SeededProduct = { id: string; name: string; brand: string | null; price: number; stock: number };

/** The catalog, written before the receipts so a sale line can name its product. [] when the table is missing or the insert fails. */
export async function seedDemoProducts(db: Db, tenantId: string, field: DemoField, now: Date): Promise<SeededProduct[]> {
  try {
    const at = daysAgoIso(now, 45, 9 * 60);
    const rows = DEMO_PRODUCTS[field].map((p) => ({
      tenant_id: tenantId, name: p.name, brand: p.brand, category: p.category, price: p.price, cost_price: p.cost,
      stock: p.stock, low_stock_threshold: p.low, routine_types: p.routine, created_at: at, updated_at: at,
    }));
    const out = await ins(db, 'products', rows, 'id, name, brand, price, stock');
    return out.map((r) => ({ id: String(r.id), name: String(r.name), brand: r.brand ?? null, price: Number(r.price) || 0, stock: Number(r.stock) || 0 }));
  } catch (e) {
    logSkip('products', e);
    return [];
  }
}

/**
 * This month's treatment receipts with product lines added, exactly as the till writes them (lib/products.ts productItem: kind
 * 'product' and product_id), and the receipt's amount raised by what the products cost. Pure. Receipts of other months and
 * receipts without a client are left as they are.
 */
export function withProductSales<T extends { amount: number; items: string; created_at: string; client_id?: unknown }>(receipts: T[], products: SeededProduct[], field: DemoField, now: Date): T[] {
  if (!products.length) return receipts;
  const month = israelDate(now).slice(0, 7);
  const candidates = receipts.map((r, i) => ({ r, i })).filter(({ r }) => r.client_id && ymOf(r.created_at) === month);
  if (!candidates.length) return receipts;
  const sales = PRODUCT_SALES[field].filter(([p]) => products[p]);
  const step = Math.max(1, Math.floor(candidates.length / sales.length));
  const out = receipts.slice();
  sales.forEach(([pIdx, qty], k) => {
    const c = candidates[k * step];
    if (!c) return;
    const p = products[pIdx];
    const items = itemsOf(out[c.i] as Row);
    items.push({ id: `product-${p.id}`, name: p.name, brand: p.brand, price: p.price, qty, kind: PRODUCT_ITEM_KIND, product_id: p.id, color: '#E9A9A1' });
    out[c.i] = { ...out[c.i], amount: Number(out[c.i].amount) + p.price * qty, items: JSON.stringify(items) };
  });
  return out;
}

/**
 * The stock ledger behind the numbers on the screen: an opening delivery 45 days ago, then one 'sale' row per product line under
 * the same key the database function writes (sale:<receipt>:<line>), ending at the product's stock.
 */
export function productLedgerRows(tenantId: string, products: SeededProduct[], receipts: Row[], now: Date): Row[] {
  const sales: Array<{ pid: string; qty: number; receiptId: string; line: number; at: string }> = [];
  for (const r of receipts) {
    itemsOf(r).forEach((it, i) => {
      if (it?.kind === PRODUCT_ITEM_KIND && it.product_id) sales.push({ pid: String(it.product_id), qty: Math.max(1, Number(it.qty) || 1), receiptId: String(r.id), line: i + 1, at: String(r.created_at) });
    });
  }
  sales.sort((a, b) => a.at.localeCompare(b.at));
  const rows: Row[] = [];
  for (const p of products) {
    const mine = sales.filter((s) => s.pid === p.id);
    const opening = p.stock + mine.reduce((n, s) => n + s.qty, 0);
    let stock = opening;
    rows.push({ tenant_id: tenantId, product_id: p.id, kind: 'received', delta: opening, stock_after: opening, idem_key: `open:${p.id}`, reason: 'מלאי פתיחה', created_at: daysAgoIso(now, 45, 9 * 60 + 5) });
    for (const s of mine) {
      stock -= s.qty;
      rows.push({ tenant_id: tenantId, product_id: p.id, kind: 'sale', delta: -s.qty, stock_after: stock, receipt_id: s.receiptId, line_no: s.line, idem_key: `sale:${s.receiptId}:${s.line}`, created_at: s.at });
    }
  }
  return rows;
}

export async function seedDemoProductLedger(db: Db, tenantId: string, products: SeededProduct[], receipts: Row[], now: Date): Promise<number> {
  if (!products.length) return 0;
  try {
    const rows = productLedgerRows(tenantId, products, receipts, now);
    await ins(db, 'product_stock_ledger', rows);
    return rows.length;
  } catch (e) {
    logSkip('product stock ledger', e);
    return 0;
  }
}

// ── The rest ────────────────────────────────────────────────────────────────────────────────────────────────────────
export type ExtrasContext = {
  db: Db;
  tenantId: string;
  field: DemoField;
  now: Date;
  services: Array<{ name: string; price: number; duration: number }>;
  clientIds: string[];
  nameOf: (clientIndex: number) => string;
  phoneOf: (clientIndex: number) => string;
  /** The seeded appointments, as inserted. */
  appts: Array<{ id: string; date: string; start_minute: number; duration?: number; service?: string; client_id: string; name: string; confirmation_status: string }>;
  /** Past confirmed appointments the reviews do not use. */
  feedbackAppts: Array<{ id: string; date: string; client_id: string; name: string }>;
};

const first = (name: string) => String(name || '').split(' ')[0] || name;
const svcAt = (c: ExtrasContext, i: number) => c.services[i % Math.max(1, c.services.length)] || { name: 'טיפול', price: 250, duration: 60 };

// ── 2. Gift vouchers ──
/** A fixed per-tenant public token (48 hex, like newVoucherToken): the same after every reset, different for each demo. */
export const demoVoucherToken = (tenantId: string, n: number) => createHash('sha256').update(`kalmea-demo-voucher:${tenantId}:${n}`).digest('hex').slice(0, 48);
export const DEMO_VOUCHER_CODES = ['DEM0GV01', 'DEM0GV02', 'DEM0GV03'];

async function seedVouchers(c: ExtrasContext): Promise<Record<string, number>> {
  const { db, tenantId, now } = c;
  const s0 = svcAt(c, 0), s1 = svcAt(c, 1);
  const s0Price = Math.min(5000, Math.max(20, Math.round(Number(s0.price) || 250)));
  const v2Redeem = Math.min(Math.round(Number(s1.price) || 250), 400);
  const plan = [
    { n: 1, kind: 'amount', service: null as string | null, initial: 300, buyer: 8, recipient: 'שקד', message: 'יום הולדת שמח! מגיע לך רגע של פינוק 💐', soldAgo: 6, method: 'ביט', redeem: null as null | { amount: number; ago: number; client: number; visit: { name: string; price: number } } },
    { n: 2, kind: 'amount', service: null, initial: 500, buyer: 9, recipient: first(c.nameOf(12)), message: null, soldAgo: 40, method: 'אשראי', redeem: { amount: v2Redeem, ago: 12, client: 12, visit: { name: s1.name, price: Math.max(v2Redeem, Math.round(Number(s1.price) || v2Redeem)) } } },
    { n: 3, kind: 'service', service: s0.name, initial: s0Price, buyer: 10, recipient: first(c.nameOf(11)), message: 'לכבוד החתונה, באהבה גדולה', soldAgo: 70, method: 'מזומן', redeem: { amount: s0Price, ago: 20, client: 11, visit: { name: s0.name, price: s0Price } } },
  ];
  const code = (n: number) => DEMO_VOUCHER_CODES[n - 1];

  // The receipts first (gift_vouchers.receipt_id and the ledger point at them): the sale, and the visit the voucher paid.
  const receiptRows: Row[] = [];
  for (const v of plan) {
    const title = voucherTitle({ kind: v.kind, service_name: v.service, initial_amount: v.initial });
    receiptRows.push({
      tenant_id: tenantId, client_id: c.clientIds[v.buyer] ?? null, client_name: c.nameOf(v.buyer), appointment_id: null,
      service: `${VOUCHER_SERVICE_PREFIX}: ${title}`, amount: v.initial, payment_method: v.method,
      note: `שובר מתנה ל${v.recipient}, קוד ${code(v.n)}`,
      items: JSON.stringify([voucherItem({ title, amount: v.initial, code: code(v.n) })]), discount: 0,
      created_at: daysAgoIso(now, v.soldAgo, 17 * 60 + 10),
    });
    if (v.redeem) {
      receiptRows.push({
        tenant_id: tenantId, client_id: c.clientIds[v.redeem.client] ?? null, client_name: c.nameOf(v.redeem.client), appointment_id: null,
        service: v.redeem.visit.name, amount: v.redeem.visit.price - v.redeem.amount, payment_method: 'מזומן',
        note: voucherRedeemNote(code(v.n), v.redeem.amount),
        items: JSON.stringify([{ id: '1', name: v.redeem.visit.name, price: v.redeem.visit.price, qty: 1 }]), discount: 0,
        created_at: daysAgoIso(now, v.redeem.ago, 13 * 60 + 30),
      });
    }
  }
  await probe(db, ['gift_vouchers', 'gift_voucher_ledger']);
  const receipts = await ins(db, 'receipts', receiptRows, 'id, note');
  const receiptByNote = new Map(receipts.map((r) => [String(r.note), String(r.id)]));

  const voucherRows = plan.map((v) => {
    const soldAt = daysAgoIso(now, v.soldAgo, 17 * 60);
    return {
      tenant_id: tenantId, code: code(v.n), token: demoVoucherToken(tenantId, v.n), kind: v.kind, service_name: v.service,
      initial_amount: v.initial, balance: v.initial - (v.redeem?.amount || 0), status: 'active',
      expires_at: expiryFrom(new Date(soldAt), DEFAULT_VALIDITY_MONTHS), buyer_name: c.nameOf(v.buyer), buyer_phone: c.phoneOf(v.buyer),
      recipient_name: v.recipient, message: v.message, sold_via: 'till',
      receipt_id: receiptByNote.get(`שובר מתנה ל${v.recipient}, קוד ${code(v.n)}`) ?? null,
      sale_key: `demo-voucher-${v.n}`, created_at: soldAt, updated_at: soldAt,
    };
  });
  let vouchers: Row[];
  try { vouchers = await ins(db, 'gift_vouchers', voucherRows, 'id, code'); } catch (e) { await dropReceipts(db, tenantId, receipts); throw e; }
  const voucherId = new Map(vouchers.map((v) => [String(v.code), String(v.id)]));

  const ledger: Row[] = [];
  for (const v of plan) {
    const id = voucherId.get(code(v.n));
    if (!id) continue;
    ledger.push({ tenant_id: tenantId, voucher_id: id, kind: 'issue', amount: v.initial, balance_after: v.initial, idem_key: 'issue',
      receipt_id: receiptByNote.get(`שובר מתנה ל${v.recipient}, קוד ${code(v.n)}`) ?? null, note: 'נמכר בקופה', created_at: daysAgoIso(now, v.soldAgo, 17 * 60 + 10) });
    if (v.redeem) {
      ledger.push({ tenant_id: tenantId, voucher_id: id, kind: 'redeem', amount: -v.redeem.amount, balance_after: v.initial - v.redeem.amount,
        idem_key: `demo-redeem-${v.n}`, receipt_id: receiptByNote.get(voucherRedeemNote(code(v.n), v.redeem.amount)) ?? null, created_at: daysAgoIso(now, v.redeem.ago, 13 * 60 + 30) });
    }
  }
  await ins(db, 'gift_voucher_ledger', ledger);
  return { gift_vouchers: vouchers.length, gift_voucher_ledger: ledger.length, voucher_receipts: receipts.length };
}

// ── 3. Packages ──
async function seedPackages(c: ExtrasContext): Promise<Record<string, number>> {
  const { db, tenantId, now } = c;
  const s0 = svcAt(c, 0), s1 = svcAt(c, 1);
  const round10 = (n: number) => Math.max(10, Math.round(n / 10) * 10);
  const defs = [
    { service: s0.name, sessions: 6, price: round10((Number(s0.price) || 250) * 6 * 0.85) },
    { service: s1.name, sessions: 4, price: round10((Number(s1.price) || 250) * 4 * 0.9) },
  ];
  await probe(db, ['package_offerings', 'packages', 'package_entries']);
  const offerings = await ins(db, 'package_offerings', defs.map((d, i) => ({ tenant_id: tenantId, name: '', service: d.service, sessions: d.sessions, price: d.price, active: true, sort_order: i, created_at: daysAgoIso(now, 90) })), 'id, service, sessions, price');
  const offeringFor = (i: number) => offerings.find((o) => o.service === defs[i].service && Number(o.sessions) === defs[i].sessions);

  const sold = [
    { def: 0, client: 3, soldAgo: 30, used: 2, months: 6 },
    { def: 1, client: 6, soldAgo: 50, used: 3, months: 0 },
  ];
  // The sale receipts, as handleSavePackage writes them (paid up front, against no visit).
  const receipts = await ins(db, 'receipts', sold.map((p) => {
    const d = defs[p.def];
    return {
      tenant_id: tenantId, client_id: c.clientIds[p.client] ?? null, client_name: c.nameOf(p.client), appointment_id: null,
      service: `חבילה: ${d.service}`, amount: d.price, payment_method: 'אשראי', note: `חבילת ${d.sessions} טיפולים`,
      items: JSON.stringify([{ id: `pkg-${p.def + 1}`, name: `חבילה: ${d.service} (${d.sessions} טיפולים)`, price: d.price, qty: 1 }]), discount: 0,
      created_at: daysAgoIso(now, p.soldAgo, 16 * 60),
    };
  }));
  let packages: Row[];
  try { packages = await ins(db, 'packages', sold.map((p) => {
    const d = defs[p.def];
    const at = daysAgoIso(now, p.soldAgo, 16 * 60);
    const exp = p.months ? new Date(at) : null;
    if (exp) exp.setUTCMonth(exp.getUTCMonth() + p.months);
    return {
      tenant_id: tenantId, client_id: c.clientIds[p.client] ?? null, client_name: c.nameOf(p.client), service: d.service,
      total_sessions: d.sessions, used_sessions: 0, price: d.price, active: true, offering_id: offeringFor(p.def)?.id ?? null,
      expires_at: exp ? `${exp.toISOString().slice(0, 10)}T21:59:59Z` : null, created_at: at,
    };
  }), 'id, client_id'); } catch (e) { await dropReceipts(db, tenantId, receipts); throw e; }
  // Sessions drawn: ledger entries, never a number written by hand (the trigger derives used_sessions from them).
  const entries: Row[] = [];
  sold.forEach((p) => {
    const pkg = packages.find((x) => String(x.client_id) === String(c.clientIds[p.client]));
    if (!pkg) return;
    for (let k = 0; k < p.used; k++) {
      entries.push({ tenant_id: tenantId, package_id: pkg.id, appointment_id: null, delta: -1, reason: 'ניכוי בקופה', created_at: daysAgoIso(now, Math.max(1, p.soldAgo - 7 * (k + 1)), 11 * 60) });
    }
  });
  await ins(db, 'package_entries', entries);
  return { package_offerings: offerings.length, packages: packages.length, package_entries: entries.length, package_receipts: receipts.length };
}

// ── 4. Signed forms ──
// A hand-drawn line, as an image (FormAnswersSheet shows any data:image/ signature). Obviously not anyone's real signature.
export const DEMO_SIGNATURE = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIyNDAiIGhlaWdodD0iODAiIHZpZXdCb3g9IjAgMCAyNDAgODAiPjxwYXRoIGQ9Ik0xNCA1MmMxNC0yNiAyNC0zNCAzMC0yMHMtNiAyNiA0IDE4IDE0LTMwIDI0LTI0LTIgMjIgOCAxOCAxMi0xNCAyMC0xMiA0IDEyIDE0IDggMTAtMTAgMTgtOCA2IDggMTYgNCAxNC02IDIyLTQiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzFGM0EzMCIgc3Ryb2tlLXdpZHRoPSIzIiBzdHJva2UtbGluZWNhcD0icm91bmQiIHN0cm9rZS1saW5lam9pbj0icm91bmQiLz48L3N2Zz4=';
const NO = 'לא', YES = 'כן';
// form_data as /api/forms stores it (lib/formTemplates.ts answersToStore): "<index>" and "<index>_note", strings only.
const answers = (count: number, yes: Record<number, string> = {}) => {
  const out: Record<string, string> = {};
  for (let i = 0; i < count; i++) { out[String(i)] = yes[i] ? YES : NO; if (yes[i]) out[`${i}_note`] = yes[i]; }
  return out;
};
const DEMO_FORMS: Record<DemoField, Array<{ client: number; type: string; data: Record<string, string>; ago: number }>> = {
  // "general": 9 yes/no questions. Client 1's card already says she is sensitive to lanolin (lib/demoWeek.ts clientDetails).
  cosmetics: [
    { client: 0, type: 'general', data: answers(9), ago: 21 },
    { client: 1, type: 'general', data: answers(9, { 2: 'רגישות ללנולין' }), ago: 9 },
  ],
  // "nails_general": 7 yes/no questions.
  nails: [
    { client: 0, type: 'nails_general', data: answers(7), ago: 18 },
    { client: 2, type: 'nails_general', data: answers(7, { 6: 'עור יבש סביב הציפורניים, להשתמש בשמן בסוף' }), ago: 6 },
  ],
};
async function seedForms(c: ExtrasContext): Promise<Record<string, number>> {
  const rows = DEMO_FORMS[c.field].map((f) => {
    const signed = daysAgoIso(c.now, f.ago, 10 * 60);
    return {
      tenant_id: c.tenantId, client_id: c.clientIds[f.client] ?? null, client_name: c.nameOf(f.client), form_type: f.type,
      form_data: f.data, signature: DEMO_SIGNATURE, signed_at: signed, status: 'signed', created_at: daysAgoIso(c.now, f.ago + 1, 18 * 60),
    };
  });
  const out = await ins(c.db, 'forms', rows);
  return { forms: out.length };
}

// ── 5. Expenses ──
const EXPENSES: Record<DemoField, { thisMonth: Array<[number, string, number, string]>; lastMonth: Array<[number, string, number, string]> }> = {
  cosmetics: {
    thisMonth: [[1, 'rent', 3200, 'שכירות הקליניקה'], [3, 'materials', 640, 'סרומים ומסכות לטיפולים'], [8, 'marketing', 450, 'קידום ממומן באינסטגרם'], [15, 'equipment', 180, 'החלפת נורה במנורת הלופה'], [22, 'other', 120, 'כביסת מגבות']],
    lastMonth: [[1, 'rent', 3200, 'שכירות הקליניקה'], [10, 'materials', 720, 'חומרי פילינג וקרמים'], [18, 'marketing', 380, 'קידום ממומן באינסטגרם']],
  },
  nails: {
    thisMonth: [[1, 'rent', 2600, 'שכירות הסטודיו'], [3, 'materials', 540, 'ג׳לים, בסיסים וטופים מהספק'], [8, 'marketing', 350, 'קידום ממומן באינסטגרם'], [15, 'equipment', 420, 'מנורת UV/LED חדשה'], [22, 'other', 160, 'פצירות ומגבונים חד פעמיים']],
    lastMonth: [[1, 'rent', 2600, 'שכירות הסטודיו'], [10, 'materials', 480, 'לקים בצבעי העונה'], [18, 'marketing', 300, 'קידום ממומן באינסטגרם']],
  },
};
/** The expense rows: this month's never after today, last month's on their day. Pure. */
export function demoExpenseRows(tenantId: string, field: DemoField, now: Date): Row[] {
  const today = israelDate(now);
  const day = Number(today.slice(8, 10));
  const ym = today.slice(0, 7);
  const prev = addDays(`${ym}-01`, -1).slice(0, 7);
  const pad = (n: number) => String(n).padStart(2, '0');
  const e = EXPENSES[field];
  return [
    ...e.thisMonth.map(([d, category, amount, description]) => ({ tenant_id: tenantId, expense_date: `${ym}-${pad(Math.min(d, day))}`, category, amount, description })),
    ...e.lastMonth.map(([d, category, amount, description]) => ({ tenant_id: tenantId, expense_date: `${prev}-${pad(d)}`, category, amount, description })),
  ];
}
async function seedExpenses(c: ExtrasContext): Promise<Record<string, number>> {
  const out = await ins(c.db, 'expenses', demoExpenseRows(c.tenantId, c.field, c.now));
  return { expenses: out.length };
}

// ── 6. WhatsApp log and the one-tap queue ──
async function seedWhatsapp(c: ExtrasContext): Promise<Record<string, number>> {
  const { now } = c;
  const today = israelDate(now);
  const phoneOfClient = (clientId: string) => { const i = c.clientIds.indexOf(clientId); return i >= 0 ? c.phoneOf(i) : c.phoneOf(0); };
  const slot = (a: ExtrasContext['appts'][number]) => `${hebrewDate(a.date)}, ${timeRange(a.start_minute, a.duration ?? null)}`;
  const past = c.appts.filter((a) => a.date < today && a.confirmation_status === 'confirmed').slice(-4);
  const upcoming = c.appts.filter((a) => a.date > today && a.confirmation_status !== 'cancelled');
  const rows: Row[] = [];
  const at = (date: string, minutes: number) => israelToUtcIso(date, minutes);
  const delivered: Array<[string, string | null]> = [['reminder', 'read'], ['confirmation', 'read'], ['reminder', 'delivered'], ['booking_confirm', null]];
  past.forEach((a, i) => {
    const [type, delivery] = delivered[i % delivered.length];
    const sentAt = type === 'booking_confirm' ? at(addDays(a.date, -5), 14 * 60 + 20) : at(addDays(a.date, -1), 10 * 60 + i * 3);
    const body = type === 'reminder'
      ? `היי ${first(a.name)} 🌸\nתזכורת לתור שלך מחר, ${slot(a)}\n${a.service || ''}\nמחכה לך, רונית`
      : type === 'confirmation'
        ? `היי ${first(a.name)}, רק מוודאת שאת מגיעה מחר, ${slot(a)} 🙏\nאפשר לענות כן או לא`
        : `היי ${first(a.name)}, התור שלך נקבע 💗\n${slot(a)}\n${a.service || ''}\nנתראה!`;
    const deliveredAt = delivery ? new Date(new Date(sentAt).getTime() + 2 * 60000).toISOString() : null;
    rows.push({
      tenant_id: c.tenantId, recipient_name: a.name, recipient_phone: phoneOfClient(a.client_id), message_body: body, message_type: type,
      status: 'sent', green_api_id: `demo-${i + 1}`, delivery_status: delivery, delivered_at: deliveredAt,
      read_at: delivery === 'read' ? new Date(new Date(sentAt).getTime() + 25 * 60000).toISOString() : null,
      appointment_id: a.id, created_at: sentAt,
    });
  });
  // One reminder waiting for her tap in "הודעות מוכנות": for the next visit, with its slot printed the way the queue checks it.
  const next = upcoming[0];
  if (next) {
    rows.push({
      tenant_id: c.tenantId, recipient_name: next.name, recipient_phone: phoneOfClient(next.client_id),
      message_body: `היי ${first(next.name)} 🌸\nתזכורת לתור שלך ${slot(next)}\n${next.service || ''}\nמחכה לך, רונית`,
      message_type: 'reminder', status: 'pending_manual', appointment_id: next.id, created_at: new Date(now.getTime() - 40 * 60000).toISOString(),
    });
  }
  const out = await ins(c.db, 'whatsapp_messages', rows);
  return { whatsapp_messages: out.length };
}

// ── 7. Visit feedback ──
async function seedFeedback(c: ExtrasContext): Promise<Record<string, number>> {
  const picks = c.feedbackAppts.slice(0, 3);
  const rows = picks.map((a, i) => {
    const at = israelToUtcIso(a.date, 20 * 60 + i * 7);
    return {
      tenant_id: c.tenantId, appointment_id: a.id, client_id: a.client_id, client_name: a.name,
      mood: i === 2 ? 'unhappy' : 'happy',
      body: i === 2 ? 'היה נעים, רק חיכיתי כמה דקות בכניסה. בפעם הבאה אשמח שנתחיל בזמן.' : null,
      google_clicked_at: i === 0 ? new Date(new Date(at).getTime() + 3 * 60000).toISOString() : null,
      read_at: null, created_at: at, updated_at: at,
    };
  });
  const out = await ins(c.db, 'visit_feedback', rows);
  return { visit_feedback: out.length };
}

/** Parts 2 to 7, side by side (none depends on another). Each part that fails is logged and left out; never throws. */
export async function seedDemoExtras(c: ExtrasContext): Promise<Record<string, number>> {
  const parts: Array<[string, (c: ExtrasContext) => Promise<Record<string, number>>]> = [
    ['gift vouchers', seedVouchers], ['packages', seedPackages], ['forms', seedForms], ['expenses', seedExpenses],
    ['whatsapp messages', seedWhatsapp], ['visit feedback', seedFeedback],
  ];
  const results = await Promise.all(parts.map(async ([name, fn]) => {
    try { return await fn(c); } catch (e) { logSkip(name, e); return {}; }
  }));
  return Object.assign({}, ...results);
}
