// lib/watchdog.js
//
// The hourly "is anything broken right now" check (app/api/watchdog). The owner should hear about a broken system before a client
// does. The nightly invariants check (lib/invariants.js) looks at data drift once a day; this looks at the machinery every hour:
//
//   1. crons:      every scheduled job started within its window (cron_runs.last_run_at, lib/cronHeartbeat.js), its last run
//                  finished well (last_ok), and none started and never finished (killed mid-run);
//   2. reminders:  every appointment for TODAY that was booked before yesterday and should have had a day-before reminder has a
//                  trace of being handled (a reminder row in whatsapp_messages, or the automatic WhatsApp run's claim marked sent;
//                  a bare claim is not enough, 2026-12-27). Reminders for today still waiting in a queue are reported too. Anything skipped on purpose (her own event, reminders off, automations paused, plan
//                  closed, no phone, demo) is not counted. What is left was silently missed;
//   3. booking:    the public booking page renders (GET /demo-cosmetics answers 200 with the demo business's name in it);
//   4. whatsapp:   the central WhatsApp session is logged in, and failed sends are not piling up (last 3 hours).
//
// ONE alert per new problem. Each problem has a key; an alert goes out only when a key appears that was not already alerted in the
// last DEDUPE_HOURS (read back from ops_events, source 'watchdog'), so a cron that stays broken is one message, not 24.
//
// Reads only, except the one ops_events row raiseOpsAlert writes. Never sends anything to a client: the alert goes only to the
// operator (lib/opsAlert.js: admin panel, WhatsApp to NEXT_PUBLIC_SUPPORT_WHATSAPP, push to her own devices). The alert text carries
// counts and short business ids only, never a client's name or phone.
//
// Dependencies that are TypeScript or Next-only are injected (`deps`) so the plain-node test can drive all of it.

import { CRON_JOBS, CRON_JOB_HE, staleCronJobs } from './cronHeartbeat.js';
import { readAllRows } from './pagedRead.js';
import { automationsPaused, remindersEnabled } from './automationPause.js';
import { israelDayKey } from './shabbat.js';

export const SOURCE = 'watchdog';
export const DEDUPE_HOURS = 12;
/** A run that started this long ago and never finished was killed (every cron's maxDuration is 300 s at most). */
export const STUCK_MS = 15 * 60 * 1000;
export const WA_FAIL_WINDOW_MS = 3 * 60 * 60 * 1000;
export const WA_FAIL_MIN = 5;
export const BOOKING_SLUG = 'demo-cosmetics';

const HOUR = 60 * 60 * 1000;
const short = (id) => String(id || '').slice(0, 8);
const when = (iso) => (iso ? String(iso).slice(0, 16).replace('T', ' ') : '');
const isMissing = (e) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || e.code === '42703' || /does not exist|schema cache/i.test(String(e.message || '')));

/**
 * @typedef {{ key: string, text: string }} Problem
 */

/**
 * Cron problems from the cron_runs rows. The watchdog's own row is skipped (it is running now). A job that never stamped counts only
 * once the table has had that job's whole window (a new job is not news before its first run is due).
 * @param {Array<{ job: string, last_run_at: string | null, last_finished_at?: string | null, last_ok?: boolean | null, last_status?: number | null, last_error?: string | null }>} rows
 * @param {Date} now
 * @returns {Problem[]}
 */
export function cronProblems(rows, now = new Date()) {
  const out = [];
  const list = rows || [];
  const firstStamp = Math.min(...list.map((r) => Date.parse(r.last_run_at)).filter(Number.isFinite));
  for (const s of staleCronJobs(list, now)) {
    if (s.job === 'watchdog') continue;
    if (!s.lastRunAt && !(Number.isFinite(firstStamp) && now.getTime() - firstStamp > (CRON_JOBS[s.job]?.maxGapMs || 0))) continue;
    out.push({ key: `stale:${s.job}`, text: `${CRON_JOB_HE[s.job] || s.job} לא רצה בזמן${s.lastRunAt ? ` (לאחרונה ${when(s.lastRunAt)} UTC)` : ' (אף פעם)'}` });
  }
  for (const r of list) {
    if (!CRON_JOBS[r.job] || r.job === 'watchdog') continue;
    const started = Date.parse(r.last_run_at);
    const finished = Date.parse(r.last_finished_at || '');
    // Only once finishes are recorded for this job: before that, "no finish" says nothing.
    if (Number.isFinite(finished) && Number.isFinite(started) && started > finished + 60_000 && now.getTime() - started > STUCK_MS) {
      out.push({ key: `stuck:${r.job}`, text: `${CRON_JOB_HE[r.job] || r.job} התחילה ב-${when(r.last_run_at)} UTC ולא סיימה (נעצרה באמצע)` });
      continue;
    }
    if (r.last_ok === false && Number.isFinite(finished) && finished >= started - 60_000) {
      const why = r.last_error ? `: ${String(r.last_error).slice(0, 120)}` : r.last_status ? ` (קוד ${r.last_status})` : '';
      out.push({ key: `failed:${r.job}`, text: `${CRON_JOB_HE[r.job] || r.job} - ההרצה האחרונה לא הצליחה${why}` });
    }
  }
  return out;
}

/** Was the day `dayKey` ('YYYY-MM-DD', Israel) a rest day (Shabbat or yom tov)? */
export function isRestDay(dayKey, isYomTov = () => false) {
  const [y, m, d] = String(dayKey).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 6 || !!isYomTov(dayKey);
}

/** Midnight at the start of an Israel calendar day, as a Date. Israel is UTC+2 or +3; +3 gives the EARLIER moment, so fewer
 *  bookings count as "should have been reminded": a missed alert is possible at the edge, a false one is not. */
export function israelDayStart(dayKey) {
  const [y, m, d] = String(dayKey).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) - 3 * HOUR);
}

/** The calendar day before 'YYYY-MM-DD'. */
export function dayBefore(dayKey) {
  const [y, m, d] = String(dayKey).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/**
 * Today's appointments that should have had a day-before reminder and show no trace of one.
 * @param {object} o
 * @param {any[]} o.appts today's appointments (not cancelled)
 * @param {Record<string, any>} o.settingsByTenant
 * @param {Set<string>} o.closed tenants whose plan is closed
 * @param {Set<string>} o.handled appointment ids with a claim / reminder / automatic-run claim
 * @param {string} o.today 'YYYY-MM-DD'
 * @param {{ isPersonal: Function, isDemoTenantId: Function }} o.deps
 * @returns {{ missed: any[], eligible: number }}
 */
export function unhandledReminders({ appts, settingsByTenant, closed, handled, today, deps }) {
  // Booked before yesterday began: every day-before run of yesterday (the earliest at 12:00 Israel, with a 3-hour fresh-booking
  // window) had it in front of it. Anything booked later may legitimately have had its confirmation instead.
  const cutoff = israelDayStart(dayBefore(today)).getTime();
  const missed = [];
  let eligible = 0;
  const eligibleIds = [];
  for (const a of appts || []) {
    if (!a || a.date !== today || a.confirmation_status === 'cancelled') continue;
    if (deps.isDemoTenantId(a.tenant_id) || deps.isPersonal(a)) continue;
    const created = Date.parse(a.created_at);
    if (!Number.isFinite(created) || created >= cutoff) continue;
    const s = settingsByTenant[a.tenant_id];
    if (automationsPaused(s) || !remindersEnabled(s) || closed.has(String(a.tenant_id))) continue;
    if (!String(a.client_phone || '').trim() && !a.client_id) continue;
    eligible++;
    eligibleIds.push(String(a.id));
    if (!handled.has(String(a.id))) missed.push(a);
  }
  return { missed, eligible, eligibleIds };
}

/**
 * Today's reminders still waiting in a manual queue (2026-12-27 audit MD-07). A reminder that fell back from an automatic send
 * (pending_manual WITH error_detail) always counts; while the platform's automatic sending is on, any queued one counts (it should
 * have gone by itself). With automatic sending off, a plain queued reminder is her normal manual flow and is not news.
 * @param {{ rows: { appointment_id: string, status: string, error_detail?: string | null }[], eligibleIds: string[], autoSendOn: boolean,
 *           today: string, tenantOf?: Record<string, string> }} o
 * @returns {{ count: number, problem: Problem } | null}
 */
export function queuedReminderProblem({ rows, eligibleIds, autoSendOn, today, tenantOf = {} }) {
  const eligible = new Set((eligibleIds || []).map(String));
  const sentFor = new Set((rows || []).filter((r) => r.status === 'sent').map((r) => String(r.appointment_id)));
  const waiting = new Set();
  for (const r of rows || []) {
    const id = String(r.appointment_id);
    if (r.status !== 'pending_manual' || !eligible.has(id) || sentFor.has(id)) continue;
    if (autoSendOn || String(r.error_detail || '').trim()) waiting.add(id);
  }
  if (!waiting.size) return null;
  const biz = [...new Set([...waiting].map((id) => short(tenantOf[id])).filter(Boolean))];
  return {
    count: waiting.size,
    problem: { key: `reminders-queued:${today}`, text: `${waiting.size} תזכורות לתורים של היום (${today}) עדיין ממתינות בתור הידני ולא נשלחו${biz.length ? `, ב-${biz.length} עסקים: ${biz.slice(0, 6).join(', ')}` : ''}` },
  };
}

/**
 * Is the booking page healthy? 200 and the business name in the HTML.
 * @param {{ status: number, html: string } | { error: string }} r
 * @param {string} name
 * @returns {Problem | null}
 */
export function bookingPageProblem(r, name) {
  if ('error' in r) return { key: 'booking-page', text: `דף ההזמנה הציבורי לא נטען (/${BOOKING_SLUG}): ${String(r.error).slice(0, 120)}` };
  if (r.status !== 200) return { key: 'booking-page', text: `דף ההזמנה הציבורי עונה ${r.status} במקום 200 (/${BOOKING_SLUG})` };
  if (name && !String(r.html || '').includes(name)) return { key: 'booking-page', text: `דף ההזמנה הציבורי נטען בלי שם העסק (/${BOOKING_SLUG}) - כנראה מוצג דף שגיאה` };
  return null;
}

/**
 * Failed WhatsApp sends piling up: at least WA_FAIL_MIN failures in the window, and more failures than sends. A failure is a
 * 'failed' row, or a 'pending_manual' row WITH error_detail: an automatic send that failed and fell back to her queue
 * (lib/whatsapp.js fallbackToQueue). Those used to count as nothing (2026-12-27 audit MD-07).
 * @param {{ status: string, error_detail?: string | null }[]} rows
 * @returns {Problem | null}
 */
export function whatsappFailureProblem(rows) {
  const failed = (rows || []).filter((r) => r.status === 'failed' || (r.status === 'pending_manual' && String(r.error_detail || '').trim())).length;
  const sent = (rows || []).filter((r) => r.status === 'sent').length;
  if (failed >= WA_FAIL_MIN && failed > sent) return { key: 'wa-failures', text: `${failed} הודעות וואטסאפ נכשלו ב-3 השעות האחרונות (מול ${sent} שנשלחו)` };
  return null;
}

/** The keys alerted in the last DEDUPE_HOURS, read back from ops_events. */
export function alreadyAlerted(events) {
  const keys = new Set();
  for (const e of events || []) for (const k of (e?.details?.keys || [])) keys.add(String(k));
  return keys;
}

/** The alert text, or '' when there is nothing new to say. */
export function formatWatchdogAlert(problems, recent) {
  if (!problems.length) return '';
  if (problems.every((p) => recent.has(p.key))) return '';
  return ['בדיקת תקינות שעתית: משהו לא עובד', '', ...problems.map((p) => `• ${p.text}`), '', 'פרטים מלאים: dashboard/admin'].join('\n');
}

/**
 * Run every check. Never throws: a check that cannot run is itself reported (key 'check:<name>').
 * @param {object} o
 * @param {any} o.db service-role client
 * @param {string} o.baseUrl the app's own public URL
 * @param {{ isPersonal: Function, isDemoTenantId: Function, isYomTov: Function, closedTenantIds: Function,
 *           checkInstanceState: () => Promise<any>, fetch: typeof fetch, autoSendOn?: () => Promise<boolean> }} o.deps
 *   autoSendOn: is the platform's automatic sending on (lib/platformSettings.js)? Then any reminder for today still waiting in a
 *   queue is news; absent or off, only the ones that fell back from a failed automatic send are.
 * @param {Date} [o.now]
 * @returns {Promise<{ problems: Problem[], checks: Record<string, any> }>}
 */
export async function runWatchdog({ db, baseUrl, deps, now = new Date() }) {
  const problems = [];
  const checks = {};
  const safe = async (name, fn) => {
    try { await fn(); }
    catch (e) { problems.push({ key: `check:${name}`, text: `הבדיקה "${name}" לא הצליחה לרוץ: ${String(e?.message || e).slice(0, 120)}` }); checks[name] = 'error'; }
  };

  // 1. crons
  await safe('crons', async () => {
    let r = await db.from('cron_runs').select('job, last_run_at, last_finished_at, last_ok, last_status, last_error');
    if (r.error && isMissing(r.error)) r = await db.from('cron_runs').select('job, last_run_at');
    if (r.error) throw new Error(r.error.message);
    const found = cronProblems(r.data || [], now);
    problems.push(...found);
    checks.crons = found.length;
  });

  // 2. reminders for today
  await safe('reminders', async () => {
    const today = israelDayKey(now);
    const yesterday = israelDayKey(now, -1);
    // Two rest days in a row (Shabbat next to yom tov, two days of yom tov): the second day's reminders are held on purpose
    // (lib/shabbat.js reminderCronSlot).
    if (isRestDay(today, deps.isYomTov) && isRestDay(yesterday, deps.isYomTov)) { checks.reminders = 'held'; return; }
    const appts = await readAllRows(db, 'appointments', {
      columns: 'id, date, tenant_id, client_phone, client_id, confirmation_status, created_at, kind',
      filter: (q) => q.eq('date', today).neq('confirmation_status', 'cancelled'),
    });
    if (appts.error) throw new Error(appts.error.message);
    if (!appts.complete) throw new Error('appointments could not be read completely');
    const rows = appts.data || [];
    if (!rows.length) { checks.reminders = { eligible: 0, missed: 0 }; return; }
    const tenantIds = [...new Set(rows.map((a) => String(a.tenant_id)))];
    const settingsByTenant = {};
    for (let i = 0; i < tenantIds.length; i += 150) {
      const s = await db.from('settings').select('*').in('tenant_id', tenantIds.slice(i, i + 150));
      if (s.error) throw new Error(s.error.message);
      for (const row of s.data || []) settingsByTenant[row.tenant_id] = row;
    }
    const closed = await deps.closedTenantIds(db, tenantIds, { grace: true, now });
    const ids = rows.map((a) => String(a.id));
    // Handled = a reminder ROW exists for the appointment (sent, waiting in her queue, or failed with a reason), or the automatic
    // run says it SENT one. A bare claim is not enough (2026-12-27 audit HI-14): a send that hung after taking its claim left the
    // claim behind and nothing else, and was counted as handled while the client got nothing.
    const handled = new Set();
    const reminderRows = [];
    for (let i = 0; i < ids.length; i += 150) {
      const part = ids.slice(i, i + 150);
      const m = await db.from('whatsapp_messages').select('appointment_id, status, error_detail').in('appointment_id', part).eq('message_type', 'reminder');
      if (m.error && !isMissing(m.error)) throw new Error(m.error.message);
      for (const x of m.data || []) { handled.add(String(x.appointment_id)); reminderRows.push(x); }
      const w = await db.from('wa_auto_claims').select('appointment_id, status, wa_message_id').in('appointment_id', part);
      if (!w.error) for (const x of w.data || []) if (x.status === 'sent' || x.wa_message_id) handled.add(String(x.appointment_id));
    }
    const { missed, eligible, eligibleIds } = unhandledReminders({ appts: rows, settingsByTenant, closed, handled, today, deps });
    let autoOn = false;
    try { autoOn = typeof deps.autoSendOn === 'function' ? (await deps.autoSendOn()) === true : false; } catch { autoOn = false; }
    const waiting = queuedReminderProblem({ rows: reminderRows, eligibleIds, autoSendOn: autoOn, today, tenantOf: Object.fromEntries(rows.map((a) => [String(a.id), a.tenant_id])) });
    checks.reminders = { eligible, missed: missed.length, ...(waiting ? { waiting: waiting.count } : {}) };
    if (missed.length) {
      const biz = [...new Set(missed.map((a) => short(a.tenant_id)))];
      problems.push({ key: `reminders:${today}`, text: `${missed.length} תורים להיום (${today}) לא קיבלו תזכורת ואין שום רישום שטופלו, ב-${biz.length} עסקים: ${biz.slice(0, 6).join(', ')}` });
    }
    if (waiting) problems.push(waiting.problem);
  });

  // 3. the public booking page
  await safe('booking', async () => {
    const { data, error } = await db.from('settings').select('business_name').eq('tenant_id', '00000000-0000-0000-0000-000000000001').maybeSingle();
    if (error) throw new Error(error.message);
    const name = String(data?.business_name || '').trim();
    let r;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 20_000);
    try {
      const res = await deps.fetch(`${baseUrl}/${BOOKING_SLUG}`, { cache: 'no-store', signal: ctrl.signal, headers: { 'user-agent': 'kalmea-watchdog' } });
      r = { status: res.status, html: await res.text() };
    } catch (e) {
      r = { error: e?.name === 'AbortError' ? 'no answer within 20s' : (e?.message || String(e)) };
    } finally { clearTimeout(t); }
    const p = bookingPageProblem(r, name);
    if (p) problems.push(p);
    checks.booking = p ? 'down' : 'ok';
  });

  // 4. WhatsApp: the session, and failures piling up
  await safe('whatsapp', async () => {
    const st = await deps.checkInstanceState();
    if (st && st.ok && !st.authorized) problems.push({ key: 'wa-session', text: `וואטסאפ המרכזי לא מחובר (${st.stateInstance}) - הודעות אוטומטיות לא יוצאות. לחברי מחדש ב-GreenAPI.` });
    const since = new Date(now.getTime() - WA_FAIL_WINDOW_MS).toISOString();
    const r = await readAllRows(db, 'whatsapp_messages', { columns: 'id, status, error_detail', filter: (q) => q.gte('created_at', since) });
    if (r.error) throw new Error(r.error.message);
    const p = whatsappFailureProblem(r.data || []);
    if (p) problems.push(p);
    checks.whatsapp = { session: st?.ok ? (st.authorized ? 'ok' : 'down') : 'unknown', recent: (r.data || []).length };
  });

  return { problems, checks };
}

/**
 * The keys already alerted in the last DEDUPE_HOURS. A failed read returns null: the caller alerts anyway (loud beats silent).
 * @returns {Promise<Set<string> | null>}
 */
export async function recentAlertKeys(db, now = new Date()) {
  try {
    const since = new Date(now.getTime() - DEDUPE_HOURS * HOUR).toISOString();
    const { data, error } = await db.from('ops_events').select('details').eq('source', SOURCE).gte('created_at', since);
    if (error) return null;
    return alreadyAlerted(data);
  } catch { return null; }
}
