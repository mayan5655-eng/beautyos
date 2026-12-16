// app/api/book-sale/notify/route.ts
//
// Grow's server-to-server callback for a "512 פרוטוקולים" payment (lib/bookSale.ts applyBookNotification). NOT behind BOOK_SALE_ENABLED:
// a payment that really happened must always be recorded. Nothing in the body is trusted alone:
//   1. the caller is on Grow's published address list (the same rule as the plans' callback, app/api/billing/grow-notify);
//   2. ?p= names a purchase we created, and the process id AND the amount in the body match it, and cField2 is this environment's;
//   3. only statusCode 2 (paid) grants the book. A refused payment marks the row failed and grants nothing.
// Grow wants HTTP 200; a 503 (the database could not be written) makes it send the callback again.
import { NextResponse } from 'next/server';
import { clientIp, ipAllowed, ipCheckEnforced, parseWebhookBody } from '@/lib/grow/webhook';
import { applyBookNotification, bookMarker } from '@/lib/bookSale';
import { bookGrowCreds, liveBookGrow } from '@/lib/bookSaleServer';
import { moneyAlert } from '@/lib/moneyAlert.js';
import { repo, accounts } from '../_shared';

export const maxDuration = 30;
const done = (status = 200, outcome = '') => NextResponse.json({ ok: status === 200, outcome }, { status });

export async function POST(request: Request) {
  const env = process.env as Record<string, string | undefined>;
  const ip = clientIp(request.headers);
  if (ipCheckEnforced({ ...env, GROW_ENV: env.GROW_BILLING_ENV }) && !ipAllowed(ip)) {
    console.warn('[book-sale] notify refused, address not on Grow\'s list:', ip || '(none)');
    return done(403);
  }
  const g = bookGrowCreds();
  if (!g.creds) return done(404);

  const type = request.headers.get('content-type') || '';
  let raw: Record<string, unknown> | null = null;
  if (/multipart\/form-data/i.test(type)) {
    const f = await request.formData().catch(() => null);
    if (f) { raw = {}; f.forEach((v, k) => { raw![k] = typeof v === 'string' ? v : ''; }); }
  } else {
    raw = parseWebhookBody(await request.text().catch(() => ''), type);
  }
  if (!raw) return done(200, 'ignored');

  const purchaseId = new URL(request.url).searchParams.get('p') || '';
  try {
    const outcome = await applyBookNotification(purchaseId, raw, {
      repo: repo(), accounts: accounts(), marker: bookMarker(g.env),
      grow: {
        ...liveBookGrow(g.creds),
        approve: async (n) => {
          try { await liveBookGrow(g.creds!).approve(n); } catch (e) {
            console.error('[book-sale] approveTransaction failed:', (e as Error)?.message);
            await moneyAlert('book-sale:approve', 'Grow approveTransaction failed for a book payment', { purchaseId });
          }
        },
      },
    });
    console.log('[book-sale] notify', purchaseId, outcome);
    if (outcome === 'needs_review') await moneyAlert('book-sale:review', 'A book payment was confirmed but the account could not be linked: grant it on /dashboard/owner/book', { purchaseId });
    if (outcome === 'mismatch' || outcome === 'unknown') await moneyAlert('book-sale:mismatch', 'A Grow callback for the book did not match a purchase', { purchaseId, outcome }, { key: purchaseId || 'none' });
    return done(200, outcome);
  } catch (e) {
    console.error('[book-sale] notify error:', (e as Error)?.message);
    await moneyAlert('book-sale:notify', 'Book payment callback could not be recorded; answered 503 so Grow retries', { purchaseId });
    return done(503);
  }
}
