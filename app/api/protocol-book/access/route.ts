// app/api/protocol-book/access/route.ts
//
// GET -> { access: 'full' | 'sample' } for the signed-in person (../access.ts). The book screen asks once when it opens, so a trial
// account that also bought the book sees no locks. 401 when not signed in.
import { NextResponse } from 'next/server';
import { bookAccessForSession } from '../access';

export const dynamic = 'force-dynamic';

export async function GET() {
  const access = await bookAccessForSession();
  if (access === null) return NextResponse.json({ error: 'not signed in' }, { status: 401 });
  return NextResponse.json({ access }, { headers: { 'Cache-Control': 'private, no-store' } });
}
