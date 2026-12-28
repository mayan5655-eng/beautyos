// app/api/demo/reset/route.ts
//
// Hourly (2026-11-16 audit, was nightly: the demo session is shared, so whatever a visitor typed or uploaded stayed in front of
// every later prospect until 02:00): wipe and re-seed both demo tenants back to their canonical fake
// state (lib/demoSeed.ts's resetDemoTenant). Same shape as every other cron
// route (isAuthorizedCron/cronUnauthorized, service-role client, logged in
// full, GET allowed for a by-hand check).

import { createClient } from '@supabase/supabase-js';
import { isAuthorizedCron, cronUnauthorized } from '@/lib/cronAuth';
import { markCronRun, withCronFinish } from '../../../../lib/cronHeartbeat.js';
import { raiseOpsAlert } from '../../../../lib/opsAlert.js';
import { resetDemoTenant } from '@/lib/demoSeed';
import type { DemoField } from '@/lib/demoTenants';

export const maxDuration = 120;

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false, autoRefreshToken: false } }
);

async function run() {
  const results: Record<string, { ok: boolean; error?: string; notWiped?: string[] }> = {};
  for (const field of ['cosmetics', 'nails'] as DemoField[]) {
    results[field] = await resetDemoTenant(db, field);
    // Leftovers a visitor made that this reset could not remove: visible on the admin alerts, not only in a log line.
    const left = results[field].notWiped;
    if (left?.length) {
      await raiseOpsAlert({ db, source: 'demo-reset', severity: 'warning', message: `Demo ${field}: ${left.length} table(s) not wiped`, details: { field, tables: left } }).catch(() => {});
    }
    if (!results[field].ok) {
      console.error(`[demo/reset] ${field} failed:`, results[field].error);
    } else {
      console.log(`[demo/reset] ${field} reseeded`);
    }
  }
  const ok = Object.values(results).every((r) => r.ok);
  return Response.json({ success: ok, results }, { status: ok ? 200 : 500 });
}

async function cronPost(request: Request) {
  if (!isAuthorizedCron(request)) return cronUnauthorized();
  await markCronRun('demo-reset');
  return run();
}

async function cronGet(request: Request) {
  if (!isAuthorizedCron(request)) return cronUnauthorized();
  await markCronRun('demo-reset');
  return run();
}

// Each run's outcome (finished, ok, counts) goes to cron_runs for the hourly watchdog (lib/cronHeartbeat.js withCronFinish).
export const GET = withCronFinish('demo-reset', cronGet);
export const POST = withCronFinish('demo-reset', cronPost);
