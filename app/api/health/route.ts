// app/api/health/route.ts
//
// For an outside uptime pinger (UptimeRobot, Better Stack, ...): is the app up, and is the database answering?
//   GET /api/health          -> 200 { ok: true, ... } or 503 when the database does not answer
//   GET /api/health?deep=1   -> also 503 when a scheduled job is late (cron_runs) - including the hourly watchdog itself, which
//                               cannot report its own silence. Point a second monitor here.
//
// PUBLIC ON PURPOSE, and safe for that: no secret, no tenant, no name, no count of anything business-related. The answer is
// booleans, the build id (already public in /api/version) and the time. Cheap: one small read of a table with ~20 rows, no cache
// (a pinger must see the live answer).

import { createClient } from '@supabase/supabase-js';
import { BUILD_ID } from '@/lib/buildId';
import { staleCronJobs } from '@/lib/cronHeartbeat.js';

export const dynamic = 'force-dynamic';
export const maxDuration = 15;

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(request: Request) {
  const deep = new URL(request.url).searchParams.get('deep') === '1';
  const now = new Date();
  let db = false;
  let cronsOnTime: boolean | null = null;
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (url && key) {
      const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
      const read = client.from('cron_runs').select('job, last_run_at');
      const timeout = new Promise<{ data: null; error: { message: string } }>((res) => setTimeout(() => res({ data: null, error: { message: 'timeout' } }), 8000));
      const { data, error } = await Promise.race([read, timeout]);
      db = !error;
      if (!error && deep) cronsOnTime = staleCronJobs(data || [], now).filter((s) => s.lastRunAt !== null).length === 0;
    }
  } catch {
    db = false;
  }
  const ok = db && (!deep || cronsOnTime === true);
  return Response.json(
    { ok, checks: { app: true, db, ...(deep ? { crons: cronsOnTime } : {}) }, build: BUILD_ID, time: now.toISOString() },
    { status: ok ? 200 : 503, headers: NO_STORE },
  );
}
