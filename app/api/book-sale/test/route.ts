// app/api/book-sale/test/route.ts
//
// Her live test of the book checkout (owner approval 2026-12-16: ONE test of 1 ₪ on her own card), platform admin only, from
// /dashboard/owner/book. The real flow end to end (Grow page on her account, Grow's callback, the account, the welcome page), but for
// TEST_AMOUNT and without turning the public sale page on (BOOK_SALE_ENABLED stays as it is). She types the card on Grow's page;
// nothing is charged here. The row is marked in its note so it is easy to find and revoke afterwards.
//   POST { email, fullName, phone, lang } -> { ok, url }
import { NextResponse } from 'next/server';
import { requirePlatformAdmin } from '@/lib/adminGuard';
import { startPurchase, bookMarker } from '@/lib/bookSale';
import { bookGrowCreds, liveBookGrow } from '@/lib/bookSaleServer';
import { repo, originOf, NO_STORE } from '../_shared';

export const maxDuration = 30;
const TEST_AMOUNT = 1;

export async function POST(request: Request) {
  const guard = await requirePlatformAdmin();
  if (!guard.ok) return NextResponse.json({ ok: false }, { status: 404 });
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const g = bookGrowCreds();
  if (!g.creds) return NextResponse.json({ ok: false, reason: 'unavailable', missing: g.missing }, { status: 503, headers: NO_STORE });
  try {
    const r = await startPurchase(
      { email: b.email, fullName: b.fullName, phone: b.phone, lang: b.lang, origin: originOf(request) },
      { repo: repo(), grow: liveBookGrow(g.creds), creds: g.creds, marker: bookMarker(g.env), amount: TEST_AMOUNT },
    );
    if (!r.ok) return NextResponse.json(r, { status: r.reason === 'grow' || r.reason === 'store' ? 502 : 400, headers: NO_STORE });
    await repo().update(r.purchaseId, { note: `live test ${TEST_AMOUNT} ₪ (admin)` }).catch(() => null);
    console.log('[book-sale] admin live test opened', { purchaseId: r.purchaseId, env: g.env });
    return NextResponse.json({ ok: true, url: r.url, env: g.env }, { headers: NO_STORE });
  } catch (e) {
    console.error('[book-sale] test start error:', (e as Error)?.message);
    return NextResponse.json({ ok: false, reason: 'unavailable' }, { status: 503, headers: NO_STORE });
  }
}
