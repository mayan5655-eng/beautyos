// app/api/grow/refund/route.ts
//
// POST { paymentId } -> refunds one PAID wallet payment of hers in full, through Grow (refundTransaction), and marks it "refunded".
// Her own tenant only: the payment is looked up by id AND her tenant, so another business's id finds nothing.
// Refused (with a plain sentence) for: a payment that is not paid, a booking deposit or deposit request (its money may already be client
// credit or a cancellation hold; those go through the cancellation flow), and a deployment without the wallet credentials.
// Grow's rules: the whole amount only; the same day it is a cancellation, later a refund; no invoice is issued for a refund.
//
// 2026-10-21 (overnight audit): ONE refund per payment, claimed on the server before Grow is called (REFUND_CLAIM, compare-and-set
// on the row), so two devices or a double tap cannot send two refunds; and the payment's receipt is VOIDED (receipt_voids, the
// same as a refunded deposit in lib/grow/cancelFees.ts), so the money stops counting in her takings, the month and the export.
import { NextResponse } from 'next/server';
import { isDemoTenantId } from '@/lib/demoTenants';
import { APP_URL } from '@/lib/appUrl';
import { resolveGrow } from '@/lib/grow/adapter';
import { createLiveOps } from '@/lib/grow/ops';
import { admin, caller, DEMO_NOTE } from '../_shared';
import { restoreAfterVoid, supabaseVoidRestoreRepo } from '@/lib/grow/voidRestore';
import { releaseForVoidedReceipt } from '@/lib/memberships';
import { moneyAlert } from '@/lib/moneyAlert.js';
import { membershipDeps } from '../../memberships/_deps';
import { membershipRefunded } from '../../memberships/_deps';
import { voucherOfPayment, voucherPartlyUsed, voidVoucherOfPayment, VOUCHER_USED_HE } from '@/lib/grow/voucherRefund';

export const maxDuration = 30;

/** Written on the payment while its refund is with Grow. A stale one (the function died mid-way) is settled in Grow's dashboard. */
export const REFUND_CLAIM = 'refund_in_progress';

/** The error value a declined refund restores: what was there before the claim (never the claim itself). */
function refundPriorError(v: unknown): string | null {
  const s = v == null ? '' : String(v);
  return !s || s === REFUND_CLAIM ? null : s;
}

export async function POST(request: Request) {
  const c = await caller();
  if ('error' in c) return c.error;
  if (isDemoTenantId(c.tenantId)) return NextResponse.json({ success: false, error: DEMO_NOTE }, { status: 403 });
  const grow = resolveGrow(process.env, APP_URL);
  if (!grow.wallet) return NextResponse.json({ success: false, error: 'החזר כסף דרך Kalmea עוד לא זמין במערכת.' }, { status: 409 });

  const b = (await request.json().catch(() => ({}))) as { paymentId?: unknown };
  const paymentId = typeof b.paymentId === 'string' ? b.paymentId : '';
  if (!/^[0-9a-f-]{32,40}$/i.test(paymentId)) return NextResponse.json({ success: false, error: 'בקשה לא תקינה' }, { status: 400 });

  const db = admin();
  const { data: p } = await db.from('grow_payments').select('id, tenant_id, status, amount, process_id, description, receipt_id, transaction_id, transaction_token, error').eq('id', paymentId).eq('tenant_id', c.tenantId).maybeSingle();
  if (!p) return NextResponse.json({ success: false, error: 'התשלום לא נמצא' }, { status: 404 });
  // Before add_grow_wallet.sql a refunded payment keeps status 'paid' with error 'refunded' (below): refused like a refunded one, or a
  // second tap would send a second refund (2026-11-02 audit).
  if (p.status === 'paid' && (p as { error?: unknown }).error === 'refunded') return NextResponse.json({ success: false, error: 'התשלום הזה כבר הוחזר' }, { status: 409 });
  if (p.status !== 'paid') return NextResponse.json({ success: false, error: p.status === 'refunded' ? 'התשלום הזה כבר הוחזר' : 'אפשר להחזיר רק תשלום ששולם' }, { status: 409 });
  if (/^מקדמה/.test(String(p.description || ''))) return NextResponse.json({ success: false, error: 'מקדמה לא מחזירים מכאן. אפשר לבטל אותה דרך מדיניות הביטולים.' }, { status: 409 });
  if (!p.process_id) return NextResponse.json({ success: false, error: 'לא מצאנו את התשלום אצל Grow' }, { status: 409 });

  const { data: acc } = await db.from('grow_accounts').select('user_id, enabled').eq('tenant_id', c.tenantId).maybeSingle();
  const userId = acc ? String((acc as { user_id: unknown }).user_id) : '';
  if (!grow.wallet.userIdOverride && !userId) return NextResponse.json({ success: false, error: 'Grow לא מחוברת בחשבון' }, { status: 409 });

  // The transaction id and token come from Grow's own callback, stored when the payment was recorded (transaction_token: add_grow_wallet.sql).
  const tx = p.transaction_id && p.transaction_token ? { transactionId: String(p.transaction_id), transactionToken: String(p.transaction_token) } : null;
  if (!tx) return NextResponse.json({ success: false, error: 'את התשלום הזה אי אפשר להחזיר מכאן. אפשר להחזיר אותו בלוח הבקרה של Grow.' }, { status: 409 });

  // A gift voucher bought with this payment and already partly used: a full refund would pay back what was spent.
  if (voucherPartlyUsed(await voucherOfPayment(db, c.tenantId, String(p.id)))) return NextResponse.json({ success: false, error: VOUCHER_USED_HE }, { status: 409 });

  // What the error column said before the claim writes over it (a "second_tx:..." double-payment mark, a "duplicate_deposit:..." flag):
  // put back if Grow says no, never wiped (2026-12-15 audit; lib/grow/voidRefund.ts release() already did this).
  const priorError = refundPriorError((p as { error?: unknown }).error);
  // Claim it first: only the request that moves the row from "paid, not being refunded" to "being refunded" may call Grow.
  const claimedAt = new Date().toISOString();
  const claim = await db.from('grow_payments').update({ error: REFUND_CLAIM, updated_at: claimedAt })
    .eq('id', p.id).eq('tenant_id', c.tenantId).eq('status', 'paid').or(`error.is.null,error.neq.${REFUND_CLAIM}`).select('id');
  if (claim.error) {
    console.error('[grow] refund claim failed for payment', p.id, claim.error.message);
    return NextResponse.json({ success: false, error: 'לא הצלחנו להתחיל את ההחזר. אפשר לנסות שוב בעוד רגע.' }, { status: 500 });
  }
  if (!claim.data?.length) return NextResponse.json({ success: false, error: 'ההחזר של התשלום הזה כבר בתהליך. אם הוא לא הסתיים, אפשר לבדוק בלוח הבקרה של Grow.' }, { status: 409 });

  const r = await createLiveOps(grow.wallet).refund({ userId, transactionId: tx.transactionId, transactionToken: tx.transactionToken, amount: Number(p.amount), idempotencyKey: String(p.id) });
  if (!r.ok) {
    console.error('[grow] refund refused for payment', p.id, r.error, r.errId ?? '');
    // Grow said no: release the claim so she can try again.
    await db.from('grow_payments').update({ error: priorError, updated_at: new Date().toISOString() }).eq('id', p.id).eq('tenant_id', c.tenantId).eq('error', REFUND_CLAIM);
    return NextResponse.json({ success: false, error: 'Grow לא אישרה את ההחזר. אפשר לנסות שוב, או לבצע אותו בלוח הבקרה של Grow.' }, { status: 502 });
  }

  // The money is back with the client. Marking it needs 'refunded' to be an allowed status (add_grow_wallet.sql); until that runs the
  // payment keeps "paid" and carries the note, rather than pretending nothing happened.
  const now = new Date().toISOString();
  let upd = await db.from('grow_payments').update({ status: 'refunded', error: null, updated_at: now }).eq('id', p.id).eq('tenant_id', c.tenantId);
  if (upd.error) upd = await db.from('grow_payments').update({ error: 'refunded', updated_at: now }).eq('id', p.id).eq('tenant_id', c.tenantId);
  if (p.receipt_id) {
    // Appended, never replacing what the note already said (a deposit or credit line).
    const { data: rc } = await db.from('receipts').select('note').eq('id', p.receipt_id).eq('tenant_id', c.tenantId).maybeSingle();
    const refundNote = `הוחזר דרך Grow ב-${now.slice(0, 10)}`;
    const prior = String((rc as { note?: unknown } | null)?.note || '').trim();
    await db.from('receipts').update({ note: prior ? `${prior} · ${refundNote}` : refundNote }).eq('id', p.receipt_id).eq('tenant_id', c.tenantId);
    // The money went back, so the payment leaves her takings through the normal void (and a legal credit note where one is due).
    const v = await db.from('receipt_voids').insert({ receipt_id: p.receipt_id, tenant_id: c.tenantId, reason: 'הוחזר ללקוחה דרך Grow' });
    if (v.error && !/duplicate|23505/i.test(`${v.error.code} ${v.error.message}`)) console.error('[grow] void of the refunded payment receipt failed:', p.id, v.error.message);
    else await giveBackWhatTheSaleUsed(c, String(p.receipt_id));
  }
  // A client membership's month charged through this payment: its unused credits go with the money (lib/memberships.ts onPaymentRefunded).
  await membershipRefunded(c.tenantId, String(p.id));
  // A gift voucher bought with it stops working: the buyer has the money back.
  await voidVoucherOfPayment(db, c.tenantId, String(p.id), now);
  console.log('[grow] refunded payment', p.id, 'tenant', c.tenantId);
  return NextResponse.json({ success: true, refundId: r.refundId, markedRefunded: !upd.error });
}

/**
 * 2026-12-26 audit: the refund voids the sale, so it gives back what that sale used, exactly as the till's own void does
 * (/api/grow/void-restore + /api/vouchers reverse_receipt): the booking deposit, client credit, a membership credit, and gift-voucher
 * amounts that paid part of it. Before, only the link amount went back and the rest stayed spent. Each step is idempotent; a failure
 * raises a money alert and never undoes the refund that already happened.
 */
async function giveBackWhatTheSaleUsed(c: Extract<Awaited<ReturnType<typeof caller>>, { tenantId: string }>, receiptId: string) {
  const db = admin();
  try {
    const md = membershipDeps();
    await restoreAfterVoid(supabaseVoidRestoreRepo(db), md ? (tenantId, rid) => releaseForVoidedReceipt(md, { tenantId, receiptId: rid }) : null, { tenantId: c.tenantId, receiptId });
  } catch (e) {
    console.error('[grow] refund: restore after void failed for receipt', receiptId, (e as Error)?.message);
    await moneyAlert('grow:refund-restore', 'a refunded sale could not give back its deposit / credit / membership (retry from the till void is safe)', { tenantId: c.tenantId, receiptId }, { key: receiptId, severity: 'warning' }).catch(() => {});
  }
  try {
    const led = await db.from('gift_voucher_ledger').select('id').eq('tenant_id', c.tenantId).eq('receipt_id', receiptId).eq('kind', 'redeem');
    if (led.error || !led.data?.length) return;
    const userId = (await c.session.auth.getUser()).data.user?.id ?? null;
    for (const l of led.data as Array<{ id: string }>) {
      const { error } = await db.rpc('gift_voucher_reverse', { p_tenant: c.tenantId, p_ledger: l.id, p_by: userId, p_note: 'התשלום הוחזר דרך Grow' });
      if (error) throw new Error(error.message);
    }
  } catch (e) {
    console.error('[grow] refund: voucher amount not returned for receipt', receiptId, (e as Error)?.message);
    await moneyAlert('grow:refund-voucher', 'a refunded sale paid partly by a gift voucher did not return the voucher amount', { tenantId: c.tenantId, receiptId }, { key: receiptId, severity: 'warning' }).catch(() => {});
  }
}
