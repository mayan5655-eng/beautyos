// app/api/followups/send/route.ts
//
// POST { id }: her "שלחי" on a prepared nudge (lib/followUps.ts sendNudge). Her session decides the business; the row is read back
// with it, so another business's row is never touched. Everything is checked again (both switches, her pause, the client asked to
// stop, booked, replied, the marketing basis), then it goes through sendWhatsApp as 'followup_nudge', which is NEVER automatic: it
// waits in her "הודעות מוכנות לשליחה" with a wa.me link, and leaves from her own WhatsApp. The answer says exactly that.
import { NextResponse } from 'next/server';
import { sendNudge } from '@/lib/followUps';
import { supabaseFollowUpRepo } from '@/lib/followUpsRepo';
import { sendWhatsApp } from '@/lib/whatsapp';
import { admin, ownerCaller, settingsOf, uuidOrNull, missingTable } from '../_shared';

export async function POST(request: Request) {
  const c = await ownerCaller({ active: true, limit: 'followups' });
  if ('error' in c) return c.error;
  const body = await request.json().catch(() => null) as { id?: unknown } | null;
  const id = uuidOrNull(body?.id);
  if (!id) return NextResponse.json({ success: false, error: 'לא נבחרה הודעה' }, { status: 400 });
  try {
    const r = await sendNudge({ repo: supabaseFollowUpRepo(admin()), send: sendWhatsApp, settings: await settingsOf(c.tenantId), id });
    return NextResponse.json({ success: true, ...r });
  } catch (e) {
    const msg = (e as Error)?.message || '';
    if (missingTable(msg)) return NextResponse.json({ success: true, status: 'off' });
    console.error('[followups/send] failed:', msg);
    return NextResponse.json({ success: false, error: 'משהו נתקע אצלנו, אפשר לנסות שוב בעוד רגע' }, { status: 500 });
  }
}
