// app/api/book-sale/grant/route.ts
//
// Her admin screen (/dashboard/owner/book), platform admin only: grant "512 פרוטוקולים" by hand (lib/bookSale.ts manualGrant), the
// backup for a payment that came another way or a confirmed payment that could not be linked. Answers the welcome link for her to send
// the buyer herself: nothing is sent from here.
//   POST { email, fullName?, phone?, lang? }  a new grant          POST { purchaseId }  grant a 'needs_review' row
//   POST { purchaseId, revoke: true }         take the access back
import { NextResponse } from 'next/server';
import { requirePlatformAdmin } from '@/lib/adminGuard';
import { manualGrant, validPurchaseId } from '@/lib/bookSale';
import { repo, accounts, originOf, NO_STORE } from '../_shared';

export async function POST(request: Request) {
  const guard = await requirePlatformAdmin();
  if (!guard.ok) return NextResponse.json({ ok: false }, { status: 404 });
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    if (b.revoke === true) {
      if (!validPurchaseId(b.purchaseId)) return NextResponse.json({ ok: false, reason: 'not-found' }, { status: 400, headers: NO_STORE });
      const r = await repo().update(String(b.purchaseId), { status: 'revoked' }, ['granted']);
      return NextResponse.json({ ok: !!r }, { headers: NO_STORE });
    }
    const r = await manualGrant({ ...b, adminId: guard.userId, origin: originOf(request) }, { repo: repo(), accounts: accounts() });
    return NextResponse.json(r, { status: r.ok ? 200 : 400, headers: NO_STORE });
  } catch (e) {
    console.error('[book-sale] grant error:', (e as Error)?.message);
    return NextResponse.json({ ok: false, reason: 'store' }, { status: 503, headers: NO_STORE });
  }
}
