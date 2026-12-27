// app/api/kalmea-leads/run/route.ts
//
// Hourly: the WhatsApp messages for Kalmea's own Meta leads that could not go when the lead arrived (night hours, the
// daily cap, a failed try), and the one reminder ~24h later (lib/kalmeaLeads.ts runDue). Sends nothing at all until
// KALMEA_LEADS_AUTOSEND=true and a SEPARATE GreenAPI instance is set; stamps its heartbeat either way, so a dropped
// cron is noticed before the feature is turned on. Same shape as every other cron route.

import { createClient } from '@supabase/supabase-js';
import { isAuthorizedCron, cronUnauthorized } from '@/lib/cronAuth';
import { markCronRun, withCronFinish } from '../../../../lib/cronHeartbeat.js';
import { runDue } from '@/lib/kalmeaLeads';

export const maxDuration = 60;

async function run() {
  try {
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    const result = await runDue(db, { now: new Date() });
    return Response.json({ success: true, ...result });
  } catch (e: any) {
    console.error('[kalmea-leads] run THREW:', e?.message || e);
    return Response.json({ success: false, error: String(e?.message || e) }, { status: 500 });
  }
}

async function cronPost(request: Request) {
  if (!isAuthorizedCron(request)) return cronUnauthorized();
  await markCronRun('kalmea-leads');
  return run();
}

async function cronGet(request: Request) {
  if (!isAuthorizedCron(request)) return cronUnauthorized();
  await markCronRun('kalmea-leads');
  return run();
}

// Each run's outcome (finished, ok, counts) goes to cron_runs for the hourly watchdog (lib/cronHeartbeat.js withCronFinish).
export const GET = withCronFinish('kalmea-leads', cronGet);
export const POST = withCronFinish('kalmea-leads', cronPost);
