// Turns ON a campaign made from a template, only after she confirmed the daily amount on the summary screen.
import { NextRequest, NextResponse } from 'next/server';
import { adsContext } from '@/lib/facebook/adsContext';
import { activateHandler } from '@/lib/facebook/templateRoutes';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const r = await adsContext();
  if ('error' in r) return r.error;
  return activateHandler(r.ctx, await req.json().catch(() => null));
}

export async function GET() { return NextResponse.json({ ok: false }, { status: 405 }); }
