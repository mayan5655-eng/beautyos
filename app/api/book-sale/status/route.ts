// app/api/book-sale/status/route.ts
//
// GET ?p=<purchase>&k=<token> -> { state }: what the welcome page shows (lib/bookSale.ts welcomeState). The token is the one in the
// success link Grow sent the buyer back with; without it nothing about a purchase is said. The email is returned only to that link.
import { NextResponse } from 'next/server';
import { welcomeState } from '@/lib/bookSale';
import { repo, NO_STORE } from '../_shared';

export async function GET(request: Request) {
  const u = new URL(request.url);
  try {
    const s = await welcomeState(u.searchParams.get('p'), u.searchParams.get('k'), repo());
    return NextResponse.json(s, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ state: 'invalid' }, { headers: NO_STORE });
  }
}
