// lib/outboundCap.js
//
// A daily ceiling on WhatsApp messages that a STRANGER can cause the platform
// number to send, per tenant.
//
// ── Why ────────────────────────────────────────────────────────────────────
// Three public routes end in a send from the platform's WhatsApp number to a
// phone the caller chose: book-appointment (a confirmation to the booked
// number and an alert to the owner), skin-scan/send (a report to the named
// phone and a hot-lead alert to the owner), and the bot's reply on the
// inbound webhook. Each has a per-IP and per-tenant burst limit, but those
// live in memory per serverless instance, so the real ceiling is the limit
// times the number of warm instances, and they reset on every cold start.
// None of them bounds a whole day.
//
// This does. It counts what actually went out - rows in whatsapp_messages -
// so it is the same number on every instance and survives a redeploy.
//
// ── What counts ────────────────────────────────────────────────────────────
// Only the message types the public paths produce (PUBLIC_TYPES), and only
// rows that were SENT. A refused or failed attempt does not move the counter:
// a flood of junk numbers sends nothing and should not lock out a real
// booking. The types are counted regardless of which route produced them -
// an owner alert from the claim route is the same message as one from the
// public booking page, and the ceiling is on the number, not the door.
//
// Reminders, receipts, win-back and every other automated type are NOT here.
// They are gated by the session, the cron secret or a toggle she owns, and a
// busy day of reminders must never be blocked because a stranger was busy
// on her booking page.
//
// ── The number ─────────────────────────────────────────────────────────────
// 120 in a rolling 24 hours, tunable with WHATSAPP_PUBLIC_DAILY_CAP. A full
// solo clinic day is around ten bookings (twenty messages), a handful of
// skin scans (ten more) and some bot chatter; 120 is well past that and well
// short of what makes a number get reported. Rolling rather than midnight so
// there is no timezone to get wrong and no reset moment to time an attack at.
// The bot's replies (ai_agent_reply) have their own 300 (WHATSAPP_BOT_DAILY_CAP) and do not count toward the 120.
//
// ── When it trips ──────────────────────────────────────────────────────────
// The send is refused and logged as failed with the reason, so it shows in
// her message log and on the dashboard's failure card, and ONE WhatsApp goes
// to the support number per tenant per window, so the operator hears about
// it once rather than 300 times.
//
// ── Fails open ─────────────────────────────────────────────────────────────
// If the count cannot be read the send goes ahead. This is a cost control,
// not a security boundary (lib/ai/callCaps.ts states the same rule): a
// database wobble must not stop a real client's booking confirmation.

export const PUBLIC_TYPES = new Set([
  'booking_confirm',
  'owner_alert',
  'skin_report',
  'skin_lead_alert',
  'ai_agent_reply',
]);

// The bot's replies (ai_agent_reply) are public sends too, but they have their OWN budget: a busy bot day must never push a
// booking confirmation or her owner alert into the manual queue. BOT_TYPES count only toward the bot cap; every other public
// type counts only toward the main cap.
export const BOT_TYPES = new Set(['ai_agent_reply']);
export const isBotType = (type) => BOT_TYPES.has(String(type || ''));
export const NON_BOT_PUBLIC_TYPES = new Set([...PUBLIC_TYPES].filter((t) => !BOT_TYPES.has(t)));
export const DEFAULT_BOT_DAILY_CAP = 300;
export const BOT_CAP_ENV = 'WHATSAPP_BOT_DAILY_CAP';

/** The bot's own ceiling, or the default when the env var is unset or junk. */
export function botDailyCap(env = process.env) {
  const n = Number(env[BOT_CAP_ENV]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_BOT_DAILY_CAP;
}

export const DEFAULT_DAILY_CAP = 120;
export const WINDOW_MS = 24 * 60 * 60 * 1000;
export const ALERT_TYPE = 'cap_alert';
export const CAP_ENV = 'WHATSAPP_PUBLIC_DAILY_CAP';

/** The configured ceiling, or the default when the env var is unset or junk. */
export function dailyCap(env = process.env) {
  const n = Number(env[CAP_ENV]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_DAILY_CAP;
}

export function isPublicType(type) {
  return PUBLIC_TYPES.has(String(type || ''));
}

/**
 * Sent public messages for a tenant in the window ending now. `types`: which public types to count (default: all of them;
 * enforcePublicCap passes the bot's types or the rest, so each budget counts only its own messages).
 * @returns {Promise<number | null>} null when the count could not be read
 */
export async function publicSendsInWindow(db, tenantId, now = Date.now(), types = PUBLIC_TYPES) {
  const since = new Date(now - WINDOW_MS).toISOString();
  const { count, error } = await db
    .from('whatsapp_messages')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('status', 'sent')
    .in('message_type', [...types])
    .gte('created_at', since);
  if (error) return null;
  return Number(count) || 0;
}

/** Has the operator already been told about this tenant in the window? */
export async function alertedInWindow(db, tenantId, now = Date.now()) {
  const since = new Date(now - WINDOW_MS).toISOString();
  const { count, error } = await db
    .from('whatsapp_messages')
    .select('id', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)
    .eq('message_type', ALERT_TYPE)
    .gte('created_at', since);
  if (error) return null;
  return (Number(count) || 0) > 0;
}

export function formatCapAlert({ tenantId, count, cap, bot = false }) {
  const short = String(tenantId || '').slice(0, 8);
  if (bot) {
    return [
      'קלמיה ✦ תקרת תשובות הבוט',
      '',
      `הבוט של העסק ${short} שלח ${count} תשובות ב-24 השעות האחרונות (תקרה: ${cap}).`,
      'תשובות נוספות של הבוט עוברות לתור הידני עד שהחלון יתפנה. אישורי הזמנה והתראות לבעלת העסק ממשיכים כרגיל.',
      'אם זה עסק אמיתי בשיא עומס, אפשר להעלות את WHATSAPP_BOT_DAILY_CAP. אם לא, זה ניסיון ניצול.',
    ].join('\n');
  }
  return [
    'קלמיה ✦ תקרת הודעות ציבוריות',
    '',
    `העסק ${short} הגיע ל-${count} הודעות מנתיבים ציבוריים ב-24 השעות האחרונות (תקרה: ${cap}).`,
    'הודעות נוספות מהזמנות אונליין ומסורק העור נחסמות עד שהחלון יתפנה (לבוט יש תקרה נפרדת).',
    'אם זה עסק אמיתי בשיא עומס, אפשר להעלות את WHATSAPP_PUBLIC_DAILY_CAP. אם לא, זה ניסיון ניצול.',
  ].join('\n');
}

/**
 * Decide whether one more public send may go out, and alert the operator the
 * first time it may not. Never throws.
 *
 * @param {object} p
 * @param {any}    p.db             supabase client (service role)
 * @param {string} p.tenantId
 * @param {string} p.type           the message type about to be sent
 * @param {(phone: string, text: string, opts: object) => Promise<any>} p.send
 * @param {string} [p.operatorPhone]
 * @param {number} [p.cap]
 * @param {number} [p.now]
 * @param {{warn: Function, error: Function}} [p.log]
 * @returns {Promise<{allowed: boolean, count: number | null, cap: number, alerted: boolean}>}
 */
export async function enforcePublicCap({ db, tenantId, type, send, operatorPhone, cap, botCap, now = Date.now(), log = console }) {
  // Two budgets: the bot's replies against their own (botCap, default 300), everything else against the main one (cap, default
  // 120). Each counts only its own types, so a busy bot day cannot push a booking confirmation into the manual queue.
  const bot = isBotType(type);
  const ceiling = bot ? (botCap ?? botDailyCap()) : (cap ?? dailyCap());
  const result = { allowed: true, count: null, cap: ceiling, alerted: false };
  if (!isPublicType(type) || !tenantId) return result;

  let count;
  try {
    count = await publicSendsInWindow(db, tenantId, now, bot ? BOT_TYPES : NON_BOT_PUBLIC_TYPES);
  } catch (err) {
    log.error('[outboundCap] count threw; failing open:', err?.message || String(err));
    return result;
  }
  if (count === null) {
    log.error('[outboundCap] count could not be read; failing open');
    return result;
  }
  result.count = count;
  if (count < ceiling) return result;

  result.allowed = false;
  log.warn(`[outboundCap] tenant ${tenantId} at ${count}/${ceiling} public sends in 24h; refusing ${type}`);

  const opPhone = String(operatorPhone || '').trim();
  if (!opPhone) return result;
  try {
    const already = await alertedInWindow(db, tenantId, now);
    if (already) return result;
    await send(opPhone, formatCapAlert({ tenantId, count, cap: ceiling, bot }), {
      name: 'Kalmea',
      type: ALERT_TYPE,
      tenantId,
    });
    result.alerted = true;
  } catch (err) {
    log.error('[outboundCap] operator alert failed:', err?.message || String(err));
  }
  return result;
}

// ── Per RECIPIENT, across every tenant ──────────────────────────────────────────────────────────
//
// The ceiling above is per TENANT: it bounds what one business's public page can make the platform
// number send. It does not bound what ONE PHONE can receive. Found 2026-10-06 (audit): a stranger
// can book under many tenants, or run many scans, naming the same victim's number each time, and
// every one is a WhatsApp from the Kalmea number to that person - each tenant under its own cap,
// the victim under none. So the two types that go to a phone the caller CHOSE (booking_confirm,
// skin_report) also count against the recipient, across all tenants, in the same rolling day. The
// owner alerts go to the business's own number and are not limited here. Since 2026-12-26 the day is counted per business AND
// recipient (4) with a cross-business guard (10), when the caller names the business (enforceRecipientCap's tenantId).
//
// When it trips the message goes to the tenant's manual queue (the same net the other caps use),
// not nowhere: a real client booking a fourth time in a day is owed a confirmation, and she can
// send it herself. Fails open for the same reason as the tenant cap: a cost/abuse control, not a
// security boundary.

export const RECIPIENT_TYPES = new Set(['booking_confirm', 'skin_report', 'waitlist_offer']);
// 4 per BUSINESS and recipient (a client of two businesses is not refused one's confirmation because of the other's), and a
// higher guard across ALL businesses (the original abuse: one victim's number named under many tenants).
export const DEFAULT_RECIPIENT_CAP = 4;
export const RECIPIENT_CAP_ENV = 'WHATSAPP_PUBLIC_RECIPIENT_CAP';
export const DEFAULT_RECIPIENT_GLOBAL_CAP = 10;
export const RECIPIENT_GLOBAL_CAP_ENV = 'WHATSAPP_PUBLIC_RECIPIENT_GLOBAL_CAP';

export function recipientCap(env = process.env) {
  const n = Number(env[RECIPIENT_CAP_ENV]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_RECIPIENT_CAP;
}

export function recipientGlobalCap(env = process.env) {
  const n = Number(env[RECIPIENT_GLOBAL_CAP_ENV]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_RECIPIENT_GLOBAL_CAP;
}

export const isRecipientCappedType = (type) => RECIPIENT_TYPES.has(String(type || ''));

/** The ways one Israeli mobile is stored in whatsapp_messages.recipient_phone (the caller's raw string is logged as given). */
export function phoneVariants(digits) {
  const d = String(digits || '').replace(/\D/g, '');
  if (!d) return [];
  const out = new Set([d, `+${d}`]);
  if (d.startsWith('972')) { out.add(`0${d.slice(3)}`); out.add(`+${d}`); }
  return [...out];
}

/**
 * Sent messages of the recipient-limited types to this phone in the window ending now: all tenants, or only `tenantId`'s when
 * given. null = unreadable.
 */
export async function recipientSendsInWindow(db, digits, now = Date.now(), types = RECIPIENT_TYPES, tenantId = null) {
  const variants = phoneVariants(digits);
  if (!variants.length) return 0;
  const since = new Date(now - WINDOW_MS).toISOString();
  let q = db
    .from('whatsapp_messages')
    .select('id', { count: 'exact', head: true });
  if (tenantId) q = q.eq('tenant_id', tenantId);
  const { count, error } = await q
    .in('recipient_phone', variants)
    .eq('status', 'sent')
    .in('message_type', [...types])
    .gte('created_at', since);
  if (error) return null;
  return Number(count) || 0;
}

/**
 * May one more of this type go to this phone? Never throws.
 * `countTypes` (optional): the message types this check covers AND counts, instead of RECIPIENT_TYPES. The automatic
 * WhatsApp messages (lib/waCloud/auto.ts) pass RECIPIENT_TYPES plus 'reminder', so a reminder for a booking a stranger
 * made is limited by, and counts toward, the same per-recipient day. Every other caller is unchanged.
 */
/**
 * `tenantId` (optional): with it, `cap` (default 4) is per business AND recipient, and `globalCap` (default 10) guards the
 * recipient across every business. Without it, the single cross-business count against `cap` (the old behaviour).
 * @param {{ db: any, digits: string, type: string, cap?: number, globalCap?: number, tenantId?: string | null, now?: number,
 *           log?: { warn: Function, error: Function }, countTypes?: Iterable<string> }} p
 */
export async function enforceRecipientCap({ db, digits, type, cap, globalCap, tenantId, now = Date.now(), log = console, countTypes }) {
  const ceiling = cap ?? recipientCap();
  const result = { allowed: true, count: null, cap: ceiling };
  const types = countTypes ? new Set(countTypes) : RECIPIENT_TYPES;
  if (!types.has(String(type || '')) || !digits) return result;
  let count;
  try { count = await recipientSendsInWindow(db, digits, now, types, tenantId || null); }
  catch (err) { log.error('[outboundCap] recipient count threw; failing open:', err?.message || String(err)); return result; }
  if (count === null) { log.error('[outboundCap] recipient count could not be read; failing open'); return result; }
  result.count = count;
  if (count >= ceiling) {
    result.allowed = false;
    log.warn(`[outboundCap] ${count}/${ceiling} public sends to one recipient${tenantId ? ' from one business' : ''} in 24h; refusing ${type}`);
    return result;
  }
  if (!tenantId) return result;
  // The cross-business guard: one phone named under many businesses.
  const gCeiling = globalCap ?? recipientGlobalCap();
  let all;
  try { all = await recipientSendsInWindow(db, digits, now, types); }
  catch (err) { log.error('[outboundCap] recipient global count threw; failing open:', err?.message || String(err)); return result; }
  if (all === null) { log.error('[outboundCap] recipient global count could not be read; failing open'); return result; }
  if (all >= gCeiling) {
    result.allowed = false;
    result.count = all;
    result.cap = gCeiling;
    log.warn(`[outboundCap] ${all}/${gCeiling} public sends to one recipient across businesses in 24h; refusing ${type}`);
  }
  return result;
}
