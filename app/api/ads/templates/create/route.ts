// Creates a campaign from a template in her ad account, every part PAUSED. It does not spend: only /activate turns it on.
import { NextRequest, NextResponse } from 'next/server';
import { adsContext } from '@/lib/facebook/adsContext';
import { createHandler, supabaseStorage } from '@/lib/facebook/templateRoutes';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // a video upload waits for Meta's thumbnail

export async function POST(req: NextRequest) {
  const r = await adsContext();
  if ('error' in r) return r.error;
  const body = await req.json().catch(() => null);
  return createHandler(r.ctx, body, supabaseStorage(r.ctx.db));
}

export async function GET() { return NextResponse.json({ ok: false }, { status: 405 }); }
