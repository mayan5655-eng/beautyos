// lib/grow/voidRestore.ts
//
// What a voided sale gives back (2026-12-15 audit, money findings 3 and 4). Voiding a receipt in the till (receipt_voids) used to put back the
// gift voucher that PAID it, the stock and the loyalty card, and nothing else:
//   deposit        consent.deposit_applied_receipt_id stayed set, so the re-rung sale no longer offered the deposit (the client paid twice);
//   client credit  the rows it used stayed used;
//   membership     the credit redeemed at the till stayed taken;
//   voucher SALE   a voucher sold for cash/Bit stayed active and spendable after its money was voided (only a Grow refund voided it).
//
// restoreAfterVoid() does each of these for ONE receipt of ONE business, only once that receipt IS voided, and idempotently (a second call
// finds nothing left to do). Each part is independent: one that cannot be done (a deposit whose leftover credit was already spent, a voucher
// already partly used) is reported in words and never blocks the others. The void itself always stands; nothing here undoes it.
import { isVoucherSaleReceipt } from '../giftVouchers.ts';

export type ReceiptInfo = { id: string; items?: unknown; service?: unknown; appointment_id?: unknown };
export type CreditRow = { id: string; amount: number; used_at: string | null; used_receipt_id: string | null };
export type VoucherInfo = { id: string; status: string; balance: number; initial_amount: number };

export type VoidRestoreRepo = {
  /** The receipt, in this tenant only; null when it is not hers. */
  getReceipt(tenantId: string, receiptId: string): Promise<ReceiptInfo | null>;
  /** Whether this receipt of this tenant has a receipt_voids row. */
  isVoided(tenantId: string, receiptId: string): Promise<boolean>;
  /** The deposit consent whose deposit this receipt used (deposit_applied_receipt_id), or null. */
  findConsentByAppliedReceipt(tenantId: string, receiptId: string): Promise<{ id: string; appointment_id: string } | null>;
  /** client_credits rows made from that booking's deposit leftover (source 'deposit_leftover'). */
  listDepositLeftovers(tenantId: string, appointmentId: string): Promise<CreditRow[]>;
  /** Compare-and-set: deposit_applied_receipt_id back to null only while it still names this receipt. True when this call did it. */
  clearAppliedDeposit(tenantId: string, consentId: string, receiptId: string): Promise<boolean>;
  /** Compare-and-set: an unused credit row is marked used by `marker` (so it leaves the balance). True when this call did it. */
  retireCredit(tenantId: string, creditId: string, marker: string): Promise<boolean>;
  /** The credit rows this receipt used become unused again; returns their total. */
  restoreCreditsOf(tenantId: string, receiptId: string): Promise<number>;
  /** The gift voucher this receipt SOLD (gift_vouchers.receipt_id, else the code on the receipt's item), or null. */
  voucherSoldOn(tenantId: string, receipt: ReceiptInfo): Promise<VoucherInfo | null>;
  /** Compare-and-set: active -> void, with the reason. True when this call did it. */
  voidVoucher(tenantId: string, voucherId: string, reason: string, at: string): Promise<boolean>;
};

/** The membership part, from lib/memberships.ts releaseForVoidedReceipt (null when memberships are off here). */
export type MembershipRelease = ((tenantId: string, receiptId: string) => Promise<'none' | 'released' | 'already'>) | null;

export type RestoreResult = {
  ok: boolean;
  code?: 'not-found' | 'not-voided';
  deposit: 'none' | 'released' | 'already' | 'leftover-used';
  credit: number;
  membership: 'none' | 'released' | 'already' | 'off' | 'failed';
  voucher: 'none' | 'voided' | 'already' | 'partly-used';
  /** One Hebrew sentence per thing that came back or could not; the till shows them after the void. */
  messages: string[];
};

export const VOID_MARK = (receiptId: string) => `void:${receiptId}`;
export const VOUCHER_VOID_REASON_HE = 'מכירת השובר בוטלה בקופה';
export const VOUCHER_PARTLY_USED_HE = 'השובר שנמכר בתשלום הזה כבר מומש בחלקו, ולכן הוא לא בוטל. אם צריך, מבטלים אותו בניהול השוברים.';
export const LEFTOVER_USED_HE = 'המקדמה לא חזרה לתור: היתרה שלה כבר נוצלה כקרדיט בתשלום אחר. בדקי בכרטיס הלקוחה.';

export async function restoreAfterVoid(repo: VoidRestoreRepo, membership: MembershipRelease, i: { tenantId: string; receiptId: string; now?: Date }): Promise<RestoreResult> {
  const out: RestoreResult = { ok: true, deposit: 'none', credit: 0, membership: membership ? 'none' : 'off', voucher: 'none', messages: [] };
  const receipt = await repo.getReceipt(i.tenantId, i.receiptId);
  if (!receipt) return { ...out, ok: false, code: 'not-found' };
  if (!(await repo.isVoided(i.tenantId, i.receiptId))) return { ...out, ok: false, code: 'not-voided' };
  const at = (i.now || new Date()).toISOString();

  // The deposit: offered again at the till for the re-rung sale. Its leftover credit (the part above the old total) is retired, because
  // the new sale makes its own; if that leftover was already spent, the deposit is NOT released (it would be counted twice) and she is told.
  const consent = await repo.findConsentByAppliedReceipt(i.tenantId, i.receiptId);
  if (consent) {
    const leftovers = (await repo.listDepositLeftovers(i.tenantId, consent.appointment_id)).filter((c) => !String(c.used_receipt_id || '').startsWith('void:'));
    if (leftovers.some((c) => !!c.used_at)) {
      out.deposit = 'leftover-used';
      out.messages.push(LEFTOVER_USED_HE);
    } else if (await repo.clearAppliedDeposit(i.tenantId, consent.id, i.receiptId)) {
      for (const c of leftovers) await repo.retireCredit(i.tenantId, c.id, VOID_MARK(i.receiptId));
      out.deposit = 'released';
      out.messages.push('המקדמה חזרה לתור, והיא תנוכה שוב כשרושמים את התשלום מחדש.');
    } else out.deposit = 'already';
  }

  // Client credit this receipt used: unused again.
  out.credit = Math.round((await repo.restoreCreditsOf(i.tenantId, i.receiptId)) * 100) / 100;
  if (out.credit > 0) out.messages.push(`₪${out.credit} קרדיט חזרו ללקוחה.`);

  // A membership credit redeemed on this receipt.
  if (membership) {
    try {
      out.membership = await membership(i.tenantId, i.receiptId);
      if (out.membership === 'released') out.messages.push('הטיפול חזר למנוי של הלקוחה.');
    } catch (e) {
      out.membership = 'failed';
      console.error('[void-restore] membership credit not released for receipt', i.receiptId, (e as Error)?.message);
      out.messages.push('הטיפול עוד לא חזר למנוי. בדקי בכרטיס הלקוחה.');
    }
  }

  // A gift voucher SOLD on this receipt (cash, Bit, anything she recorded): its money was voided, so the code must stop working.
  if (isVoucherSaleReceipt(receipt)) {
    const v = await repo.voucherSoldOn(i.tenantId, receipt);
    if (v) {
      if (v.status === 'void') out.voucher = 'already';
      else if (v.status === 'active' && Number(v.balance) < Number(v.initial_amount)) { out.voucher = 'partly-used'; out.messages.push(VOUCHER_PARTLY_USED_HE); }
      else if (v.status === 'active') {
        out.voucher = (await repo.voidVoucher(i.tenantId, v.id, VOUCHER_VOID_REASON_HE, at)) ? 'voided' : 'already';
        if (out.voucher === 'voided') out.messages.push('שובר המתנה שנמכר בוטל ולא יעבוד יותר.');
      }
    }
  }
  return out;
}

// ── the real database ────────────────────────────────────────────────────────

/* eslint-disable @typescript-eslint/no-explicit-any */
const missing = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42P01' || e.code === '42703' || e.code === 'PGRST204' || /does not exist|schema cache/i.test(e.message || ''));

function codeOfItems(items: unknown): string | null {
  let raw = items;
  if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch { raw = null; } }
  if (!Array.isArray(raw)) return null;
  const it = raw.find((x) => x && typeof x === 'object' && (x as Record<string, unknown>).voucher_code);
  return it ? String((it as Record<string, unknown>).voucher_code) : null;
}

export function supabaseVoidRestoreRepo(db: any): VoidRestoreRepo {
  return {
    async getReceipt(tenantId, receiptId) {
      const { data, error } = await db.from('receipts').select('id, items, service, appointment_id').eq('id', receiptId).eq('tenant_id', tenantId).maybeSingle();
      if (error) throw new Error(error.message);
      return data || null;
    },
    async isVoided(tenantId, receiptId) {
      const { data, error } = await db.from('receipt_voids').select('receipt_id').eq('receipt_id', receiptId).eq('tenant_id', tenantId).limit(1);
      if (error) { if (missing(error)) return false; throw new Error(error.message); }
      return !!(data && data.length);
    },
    async findConsentByAppliedReceipt(tenantId, receiptId) {
      const { data, error } = await db.from('appointment_policy_consents').select('id, appointment_id').eq('tenant_id', tenantId).eq('deposit_applied_receipt_id', receiptId).limit(1);
      if (error) { if (missing(error)) return null; throw new Error(error.message); }
      return data && data[0] ? { id: String(data[0].id), appointment_id: String(data[0].appointment_id) } : null;
    },
    async listDepositLeftovers(tenantId, appointmentId) {
      const { data, error } = await db.from('client_credits').select('id, amount, used_at, used_receipt_id').eq('tenant_id', tenantId).eq('appointment_id', appointmentId).eq('source', 'deposit_leftover');
      if (error) { if (missing(error)) return []; throw new Error(error.message); }
      return (data || []).map((r: any) => ({ id: String(r.id), amount: Number(r.amount), used_at: r.used_at || null, used_receipt_id: r.used_receipt_id || null }));
    },
    async clearAppliedDeposit(tenantId, consentId, receiptId) {
      const { data, error } = await db.from('appointment_policy_consents').update({ deposit_applied_receipt_id: null }).eq('id', consentId).eq('tenant_id', tenantId).eq('deposit_applied_receipt_id', receiptId).select('id');
      if (error) throw new Error(error.message);
      return !!(data && data.length);
    },
    async retireCredit(tenantId, creditId, marker) {
      const { data, error } = await db.from('client_credits').update({ used_at: new Date().toISOString(), used_receipt_id: marker }).eq('id', creditId).eq('tenant_id', tenantId).is('used_at', null).select('id');
      if (error) throw new Error(error.message);
      return !!(data && data.length);
    },
    async restoreCreditsOf(tenantId, receiptId) {
      const { data, error } = await db.from('client_credits').update({ used_at: null, used_receipt_id: null }).eq('tenant_id', tenantId).eq('used_receipt_id', receiptId).not('used_at', 'is', null).select('amount');
      if (error) { if (missing(error)) return 0; throw new Error(error.message); }
      return (data || []).reduce((s: number, r: any) => s + Number(r.amount), 0);
    },
    async voucherSoldOn(tenantId, receipt) {
      const cols = 'id, status, balance, initial_amount';
      let { data, error } = await db.from('gift_vouchers').select(cols).eq('tenant_id', tenantId).eq('receipt_id', receipt.id).limit(1);
      if (error) { if (missing(error)) return null; throw new Error(error.message); }
      if (!data || !data.length) {
        const code = codeOfItems(receipt.items);
        if (!code) return null;
        ({ data, error } = await db.from('gift_vouchers').select(cols).eq('tenant_id', tenantId).eq('code', code).limit(1));
        if (error) { if (missing(error)) return null; throw new Error(error.message); }
      }
      const v = data && data[0];
      return v ? { id: String(v.id), status: String(v.status), balance: Number(v.balance), initial_amount: Number(v.initial_amount) } : null;
    },
    async voidVoucher(tenantId, voucherId, reason, at) {
      const { data, error } = await db.from('gift_vouchers').update({ status: 'void', voided_at: at, void_reason: reason, updated_at: at }).eq('id', voucherId).eq('tenant_id', tenantId).eq('status', 'active').select('id');
      if (error) throw new Error(error.message);
      return !!(data && data.length);
    },
  };
}
