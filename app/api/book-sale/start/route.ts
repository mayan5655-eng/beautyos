// app/api/book-sale/start/route.ts
//
// POST { email, fullName, phone, lang } -> { ok, url } : opens Grow's payment page for "512 פרוטוקולים" (lib/bookSale.ts startPurchase).
// Behind BOOK_SALE_ENABLED (404 while off). Rate-limited per address. Nothing is charged here: the buyer pays on Grow's own page.
import { NextResponse } from 'next/server';
import { bookSaleEnabled, startPurchase, bookMarker } from '@/lib/bookSale';
import { bookGrowCreds, liveBookGrow, bookTableMissing } from '@/lib/bookSaleServer';
import { checkIpLimit } from '@/lib/rateLimit';
import { repo, originOf, NO_STORE } from '../_shared';

export const maxDuration = 30;

export async function POST(request: Request) {
  if (!bookSaleEnabled()) return NextResponse.json({ ok: false }, { status: 404 });
  const limited = checkIpLimit(request, 'book-sale');
  if (limited) return limited;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const g = bookGrowCreds();
  if (!g.creds) {
    console.error('[book-sale] Grow is not configured:', g.missing.join(', '));
    return NextResponse.json({ ok: false, reason: 'unavailable' }, { status: 503, headers: NO_STORE });
  }
  try {
    const r = await startPurchase(
      { email: body.email, fullName: body.fullName, phone: body.phone, lang: body.lang, origin: originOf(request) },
      { repo: repo(), grow: liveBookGrow(g.creds), creds: g.creds, marker: bookMarker(g.env) },
    );
    if (!r.ok) {
      if (r.reason === 'grow' || r.reason === 'store') console.error('[book-sale] start failed:', r.reason);
      return NextResponse.json(r, { status: r.reason === 'grow' || r.reason === 'store' ? 502 : 400, headers: NO_STORE });
    }
    return NextResponse.json({ ok: true, url: r.url }, { headers: NO_STORE });
  } catch (e) {
    const missing = bookTableMissing(e as { message?: string });
    console.error('[book-sale] start error:', missing ? 'book_purchases is missing (run book_purchases_2026-12-16.sql)' : (e as Error)?.message);
    return NextResponse.json({ ok: false, reason: 'unavailable' }, { status: 503, headers: NO_STORE });
  }
}
