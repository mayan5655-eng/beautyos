// City search for a template campaign (Meta's city keys, Israel only). Read only.
import { NextRequest } from 'next/server';
import { adsContext } from '@/lib/facebook/adsContext';
import { citiesHandler } from '@/lib/facebook/templateRoutes';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const r = await adsContext();
  if ('error' in r) return r.error;
  return citiesHandler(r.ctx, req.nextUrl.searchParams.get('q') || '', req.nextUrl.searchParams.get('lang') || 'he');
}
