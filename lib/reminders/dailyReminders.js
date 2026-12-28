// lib/reminders/dailyReminders.js
//
// Tomorrow's appointment reminders, for every tenant - the engine behind
// app/api/send-reminders, extracted (like smartReminders.js) so it can be driven
// with a synthetic dataset, a fake clock and a fake sender.
//
// What changed from the loop it replaces, and why:
//   * ONE SERIAL LOOP -> ONE JOB PER TENANT. Tenants run in parallel (capped) and
//     in isolation through lib/cronFanout.js: a tenant whose sends throw or hang
//     is recorded as failed/timed_out and the others are unaffected, and no
//     tenant is STARTED after the budget, so the run ends on its own terms
//     instead of being killed mid-list with nobody told who was missed.
//   * UNPAGED READS -> PAGED. Tomorrow's appointments and every settings row
//     come back through readAllRows; past PostgREST's silent 1,000-row cap the
//     old query dropped tenants without a sound. A read that cannot be finished
//     aborts the run with an error rather than reminding "most" tenants.
//   * RETRY. `only` restricts the run to named tenants (the report lists who was
//     missed) and, because those tenants may have been part-way through, skips a
//     phone that already has a reminder logged in the last 20 hours.
//
// Within one tenant the sends stay serial: a single WhatsApp number is behind
// all of them, and a tenant's clients are best served in order.
//
// Dependencies that are TypeScript or Next-only are injected (`deps`) so this
// file imports nothing the plain-node test cannot load.
import { greet, lines, hebrewDate, timeRange, hhmm, durationHe, mapsLink } from '../messages.js';
import { langOfSettings } from '../i18n/core.ts';
import { dateFor, durationFor, greetFor, moveLineFor, say, writeDirectFor, askDirectFor } from '../clientMessages.ts';
import { readAllRows } from '../pagedRead.js';
import { automationsPaused, remindersEnabled as remindersOn } from '../automationPause.js';
import { fanOut } from '../cronFanout.js';
import { closedTenantIds } from '../tenantActive.ts';
import { STATUS_FAILED, STATUS_NO_PHONE } from './failureReport.js';
import { resolveBookingRules, isInsideCancelWindow } from '../bookingPolicy.ts';

const DEDUPE_WINDOW_MS = 20 * 60 * 60 * 1000;
/** The row status for an appointment the automatic WhatsApp reminder (lib/waCloud/autoRun.ts) takes care of. */
export const STATUS_AUTO = 'יישלח אוטומטית בוואטסאפ';

/**
 * One claim per appointment and day, taken in the database BEFORE the send (reminder_claims, unique on appointment + kind).
 * A tenant reported "timed out" keeps running (JavaScript cannot cancel it), so a retry used to send next to it; the claim makes
 * the second sender stop (2026-10-20 audit). 'claimed' = send; 'taken' = someone else has it; 'none' = the table is not there
 * yet (add_audit_round2_2026-10-20.sql), which keeps the old behaviour; 'error' = any other failure, which does not send.
 */
export async function claimReminder(db, apptId, kind) {
  try {
    const { error } = await db.from('reminder_claims').insert({ appointment_id: apptId, kind });
    if (!error) return 'claimed';
    if (error.code === '23505') return 'taken';
    // Only a missing table keeps the old 'send anyway'; any other failure is 'error', and the run does not send unguarded
    // (2026-12-27 audit: the :40 catch-up then claimed and sent a second reminder).
    if (error.code === '42P01' || error.code === 'PGRST205' || /does not exist|Could not find the table/i.test(String(error.message || ''))) return 'none';
    return 'error';
  } catch {
    return 'error';
  }
}
async function releaseClaim(db, apptId, kind) {
  try { await db.from('reminder_claims').delete().eq('appointment_id', apptId).eq('kind', kind); } catch { /* the claim stays: no resend */ }
}

/**
 * @param {object} o
 * @param {any} o.db supabase client (service role)
 * @param {(phone: string, message: string, opts: object) => Promise<any>} o.send
 * @param {string} o.tomorrow YYYY-MM-DD
 * @param {string} o.baseUrl
 * @param {{ startMinute: Function, isPersonal: Function, confirmLinks: Function,
 *           isDemoTenantId: Function, isMissingColumnError: Function }} o.deps
 * @param {string[] | null} [o.only] tenant ids to restrict the run to (retry)
 * @param {number} [o.concurrency]
 * @param {number} [o.budgetMs]
 * @param {number} [o.itemTimeoutMs]
 * @param {() => number} [o.now]
 */
/**
 * The phone to remind: the linked client card's phone first, the appointment's own client_phone only when the card has none
 * (the same order as the manual paths: cl?.phone || appt.client_phone). 2026-12-27 audit HI-05: an appointment moved to another
 * client card kept the previous client's client_phone, and the reminder went to her with the new client's name and links.
 * Same tenant only. In memory: the appointment row is not changed. A failed read leaves the stored phones as they are.
 * @returns {Promise<number>} how many rows got a phone from the card (filled or replaced)
 */
export async function fillPhonesFromClients(db, rows) {
  const need = rows.filter((a) => a.client_id);
  if (need.length === 0) return 0;
  const ids = [...new Set(need.map((a) => String(a.client_id)))];
  const phoneOf = new Map();
  try {
    for (let i = 0; i < ids.length; i += 150) {
      const { data, error } = await db.from('clients').select('id, tenant_id, phone').in('id', ids.slice(i, i + 150));
      if (error) { console.warn('[reminders] client phones unavailable:', error.message); return 0; }
      for (const c of data || []) phoneOf.set(String(c.id), { tenant: String(c.tenant_id), phone: String(c.phone || '').trim() });
    }
  } catch (e) {
    console.warn('[reminders] client phones read threw:', e?.message || 'error');
    return 0;
  }
  let filled = 0;
  for (const a of need) {
    const c = phoneOf.get(String(a.client_id));
    if (c && c.phone && c.tenant === String(a.tenant_id) && c.phone !== String(a.client_phone || '').trim()) { a.client_phone = c.phone; filled++; }
  }
  return filled;
}

/** A booking made this recently before the daily run gets no reminder on top of its confirmation. */
export const FRESH_BOOKING_MS = 3 * 60 * 60 * 1000;
/** How much later than the regular run the catch-up entry fires (vercel.json "40 10,14,17,18 * * *"), with a margin. */
export const CATCHUP_DELAY_MS = 60 * 60 * 1000;
export const STATUS_UNCLAIMED = 'לא נשלח בהרצה החוזרת (אין רישום נגד כפילות)';

export async function runDailyReminders({
  db, send, tomorrow, baseUrl, deps, only = null,
  concurrency = 4, budgetMs = 200_000, itemTimeoutMs = 60_000, now = () => Date.now(),
  // The catch-up run (the cron entry ~40 minutes after the regular one, for businesses the first run did not reach): judges a
  // "fresh booking" as of the regular run (a longer window), and sends nothing it cannot claim in reminder_claims, so it can
  // never send a second reminder next to the first run (2026-12-26 scale audit).
  freshBookingMs = FRESH_BOOKING_MS, requireClaim = false,
}) {
  const { startMinute, isPersonal, confirmLinks, isDemoTenantId, isMissingColumnError } = deps;

  const COLS = 'id, name, service, date, hour, start_minute, duration, client_phone, client_id, tenant_id, confirmation_status, created_at';
  const load = (cols) => readAllRows(db, 'appointments', {
    columns: cols,
    filter: (q) => q.eq('date', tomorrow).neq('confirmation_status', 'cancelled'),
  });
  // `kind` separates a client appointment from her own personal event; the
  // column arrives with a hand-run migration, so ask for it and fall back.
  let appts = await load(COLS + ', kind');
  if (appts.error && isMissingColumnError(appts.error)) appts = await load(COLS);
  if (appts.error) throw new Error(`appointments read failed: ${appts.error.message}`);
  if (!appts.complete) throw new Error(`appointments for ${tomorrow} could not be read completely (${appts.fetched}/${appts.total}) - not sending to a partial list`);

  const onlySet = only && only.length ? new Set(only) : null;
  const rows = (appts.data || [])
    .filter((a) => !isDemoTenantId(a.tenant_id))
    .filter((a) => !onlySet || onlySet.has(a.tenant_id));
  if (rows.length === 0) return { empty: true, date: tomorrow, results: [], fanout: null, missed: '' };

  // Found 2026-10-21: an appointment she books in the app links the client by client_id and leaves client_phone empty (only the
  // public page and claims write it). Read that way every in-app appointment was skipped as "no phone", silently. The client's
  // own phone is the same fallback the manual reminder button already uses (app/api/send-reminder-manual). In memory only: the
  // appointment row is not changed. A failed read leaves the old behaviour (skipped as no phone), never a wrong number.
  // 2026-12-27 (HI-05): the card's phone now also wins over a stored client_phone.
  await fillPhonesFromClients(db, rows);

  const settings = await readAllRows(db, 'settings', { order: 'tenant_id' });
  if (settings.error) throw new Error(`settings read failed: ${settings.error.message}`);
  if (!settings.complete) throw new Error(`settings could not be read completely (${settings.fetched}/${settings.total})`);
  const settingsByTenant = {};
  for (const row of settings.data || []) settingsByTenant[row.tenant_id] = row;

  const remindersEnabled = (t) => remindersOn(settingsByTenant[t]);
  // Only a literal true pauses: a missing column or malformed JSONB must never
  // silently stop a paying tenant's messages.
  const tenantPaused = (t) => automationsPaused(settingsByTenant[t]);
  // A business whose plan closed (past the public page's grace days) sends no reminders, like the manual button (2026-12-26 audit).
  const closed = await closedTenantIds(db, rows.map((a) => a.tenant_id), { grace: true, now: new Date(now()) });

  const byTenant = new Map();
  for (const a of rows) {
    if (!byTenant.has(a.tenant_id)) byTenant.set(a.tenant_id, []);
    byTenant.get(a.tenant_id).push(a);
  }

  const row = (appt, status) => ({ name: appt.name, status, tenantId: appt.tenant_id, time: hhmm(startMinute(appt)) });

  const remindTenant = async ([tenantId, list]) => {
    const out = [];
    // Retry mode only: a tenant that was part-way through must not re-send to
    // a phone it already reached.
    let already = null;
    if (onlySet) {
      const since = new Date(now() - DEDUPE_WINDOW_MS).toISOString();
      const logged = await readAllRows(db, 'whatsapp_messages', {
        columns: 'id, recipient_phone, status',
        filter: (q) => q.eq('tenant_id', tenantId).eq('message_type', 'reminder').gte('created_at', since),
      });
      if (logged.error || !logged.complete) throw new Error('could not check which reminders already went out - not re-sending blind');
      already = new Set((logged.data || []).filter((m) => m.status === 'sent' || m.status === 'pending_manual').map((m) => String(m.recipient_phone)));
    }

    for (const appt of list) {
      try {
        if (isPersonal(appt)) continue; // her own blocked-out time has nobody to remind
        if (tenantPaused(tenantId)) { out.push(row(appt, 'מושהה (השהיית אוטומציות)')); continue; }
        if (closed.has(String(tenantId))) { out.push(row(appt, 'המנוי לא פעיל')); continue; }
        if (!remindersEnabled(tenantId)) { out.push(row(appt, 'מושבת (הגדרות)')); continue; }
        if (!appt.client_phone) { out.push(row(appt, STATUS_NO_PHONE)); continue; }
        if (already && already.has(String(appt.client_phone))) { out.push(row(appt, 'כבר נשלח')); continue; }
        // Booked in the last few hours for tomorrow: she just got the booking confirmation with the same details. A reminder on top an
        // hour later reads as a duplicate (2026-12-26 audit; the automatic path already skips this, lib/waCloud/autoRun.ts).
        if (appt.created_at && now() - new Date(appt.created_at).getTime() < freshBookingMs) { out.push(row(appt, 'נקבע זה עתה, קיבלה אישור')); continue; }
        // Her automatic WhatsApp reminders are on and really sending (lib/waCloud/autoRun.ts, hourly, about a day before the
        // visit, with its own fallback to her queue): this run leaves the appointment to it instead of sending a second one.
        // Absent (every caller before 2026-11-09, and whenever WA_AUTO_ENABLED is unset): unchanged.
        if (deps.autoHandles && deps.autoHandles(tenantId, settingsByTenant[tenantId])) { out.push(row(appt, STATUS_AUTO)); continue; }

        const s = settingsByTenant[tenantId] || {};
        const businessName = s.business_name || 'העסק';
        const brandJson = s.branding && typeof s.branding === 'object' ? s.branding : {};
        const address = String(brandJson.public_address || brandJson.address || '').trim();
        const arrivalNote = String(brandJson.arrival_note || '').trim();
        const durationText = durationHe(appt.duration);
        // The client's reminder in her business's language (lib/clientMessages.ts); Hebrew is unchanged, character for character.
        const lang = langOfSettings(s);
        const bizName = s.business_name || say('business', lang);
        const durationClient = durationFor(appt.duration, lang);
        // Signed, and dated: the links die three days after the appointment.
        const { confirmUrl: confirmLink, cancelUrl: cancelLink, rescheduleUrl: moveLink } = confirmLinks(baseUrl, appt.id, { date: appt.date });
        // Inside her cancellation window the links would only answer "אי אפשר לבטל/להזיז מהקישור" (2026-11-18 audit: a 24h window and a
        // reminder ~19h before meant almost every client). Then the reminder says to talk to her instead, like the booking confirmation.
        const windowHours = resolveBookingRules(brandJson).cancelWindowHours;
        const lateForLinks = windowHours > 0 && isInsideCancelWindow(appt.date, Number(startMinute(appt)), windowHours, new Date(now()));

        const message = lines(
          lang === 'he' ? greet(appt.name) : greetFor(appt.name, lang, '✦'),
          // No "מחר": with automatic sending off this waits in her queue and may go out on the day itself; the next line names the
          // day and date (2026-11-02 audit).
          say('reminder', lang, { biz: bizName }),
          '',
          durationClient ? `${appt.service} · ${durationClient}` : appt.service,
          `${dateFor(appt.date, lang)}, ${timeRange(startMinute(appt), appt.duration)}`,
          address ? '' : null,
          address ? `📍 ${address}` : null,
          address ? mapsLink(address) : null,
          arrivalNote ? '' : null,
          arrivalNote || null,
          '',
          say('toConfirm', lang, { url: confirmLink }),
          lateForLinks ? null : moveLineFor(moveLink, brandJson, lang),
          // Her own WhatsApp (settings.business_phone) as a wa.me link: the reminder comes from the shared central number, and an
          // answer to it reaches her only through her dashboard (2026-12-27 audit BL-01). Without a business phone: as before.
          lateForLinks ? writeDirectFor(bizName, s.business_phone, lang) : say('cancelHere', lang, { url: cancelLink }),
          lateForLinks ? null : askDirectFor(bizName, s.business_phone, lang)
        );

        // cloudParams: the kalmea_appointment_reminder template (lib/waCloud/templates.ts), used only when WA_CLOUD_ENABLED.
        const cloudParams = [String(appt.name || '').trim() || 'יקרה', businessName, durationText ? `${appt.service} · ${durationText}` : appt.service, `${hebrewDate(appt.date)}, ${timeRange(startMinute(appt), appt.duration)}`, confirmLink, cancelLink];
        const claimKind = `day_before:${appt.date}`;
        const claim = await claimReminder(db, appt.id, claimKind);
        if (claim === 'taken') { out.push(row(appt, 'כבר נשלח')); continue; }
        // A claim that failed on a database error is never sent unguarded; the :40 catch-up picks it up.
        if (claim === 'error' || (claim === 'none' && requireClaim)) { out.push(row(appt, STATUS_UNCLAIMED)); continue; }
        const res = await send(appt.client_phone, message, { name: appt.name, type: 'reminder', tenantId, cloudParams, appointmentId: appt.id });
        // A send that clearly failed gives the claim back, so the retry can still reach her.
        if (claim === 'claimed' && !res.ok && !res.queued) await releaseClaim(db, appt.id, claimKind);
        out.push(row(appt, res.ok ? 'נשלח' : res.queued ? 'ממתין לשליחה ידנית' : STATUS_FAILED));
      } catch (err) {
        // One bad appointment must not cost the tenant's remaining clients.
        console.error(`[send-reminders] ${tenantId} appointment ${appt?.id} failed:`, err?.message || String(err));
        out.push(row(appt, STATUS_FAILED));
      }
    }
    return out;
  };

  const { outcomes, summary } = await fanOut([...byTenant.entries()], remindTenant, {
    keyOf: ([tenantId]) => tenantId, concurrency, budgetMs, itemTimeoutMs, now,
  });

  const results = [];
  for (const o of outcomes) if (o.status === 'ok') results.push(...o.value);
  return { empty: false, date: tomorrow, results, fanout: summary, outcomes };
}

/**
 * How many reminders each business now has waiting for her to send (automatic sending off, or the central number fell back).
 * The route tells each of them, so a queue that fills at 16:00 is not discovered by a client who was never reminded (2026-11-02 audit).
 * @param {{ tenantId: string, status: string }[]} results
 * @returns {Map<string, number>}
 */
export function queuedByTenant(results) {
  const m = new Map();
  for (const r of results || []) if (r && r.status === 'ממתין לשליחה ידנית' && r.tenantId) m.set(r.tenantId, (m.get(r.tenantId) || 0) + 1);
  return m;
}
