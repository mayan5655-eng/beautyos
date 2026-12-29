// app/api/gap-autopilot/scan/route.ts
//
// Cron (vercel.json, 07:00 and 08:00 UTC = 10:00 Israel in summer and in winter; the other run skips): for every business with the
// Smart Gap Autopilot on (lib/gapAutopilotFlag.js, both switches), find her gaps and the clients worth offering them to, and write
// them to gap_offer_queue as 'pending' for her approval (lib/gapAutopilot.ts scanTenant). NOTHING IS SENT HERE.
// Protected like every other cron (CRON_SECRET, lib/cronAuth). Each business runs on its own (lib/cronFanout): one slow business never
// holds up the rest. ?force=1 (still behind the cron secret) runs outside 10:00, for a manual check.
import { NextResponse } from 'next/server';
import { isAuthorizedCron, cronUnauthorized } from '@/lib/cronAuth';
import { markCronRun, withCronFinish } from '@/lib/cronHeartbeat.js';
import { fanOut } from '@/lib/cronFanout';
import { israelClock } from '@/lib/shabbat.js';
import { gapAutopilotOn } from '@/lib/gapAutopilotFlag';
import { scanTenant } from '@/lib/gapAutopilot';
import { supabaseGapRepo } from '@/lib/gapAutopilotRepo';
import { admin } from '../_shared';

export const maxDuration = 300;
const SCAN_HOUR_IL = 10;

async function cronPost(request: Request) {
  if (!isAuthorizedCron(request)) return cronUnauthorized();
  await markCronRun('gap-autopilot-scan');
  const force = new URL(request.url).searchParams.get('force') === '1';
  if (!force && israelClock(new Date()).hour !== SCAN_HOUR_IL) return NextResponse.json({ success: true, skipped: 'other-hour' });
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ success: true, skipped: 'not-configured' });
  const repo = supabaseGapRepo(admin());
  let tenants;
  try {
    tenants = (await repo.enabledTenants()).filter((s) => gapAutopilotOn(s));
  } catch (e) {
    console.error('[gap-autopilot/scan] could not list businesses:', (e as Error)?.message);
    return NextResponse.json({ success: false, error: 'tenants-unreadable' }, { status: 500 });
  }
  if (!tenants.length) return NextResponse.json({ success: true, tenants: 0 });
  const now = new Date();
  const out = await fanOut(tenants, (s: { tenant_id: string }) => scanTenant({ repo, tenantId: s.tenant_id, now }), { keyOf: (s: { tenant_id: string }) => s.tenant_id, concurrency: 3, budgetMs: 240_000, itemTimeoutMs: 60_000 });
  const counts: Record<string, number> = {};
  let inserted = 0;
  for (const o of out.outcomes as Array<{ status: string; value?: { status: string; inserted?: number } }>) {
    const st = o.status === 'ok' ? o.value?.status || 'unknown' : o.status;
    counts[st] = (counts[st] || 0) + 1;
    inserted += Number(o.value?.inserted) || 0;
  }
  const complete = out.summary.complete && !counts.error;
  return NextResponse.json({ success: complete, tenants: tenants.length, inserted, counts }, { status: complete ? 200 : 207 });
}

async function cronGet(request: Request) {
  return POST(request);
}

// Each run's outcome (finished, ok, counts) goes to cron_runs for the hourly watchdog (lib/cronHeartbeat.js withCronFinish).
export const GET = withCronFinish('gap-autopilot-scan', cronGet);
export const POST = withCronFinish('gap-autopilot-scan', cronPost);
