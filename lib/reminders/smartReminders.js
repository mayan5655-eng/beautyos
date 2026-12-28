// lib/reminders/smartReminders.js
//
// The smart-reminder engine, extracted from app/api/send-smart-reminders so it
// can be driven with a synthetic dataset at target scale. The route is now a
// thin wrapper that supplies the real database and the real WhatsApp sender.
//
// ── Why this was extracted ─────────────────────────────────────────────────
// The bug this fixes only appears at scale, and the production data is far too
// small to show it: 9 clients, 5 with appointments, 0 lapsed. A before/after
// against real data measures 0 vs 0. The only honest proof is to run THIS code
// - not a copy of it - against 50 tenants' worth of synthetic clients with a
// fake db and a fake sender, which is what test-smart-reminders.js does.
//
// ── What was wrong ─────────────────────────────────────────────────────────
// handleReminder() ran `alreadySent()` - a database round trip - once per
// CANDIDATE, before it knew whether anything would be sent. The winback pass
// considers every client whose last visit was 90+ days ago, forever: a client
// who left two years ago was re-queried every single day. The candidate set
// only grows, and the auto_reminders_log table each query scanned grows too.
// Two multiplying curves, and the job spent nearly all its time asking "did I
// already send this?" about people it was not going to message.
//
// Measured round trip for that query: 281 ms from a laptop, ~10-30 ms from
// Vercel. At 4,000 lapsed clients that is 80 seconds of pure lookups on the
// optimistic figure - the function times out having sent nothing.
//
// ── What it does now ───────────────────────────────────────────────────────
//   1. ONE paged read of auto_reminders_log into a Set. No per-candidate query.
//   2. Each pass COLLECTS candidates; nothing sends inline.
//   3. Caps are applied to the collected list, so the run's cost is bounded by
//      construction rather than by hoping the candidate set stays small.
//   4. Sends run with bounded concurrency instead of serially.
//
// ── Why the caps matter beyond timeouts ────────────────────────────────────
// The first run after deploying at scale meets a backlog of thousands of
// never-sent winback candidates. Uncapped, a "fix" would blast all of them.
// That is worse than the timeout: it is a mass WhatsApp to real clients about
// visits from years ago. The cap makes that impossible even if the backlog
// marking is skipped.

import { explicitBirthdayOffer } from '../birthdayOffer.js';
import { automationsPaused } from '../automationPause.js';
import { greet, lines } from '../messages.js';
import { langOfSettings } from '../i18n/core.ts';
import { greetFor } from '../clientMessages.ts';
import { promo } from '../promoText.ts';
import { readAllRows } from '../pagedRead.js';
import { isMissingColumnError, missingColumnName } from '../pgError.ts';
import { REBOOK_TYPE, defaultRebookDays } from './rebook.js';
import { rebookDue, rebookOn, rebookText } from './rebookPlan.js';
import { businessFieldsOf } from '../businessFields.ts';
import { APP_URL } from '../appUrl.ts';
import { withSource } from '../bookingSource.ts';
import { fanOut } from '../cronFanout.js';
import { canMarket, MARKETING_FOOTER } from '../marketingConsent.js';
import { greetingsOwnBirthday } from '../greetings/greetings.js';
import { isDemoTenantId } from '../demoTenants.ts';
import { closedTenantIds } from '../tenantActive.ts';
import { reviewTimingOf, reviewDatesFor, reviewDue, askedTooRecently, optedOut, reviewTwoStepOn, reviewRequestLines } from '../reviewRequests.ts';

/**
 * Global and per-tenant send ceilings for one run.
 *
 * perRun is a FLOOR, not a fixed number (2026-12-26 scale audit): the run's real global cap is perTenant x the businesses that
 * have someone to message today, never below perRun and never above maxPerRun. A fixed 200 at ~100 businesses meant the
 * 11th business onwards could lose its birthdays and review requests, which match one exact date and are gone tomorrow.
 * maxPerRun keeps the run inside its send budget (200 s x 6 lanes at roughly 1.5 s a send); what still does not fit is
 * listed (stats.deferredByType) and the route raises it.
 */
export const DEFAULT_CAPS = { perRun: 200, perTenant: 20, maxPerRun: 800 };

/** The global cap for this run: scales with the businesses that have candidates, bounded by maxPerRun. */
export function runCapFor(caps, tenantsWithCandidates) {
  const floor = Number(caps.perRun) || 0;
  const scaled = Math.max(floor, (Number(caps.perTenant) || 0) * (Number(tenantsWithCandidates) || 0));
  return caps.maxPerRun ? Math.min(scaled, Math.max(floor, Number(caps.maxPerRun))) : scaled;
}

/** How many sends are in flight at once. */
export const DEFAULT_CONCURRENCY = 6;

/**
 * Priority when the cap bites. Time-sensitive types go first.
 *
 * birthday is FIRST and deliberately so: its reference_id is the year, so a
 * birthday deferred by the cap is a birthday MISSED - tomorrow it is no longer
 * her birthday. winback is last because it has waited 90 days already and can
 * wait one more.
 */
export const TYPE_PRIORITY = ['birthday', 'review', 'package_expiring', 'rebook', 'package_done', 'winback'];

const PAGE = 1000;

// A read this engine could not FINISH is not a smaller table, it is an unknown
// one, and every rule below that decides "she has not been here in 90 days" is
// only as true as the rows behind it. See lib/pagedRead.js.
function read(db, stats, table, opts, label = table) {
  stats.queries++;
  return readAllRows(db, table, opts).then((r) => {
    if (r.error) throw new Error(`${label} read failed: ${r.error.message}`);
    if (!r.complete) {
      stats.incomplete.push(label);
      console.error(`[smart-reminders] ${label} read INCOMPLETE (${r.fetched}/${r.total}) - everything that depends on it is skipped this run`);
    }
    return r.data;
  });
}

/**
 * read(), but a column in `optional` that the database does not have yet (a hand-run migration, e.g. appointments.kind) is
 * dropped and the read retried, instead of the whole run stopping. Only the column the error NAMES is dropped (lib/pgError.ts);
 * any other error throws exactly like read(). Rows then simply lack that field, which callers treat as unknown.
 */
async function readDroppingMissing(db, stats, table, opts, label, optional) {
  let columns = opts.columns.split(',').map((c) => c.trim()).filter(Boolean);
  for (let attempt = 0; attempt <= optional.length; attempt++) {
    stats.queries++;
    const r = await readAllRows(db, table, { ...opts, columns: columns.join(', ') });
    if (r.error) {
      const col = isMissingColumnError(r.error) ? missingColumnName(r.error) : null;
      if (col && optional.includes(col) && columns.includes(col)) {
        console.warn(`[smart-reminders] ${label}: column ${col} is missing (migration not run yet), reading without it`);
        columns = columns.filter((c) => c !== col);
        continue;
      }
      throw new Error(`${label} read failed: ${r.error.message}`);
    }
    if (!r.complete) {
      stats.incomplete.push(label);
      console.error(`[smart-reminders] ${label} read INCOMPLETE (${r.fetched}/${r.total}) - everything that depends on it is skipped this run`);
    }
    return r.data;
  }
  throw new Error(`${label} read failed: too many missing columns`);
}

/** "YYYY-MM-DD", `daysAgo` days before `now`, in Israel time. */
export function dateNDaysAgo(daysAgo, now = new Date()) {
  const d = new Date(new Date(now).toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' }));
  d.setDate(d.getDate() - daysAgo);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The auto_reminders_log row of one message. */
function smartLogRow(c) {
  return { tenant_id: c.tenantId, client_id: c.clientId, reminder_type: c.type, reference_id: c.referenceId || '' };
}

/**
 * Write this message's log row BEFORE sending, then check it is the earliest row for the key (tenant, client, type, reference).
 * 'claimed' (with the row id) = send; 'taken' = an earlier row exists (another run has it, or it already went), own row removed;
 * 'none' = the row could not be written, the caller logs after the send as before.
 */
async function claimSmartLog(db, c, stats) {
  try {
    stats.queries++;
    const { data, error } = await db.from('auto_reminders_log').insert(smartLogRow(c)).select('id').maybeSingle();
    if (error || !data?.id) return { state: 'none' };
    stats.queries++;
    const { data: first, error: readErr } = await db.from('auto_reminders_log').select('id')
      .eq('tenant_id', c.tenantId).eq('client_id', c.clientId).eq('reminder_type', c.type).eq('reference_id', c.referenceId || '')
      .order('created_at', { ascending: true }).order('id', { ascending: true }).limit(1);
    if (readErr || !Array.isArray(first) || !first.length) return { state: 'claimed', id: data.id };
    if (String(first[0].id) !== String(data.id)) {
      await releaseSmartLog(db, data.id, stats);
      return { state: 'taken' };
    }
    return { state: 'claimed', id: data.id };
  } catch {
    return { state: 'none' };
  }
}

async function releaseSmartLog(db, id, stats) {
  try {
    stats.queries++;
    const { error } = await db.from('auto_reminders_log').delete().eq('id', id);
    if (error) console.error(`[smart-reminders] could not give back claim ${id}: ${error.message} (no resend for it)`);
  } catch { /* the row stays: no resend, never a double */ }
}

function logKey(tenantId, clientId, type, referenceId) {
  return `${tenantId}|${clientId}|${type}|${referenceId || ''}`;
}

export const WINBACK_TYPE = 'winback';

/**
 * Last non-cancelled visit per client: { [clientId]: 'YYYY-MM-DD' }.
 *
 * Shared with the lapsed-clients view so "when did she last come in" has ONE
 * definition. If the view and the cron disagreed about that date they would
 * also disagree about the winback reference below, and a client she messaged
 * by hand would get the automated version too.
 */
export function computeLastVisits(appointments) {
  const last = {};
  (appointments || []).forEach((a) => {
    if (!a.client_id || !a.date) return;
    if (a.confirmation_status === 'cancelled') return; // not a real visit
    const prev = last[a.client_id];
    if (!prev || a.date > prev) last[a.client_id] = a.date;
  });
  return last;
}

/**
 * The auto_reminders_log row that suppresses the automated winback.
 *
 * reference_id is the LAST VISIT DATE, matching what the winback pass uses.
 * That gives exactly the behaviour we want: while the client stays away the
 * date is unchanged, so the automation stays quiet forever; if she comes back
 * and lapses again the date moves, the key changes, and she becomes eligible
 * again. Anything that messages a lapsed client by hand must write THIS row,
 * or the cron will message them a second time.
 */
export function winbackLogRow(tenantId, clientId, lastVisitDate) {
  return {
    tenant_id: tenantId,
    client_id: clientId,
    reminder_type: WINBACK_TYPE,
    reference_id: lastVisitDate || '',
  };
}

/**
 * Every already-sent reminder, as a Set of keys.
 *
 * PAGED on purpose. An unbounded select is at the mercy of whatever row cap the
 * API is configured with, and a silently truncated log here does not fail - it
 * re-sends reminders people already received. Paging means a cap can never
 * quietly turn this into a duplicate-message bug.
 *
 * Growth: the log gains at most caps.perRun rows a day (~73k/year at 200/day),
 * four small columns each. If it ever gets genuinely large, add a retention
 * policy - the winback/package keys stay stable, so old rows still matter and
 * must not simply be deleted by age without thought.
 */
export async function loadSentSet(db, stats, clientIds, onRow = null) {
  stats.queries++;
  // Only the log rows of today's candidates (2026-10-20 audit): the whole log passes the 50,000-row read ceiling within a
  // year, and from then on every run stopped. Read in chunks of client ids, each chunk paged; without ids, the whole log.
  const chunks = [];
  if (Array.isArray(clientIds)) {
    const ids = [...new Set(clientIds.map(String))];
    for (let i = 0; i < ids.length; i += SENT_CHUNK) chunks.push(ids.slice(i, i + SENT_CHUNK));
  } else chunks.push(null);
  const sent = new Set();
  await pooled(chunks, 4, async (ids) => {
    // Ordered by the whole natural key, so pages cannot overlap or skip.
    const r = await readAllRows(db, 'auto_reminders_log', {
      columns: 'tenant_id, client_id, reminder_type, reference_id',
      order: ['tenant_id', 'client_id', 'reminder_type', 'reference_id'],
      ...(ids ? { filter: (q) => q.in('client_id', ids) } : {}),
    });
    if (r.error) throw new Error(`auto_reminders_log read failed: ${r.error.message}`);
    // A partial log is the one read that must stop the run outright: everything
    // it is missing would be sent a second time.
    if (!r.complete) throw new Error(`auto_reminders_log could not be read completely (${r.fetched}/${r.total}) - refusing to send, a partial log re-sends reminders people already received`);
    for (const x of r.data) { sent.add(logKey(x.tenant_id, x.client_id, x.reminder_type, x.reference_id)); if (onRow) onRow(x); }
  });
  return sent;
}
const SENT_CHUNK = 150;

/**
 * The rebook rows of these clients (lib/reminders/rebookPlan.js reads their reference_id for "once per visit" and the cooldown).
 * Chunked and paged like loadSentSet, and for the same reason a partial read stops the run: a missing row is a repeated nudge.
 */
export async function loadRebookLog(db, stats, clientIds) {
  const ids = [...new Set((clientIds || []).map(String))];
  const chunks = [];
  for (let i = 0; i < ids.length; i += SENT_CHUNK) chunks.push(ids.slice(i, i + SENT_CHUNK));
  const rows = [];
  await pooled(chunks, 4, async (chunk) => {
    stats.queries++;
    const r = await readAllRows(db, 'auto_reminders_log', {
      columns: 'tenant_id, client_id, reminder_type, reference_id',
      order: ['tenant_id', 'client_id', 'reminder_type', 'reference_id'],
      filter: (q) => q.eq('reminder_type', REBOOK_TYPE).in('client_id', chunk),
    });
    if (r.error) throw new Error(`auto_reminders_log (rebook) read failed: ${r.error.message}`);
    if (!r.complete) throw new Error(`auto_reminders_log (rebook) could not be read completely (${r.fetched}/${r.total}) - refusing to send`);
    rows.push(...r.data);
  });
  return rows;
}

/** Run `worker` over `items`, at most `limit` in flight. Order-independent. */
export async function pooled(items, limit, worker) {
  const queue = [...items];
  const runners = Array.from({ length: Math.min(limit, queue.length) }, async () => {
    for (;;) {
      const item = queue.shift();
      if (item === undefined) return;
      await worker(item);
    }
  });
  await Promise.all(runners);
}

/**
 * Spread the global cap across tenants instead of letting the first few take
 * it all. Round-robin by tenant, priority-ordered within each tenant.
 *
 * Without this, 50 tenants sorted by id means tenants near the end of the
 * alphabet never get a reminder out on a busy day.
 */
export function selectWithCaps(candidates, caps, { offset = 0 } = {}) {
  const byTenant = new Map();
  for (const c of candidates) {
    if (!byTenant.has(c.tenantId)) byTenant.set(c.tenantId, []);
    byTenant.get(c.tenantId).push(c);
  }
  for (const list of byTenant.values()) {
    list.sort((a, b) => {
      const p = TYPE_PRIORITY.indexOf(a.type) - TYPE_PRIORITY.indexOf(b.type);
      if (p !== 0) return p;
      return String(a.clientId).localeCompare(String(b.clientId)); // deterministic
    });
  }

  // Rotated by `offset` (the run passes the day), so the lowest ids do not take the last round's extra slots every day.
  const sorted = [...byTenant.keys()].sort();
  const shift = sorted.length ? ((Math.trunc(Number(offset) || 0) % sorted.length) + sorted.length) % sorted.length : 0;
  const tenants = sorted.slice(shift).concat(sorted.slice(0, shift));
  const perRun = runCapFor(caps, tenants.length);
  const taken = [];
  const perTenantCount = new Map();
  let exhausted = false;
  while (!exhausted && taken.length < perRun) {
    exhausted = true;
    for (const t of tenants) {
      if (taken.length >= perRun) break;
      const list = byTenant.get(t);
      const used = perTenantCount.get(t) || 0;
      if (used >= caps.perTenant || list.length === 0) continue;
      taken.push(list.shift());
      perTenantCount.set(t, used + 1);
      exhausted = false;
    }
  }

  const deferred = [];
  for (const list of byTenant.values()) deferred.push(...list);
  return { selected: taken, deferred };
}

/**
 * @param {object} o
 * @param {object} o.db      supabase-shaped client
 * @param {Function} o.send  (phone, message, opts) => {ok:boolean}
 * @param {boolean} o.dryRun no sends, no log writes
 */
export async function runSmartReminders({
  db,
  send,
  dryRun = false,
  now = new Date(),
  caps = DEFAULT_CAPS,
  concurrency = DEFAULT_CONCURRENCY,
  collectOnly = false,
  // The all-tenant reads (clients, appointments, packages) are far past 50,000 rows at scale; past the ceiling win-back and
  // rebook silently stop. 400,000 keeps them working for years; a test passes a small one.
  readCeiling = 400_000,
  // Appointments are read from this many days back (plus every future one), not the whole history (2026-12-26 scale audit).
  // 400 covers every rule's longest look: win-back at most 365 days of silence, rebook at most 365 + 14, the review "once
  // every N months" at most 12 months. A client whose last visit is older than this has been past every threshold for
  // weeks of daily runs already (sent then, or blocked by consent / a switch she set), so no new message is lost.
  appointmentsLookbackDays = 400,
  // The route is allowed 300 s: stop starting sends at 200 s, none may run past 60 s.
  sendBudgetMs = 200_000,
  sendItemTimeoutMs = 60_000,
  nowMs = () => Date.now(),
  // (appointmentId) => url, supplied by the route. Defaults to no link, so a
  // caller that does not pass it still sends a working message.
  reviewLinkFor = () => '',
} = {}) {
  const startedAt = Date.now();
  const stats = {
    queries: 0,
    incomplete: [],
    unsent: [],
    errored: [],
    logFailed: 0,
    candidates: { winback: 0, package_done: 0, review: 0, birthday: 0, rebook: 0, package_expiring: 0 },
    considered: 0,
    skipped: { alreadySent: 0, noPhone: 0, paused: 0, toggledOff: 0 },
    selected: 0,
    deferredByCap: 0,
    deferredByType: {},
    sent: 0,
    failed: 0,
    ms: 0,
  };

  // ── reference data ──────────────────────────────────────────────────────
  const settingsRows = await read(db, stats, 'settings', { order: 'tenant_id', ceiling: readCeiling });
  const settingsByTenant = {};
  const businessNameByTenant = {};
  (settingsRows || []).forEach((row) => {
    settingsByTenant[row.tenant_id] = row;
    businessNameByTenant[row.tenant_id] = row.business_name || 'העסק';
  });
  // The business's language (settings.branding.language): 'he' keeps every message below exactly as it was; 'ar' / 'en' build the
  // same message from lib/promoText.ts. The name of the business falls back to the word in that language.
  const langOf = (t) => langOfSettings(settingsByTenant[t]);
  const bizOf = (t) => settingsByTenant[t]?.business_name || (langOf(t) === 'ar' ? 'المصلحة' : langOf(t) === 'en' ? 'the business' : 'העסק');

  // Master switch. Fails OPEN: only a literal true pauses, so a missing column
  // or malformed JSONB can never silently stop a paying tenant's messages.
  // A business whose plan closed sends nothing on its own (2026-12-26 audit), the same as automations paused.
  const closedSet = await closedTenantIds(db, Object.keys(settingsByTenant));
  const tenantPaused = (tenantId) => automationsPaused(settingsByTenant[tenantId]) || closedSet.has(String(tenantId));
  // Each type is ON by default; only an explicit false disables it.
  const flagEnabled = (tenantId, flag) => settingsByTenant[tenantId]?.[flag] !== false;
  // Her own timing (Settings > messages): days of silence before a win-back (default 90), days after a visit
  // before a review request (default 2). A missing or out-of-range value is the default.
  const timingOf = (tenantId) => {
    const a = settingsByTenant[tenantId]?.automations;
    const t = a && typeof a === 'object' && a.timing && typeof a.timing === 'object' ? a.timing : {};
    const wb = Number(t.winback_days);
    // Review timing (lib/reviewRequests.ts): 0 = the same day, 1..14 days after; and at most once per client every N months.
    const rt = reviewTimingOf(a);
    return {
      winbackDays: Number.isFinite(wb) && wb >= 30 && wb <= 365 ? Math.round(wb) : 90,
      reviewDelayDays: rt.delayDays,
      reviewEveryMonths: rt.everyMonths,
    };
  };

  // Only the columns the rules use (was '*'). The ones that arrived by hand-run migrations are dropped if absent: a missing
  // consent column reads as no consent (canMarket), exactly as '*' without it did.
  const clients = await readDroppingMissing(
    db, stats, 'clients',
    { columns: 'id, tenant_id, name, phone, status, birthday, marketing_consent, marketing_opted_out_at', ceiling: readCeiling },
    'clients', ['status', 'birthday', 'marketing_consent', 'marketing_opted_out_at']
  );
  const clientById = {};
  (clients || []).forEach((c) => { clientById[c.id] = c; });


  const candidates = [];
  const add = (client, type, referenceId, message, extra = null) => {
    // An archived card is a client she put away: none of these messages go to her (only rebook checked this before). A demo
    // business never sends, so its candidates are dropped here instead of taking the run's cap every day (2026-10-20 audit).
    if (client.status === 'archived') { stats.skipped.archived = (stats.skipped.archived || 0) + 1; return; }
    if (isDemoTenantId(client.tenant_id)) { stats.skipped.demo = (stats.skipped.demo || 0) + 1; return; }
    stats.candidates[type]++;
    candidates.push({
      tenantId: client.tenant_id, clientId: client.id, client, type, referenceId, message, ...(extra || {}),
    });
  };

  // ── 1. WINBACK ──────────────────────────────────────────────────────────
  const cutoff90 = dateNDaysAgo(90, now);
  const cutoff30 = dateNDaysAgo(30, now);
  const apptSince = dateNDaysAgo(appointmentsLookbackDays, now);
  const allAppts = await read(db, stats, 'appointments', { columns: 'id, client_id, date, tenant_id, confirmation_status, service', filter: (q) => q.gte('date', apptSince), ceiling: readCeiling });
  const lastVisitByClient = computeLastVisits(allAppts);
  // "Last visit" is the newest date in the data. From a partial read it is just
  // the newest date we happened to see, so no winback is built from one.
  const winbackSafe = !stats.incomplete.includes('appointments') && !stats.incomplete.includes('clients');

  for (const [clientId, lastDate] of winbackSafe ? Object.entries(lastVisitByClient) : []) {
    if (lastDate >= cutoff30) continue; // cheap pre-filter: nobody can qualify inside 30 days
    const client = clientById[clientId];
    if (!client) continue;
    if (lastDate >= dateNDaysAgo(timingOf(client.tenant_id).winbackDays, now)) continue;
    if (!flagEnabled(client.tenant_id, 'winback_enabled')) { stats.skipped.toggledOff++; continue; }
    // Win-back is promotional: only clients who said yes, and not since asked to stop (lib/marketingConsent.js).
    if (!canMarket(client)) { stats.skipped.noMarketingConsent = (stats.skipped.noMarketingConsent || 0) + 1; continue; }
    const businessName = businessNameByTenant[client.tenant_id] || 'העסק';
    const wl = langOf(client.tenant_id);
    add(client, 'winback', lastDate, wl !== 'he' ? lines(greetFor(client.name, wl), ...promo.winback(wl, bizOf(client.tenant_id)), '', MARKETING_FOOTER) :
      lines(
        greet(client.name),
        `מזמן לא התראינו ב${businessName}.`,
        "",
        "נשמח לראותך שוב — כתבי לנו ונמצא מועד שמתאים לך.",
        "",
        MARKETING_FOOTER
      ));
  }

  // ── 2. PACKAGE DONE ─────────────────────────────────────────────────────
  const pkgs = await read(db, stats, 'packages', { columns: '*', ceiling: readCeiling });
  const packagesSafe = !stats.incomplete.includes('packages') && !stats.incomplete.includes('clients');
  for (const pkg of packagesSafe ? pkgs : []) {
    const finished =
      pkg.active === false ||
      (pkg.total_sessions != null && pkg.used_sessions != null &&
       Number(pkg.used_sessions) >= Number(pkg.total_sessions));
    if (!finished) continue;
    const client = clientById[pkg.client_id];
    if (!client) continue;
    if (!flagEnabled(client.tenant_id, 'package_reminders_enabled')) { stats.skipped.toggledOff++; continue; }
    // "Want a new package?" is an offer, not a service message: the same consent rule and footer as win-back (2026-10-20 audit).
    if (!canMarket(client)) { stats.skipped.noMarketingConsent = (stats.skipped.noMarketingConsent || 0) + 1; continue; }
    const businessName = businessNameByTenant[client.tenant_id] || 'העסק';
    const pl = langOf(client.tenant_id);
    add(client, 'package_done', pkg.id, pl !== 'he' ? lines(greetFor(client.name, pl), ...promo.packageDone(pl, pkg.service, bizOf(client.tenant_id)), '', MARKETING_FOOTER) :
      lines(
        greet(client.name),
        `סיימת את חבילת ${pkg.service} ב${businessName}.`,
        "",
        "רוצה להמשיך? נשמח להכין לך חבילה חדשה.",
        "",
        MARKETING_FOOTER
      ));
  }

  // ── 2b. PACKAGE EXPIRING ────────────────────────────────────────────────
  // Two weeks before a package with sessions left runs out (packages.expires_at, set when she sells one with a
  // validity). Not marketing: she paid for these sessions. One message per package (reference = package id).
  for (const pkg of packagesSafe ? pkgs : []) {
    if (pkg.active === false || !pkg.expires_at) continue;
    const left = Number(pkg.total_sessions) - Number(pkg.used_sessions || 0);
    if (!(left > 0)) continue;
    const daysLeft = Math.ceil((new Date(pkg.expires_at).getTime() - new Date(now).getTime()) / 86_400_000);
    if (!(daysLeft >= 1 && daysLeft <= 14)) continue;
    const client = clientById[pkg.client_id];
    if (!client) continue;
    if (!flagEnabled(client.tenant_id, 'package_reminders_enabled')) { stats.skipped.toggledOff++; continue; }
    const businessName = businessNameByTenant[client.tenant_id] || 'העסק';
    const until = new Intl.DateTimeFormat('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric' }).format(new Date(pkg.expires_at));
    const xl = langOf(client.tenant_id);
    add(client, 'package_expiring', pkg.id, xl !== 'he' ? lines(greetFor(client.name, xl), ...promo.packageExpiring(xl, left, pkg.service, bizOf(client.tenant_id), until, withSource(`${APP_URL}/book?t=${client.tenant_id}`, 'whatsapp'))) :
      lines(
        greet(client.name),
        `נשארו לך ${left === 1 ? 'טיפול אחד' : `${left} טיפולים`} בחבילת ${pkg.service} ב${businessName}, והחבילה בתוקף עד ${until}.`,
        "",
        "כדאי לקבוע עכשיו כדי לא לפספס. אפשר לבחור זמן כאן:",
        withSource(`${APP_URL}/book?t=${client.tenant_id}`, 'whatsapp')
      ));
  }

  // ── 3. REVIEW REQUEST ───────────────────────────────────────────────────
  // Each tenant's own delay (default 2 days; 0 = the same day, lib/reviewRequests.ts). The usual case is one distinct date.
  const reviewDates = [...new Set(Object.keys(settingsByTenant).flatMap((t) => reviewDatesFor(timingOf(t).reviewDelayDays, now)))];
  if (!reviewDates.length) reviewDates.push(dateNDaysAgo(2, now));
  // kind (personal blocks) and the visit's time arrive with hand-run migrations: a database without them still sends review
  // requests (kind unknown = a visit; no readable time = asked the next day), never stops the whole run.
  const reviewAppts = await readDroppingMissing(
    db, stats, 'appointments',
    { columns: 'id, client_id, service, date, tenant_id, confirmation_status, kind, start_minute, hour, duration', filter: (q) => (reviewDates.length === 1 ? q.eq('date', reviewDates[0]) : q.in('date', reviewDates)), ceiling: readCeiling },
    'appointments(review day)', ['kind', 'start_minute', 'hour', 'duration']
  );
  const reviewSafe = !stats.incomplete.includes('appointments(review day)') && !stats.incomplete.includes('clients');
  // One request per client per run: the newest visit wins when she came twice in the window.
  const reviewByClient = new Map();
  for (const appt of reviewSafe ? reviewAppts : []) {
    const client = clientById[appt.client_id];
    if (!client) continue;
    // A visit that took place (not cancelled, not a no show, not a personal block), at her own delay.
    if (!reviewDue(appt, timingOf(client.tenant_id).reviewDelayDays, now)) continue;
    if (!flagEnabled(client.tenant_id, 'review_requests_enabled')) { stats.skipped.toggledOff++; continue; }
    // Never to a client who asked to stop getting messages, even though a review request is not an offer.
    if (optedOut(client)) { stats.skipped.optedOut = (stats.skipped.optedOut || 0) + 1; continue; }
    const prev = reviewByClient.get(client.id);
    if (!prev || String(appt.date) > String(prev.appt.date)) reviewByClient.set(client.id, { appt, client });
  }
  for (const { appt, client } of reviewByClient.values()) {
    const businessName = businessNameByTenant[client.tenant_id] || 'העסק';
    // OUR page, not her Google listing. With the two-step page on (lib/reviewRequests.ts) it asks "how was it?" with two
    // answers: a happy client is offered her Google link first, an unhappy one a private note to her, and the Google link is
    // still offered after the note (never review gating, which Google prohibits). With it off: the stars form, as before.
    //
    // The link is signed per appointment (lib/reviewToken), so it cannot be guessed by walking ids, and the unique index on
    // reviews.appointment_id makes it safe to tap twice or to resend. If the signing secret is somehow unavailable, reviewLink
    // throws, so it is built defensively and the message goes out without a link rather than the whole batch failing.
    let ourReviewLink = '';
    try { ourReviewLink = reviewLinkFor(appt.id) || ''; } catch { /* no link is better than no message */ }
    const twoStep = reviewTwoStepOn(settingsByTenant[client.tenant_id]);
    const rl = langOf(client.tenant_id);
    add(client, 'review', appt.id, rl !== 'he' ? lines(greetFor(client.name, rl), ...promo.review(rl, bizOf(client.tenant_id), ourReviewLink, twoStep)) :
      lines(
        greet(client.name),
        ...reviewRequestLines({ businessName, link: ourReviewLink, twoStep })
      ), { visitDate: String(appt.date).slice(0, 10) });
  }

  // ── 4. BIRTHDAY ─────────────────────────────────────────────────────────
  const todayIsrael = new Date(new Date(now).toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' }));
  const todayMonth = todayIsrael.getMonth() + 1;
  const todayDay = todayIsrael.getDate();
  const todayYear = String(todayIsrael.getFullYear());
  for (const client of clients || []) {
    if (!client.birthday) continue;
    let bMonth, bDay;
    const m = String(client.birthday).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) { bMonth = Number(m[2]); bDay = Number(m[3]); }
    else {
      const d = new Date(client.birthday);
      if (isNaN(d.getTime())) continue;
      bMonth = d.getMonth() + 1; bDay = d.getDate();
    }
    // Born on Feb 29: in a year without one, her birthday message goes out on Feb 28.
    const leap = new Date(Date.UTC(todayIsrael.getFullYear(), 1, 29)).getUTCMonth() === 1;
    if (bMonth === 2 && bDay === 29 && !leap) bDay = 28;
    if (bMonth !== todayMonth || bDay !== todayDay) continue;
    // She switched on the personal birthday greeting (lib/greetings): that one, with her words and her gift, replaces this automatic one.
    if (greetingsOwnBirthday(settingsByTenant[client.tenant_id]?.automations)) { stats.skipped.greetingsOwnBirthday = (stats.skipped.greetingsOwnBirthday || 0) + 1; continue; }
    // The birthday message invites her to book a treatment, so it is promotional: consent required.
    if (!canMarket(client)) { stats.skipped.noMarketingConsent = (stats.skipped.noMarketingConsent || 0) + 1; continue; }
    const businessName = businessNameByTenant[client.tenant_id] || 'העסק';
    const bl = langOf(client.tenant_id);
    add(client, 'birthday', todayYear, bl !== 'he' ? lines(greetFor(client.name, bl), ...promo.birthdayAuto(bl, bizOf(client.tenant_id), explicitBirthdayOffer(settingsByTenant[client.tenant_id]?.automations)), '', MARKETING_FOOTER) :
      lines(
        greet(client.name),
        `יום הולדת שמח מ${businessName} 🎂`,
        "",
        "שיהיה לך יום מתוק. נשמח לפנק אותך בטיפול לרגל היום.",
        // Her own birthday gift, only if she typed one (lib/birthdayOffer.js).
        explicitBirthdayOffer(settingsByTenant[client.tenant_id]?.automations) ? `מתנה ממני: ${explicitBirthdayOffer(settingsByTenant[client.tenant_id]?.automations)}` : null,
        "",
        MARKETING_FOOTER
      ));
  }

  // ── 5. REBOOK ───────────────────────────────────────────────────────────
  // "Time for the next one?" per treatment (lib/reminders/rebookPlan.js): her number of days for that service when she set
  // one, else the client's own rhythm for it, else a suggestion by its name, else the business default. OFF unless she turned
  // it on (automations.rebook_enabled === true), and never while the platform flag (feature_flags.rebook_nudges) is false.
  // Same complete-read rule as win-back: a partial appointments read could hide a future booking, and a booked client must
  // never be asked to book.
  const rebookTenantOn = (tenantId) => rebookOn(settingsByTenant[tenantId]);
  if (winbackSafe && Object.keys(settingsByTenant).some(rebookTenantOn)) {
    const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    const rebookAppts = (allAppts || []).filter((a) => rebookTenantOn(a.tenant_id));
    // Her per-service days. select('*') so the read works before and after add_service_rebook_days_2026-11-09.sql. FAILS CLOSED
    // (Vercel review, PR #39): a menu read that errored or did not finish cannot prove which treatments she set to 0 ("never"),
    // so no rebook nudge goes out this run rather than one she said not to send. Logged and listed in stats.incomplete.
    const servicesByTenant = {};
    let servicesOk = false;
    {
      stats.queries++;
      const r = await readAllRows(db, 'service_prices', { columns: '*', ceiling: readCeiling });
      if (r.error || !r.complete) {
        stats.incomplete.push('service_prices');
        console.error(`[smart-reminders] service_prices read ${r.error ? `failed: ${r.error.message}` : 'INCOMPLETE'} - no rebook nudges this run`);
      } else {
        servicesOk = true;
        for (const row of r.data || []) (servicesByTenant[row.tenant_id] = servicesByTenant[row.tenant_id] || []).push(row);
      }
    }
    if (servicesOk) {
    const plan = {
      appointments: rebookAppts,
      today: todayStr,
      servicesFor: (t) => servicesByTenant[t] || [],
      defaultDaysFor: (t) => defaultRebookDays(businessFieldsOf(settingsByTenant[t])),
    };
    // Twice, on purpose: first without the log, to learn who could be due at all (the log rows only ever REMOVE someone),
    // then with the rebook rows of exactly those clients (once per visit, and the cooldown). The log read stays as small
    // as today's candidates instead of every lapsed client.
    const maybe = rebookDue(plan).map((r) => r.clientId);
    const due = maybe.length ? rebookDue({ ...plan, logRows: await loadRebookLog(db, stats, maybe) }) : [];
    for (const r of due) {
      const client = clientById[r.clientId];
      if (!client || client.status === 'archived' || client.tenant_id !== r.tenantId) continue;
      if (!canMarket(client)) { stats.skipped.noMarketingConsent = (stats.skipped.noMarketingConsent || 0) + 1; continue; }
      add(client, REBOOK_TYPE, r.referenceId,
        rebookText({ name: client.name, businessName: langOf(client.tenant_id) === 'he' ? (businessNameByTenant[client.tenant_id] || 'העסק') : bizOf(client.tenant_id), service: r.service, daysSince: r.daysSince, url: withSource(`${APP_URL}/book?t=${client.tenant_id}`, 'whatsapp'), lang: langOf(client.tenant_id) }));
    }
    }
  }

  // ── filter, then cap ────────────────────────────────────────────────────
  // ONE read (chunked by client), instead of one per candidate, and only for the clients who are candidates today.
  // The review log rows ride along (reference = the visit's appointment id), for "at most once every N months".
  const reviewAskedIds = new Map();
  const sent = await loadSentSet(db, stats, candidates.map((c) => c.clientId), (x) => {
    if (x.reminder_type !== 'review') return;
    const k = `${x.tenant_id}|${x.client_id}`;
    if (!reviewAskedIds.has(k)) reviewAskedIds.set(k, []);
    reviewAskedIds.get(k).push(String(x.reference_id || ''));
  });
  // Visit date of each appointment, from the full read. A partial read cannot say when she was last asked: a client with
  // any earlier request is then left for tomorrow rather than risk asking her twice in a season.
  const apptDateById = new Map();
  for (const a of allAppts || []) if (a && a.id != null) apptDateById.set(String(a.id), String(a.date || '').slice(0, 10));
  const lastAskedVisit = (c) => {
    const ids = reviewAskedIds.get(`${c.tenantId}|${c.clientId}`) || [];
    let last = null;
    for (const id of ids) {
      if (id === String(c.referenceId)) continue;
      const d = apptDateById.get(id);
      if (d && (!last || d > last)) last = d;
    }
    return { last, unknown: ids.some((id) => id !== String(c.referenceId)) && !winbackSafe };
  };
  const results = { winback: [], package_done: [], review: [], birthday: [], rebook: [], package_expiring: [] };
  const pausedLogged = new Set();
  const eligible = [];

  for (const c of candidates) {
    stats.considered++;
    if (tenantPaused(c.tenantId)) {
      if (!pausedLogged.has(c.tenantId)) {
        console.log(`[send-smart-reminders] skipped: automations paused for tenant ${c.tenantId}`);
        pausedLogged.add(c.tenantId);
      }
      stats.skipped.paused++;
      results[c.type].push({ name: c.client.name || '?', status: 'מושהה (השהיית אוטומציות)' });
      continue;
    }
    if (!c.client.phone) {
      stats.skipped.noPhone++;
      results[c.type].push({ name: c.client.name || '?', status: 'אין טלפון' });
      continue;
    }
    // In-memory now. This used to be a database round trip, per candidate.
    if (sent.has(logKey(c.tenantId, c.clientId, c.type, c.referenceId))) {
      stats.skipped.alreadySent++;
      continue;
    }
    if (c.type === 'review') {
      const asked = lastAskedVisit(c);
      if (asked.unknown || askedTooRecently(asked.last, c.visitDate || '', timingOf(c.tenantId).reviewEveryMonths)) {
        stats.skipped.reviewAskedRecently = (stats.skipped.reviewAskedRecently || 0) + 1;
        continue;
      }
    }
    eligible.push(c);
  }

  // Used by scripts/mark-reminder-backlog.mjs, which needs the FULL eligible
  // list rather than one capped run's worth. Going through this function rather
  // than reimplementing the rules is the point: the backlog script marks
  // exactly what the cron would otherwise have sent, and cannot drift from it.
  if (collectOnly) {
    stats.ms = Date.now() - startedAt;
    return { results, stats, eligible };
  }

  // The round-robin start moves one business a day (Israel day number), deterministic for a given `now`.
  const dayNumber = Math.floor(Date.parse(`${dateNDaysAgo(0, now)}T00:00:00Z`) / 86_400_000);
  const { selected, deferred } = selectWithCaps(eligible, caps, { offset: dayNumber });
  stats.selected = selected.length;
  stats.deferredByCap = deferred.length;
  for (const c of deferred) stats.deferredByType[c.type] = (stats.deferredByType[c.type] || 0) + 1;
  for (const c of deferred) {
    results[c.type].push({ name: c.client.name, status: 'נדחה למחר (מכסה יומית)' });
  }

  if (dryRun) {
    for (const c of selected) {
      results[c.type].push({ name: c.client.name, status: 'תצוגה מקדימה (לא נשלח)' });
    }
    stats.ms = Date.now() - startedAt;
    return { results, stats };
  }

  // ── send ────────────────────────────────────────────�
  // Each candidate is its own job (lib/cronFanout.js): one that throws or hangs
  // is recorded and the rest still go out - this used to be a pool whose first
  // throw rejected the whole run part-way through the list. No send is STARTED
  // after the budget; whatever was not reached is listed in stats.unsent so a
  // short run says who it left, instead of those people silently not hearing
  // from her.
  const keyOf = (c) => `${c.tenantId}|${c.clientId}|${c.type}`;
  const { summary } = await fanOut(selected, async (c) => {
    // Claimed BEFORE the send (audit 2026-12-15, bugs-booking #6): the log row is written first, and of two overlapping runs (a
    // duplicate cron delivery, a manual GET during the scheduled run) only the one whose row is the earliest for this key sends.
    // Like the daily reminders' reminder_claims, without a table of its own (auto_reminders_log has no unique key).
    const claim = await claimSmartLog(db, c, stats);
    if (claim.state === 'taken') {
      stats.skipped.alreadySent++;
      results[c.type].push({ name: c.client.name, status: 'כבר נשלח' });
      return;
    }
    const res = await send(c.client.phone, c.message, {
      name: c.client.name, type: `auto_${c.type}`, tenantId: c.tenantId,
    });
    // "Queued" is a result, not a failure: the message is waiting in her manual queue with its wa.me link. It used to
    // be counted as failed and left UNLOGGED, so tomorrow's run built the same message for the same client again
    // (win-back and package-done have no date in their key) and her queue refilled with duplicates every day.
    const handled = !!(res && (res.ok || res.queued));
    if (handled) {
      if (claim.state !== 'claimed') {
        // The claim could not be written: the old order, log after the send.
        stats.queries++;
        const { error: logErr } = await db.from('auto_reminders_log').insert(smartLogRow(c));
        // Sent but not recorded: tomorrow's run will send it again. Cannot be
        // undone here, so it is counted and shouted, not swallowed.
        if (logErr) { stats.logFailed++; console.error(`[smart-reminders] SENT but NOT LOGGED (will repeat tomorrow): ${keyOf(c)} - ${logErr.message}`); }
      }
      if (res.ok) stats.sent++; else stats.queued = (stats.queued || 0) + 1;
    } else {
      // Nothing went out: the claim is given back, so tomorrow's run can try again (as before, when nothing was logged).
      if (claim.state === 'claimed') await releaseSmartLog(db, claim.id, stats);
      stats.failed++;
    }
    results[c.type].push({ name: c.client.name, status: res && res.ok ? 'נשלח' : res && res.queued ? 'ממתינה לשליחה ידנית' : 'נכשל' });
  }, { keyOf, concurrency, budgetMs: sendBudgetMs, itemTimeoutMs: sendItemTimeoutMs, now: nowMs });
  stats.unsent = summary.notStarted;
  stats.errored = [...summary.failed, ...summary.timedOut];
  stats.failed += summary.failed.length + summary.timedOut.length;

  stats.ms = Date.now() - startedAt;
  return { results, stats };
}

/** For tests: the claim-before-send on its own. */
export { claimSmartLog as _claimSmartLog };
