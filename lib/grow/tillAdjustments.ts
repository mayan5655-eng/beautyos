// lib/grow/tillAdjustments.ts
//
// Client credit and the booking deposit taken off a Grow payment link at the till (2026-12-15 audit, money finding 2).
//
// Before: the link's amount was lowered by the credit and the deposit, but they were marked used ONLY by the till's browser
// (app/beautyos.jsx applyCashierAdjustments, from GrowChargePanel's polling). A link paid after the till was closed, or after the panel
// stopped polling (4 minutes), left the credit unused and the deposit unapplied: the next visit offered the same money again.
//
// Now, like the loyalty reward (PR #20) and the membership credit: the charge route validates what was taken off and stores it WITH the
// payment (grow_payments.till_adjustments); when Grow's verified callback says the link was paid, the server marks it used for the
// payment's receipt (lib/grow/service.ts Deps.onReceipt), BEFORE receipt_id goes on the payment, so the browser's own write for the same
// receipt (an older till) finds it already used:
//   credit   useCredit(..., receiptId): once per receipt (a second call for the same receipt uses nothing more).
//   deposit  applyDeposit(..., receiptId): compare-and-set on the consent (claimDepositApplied), once.
import { applyDeposit, depositForCashier } from './cancelFees.ts';
import type { Deps as CancelDeps } from './cancelFees.ts';

export type TillAdjustments = {
  credit?: { client_id: string; amount: number } | null;
  deposit?: { appointment_id: string; used: number } | null;
  /** A package session the till drew for this visit (2026-12-26 audit): drawn by the server when the link is paid, however late. */
  package?: { package_id: string; client_id: string; appointment_id: string | null } | null;
};

const MAX = 20000;
const money = (v: unknown): number | null => {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0 || n > MAX) return null;
  return Math.round(n * 100) / 100;
};

/** The body's `credit` (a number, or { amount }) and `deposit` ({ used } or a number): null when absent, 'bad' when malformed. */
export function parseTillRequest(b: { credit?: unknown; deposit?: unknown }): { credit: number | null; depositUsed: number | null } | 'bad' {
  let credit: number | null = null;
  let depositUsed: number | null = null;
  if (b.credit != null && b.credit !== 0) {
    const raw = typeof b.credit === 'object' ? (b.credit as Record<string, unknown>).amount : b.credit;
    credit = money(raw);
    if (credit === null) return 'bad';
  }
  if (b.deposit != null && b.deposit !== 0) {
    const raw = typeof b.deposit === 'object' ? (b.deposit as Record<string, unknown>).used : b.deposit;
    depositUsed = money(raw);
    if (depositUsed === null) return 'bad';
  }
  return { credit, depositUsed };
}

export type ValidateResult = { ok: true; adjustments: TillAdjustments | null } | { ok: false; status: number; error: string };

/**
 * Checked on the server before the link exists: the credit is hers (the client of this payment) and there is that much unused; the deposit
 * is this appointment's, paid, not used yet, and the part taken off is not more than it. Refused rather than dropped: the link's amount
 * was already lowered for it, so the money must be accounted for.
 */
export async function validateTillAdjustments(
  d: CancelDeps | null,
  i: { tenantId: string; clientId: string | null; appointmentId: string | null; credit: number | null; depositUsed: number | null },
): Promise<ValidateResult> {
  if (i.credit === null && i.depositUsed === null) return { ok: true, adjustments: null };
  if (!d) return { ok: false, status: 409, error: 'ניכוי הקרדיט או המקדמה לא זמין כרגע. הסירי אותו ונסי שוב.' };
  const out: TillAdjustments = {};
  if (i.credit !== null) {
    if (!i.clientId) return { ok: false, status: 400, error: 'כדי לנכות קרדיט צריך לבחור לקוחה' };
    const balance = await d.repo.creditBalance(i.tenantId, i.clientId);
    if (balance + 0.005 < i.credit) return { ok: false, status: 409, error: 'הקרדיט של הלקוחה כבר לא זמין בסכום הזה. פתחי את הקופה מחדש ונסי שוב.' };
    out.credit = { client_id: i.clientId, amount: i.credit };
  }
  if (i.depositUsed !== null) {
    if (!i.appointmentId) return { ok: false, status: 400, error: 'כדי לנכות מקדמה צריך תור' };
    const dep = await depositForCashier(d, i.tenantId, i.appointmentId);
    if (!dep || dep.amount + 0.005 < i.depositUsed) return { ok: false, status: 409, error: 'המקדמה של התור הזה כבר לא זמינה לניכוי. פתחי את הקופה מחדש ונסי שוב.' };
    out.deposit = { appointment_id: i.appointmentId, used: i.depositUsed };
  }
  return { ok: true, adjustments: out };
}

/** What is stored on a payment, re-read and re-checked (jsonb could hold anything): bound to the payment's own client and appointment. */
export function readTillAdjustments(raw: unknown, p: { client_id: string | null; appointment_id: string | null }): TillAdjustments | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const out: TillAdjustments = {};
  const c = r.credit as Record<string, unknown> | null | undefined;
  if (c && typeof c === 'object' && p.client_id && String(c.client_id ?? '') === String(p.client_id)) {
    const amount = money(c.amount);
    if (amount !== null) out.credit = { client_id: String(p.client_id), amount };
  }
  const dp = r.deposit as Record<string, unknown> | null | undefined;
  if (dp && typeof dp === 'object' && p.appointment_id && String(dp.appointment_id ?? '') === String(p.appointment_id)) {
    const used = money(dp.used);
    if (used !== null) out.deposit = { appointment_id: String(p.appointment_id), used };
  }
  const pk = r.package as Record<string, unknown> | null | undefined;
  if (pk && typeof pk === 'object' && p.client_id && String(pk.client_id ?? '') === String(p.client_id) && /^[0-9a-f-]{36}$/i.test(String(pk.package_id ?? ''))) {
    const appt = pk.appointment_id != null && p.appointment_id && String(pk.appointment_id) === String(p.appointment_id) ? String(p.appointment_id) : null;
    out.package = { package_id: String(pk.package_id), client_id: String(p.client_id), appointment_id: appt };
  }
  return out.credit || out.deposit || out.package ? out : null;
}

export type ConsumeReport = { credit: 'none' | 'used' | 'short'; deposit: 'none' | 'applied' | 'elsewhere' };

/**
 * The link was paid and its receipt written: mark the credit used and the deposit applied for THAT receipt. Idempotent by the receipt, so a
 * retried callback, the duplicate-callback finish and an older till's own write are one use. `alert` is told when the money was not there
 * any more (used elsewhere in the meantime): the client paid a lowered price, so she must look.
 */
export async function consumeTillAdjustments(
  d: CancelDeps,
  p: { id: string; tenant_id: string; client_id: string | null; appointment_id: string | null },
  receiptId: string,
  adj: TillAdjustments,
  alert: (message: string, details: Record<string, unknown>) => Promise<unknown>,
): Promise<ConsumeReport> {
  const out: ConsumeReport = { credit: 'none', deposit: 'none' };
  if (adj.credit) {
    const used = await d.repo.useCredit(p.tenant_id, adj.credit.client_id, adj.credit.amount, receiptId);
    out.credit = used + 0.005 >= adj.credit.amount ? 'used' : 'short';
    if (out.credit === 'short') await alert('a paid Grow link took client credit off, but less credit was left to mark used', { paymentId: p.id, tenantId: p.tenant_id, wanted: adj.credit.amount, used });
  }
  if (adj.deposit) {
    await applyDeposit(d, { tenantId: p.tenant_id, appointmentId: adj.deposit.appointment_id, receiptId, used: adj.deposit.used });
    const consent = await d.repo.getConsent(p.tenant_id, adj.deposit.appointment_id);
    out.deposit = consent && String(consent.deposit_applied_receipt_id || '') === String(receiptId) ? 'applied' : 'elsewhere';
    if (out.deposit === 'elsewhere') await alert('a paid Grow link took the booking deposit off, but the deposit was already used on another receipt', { paymentId: p.id, tenantId: p.tenant_id, appointmentId: adj.deposit.appointment_id });
  }
  return out;
}

/** The reason written on a server-side package draw; it names the receipt, so a retried callback finds its own draw and adds no second. */
export const packageDrawReason = (receiptId: string) => `ניכוי בקופה (תשלום בקישור) · ${receiptId}`;

/**
 * The link was paid: draw the package session it was discounted for. Idempotent by the receipt (the reason names it) and, with a visit, by
 * the database's one-draw-per-appointment index. Returns 'drawn' | 'already' | 'full' | 'failed'.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function drawPackageForLink(db: any, p: { id: string; tenant_id: string }, receiptId: string, pk: NonNullable<TillAdjustments['package']>): Promise<'drawn' | 'already' | 'full' | 'failed'> {
  const reason = packageDrawReason(receiptId);
  const prior = await db.from('package_entries').select('id').eq('tenant_id', p.tenant_id).eq('package_id', pk.package_id).eq('reason', reason).limit(1);
  if (prior.error) return 'failed';
  if (prior.data?.length) return 'already';
  const row = await db.from('packages').select('id, client_id, used_sessions, total_sessions').eq('tenant_id', p.tenant_id).eq('id', pk.package_id).maybeSingle();
  if (row.error || !row.data || String(row.data.client_id) !== pk.client_id) return 'failed';
  if (Number(row.data.used_sessions) >= Number(row.data.total_sessions)) return 'full';
  const ins = await db.from('package_entries').insert({ tenant_id: p.tenant_id, package_id: pk.package_id, appointment_id: pk.appointment_id, delta: -1, reason });
  if (ins.error) return /23505|duplicate/i.test(`${ins.error.code} ${ins.error.message}`) ? 'already' : 'failed';
  return 'drawn';
}
