// app/api/followups/action/route.ts
//
// POST { id, action: 'done' | 'dismiss' | 'snooze' }: "קבעה", "לוותר" and "אחר כך" on a row of her list. Through the followup_action
// RPC with HER session: the database checks she owns the row's business and moves only an open row. Nothing is sent.
import { NextResponse } from 'next/server';
import { followUpsOn } from '@/lib/followUpsFlag.js';
import { ownerCaller, settingsOf, uuidOrNull, missingTable } from '../_shared';

const ACTIONS = new Set(['done', 'dismiss', 'snooze']);

export async function POST(request: Request) {
  const c = await ownerCaller({ limit: 'followups' });
  if ('error' in c) return c.error;
  const body = await request.json().catch(() => null) as { id?: unknown; action?: unknown } | null;
  const id = uuidOrNull(body?.id);
  const action = String(body?.action || '');
  if (!id || !ACTIONS.has(action)) return NextResponse.json({ success: false, error: 'בקשה לא תקינה' }, { status: 400 });
  if (!followUpsOn(await settingsOf(c.tenantId))) return NextResponse.json({ success: true, status: 'off' });
  const { data, error } = await c.session.rpc('followup_action', { p_id: id, p_action: action });
  if (error) {
    if (missingTable(error.message)) return NextResponse.json({ success: true, status: 'off' });
    console.error('[followups/action] failed:', error.message);
    return NextResponse.json({ success: false, error: 'לא הצלחנו לעדכן כרגע, אפשר לנסות שוב' }, { status: 500 });
  }
  return NextResponse.json({ success: true, status: String(data || '') });
}
