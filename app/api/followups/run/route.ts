// app/api/followups/run/route.ts
//
// Cron (vercel.json, every 15 minutes): for every business with "רשימת מעקב" on (lib/followUpsFlag.js, both switches), close what is
// no longer needed (booked, replied, asked to stop, answered), tell HER what is due (a client message unanswered for 3 hours, 08:00-
// 21:00 and not on Shabbat; the callbacks she asked for), and prepare the nudges for her approval (lib/followUps.ts runTenant).
// NOTHING IS SENT TO A CLIENT HERE: the only automatic client message, the missed-call reply, goes from the webhook; nudges wait
// for her "שלחי". Protected like every other cron (CRON_SECRET). Each business runs on its own (lib/cronFanout).
import { NextResponse } from 'next/server';
import { isAuthorizedCron, cronUnauthorized } from '@/lib/cronAuth';
import { markCronRun, withCronFinish } from '@/lib/cronHeartbeat.js';
import { fanOut } from '@/lib/cronFanout';
import { followUpsOn } from '@/lib/followUpsFlag.js';
import { runTenant, type SettingsRow } from '@/lib/followUps';
import { supabaseFollowUpRepo } from '@/lib/followUpsRepo';
import { notifyOwner } from '@/lib/ownerNotify.js';
import { APP_URL } from '@/lib/appUrl';
import { admin, SETTINGS_COLUMNS, missingTable } from '../_shared';

export const maxDuration = 300;

async function cronPost(request: Request) {
  if (!isAuthorizedCron(request)) return cronUnauthorized();
  await markCronRun('followups-run');
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return NextResponse.json({ success: true, skipped: 'not-configured' });
  const db = admin();
  let tenants: SettingsRow[];
  try {
    // Her switch first (cheap, in the database), then both switches in code.
    const { data, error } = await db.from('settings').select(SETTINGS_COLUMNS).eq('automations->>followups', 'true').limit(1000);
    if (error) throw new Error(error.message);
    tenants = ((data || []) as SettingsRow[]).filter((s) => followUpsOn(s));
  } catch (e) {
    console.error('[followups/run] could not list businesses:', (e as Error)?.message);
    return NextResponse.json({ success: false, error: 'tenants-unreadable' }, { status: 500 });
  }
  if (!tenants.length) return NextResponse.json({ success: true, tenants: 0 });
  const repo = supabaseFollowUpRepo(db);
  const now = new Date();
  const out = await fanOut(tenants, (s: SettingsRow) => runTenant({ repo, settings: s, notify: notifyOwner, now, appUrl: APP_URL }),
    { keyOf: (s: SettingsRow) => s.tenant_id, concurrency: 3, budgetMs: 240_000, itemTimeoutMs: 50_000 });
  let closed = 0, notified = 0, nudges = 0, needsMigration = 0, failed = 0;
  for (const o of out.outcomes as Array<{ status: string; value?: { closed: number; notified: number; nudges: number }; error?: unknown }>) {
    if (o.status === 'ok' && o.value) { closed += o.value.closed; notified += o.value.notified; nudges += o.value.nudges; continue; }
    const msg = String((o.error as Error)?.message || o.error || '');
    if (missingTable(msg)) needsMigration++; else failed++;
  }
  const complete = out.summary.complete && failed === 0;
  return NextResponse.json({ success: complete, tenants: tenants.length, closed, notified, nudges, needsMigration, failed }, { status: complete ? 200 : 207 });
}

async function cronGet(request: Request) {
  return POST(request);
}

// Each run's outcome (finished, ok, counts) goes to cron_runs for the hourly watchdog (lib/cronHeartbeat.js withCronFinish).
export const GET = withCronFinish('followups-run', cronGet);
export const POST = withCronFinish('followups-run', cronPost);
