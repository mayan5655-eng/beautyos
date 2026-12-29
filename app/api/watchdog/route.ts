// app/api/watchdog/route.ts
//
// The hourly health check (vercel.json "47 * * * *"): crons on time and finishing, today's reminders handled, the public booking
// page up, WhatsApp connected and not failing. The checks live in lib/watchdog.js. It also keeps the central instance sending
// delivery statuses (lib/greenApi/centralWebhook.ts): the one thing here that may change a setting, at most once a day.
//
// SILENT WHEN HEALTHY, and one alert per NEW problem: a problem already alerted in the last 12 hours (ops_events, source
// 'watchdog') is not alerted again, so a cron that stays broken is one message, not one an hour. The alert goes only to the
// operator through lib/opsAlert.js (admin panel, WhatsApp to NEXT_PUBLIC_SUPPORT_WHATSAPP, push to her own devices). Nothing here
// sends anything to a client, and nothing here writes business data.
//
// Not held on Shabbat: the Shabbat rule (lib/shabbat.js) is about messages to clients; operator alerts run every day, like the
// nightly invariants check.

import { createClient } from '@supabase/supabase-js';
import { isAuthorizedCron, cronUnauthorized } from '@/lib/cronAuth';
import { markCronRun, withCronFinish } from '@/lib/cronHeartbeat.js';
import { runWatchdog, recentAlertKeys, formatWatchdogAlert, SOURCE } from '@/lib/watchdog.js';
import { raiseOpsAlert } from '@/lib/opsAlert.js';
import { opsPush } from '@/lib/opsPush.js';
import { sendWhatsApp } from '@/lib/whatsapp';
import { checkInstanceState } from '@/lib/greenApi/health';
import { isPersonal } from '@/lib/calendarKind';
import { isDemoTenantId } from '@/lib/demoTenants';
import { isYomTov } from '@/lib/greetings/calendar';
import { closedTenantIds } from '@/lib/tenantActive';
import { isUtilityAutoSendEnabled } from '@/lib/platformSettings.js';
import { APP_URL } from '@/lib/appUrl';
import { ensureCentralStatusWebhook } from '@/lib/greenApi/centralWebhook';
import { ensureFollowUpsWebhooks } from '@/lib/greenApi/followUpsWebhook';
import { readCredentials } from '@/lib/greenApi/credentials';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function cronGet(request: Request) {
  if (!isAuthorizedCron(request)) return cronUnauthorized();
  await markCronRun('watchdog');
  try {
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    const now = new Date();
    const { problems, checks } = await runWatchdog({
      db, baseUrl: APP_URL, now,
      deps: { isPersonal, isDemoTenantId, isYomTov, closedTenantIds, checkInstanceState, autoSendOn: () => isUtilityAutoSendEnabled(db), fetch: (u: RequestInfo | URL, o?: RequestInit) => fetch(u, o) },
    });
    console.log('[watchdog]', JSON.stringify({ problems: problems.map((p) => p.key), checks }));

    const recent = await recentAlertKeys(db, now);
    const message = formatWatchdogAlert(problems, recent || new Set());
    let alerted = false;
    if (message) {
      await raiseOpsAlert({
        db, send: sendWhatsApp, to: String(process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || '').trim(),
        source: SOURCE, severity: 'error', message,
        details: { keys: problems.map((p) => p.key), checks },
        push: opsPush(db),
      });
      alerted = true;
    }
    // Delivery statuses (audit HI-13): the central instance must send outgoingMessageStatus callbacks. At most one change a day,
    // only the outgoingWebhook switch, only when its webhook URL is ours (lib/greenApi/centralWebhook.ts). Never fails the run.
    let statusWebhook: unknown = null;
    try {
      const to = String(process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || '').trim();
      statusWebhook = await ensureCentralStatusWebhook({
        db, appUrl: APP_URL, now, fetch: (u, o) => fetch(u, o),
        alert: (a) => raiseOpsAlert({ db, ...a, ...(a.severity === 'info' ? {} : { send: sendWhatsApp, to }), push: opsPush(db) }),
      });
      console.log('[watchdog] central status webhook:', JSON.stringify(statusWebhook));
    } catch (e) {
      console.error('[watchdog] central status webhook check threw:', (e as Error)?.message || String(e));
    }
    // "רשימת מעקב" (lib/followUps.ts): a business with it on needs her own instance to send unanswered calls (incomingCallWebhook)
    // and delivery statuses (outgoingWebhook). Once a day per business, only the missing keys, only when the webhook URL is ours
    // (lib/greenApi/followUpsWebhook.ts). Never touches webhookUrl or its token. Never fails the run. No business with it on = one read.
    let followUpsWebhook: unknown = null;
    try {
      const { data: rows } = await db.from('settings').select('tenant_id, automations, green_api_instance').not('green_api_instance', 'is', null).limit(500);
      followUpsWebhook = await ensureFollowUpsWebhooks({
        db, tenants: rows || [], credentials: (t) => readCredentials(t), appUrl: APP_URL, now, fetch: (u, o) => fetch(u, o),
        alert: (a) => raiseOpsAlert({ db, ...a }),
      });
    } catch (e) {
      console.error('[watchdog] follow-ups webhook check threw:', (e as Error)?.message || String(e));
    }
    return Response.json({ success: true, healthy: problems.length === 0, problems: problems.length, alerted, checks, statusWebhook, followUpsWebhook });
  } catch (e) {
    console.error('[watchdog] threw:', (e as Error)?.message || String(e));
    return Response.json({ success: false, error: 'internal' }, { status: 500 });
  }
}

async function cronPost(request: Request) {
  return cronGet(request);
}

// Each run's outcome (finished, ok, counts) goes to cron_runs for the hourly watchdog (lib/cronHeartbeat.js withCronFinish).
export const GET = withCronFinish('watchdog', cronGet);
export const POST = withCronFinish('watchdog', cronPost);
