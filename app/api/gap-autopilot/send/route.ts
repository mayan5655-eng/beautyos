// app/api/gap-autopilot/send/route.ts
//
// POST { ids: string[] }: send the Smart Gap Autopilot offers she approved in the card (lib/gapAutopilot.ts sendOffers). Her session
// decides the business; the ids are read back with it, so another business's row is never touched. Each row is checked again (the
// gap is still free, the client still eligible, the daily cap, Shabbat and night) before its claim link is made and the WhatsApp goes
// through sendWhatsApp's gates. A demo business sends nothing. The answer counts only what really happened: sent (the provider took
// it), queued (it waits in her "הודעות מוכנות לשליחה"), failed, expired.
import { NextResponse } from 'next/server';
import { sendOffers } from '@/lib/gapAutopilot';
import { supabaseGapRepo } from '@/lib/gapAutopilotRepo';
import { sendWhatsApp } from '@/lib/whatsapp';
import { APP_URL } from '@/lib/appUrl';
import { claimAllowed } from '@/lib/claimGuard';
import { publicBookingPolicy } from '../../grow/_claimPolicy';
import { admin, idsOf, ownerCaller } from '../_shared';

export const maxDuration = 60;

export async function POST(request: Request) {
  const c = await ownerCaller({ active: true, limit: 'gap-autopilot' });
  if ('error' in c) return c.error;
  const ids = idsOf(await request.json().catch(() => null));
  if (!ids.length) return NextResponse.json({ success: false, error: 'לא נבחרו הצעות' }, { status: 400 });
  const db = admin();
  const r = await sendOffers({
    repo: supabaseGapRepo(db), send: sendWhatsApp, tenantId: c.tenantId, userId: c.userId, ids, baseUrl: APP_URL,
    claimable: (service) => claimAllowed({ db, tenantId: c.tenantId, service, policyFor: publicBookingPolicy }),
  });
  if (r.status === 'error') return NextResponse.json({ success: false, error: 'משהו נתקע אצלנו, אפשר לנסות שוב בעוד רגע', ...r }, { status: 500 });
  return NextResponse.json({ success: true, ...r });
}
