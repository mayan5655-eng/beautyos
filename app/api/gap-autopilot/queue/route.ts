// app/api/gap-autopilot/queue/route.ts
//
// GET: her pending Smart Gap Autopilot offers, one entry per gap (lib/gapAutopilot.ts loadQueue), for app/GapAutopilotCard.jsx.
// READ ONLY. Her session decides the business. Both switches off = { on: false, gaps: [] }, and the card renders nothing.
import { NextResponse } from 'next/server';
import { loadQueue } from '@/lib/gapAutopilot';
import { supabaseGapRepo } from '@/lib/gapAutopilotRepo';
import { admin, ownerCaller } from '../_shared';

export async function GET() {
  const c = await ownerCaller({ limit: 'owner-lists' });
  if ('error' in c) return c.error;
  try {
    const q = await loadQueue({ repo: supabaseGapRepo(admin()), tenantId: c.tenantId });
    return NextResponse.json({ success: true, ...q });
  } catch (e) {
    const msg = (e as Error)?.message || '';
    // add_gap_autopilot_2026-12-28.sql has not run yet: nothing to show, and the card stays hidden.
    if (/gap_offer_queue|does not exist|schema cache/i.test(msg)) return NextResponse.json({ success: true, on: false, gaps: [], needsMigration: true });
    console.error('[gap-autopilot/queue] failed:', msg);
    return NextResponse.json({ success: false, error: 'לא הצלחנו לטעון את ההצעות כרגע' }, { status: 500 });
  }
}
