// app/api/grow/release-holds/route.ts
//
// Cron (vercel.json, every 5 minutes): a booking in deposit mode is held as pending for 30 minutes. If its deposit was not paid by then it is released
// automatically and the slot frees up (lib/grow/cancelFees.releaseExpiredHolds). Protected like every other cron (CRON_SECRET). The booking route and the
// availability route also release expired holds for their own business the moment they run, so a slot is never shown as taken for longer than it should.
// Does nothing while the Grow screens are off, EXCEPT the stuck-refund check below, which runs either way (a refund claimed before the
// switch went off is still money owed to a client).
//
// Stuck refunds (lib/grow/refundFollowups.ts alertStuckRefunds): at the :00 run of each hour, payments still claimed 'refund_in_progress'
// over an hour after the claim raise moneyAlert('grow:refund-stuck'): an error once when one first crosses the hour, a warning reminder
// once a day while it stays stuck. No new cron and no new service: this job already runs every 5 minutes.
//
// The deposit sweep (lib/grow/cancelFees.ts sweepPaidDeposits, 2026-12-27 audit HI-02 / HI-04): a paid booking deposit whose callback follow-up
// failed (the booking still held, no confirmation), or whose booking was cancelled in the app while the browser's fee detection never
// arrived (no refund, no keep decision), is finished here. Every run looks at the deposits paid in the last two hours (a client waiting for
// her confirmation), the :00 run of each hour at the last 60 days (a cancel can come long after the payment).
//
// The claim holds (lib/claimHold.ts, the Smart Gap Autopilot's 10-minute "אני רוצה" hold) are released here too, every run, Grow on or off.
import { NextResponse } from 'next/server';
import { isAuthorizedCron, cronUnauthorized } from '../../../../lib/cronAuth';
import { markCronRun, withCronFinish } from '../../../../lib/cronHeartbeat.js';
import { growUiEnabled } from '@/lib/grow/adapter';
import { releaseExpiredHolds, sweepPaidDeposits, sweepWindow } from '@/lib/grow/cancelFees';
import type { Deps } from '@/lib/grow/cancelFees';
import { cancelDeps } from '../_cancel';
import { moneyAlert } from '@/lib/moneyAlert.js';
import { offerFreedHold } from '@/lib/waitlistRuntime';
import { alertStuckRefunds, supabaseStuckRefunds } from '@/lib/grow/refundFollowups';
import { admin } from '../_shared';
import { releaseExpiredClaimHolds, supabaseHoldRepo } from '@/lib/claimHold';

export const maxDuration = 60;

async function cronPost(request: Request) {
  if (!isAuthorizedCron(request)) return cronUnauthorized();
  await markCronRun('grow-release-holds');
  const stuckRefunds = await checkStuckRefunds();
  const claimHolds = await releaseClaimHolds();
  if (!growUiEnabled()) return NextResponse.json({ success: true, skipped: 'grow-off', stuckRefunds, claimHolds });
  const deps = cancelDeps();
  if (!deps) return NextResponse.json({ success: true, skipped: 'not-configured' });
  try {
    // Each released hold is a freed slot: offered to the waiting list (lib/waitlistOffers.js), scheduled after the response.
    const r = await releaseExpiredHolds(deps, undefined, offerFreedHold);
    if (r.released || r.confirmed || r.errors) console.log(`[grow] holds: ${JSON.stringify(r)}`);
    if (r.errors) await moneyAlert('grow:release-holds', 'some deposit holds could not be released', r, { key: 'errors' });
    const sweep = await runDepositSweep(deps, new Date());
    return NextResponse.json({ success: true, ...r, stuckRefunds, sweep, claimHolds });
  } catch (e) {
    // The consent table does not exist yet (add_grow_cancellation.sql not run): nothing to release.
    if (/does not exist|schema cache/i.test((e as Error)?.message || '')) return NextResponse.json({ success: true, skipped: 'tables-missing' });
    console.error('[grow] hold release failed:', (e as Error)?.message);
    await moneyAlert('grow:release-holds', 'hold release run failed', null, { key: 'run' });
    return NextResponse.json({ success: false, error: 'internal' }, { status: 500 });
  }
}

/**
 * The Smart Gap Autopilot's 10-minute claim holds (lib/claimHold.ts): a hold whose time ran out is cancelled by 'system_hold' and its
 * offer can be claimed again. Runs whether or not the Grow screens are on (it has nothing to do with Grow). Never throws; before
 * add_gap_autopilot_2026-12-28.sql runs it answers needs_migration and does nothing.
 */
async function releaseClaimHolds() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return { released: 0, skipped: 'not-configured' };
  const r = await releaseExpiredClaimHolds({ repo: supabaseHoldRepo(admin()) });
  if (r.released) console.log(`[claim-holds] released ${r.released}`);
  return r;
}

/** Never throws: a failed sweep is itself alerted, and the run still answers. */
async function runDepositSweep(deps: Deps, now: Date) {
  try {
    const w = sweepWindow(now);
    const s = await sweepPaidDeposits(deps, { fromIso: w.fromIso, toIso: w.toIso, limit: w.full ? 500 : 100 });
    if (s.repaired || s.detected || s.alerted || s.errors) console.log(`[grow] deposit sweep: ${JSON.stringify(s)}`);
    return s;
  } catch (e) {
    if (/does not exist|schema cache/i.test((e as Error)?.message || '')) return { skipped: 'tables-missing' };
    console.error('[grow] deposit sweep failed:', (e as Error)?.message);
    await moneyAlert('grow:deposit-sweep', 'the paid deposit sweep could not run', null, { key: 'run' });
    return { error: true };
  }
}

/** Never throws: a failed check is itself alerted, and the hold release goes on. */
async function checkStuckRefunds() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return { scanned: false, stuck: 0, alerted: 0 };
  try {
    return await alertStuckRefunds(supabaseStuckRefunds(admin()), moneyAlert, new Date());
  } catch (e) {
    if (/does not exist|schema cache/i.test((e as Error)?.message || '')) return { scanned: false, stuck: 0, alerted: 0 };
    await moneyAlert('grow:refund-stuck', 'stuck refund check failed', null, { key: 'run', severity: 'warning' });
    return { scanned: false, stuck: 0, alerted: 0, error: true };
  }
}

async function cronGet(request: Request) {
  return POST(request);
}

// Each run's outcome (finished, ok, counts) goes to cron_runs for the hourly watchdog (lib/cronHeartbeat.js withCronFinish).
export const GET = withCronFinish('grow-release-holds', cronGet);
export const POST = withCronFinish('grow-release-holds', cronPost);
