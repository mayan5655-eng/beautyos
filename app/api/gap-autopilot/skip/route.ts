// app/api/gap-autopilot/skip/route.ts
//
// POST { ids: string[] }: "דלגי" on Smart Gap Autopilot offers. Through the decide_gap_offer RPC with HER session: the database checks
// she owns each row and moves only a pending one to 'skipped'. Nothing is sent.
import { NextResponse } from 'next/server';
import { skipOffers } from '@/lib/gapAutopilot';
import { gapAutopilotOn } from '@/lib/gapAutopilotFlag';
import { admin, idsOf, ownerCaller } from '../_shared';

export async function POST(request: Request) {
  const c = await ownerCaller({ limit: 'gap-autopilot' });
  if ('error' in c) return c.error;
  const ids = idsOf(await request.json().catch(() => null));
  if (!ids.length) return NextResponse.json({ success: false, error: 'לא נבחרו הצעות' }, { status: 400 });
  const { data: settings } = await admin().from('settings').select('automations').eq('tenant_id', c.tenantId).maybeSingle();
  if (!gapAutopilotOn(settings)) return NextResponse.json({ success: true, status: 'off', skipped: 0, results: [] });
  const r = await skipOffers({
    ids,
    decide: async (id) => {
      const { data, error } = await c.session.rpc('decide_gap_offer', { p_id: id, p_decision: 'skip' });
      if (error) throw new Error(error.message);
      return String(data || '');
    },
  });
  return NextResponse.json({ success: true, ...r });
}
