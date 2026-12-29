// lib/cronHeartbeat.js
//
// "Did each scheduled job actually run?" The nightly invariants check could already say that a job FAILED; it could not say that a
// job never ran at all (a changed vercel.json, a cron Vercel dropped, an expired CRON_SECRET), because a job that never starts
// writes nothing. So every cron route stamps public.cron_runs right after its auth check (markCronRun), and the nightly check
// compares each job's last stamp to how often it is scheduled (staleCronJobs).
//
// CRON_JOBS mirrors vercel.json's "crons" exactly (test-cron-heartbeat.ts pins that), with the longest gap that still counts as
// healthy: the schedule interval plus a margin for Vercel's own jitter.
//
// Never throws and never blocks the job: a missing table (add_cron_runs.sql not run yet) is logged once per call and ignored.

import { createClient } from '@supabase/supabase-js';

const HOUR = 60 * 60 * 1000;

/** job -> { path, maxGapMs }. Keep in the same order as vercel.json. */
export const CRON_JOBS = {
  'send-reminders': { path: '/api/send-reminders', maxGapMs: 26 * HOUR },
  'send-smart-reminders': { path: '/api/send-smart-reminders', maxGapMs: 26 * HOUR },
  'send-greetings': { path: '/api/send-greetings', maxGapMs: 26 * HOUR },
  'send-owner-evening': { path: '/api/send-owner-evening', maxGapMs: 26 * HOUR },
  'legal-receipts-retry': { path: '/api/legal-receipts/retry', maxGapMs: 26 * HOUR },
  'invariants': { path: '/api/invariants', maxGapMs: 26 * HOUR },
  'demo-reset': { path: '/api/demo/reset', maxGapMs: 26 * HOUR },
  'facebook-ad-spend': { path: '/api/facebook/ad-spend', maxGapMs: 26 * HOUR },
  'send-weekly-report': { path: '/api/send-weekly-report', maxGapMs: 8 * 24 * HOUR },
  'grow-release-holds': { path: '/api/grow/release-holds', maxGapMs: 1 * HOUR },
  'billing-charge-due': { path: '/api/billing/charge-due', maxGapMs: 26 * HOUR },
  'owner-digest': { path: '/api/owner-digest', maxGapMs: 26 * HOUR },
  'content-remind': { path: '/api/content/remind', maxGapMs: 26 * HOUR },
  'content-publish': { path: '/api/content/publish-due', maxGapMs: 1 * HOUR },
  // The 1st to the 3rd of every month: the longest gap is the 3rd to the next 1st (29 days), plus margin.
  'send-monthly-report': { path: '/api/send-monthly-report', maxGapMs: 32 * 24 * HOUR },
  // Hourly. Stamps even while dormant (WA_AUTO_ENABLED unset), so a dropped cron is noticed before the feature is turned on.
  'wa-auto-messages': { path: '/api/wa-auto/run', maxGapMs: 2 * HOUR },
  // Daily. Stamps even while dormant (NEXT_PUBLIC_CLIENT_MEMBERSHIPS unset), like the one above.
  'client-memberships': { path: '/api/memberships/run', maxGapMs: 26 * HOUR },
  // Hourly. Stamps even while dormant (KALMEA_LEADS_AUTOSEND unset): WhatsApp to Kalmea's own Meta leads (lib/kalmeaLeads.ts).
  'kalmea-leads': { path: '/api/kalmea-leads/run', maxGapMs: 2 * HOUR },
  // Hourly. The watchdog itself (lib/watchdog.js): it cannot report its own silence, so /api/health?deep=1 does, to an outside pinger.
  'watchdog': { path: '/api/watchdog', maxGapMs: 2 * HOUR },
  // Daily. Deletes what clients wrote on WhatsApp after six months (lib/waRetention.js, owner 2026-12-28).
  'wa-inbound-purge': { path: '/api/wa-inbound/purge', maxGapMs: 26 * HOUR },
  // Daily (07:00 and 08:00 UTC; the one that is 10:00 in Israel scans). Stamps even while every business has it off
  // (lib/gapAutopilotFlag.js), like the dormant ones above. It writes her approval queue only; it never sends.
  'gap-autopilot-scan': { path: '/api/gap-autopilot/scan', maxGapMs: 26 * HOUR },
  // Every 15 minutes. Stamps even while every business has it off (lib/followUpsFlag.js). "רשימת מעקב": closes, tells HER what is
  // due, and prepares nudges for her approval. It sends nothing to a client.
  'followups-run': { path: '/api/followups/run', maxGapMs: 1 * HOUR },
};

/** Hebrew names for the report. */
export const CRON_JOB_HE = {
  'send-reminders': 'תזכורות לתורים',
  'send-smart-reminders': 'תזכורות חכמות',
  'send-greetings': 'ברכות אישיות ללקוחות',
  'send-owner-evening': 'סיכום ערב לבעלת העסק',
  'legal-receipts-retry': 'ניסיון חוזר לקבלות',
  'invariants': 'בדיקת נתונים לילית',
  'demo-reset': 'איפוס הדמו',
  'facebook-ad-spend': 'הוצאות פרסום מפייסבוק',
  'send-weekly-report': 'דוח שבועי',
  'grow-release-holds': 'שחרור מסגרות אשראי ב-Grow',
  'owner-digest': 'סיכום בוקר על המנויות',
  'billing-charge-due': 'חיוב חודשי של מנויות',
  'content-remind': 'תזכורת בוקר ללוח התוכן',
  'content-publish': 'פרסום אוטומטי של פוסטים',
  'send-monthly-report': 'הדוח החודשי לבעלת העסק',
  'wa-auto-messages': 'תזכורות ואישורים אוטומטיים בוואטסאפ',
  'client-memberships': 'חיוב חודשי של מנויי לקוחות',
  'kalmea-leads': 'הודעות ללידים של Kalmea',
  'watchdog': 'בדיקת תקינות שעתית',
  'wa-inbound-purge': 'מחיקת הודעות וואטסאפ נכנסות אחרי חצי שנה',
  'gap-autopilot-scan': 'סריקת חורים ביומן להצעות',
  'followups-run': 'רשימת מעקב אחרי לקוחות',
};

const isMissingTable = (e) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /cron_runs/.test(String(e.message || '')));

/**
 * Stamps "this job started now". Call it right after the cron auth check. Awaited but silent on failure.
 * @param {string} job a key of CRON_JOBS
 * @param {{ from: Function }} [db] service-role client; built from the environment when not given
 */
export async function markCronRun(job, db, now = new Date()) {
  if (!CRON_JOBS[job]) return { ok: false, reason: 'unknown-job' };
  try {
    if (!db) {
      if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) return { ok: false, reason: 'no-db' };
      db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    }
    const { error } = await db.from('cron_runs').upsert({ job, last_run_at: now.toISOString() }, { onConflict: 'job' });
    if (error) {
      console.warn('[cron-heartbeat]', job, isMissingTable(error) ? 'cron_runs missing (add_cron_runs.sql not run)' : error.message);
      return { ok: false, reason: 'write-failed' };
    }
    return { ok: true };
  } catch (e) {
    console.warn('[cron-heartbeat]', job, e?.message || 'threw');
    return { ok: false, reason: 'threw' };
  }
}

/**
 * The jobs whose last stamp is older than their allowed gap, or that never stamped at all.
 * @param {Array<{ job: string, last_run_at: string | null }>} rows
 * @returns {Array<{ job: string, lastRunAt: string | null }>}
 */
export function staleCronJobs(rows, now = new Date()) {
  const last = new Map((rows || []).map((r) => [r.job, r.last_run_at]));
  const out = [];
  for (const [job, cfg] of Object.entries(CRON_JOBS)) {
    const at = last.get(job) || null;
    const t = at ? Date.parse(at) : NaN;
    if (!Number.isFinite(t) || now.getTime() - t > cfg.maxGapMs) out.push({ job, lastRunAt: at });
  }
  return out;
}

const db0 = () => (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  : null);

/**
 * The counts in a cron's JSON answer, and nothing else: top-level numbers and booleans, plus the `fanout` summary's numbers and
 * list lengths. Strings and arrays are dropped on purpose, so no name, phone or tenant id is ever copied into cron_runs.
 * @param {any} body
 */
export function summarizeCronBody(body) {
  const out = {};
  if (!body || typeof body !== 'object' || Array.isArray(body)) return out;
  let n = 0;
  for (const [k, v] of Object.entries(body)) {
    if (n >= 20) break;
    if (typeof v === 'number' && Number.isFinite(v)) { out[k] = v; n++; }
    else if (typeof v === 'boolean') { out[k] = v; n++; }
    else if (Array.isArray(v)) { out[`${k}_count`] = v.length; n++; }
  }
  const f = body.fanout || body.summary;
  if (f && typeof f === 'object' && !Array.isArray(f)) {
    for (const key of ['total', 'ok']) if (typeof f[key] === 'number') out[`fanout_${key}`] = f[key];
    for (const key of ['failed', 'timedOut', 'notStarted']) if (Array.isArray(f[key])) out[`fanout_${key}`] = f[key].length;
  }
  return out;
}

/**
 * Was a run healthy? An error status, 207 (some businesses not finished), or { success: false } is not.
 * @param {number} status
 * @param {any} body
 */
export function cronRunOk(status, body) {
  if (!(status >= 200 && status < 300) || status === 207) return false;
  if (body && typeof body === 'object' && body.success === false) return false;
  return true;
}

/**
 * Stamps "this job finished now, and how". Never throws; a missing column (cron_runs_finish_2026-12-26.sql not run) is logged.
 * @param {string} job
 * @param {{ ok: boolean, status?: number, ms?: number, summary?: object, error?: string | null }} r
 */
export async function finishCronRun(job, r, db, now = new Date()) {
  if (!CRON_JOBS[job]) return { ok: false, reason: 'unknown-job' };
  try {
    db = db || db0();
    if (!db) return { ok: false, reason: 'no-db' };
    const { error } = await db.from('cron_runs').update({
      last_finished_at: now.toISOString(),
      last_ok: !!r.ok,
      last_status: Number.isFinite(r.status) ? r.status : null,
      last_ms: Number.isFinite(r.ms) ? Math.round(r.ms) : null,
      last_summary: r.summary || {},
      last_error: r.error ? String(r.error).slice(0, 300) : null,
    }).eq('job', job);
    if (error) {
      console.warn('[cron-heartbeat] finish', job, error.message);
      return { ok: false, reason: 'write-failed' };
    }
    return { ok: true };
  } catch (e) {
    console.warn('[cron-heartbeat] finish', job, e?.message || 'threw');
    return { ok: false, reason: 'threw' };
  }
}

// One record per request, even when GET hands the same request on to POST and both are wrapped.
const tracked = new WeakSet();

/**
 * Wraps a cron route handler so its outcome is written to cron_runs when it returns. The handler keeps its own auth check and
 * markCronRun; a refused call (401) records nothing. The response is passed back untouched (the body is read from a clone).
 * @template {(request: Request, ...rest: any[]) => Promise<Response>} F
 * @param {string} job a key of CRON_JOBS
 * @param {F} handler
 * @param {{ db?: any }} [opts]
 * @returns {F}
 */
export function withCronFinish(job, handler, opts = {}) {
  const wrapped = async (request, ...rest) => {
    if (request && typeof request === 'object') {
      if (tracked.has(request)) return handler(request, ...rest);
      tracked.add(request);
    }
    const t0 = Date.now();
    let res;
    try {
      res = await handler(request, ...rest);
    } catch (e) {
      await finishCronRun(job, { ok: false, status: 500, ms: Date.now() - t0, summary: {}, error: e?.message || String(e) }, opts.db);
      throw e;
    }
    const status = res && typeof res.status === 'number' ? res.status : 0;
    if (status === 401) return res;
    let body = null;
    try { body = await res.clone().json(); } catch { /* not JSON: the status alone decides */ }
    const error = body && typeof body === 'object' && typeof body.error === 'string' ? body.error : null;
    await finishCronRun(job, { ok: cronRunOk(status, body), status, ms: Date.now() - t0, summary: summarizeCronBody(body), error }, opts.db);
    return res;
  };
  return /** @type {F} */ (/** @type {unknown} */ (wrapped));
}
