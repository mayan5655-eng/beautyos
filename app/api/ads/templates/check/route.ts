// Can she create a campaign from a template? (stage 3 of "המודעות שלי"; hidden unless the switch is on). Read only.
import { NextRequest } from 'next/server';
import { adsContext } from '@/lib/facebook/adsContext';
import { checkHandler } from '@/lib/facebook/templateRoutes';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const r = await adsContext(req.nextUrl.searchParams.get('pageId'));
  if ('error' in r) return r.error;
  return checkHandler(r.ctx, req.nextUrl.searchParams.get('adAccountId'));
}
