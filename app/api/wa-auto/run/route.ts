// app/api/wa-auto/run/route.ts
//
// The hourly run of the automatic WhatsApp reminders and held-over booking confirmations (lib/waCloud/autoRun.ts),
// through Meta's Cloud API, for the businesses that turned it on in their settings.
//
// Cron only (CRON_SECRET). With WA_AUTO_ENABLED unset (the default, and the state until Meta approves the templates)
// it stamps its heartbeat and returns { dormant: true } without reading anything else and without calling Meta.

import { createClient } from '@supabase/supabase-js';
import { isAuthorizedCron, cronUnauthorized } from '@/lib/cronAuth';
import { markCronRun, withCronFinish } from '@/lib/cronHeartbeat.js';
import { autoConfig } from '@/lib/waCloud/autoConfig';
import { runAutoMessages } from '@/lib/waCloud/autoRun';
import { sendWhatsApp } from '@/lib/whatsapp';
import { confirmLinks } from '@/lib/confirmToken';
import { isYomTov } from '@/lib/greetings/calendar';
import { moneyAlert } from '@/lib/moneyAlert.js';
import { notifyOwner } from '@/lib/ownerNotify.js';
import { APP_URL } from '@/lib/appUrl';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

async function cronGet(request: Request) {
  if (!isAuthorizedCron(request)) return cronUnauthorized();
  await markCronRun('wa-auto-messages');
  if (!autoConfig().enabled) return Response.json({ success: true, dormant: true });

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  try {
    const run = await runAutoMessages({
      db,
      deps: { queue: sendWhatsApp, confirmLinks, baseUrl: APP_URL, isYomTov, alert: moneyAlert },
    });
    // Each business with messages now waiting in her queue: one notice, so she sends them from her own WhatsApp today.
    for (const [tenantId, n] of Object.entries(run.queuedByTenant)) {
      try {
        await notifyOwner({
          tenantId, kind: 'reminders_ready',
          title: n === 1 ? 'הודעה אחת מחכה לשליחה ממך' : `${n} הודעות מחכות לשליחה ממך`,
          body: "לא יכולנו לשלוח אותן אוטומטית, והן מוכנות ב'הודעות מוכנות לשליחה'. לחיצה אחת לכל אחת, מהוואטסאפ שלך.",
        });
      } catch (e) { console.warn('[wa-auto] owner notice failed:', (e as Error)?.message); }
    }
    if (run.stoppedEarly) {
      await moneyAlert('wa-auto:run', 'Automatic WhatsApp run stopped at its time budget; the next hourly run continues', { sent: run.sent }, { severity: 'warning', key: 'budget' });
    }
    // Counts only: no tenant ids or database text in the response, even behind CRON_SECRET.
    const { queuedByTenant, ...counts } = run;
    return Response.json({ success: true, ...counts, businessesWithQueue: Object.keys(queuedByTenant).length });
  } catch (e) {
    const msg = (e as Error)?.message || String(e);
    console.error('[wa-auto] run aborted:', msg);
    await moneyAlert('wa-auto:run', `Automatic WhatsApp run aborted: ${msg.slice(0, 200)}`, null, { severity: 'error', key: 'aborted' });
    // The detail stays in the log and the alert; the response says only that it failed.
    return Response.json({ success: false, error: 'run aborted' }, { status: 500 });
  }
}

async function cronPost(request: Request) {
  return GET(request);
}

// Each run's outcome (finished, ok, counts) goes to cron_runs for the hourly watchdog (lib/cronHeartbeat.js withCronFinish).
export const GET = withCronFinish('wa-auto-messages', cronGet);
export const POST = withCronFinish('wa-auto-messages', cronPost);
