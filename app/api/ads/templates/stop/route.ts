// Stops (pauses) a campaign in one of her ad accounts, at once.
import { NextRequest, NextResponse } from 'next/server';
import { adsContext } from '@/lib/facebook/adsContext';
import { stopHandler } from '@/lib/facebook/templateRoutes';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const r = await adsContext();
  if ('error' in r) return r.error;
  return stopHandler(r.ctx, await req.json().catch(() => null));
}

export async function GET() { return NextResponse.json({ ok: false }, { status: 405 }); }
