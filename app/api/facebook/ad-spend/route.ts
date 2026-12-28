// app/api/facebook/ad-spend/route.ts
//
// Daily cron: for every tenant with an active Facebook page, pull the last 35 days of account-level ad spend
// from the Marketing API into ad_spend (origin 'facebook').
//
// It degrades, it does not fail:
//   - ads_read not approved / no ad account / token expired -> that tenant is counted as "skipped" and nothing is
//     written; the report simply shows no spend for Facebook.
//   - the ad_spend table not created yet (migration not run) -> the whole run answers { skipped: 'no-table' }.
// Nothing is sent to anyone and nothing is deleted. Re-running is safe: rows are upserted by day.
//
// Authorised like the other crons (CRON_SECRET), because it fans out to every tenant.

import { createClient } from '@supabase/supabase-js';
import { isAuthorizedCron, cronUnauthorized } from '@/lib/cronAuth';
import { markCronRun, withCronFinish } from '../../../../lib/cronHeartbeat.js';
import { decryptToken } from '@/lib/facebook/encryption';
import { getAdAccounts } from '@/lib/facebook/insights';
import { getDailyAccountSpend } from '@/lib/facebook/dailySpend';
import { pullWindow, spendRowsForUpsert, isAdsPermissionError } from '@/lib/adSpend';
import { fanOut, describeMissed } from '../../../../lib/cronFanout.js';

// 120 s ceiling: four tenants at a time, none started after 70 s, none allowed past 40 s (two Graph calls of at most 15 s each
// plus the upsert), so the run ends by 110 s and says whom it did not reach (2026-12-26 scale audit: this was a serial loop).
export const maxDuration = 120;

async function cronGet(request: Request) {
  if (!isAuthorizedCron(request)) return cronUnauthorized();
  await markCronRun('facebook-ad-spend');
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const out = { tenants: 0, written: 0, skippedNoPermission: 0, skippedNoAccount: 0, failed: 0, skipped: '' as string };
  try {
    // The ad account is read with the user token when the connection has one (add_facebook_user_token.sql).
    let pages: any[] | null = null;
    let error: { message?: string } | null = null;
    ({ data: pages, error } = await db.from('facebook_pages').select('tenant_id, page_access_token_encrypted, user_access_token_encrypted').eq('is_active', true));
    if (error && /user_access_token_encrypted|schema cache|column/i.test(error.message || '')) {
      ({ data: pages, error } = await db.from('facebook_pages').select('tenant_id, page_access_token_encrypted').eq('is_active', true));
    }
    if (error) return Response.json({ success: false, error: 'pages-read-failed' }, { status: 500 });

    const probe = await db.from('ad_spend').select('id').limit(1);
    if (probe.error && (probe.error.code === '42P01' || /does not exist|schema cache/i.test(probe.error.message || ''))) {
      return Response.json({ success: true, ...out, skipped: 'no-table' });
    }

    type PageRow = { tenant_id: string; page_access_token_encrypted: string; user_access_token_encrypted?: string | null };
    const seen = new Set<string>();
    const list: PageRow[] = [];
    for (const p of (pages || []) as unknown as PageRow[]) {
      if (!p.tenant_id || seen.has(p.tenant_id)) continue; // one pull per tenant, however many pages
      seen.add(p.tenant_id);
      list.push(p);
    }
    // A fixed order (by tenant), started one place further each day, so the same tenants are not always the last in line.
    list.sort((a, b) => String(a.tenant_id).localeCompare(String(b.tenant_id)));
    const shift = list.length ? Math.floor(Date.now() / 86_400_000) % list.length : 0;
    const ordered = list.slice(shift).concat(list.slice(0, shift));
    out.tenants = ordered.length;
    const { since, until } = pullWindow();
    const { summary } = await fanOut(ordered, async (p: PageRow) => {
      try {
        const token = decryptToken(p.user_access_token_encrypted || p.page_access_token_encrypted);
        const accounts = await getAdAccounts(token);
        if (!accounts.length) { out.skippedNoAccount++; return; }
        const daily = await getDailyAccountSpend(token, accounts[0].account_id, since, until);
        const rows = spendRowsForUpsert(p.tenant_id, daily);
        if (!rows.length) return;
        const up = await db.from('ad_spend').upsert(rows, { onConflict: 'tenant_id,day,origin,source,campaign_id' });
        if (up.error) { out.failed++; console.error('[ad-spend] upsert failed:', up.error.message); } else out.written += rows.length;
      } catch (e) {
        if (isAdsPermissionError(e)) out.skippedNoPermission++;
        else { out.failed++; console.error('[ad-spend] pull failed for a tenant:', (e as Error)?.message); }
      }
    }, { keyOf: (p: PageRow) => p.tenant_id, concurrency: 4, budgetMs: 70_000, itemTimeoutMs: 40_000 });
    const missed = describeMissed('הוצאות פרסום מפייסבוק', summary);
    if (missed) console.error(`[ad-spend] INCOMPLETE ${missed.split('\n').join(' | ')}`);
    return Response.json({ success: true, ...out, fanout: summary });
  } catch (e) {
    console.error('[ad-spend] run threw:', (e as Error)?.message);
    return Response.json({ success: false, error: 'internal' }, { status: 500 });
  }
}

// Each run's outcome (finished, ok, counts) goes to cron_runs for the hourly watchdog (lib/cronHeartbeat.js withCronFinish).
export const GET = withCronFinish('facebook-ad-spend', cronGet);
