// app/api/billing/charge-due/route.ts
//
// Daily cron (vercel.json): charge the subscriptions that are due, retry failed ones on days 1, 3 and 5, close the gate after the 7-day grace
// period, and retry invoices that could not be issued. Protected like every other cron (CRON_SECRET, lib/cronAuth). Does nothing while
// BILLING_UI_ENABLED is off or while no provider is configured, so deploying it changes nothing until billing is switched on.
import { NextResponse } from 'next/server';
import { isAuthorizedCron, cronUnauthorized } from '../../../../lib/cronAuth';
import { markCronRun, withCronFinish } from '../../../../lib/cronHeartbeat.js';
import { billingUiEnabled } from '@/lib/billing/adapter';
import { runDue, renewBotAddons } from '@/lib/billing/service';
import { supabaseBillingRepo } from '@/lib/billing/repo';
import { supabaseReferralRepo } from '@/lib/billing/referralRepo';
import { admin, billing } from '../_shared';
import { moneyAlert } from '@/lib/moneyAlert.js';
import { releaseUnpaidBotInstances } from '@/lib/botRelease';
import { botNoticeSender, sendScheduledBotNotices } from '@/lib/botNoticesRun';
import { notifyOwner } from '@/lib/ownerNotify.js';
import { readCredentials, clearToken } from '@/lib/greenApi/credentials';
import { expireLapsedManualPlans } from '@/lib/manualPlans';

export const maxDuration = 300;

async function cronPost(request: Request) {
  if (!isAuthorizedCron(request)) return cronUnauthorized();
  await markCronRun('billing-charge-due');
  // Plans the admin activated by hand (paid by WhatsApp) close once their paid_until + grace has passed (lib/manualPlans.ts). Runs
  // whether or not subscription billing is on; does nothing before the paid_until column exists. Never fails the run.
  const manual = await expireLapsedManualPlans(admin()).catch(async (e) => {
    console.error('[billing] manual plan sweep threw:', (e as Error)?.message);
    await moneyAlert('billing:manual-plans', 'closing lapsed manually-activated plans failed', null, { severity: 'warning', key: 'manual-plans' }).catch(() => {});
    return null;
  });
  if (manual && manual.expired) console.log(`[billing] manual plans closed: ${JSON.stringify(manual)}`);
  if (!billingUiEnabled()) return NextResponse.json({ success: true, skipped: 'billing-off', ...(manual ? { manual } : {}) });
  const b = billing();
  if (!b.configured || !b.payments || !b.invoicing) return NextResponse.json({ success: true, skipped: 'not-configured' });
  try {
    // Stop starting new businesses at 240 s, leaving a minute for the last charge and the invoices before the 300 s limit.
    // The referral tables ride along; they are used only with NEXT_PUBLIC_REFERRALS=1 (lib/billing/service.ts billingFlags).
    const db = admin();
    const r = await runDue({ repo: supabaseBillingRepo(db), referrals: supabaseReferralRepo(db), payments: b.payments, invoicing: b.invoicing }, { budgetMs: 240_000 });
    console.log(`[billing] daily run: ${JSON.stringify(r)}`);
    // The bot add-on's monthly renewals (lib/billing/service.ts renewBotAddons), after the plans, within what is left of the time.
    // Before add_bot_addon_2026-12-13.sql there is nothing to renew. A failure here never fails the plans' run above.
    // The owner is told about her bot add-on (lib/botNotices.ts): in-app and push, WhatsApp only if she opted in. Never a client.
    const tell = botNoticeSender(db, notifyOwner);
    const bot = await renewBotAddons({ repo: supabaseBillingRepo(db), payments: b.payments, invoicing: b.invoicing }, { budgetMs: 40_000, onLapse: (row) => { void tell('lapsed', row); } })
      .catch((e) => { console.error('[billing] bot renewals threw:', (e as Error)?.message); return null; });
    if (bot && bot.due) console.log(`[billing] bot add-on renewals: ${JSON.stringify(bot)}`);
    // A week after the bot stopped being paid, the WhatsApp connection Kalmea opened for her (partner mode) is released, so it stops
    // costing Kalmea every day (lib/botRelease.ts). Her own GreenAPI account's number is never touched. Never fails the run above.
    const released = await releaseUnpaidBotInstances({
      listStopped: async (cutoff) => {
        const { data, error } = await db.from('billing_recurring_addons').select('tenant_id, addon, status, price, current_period_end')
          .eq('addon', 'bot').in('status', ['lapsed', 'canceled']).lte('current_period_end', cutoff).limit(200);
        if (error) { if (/does not exist|schema cache/i.test(error.message || '')) return []; throw new Error(error.message); }
        return (data || []).map((r) => ({ ...r, price: Number(r.price), current_period_end: String(r.current_period_end).slice(0, 10) }));
      },
      readCredentials,
      forget: async (tenantId) => {
        const c = await clearToken(tenantId);
        const { error } = await db.from('settings').update({ green_api_instance: null, green_api_url: null }).eq('tenant_id', tenantId);
        return c.ok && !error;
      },
    }, process.env, { onReleased: (row) => { void tell('released', row); } }).catch((e) => { console.error('[billing] bot release threw:', (e as Error)?.message); return null; });
    if (released && (released.released || released.failed)) console.log(`[billing] bot connections released: ${JSON.stringify(released)}`);
    const notices = await sendScheduledBotNotices(db, process.env, tell).catch((e) => { console.error('[billing] bot notices threw:', (e as Error)?.message); return null; });
    if (notices && (notices.renew || notices.releaseSoon)) console.log(`[billing] bot notices: ${JSON.stringify(notices)}`);
    if (released && released.failed) await moneyAlert('billing:bot-release', 'an unpaid bot connection could not be released; check GreenAPI', released, { severity: 'warning', key: 'bot-release' }).catch(() => {});
    if (r.notStarted) await moneyAlert('billing:run', 'daily billing ran out of time; the rest are charged on the next run', { notStarted: r.notStarted }, { severity: 'warning', key: 'budget' });
    return NextResponse.json({ success: true, ...r, ...(bot ? { bot } : {}), ...(released ? { released } : {}) });
  } catch (e) {
    // add_kalmea_billing.sql has not been run yet: nothing to charge, not an error.
    if (/does not exist|schema cache/i.test((e as Error)?.message || '')) return NextResponse.json({ success: true, skipped: 'tables-missing' });
    console.error('[billing] daily run threw:', (e as Error)?.message); await moneyAlert('billing:run', 'daily billing run threw', null);
    return NextResponse.json({ success: false, error: 'internal' }, { status: 500 });
  }
}

async function cronGet(request: Request) {
  return POST(request);
}

// Each run's outcome (finished, ok, counts) goes to cron_runs for the hourly watchdog (lib/cronHeartbeat.js withCronFinish).
export const GET = withCronFinish('billing-charge-due', cronGet);
export const POST = withCronFinish('billing-charge-due', cronPost);
