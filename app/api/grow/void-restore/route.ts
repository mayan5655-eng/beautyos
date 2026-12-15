// app/api/grow/void-restore/route.ts
//
// POST { receiptId } -> after she voided a sale in the till (receipt_voids saved first), give back what that sale used or sold:
//   the booking deposit (offered again when she rings it up again), the client credit, the membership credit, and a gift voucher it SOLD
//   for cash/Bit (voided, unless it was already partly used). lib/grow/voidRestore.ts; 2026-12-15 audit, money findings 3 and 4.
// Answers { success, deposit, credit, membership, voucher, messages[] }; messages are the Hebrew lines the till shows.
//
// Her own tenant only (from the session, never the body), and only for a receipt that IS voided: nothing here undoes the void, and nothing
// here moves money at Grow (the refund is /api/grow/void-refund). Not behind the Grow switch: a cash sale has deposits, credit and vouchers too.
import { NextResponse } from 'next/server';
import { isDemoTenantId } from '@/lib/demoTenants';
import { restoreAfterVoid, supabaseVoidRestoreRepo } from '@/lib/grow/voidRestore';
import { releaseForVoidedReceipt } from '@/lib/memberships';
import { moneyAlert } from '@/lib/moneyAlert.js';
import { membershipDeps } from '../../memberships/_deps';
import { admin, callerTenant, DEMO_NOTE } from '../_shared';

export async function POST(request: Request) {
  const c = await callerTenant();
  if ('error' in c) return c.error;
  if (isDemoTenantId(c.tenantId)) return NextResponse.json({ success: false, error: DEMO_NOTE }, { status: 403 });
  const b = (await request.json().catch(() => ({}))) as { receiptId?: unknown };
  const receiptId = typeof b.receiptId === 'string' || typeof b.receiptId === 'number' ? String(b.receiptId).trim() : '';
  if (!receiptId || receiptId.length > 64) return NextResponse.json({ success: false, error: 'בקשה לא תקינה' }, { status: 400 });

  const md = membershipDeps();
  try {
    const r = await restoreAfterVoid(supabaseVoidRestoreRepo(admin()), md ? (tenantId, rid) => releaseForVoidedReceipt(md, { tenantId, receiptId: rid }) : null, { tenantId: c.tenantId, receiptId });
    if (!r.ok) return NextResponse.json({ success: false, code: r.code, error: r.code === 'not-voided' ? 'התשלום עוד לא בוטל' : 'התשלום לא נמצא' }, { status: r.code === 'not-voided' ? 409 : 404 });
    return NextResponse.json({ success: true, deposit: r.deposit, credit: r.credit, membership: r.membership, voucher: r.voucher, messages: r.messages });
  } catch (e) {
    console.error('[void-restore] failed for receipt', receiptId, (e as Error)?.message);
    await moneyAlert('till:void-restore', 'a voided sale could not give back its deposit / credit / membership / voucher (retrying the call is safe)', { tenantId: c.tenantId, receiptId }, { key: receiptId, severity: 'warning' });
    return NextResponse.json({ success: false, error: 'התשלום בוטל, אבל לא הצלחנו להחזיר את המקדמה, הקרדיט או השובר. אפשר לנסות שוב.' }, { status: 500 });
  }
}
