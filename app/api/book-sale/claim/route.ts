// app/api/book-sale/claim/route.ts
//
// POST { p, k, password } -> { ok, email }: a NEW buyer account chooses its password, once (lib/bookSale.ts claimBookAccount). The
// browser then signs in with it like any login.
import { NextResponse } from 'next/server';
import { claimBookAccount } from '@/lib/bookSale';
import { checkIpLimit } from '@/lib/rateLimit';
import { repo, accounts, NO_STORE } from '../_shared';

export async function POST(request: Request) {
  const limited = checkIpLimit(request, 'book-sale');
  if (limited) return limited;
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    const r = await claimBookAccount(b.p, b.k, b.password, { repo: repo(), accounts: accounts() });
    return NextResponse.json(r, { status: r.ok ? 200 : 400, headers: NO_STORE });
  } catch (e) {
    console.error('[book-sale] claim error:', (e as Error)?.message);
    return NextResponse.json({ ok: false, reason: 'error' }, { status: 503, headers: NO_STORE });
  }
}
