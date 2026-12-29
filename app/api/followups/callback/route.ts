// app/api/followups/callback/route.ts
//
// POST { clientId | leadId, when: 'evening' | 'tomorrow' | 'week' }: "תזכירי לי לחזור אליה" from the client card or the lead card.
// The time is worked out here, in Israel time (lib/followUps.ts callbackDueAt); the row is written by the followup_create_callback RPC
// with HER session, which checks she owns the client or lead and copies the name and phone from it (never from the request). For a
// lead the RPC also sets leads.reminder_date to that day, so the lead's own reminder shows it too. At that time the cron tells her.
import { NextResponse } from 'next/server';
import { followUpsOn } from '@/lib/followUpsFlag.js';
import { callbackDueAt, CALLBACK_CHOICES, type CallbackChoice } from '@/lib/followUps';
import { ownerCaller, settingsOf, uuidOrNull, missingTable } from '../_shared';

export async function POST(request: Request) {
  const c = await ownerCaller({ active: true, limit: 'followups' });
  if ('error' in c) return c.error;
  const body = await request.json().catch(() => null) as { clientId?: unknown; leadId?: unknown; when?: unknown } | null;
  const clientId = uuidOrNull(body?.clientId);
  const leadId = clientId ? null : uuidOrNull(body?.leadId);
  const when = String(body?.when || '') as CallbackChoice;
  if ((!clientId && !leadId) || !CALLBACK_CHOICES.includes(when)) return NextResponse.json({ success: false, error: 'בקשה לא תקינה' }, { status: 400 });
  if (!followUpsOn(await settingsOf(c.tenantId))) return NextResponse.json({ success: true, status: 'off' });
  const due = callbackDueAt(when, new Date());
  const { data, error } = await c.session.rpc('followup_create_callback', { p_client_id: clientId, p_lead_id: leadId, p_due_at: due.toISOString() });
  if (error) {
    if (missingTable(error.message)) return NextResponse.json({ success: true, status: 'off' });
    console.error('[followups/callback] failed:', error.message);
    return NextResponse.json({ success: false, error: 'לא הצלחנו לשמור את התזכורת, אפשר לנסות שוב' }, { status: 500 });
  }
  const status = String(data || '');
  if (status === 'not_found') return NextResponse.json({ success: false, error: 'לא מצאנו את הלקוחה' }, { status: 404 });
  if (status === 'no_phone') return NextResponse.json({ success: false, error: 'אין לה מספר טלפון בכרטיס' }, { status: 400 });
  return NextResponse.json({ success: true, status: 'saved', due_at: due.toISOString() });
}
