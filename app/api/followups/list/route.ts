// app/api/followups/list/route.ts
//
// GET: her "רשימת מעקב" (lib/followUps.ts listForOwner), most urgent first, for app/FollowUpsCard.jsx. READ ONLY. Her session decides
// the business. Either switch off (or the demo) = { on: false, rows: [] } and the card renders nothing.
import { NextResponse } from 'next/server';
import { listForOwner } from '@/lib/followUps';
import { supabaseFollowUpRepo } from '@/lib/followUpsRepo';
import { admin, ownerCaller, settingsOf, missingTable } from '../_shared';

export const dynamic = 'force-dynamic';

export async function GET() {
  const c = await ownerCaller({ limit: 'owner-lists' });
  if ('error' in c) return c.error;
  try {
    const r = await listForOwner({ repo: supabaseFollowUpRepo(admin()), settings: await settingsOf(c.tenantId) });
    const rows = r.rows.map((x) => ({
      id: x.id, kind: x.kind, name: x.name, phone: x.phone, created_at: x.created_at, due_at: x.due_at,
      client_id: x.client_id, lead_id: x.lead_id, message_preview: x.kind === 'nudge_1' || x.kind === 'nudge_2' ? x.message_preview : null,
      send_status: x.send_status,
    }));
    return NextResponse.json({ success: true, on: r.on, rows, upcoming: r.upcoming });
  } catch (e) {
    const msg = (e as Error)?.message || '';
    if (missingTable(msg)) return NextResponse.json({ success: true, on: false, rows: [], needsMigration: true });
    console.error('[followups/list] failed:', msg);
    return NextResponse.json({ success: false, error: 'לא הצלחנו לטעון את רשימת המעקב כרגע' }, { status: 500 });
  }
}
