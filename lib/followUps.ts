// lib/followUps.ts
//
// "רשימת מעקב": the client follow-up chaser (owner 2026-12-29: "משהו שרודף לבד אחרי הלקוחות"). Behind two switches, both off by
// default (lib/followUpsFlag.js): the platform's automations.feature_flags.followups and her automations.followups. With either off
// nothing here runs: the webhook does no work, the cron skips the business, the card and the control do not render.
//
// One table, public.follow_ups (supabase/migrations/add_follow_ups_2026-12-29.sql), one row per thing to chase:
//   missed_call         a client called her WhatsApp number and nobody picked up. The ONE thing that goes out by itself: a short
//                       reply from HER number within about a minute (owner's decision 2026-12-29), because the client contacted
//                       the business first. Then it stays on her list until the client books, writes back, or she closes it.
//   unanswered_message  a client wrote on her number and she has not answered for 3 hours. Only HER is told (in-app and push),
//                       and only 08:00-21:00 Israel time, never on Shabbat.
//   callback            "תזכירי לי לחזור אליה": she picked when; at that time she is told, with the name, phone and links.
//   nudge_1 / nudge_2   an inquiry (a lead, or a missed call) with no appointment after 24h / 72h gets a PREPARED message on her
//                       list. NEVER sent by itself: only her "שלחי" sends it, and even then it waits in her manual queue (it is not
//                       a utility type in lib/whatsapp.js) so it leaves from her own WhatsApp.
//
// Everything that decides is here, against a small repository interface (lib/followUpsRepo.ts is the Supabase one), so the tests
// drive it with an in-memory fake and no network.
//
// THE MARKETING-LAW RULE FOR THE NUDGES (Israeli communications law, section 30A, see lib/marketingConsent.js):
//   A nudge after the first contact encourages a booking, so it is treated as promotional: it carries the removal line, and
//   lib/whatsapp.js puts "פרסומת" first. It is prepared only when
//     - nobody asked to stop: no marketing opt-out on her card or lead, no "הסר" record (marketing_suppressions), no wa_auto_optouts;
//     - AND either she has explicit marketing consent (canMarket), or the conversation is hers: SHE contacted the business in the last
//       7 days (she called, or left her details in a lead form about this treatment). The 30A(c) "inquiry in the course of a
//       negotiation" path, kept narrow: at most two messages, the second the last, both about what she asked for, both approved by
//       the owner one by one, and both stop the moment she replies, books or asks to stop.
//   The automatic missed-call reply is NOT promotional: it answers the call she made, says nothing about prices or offers, and has
//   no removal line. It still never goes to someone who asked to stop.

import { israelClock, israelDayKey, sunsetOn, restEndsAt } from './shabbat.js';
import { canMarket, withMarketingFooter } from './marketingConsent.js';
import { firstName } from './clientPage.ts';
import { clinicName, CLINIC_FALLBACK } from './clinicName.ts';
import { followUpsOn } from './followUpsFlag.js';
import { isDemoTenantId } from './demoTenants.ts';
import { toWhatsAppNumber } from './phone.ts';
import { normalizeLeadStatus } from './leads/statuses.ts';
// Her notification for a due row, built with her owner tr() (the words live there, for scripts/i18n-extract.mjs).
import { followUpNotice } from './followUpsNotice.ts';

export type FollowUpKind = 'missed_call' | 'unanswered_message' | 'callback' | 'nudge_1' | 'nudge_2';
export type FollowUpStatus = 'open' | 'done' | 'dismissed' | 'sent' | 'queued' | 'failed';
export const KINDS: readonly FollowUpKind[] = ['missed_call', 'unanswered_message', 'callback', 'nudge_1', 'nudge_2'];

/** The message type of the automatic missed-call reply (lib/whatsapp.js sends it by itself, from her own number). */
export const MISSED_CALL_TYPE = 'missed_call_reply';
/** The message type of a nudge she approved. Not a utility type: it waits in her manual queue and leaves from her own phone. */
export const NUDGE_TYPE = 'followup_nudge';

export const HOUR_MS = 3600_000;
export const REPLY_COOLDOWN_MS = 12 * HOUR_MS;      // one automatic missed-call reply per phone per 12 hours
export const UNANSWERED_AFTER_MS = 3 * HOUR_MS;     // a client message unanswered this long goes on her list
export const NUDGE_1_AFTER_MS = 24 * HOUR_MS;
export const NUDGE_2_AFTER_MS = 72 * HOUR_MS;
export const INQUIRY_WINDOW_MS = 7 * 24 * HOUR_MS;  // an inquiry older than this is never nudged (and turning it on never nudges old leads)
export const WINDOW_START_HOUR = 8;
export const WINDOW_END_HOUR = 21;

export type FollowUpRow = {
  id: string;
  tenant_id: string;
  client_id: string | null;
  lead_id: string | null;
  phone: string;
  name: string | null;
  kind: FollowUpKind;
  status: FollowUpStatus;
  due_at: string;
  source_ref: string;
  message_preview: string | null;
  sent_at: string | null;
  created_at: string;
  closed_at: string | null;
  closed_reason: string | null;
  notified_at: string | null;
  send_status: string | null;
};
export type NewRow = Omit<FollowUpRow, 'id' | 'created_at' | 'closed_at' | 'closed_reason' | 'notified_at' | 'sent_at' | 'send_status'> & Partial<FollowUpRow>;

export type PersonCard = { id: string; name: string | null; marketing_consent?: boolean | null; marketing_opted_out_at?: string | null };
export type LeadRow = {
  id: string; name: string | null; phone: string | null; status: string | null; service_interest: string | null; source?: string | null;
  created_at: string | null; received_at?: string | null; converted_at?: string | null; first_appointment_id?: string | null;
  client_id?: string | null; marketing_opted_out_at?: string | null;
};
export type SettingsRow = {
  tenant_id: string;
  business_name?: string | null;
  business_phone?: string | null;
  automations?: unknown;
  feature_flags?: unknown;
};

export interface FollowUpRepo {
  /** Insert; a row that breaks the (tenant, kind, source_ref) unique key comes back as duplicate. */
  insert(row: NewRow): Promise<{ row: FollowUpRow | null; duplicate: boolean }>;
  /** Patch a row of this business, only while its status is one of `onlyIf` (when given). True when a row moved. */
  update(tenantId: string, id: string, patch: Partial<FollowUpRow>, onlyIf?: FollowUpStatus[]): Promise<boolean>;
  rows(tenantId: string, q: { statuses?: FollowUpStatus[]; kinds?: FollowUpKind[]; phone?: string; sinceIso?: string; refs?: string[] }): Promise<FollowUpRow[]>;
  get(tenantId: string, id: string): Promise<FollowUpRow | null>;
  /** The client card and the lead with this phone (any stored spelling), or null. */
  clientByPhone(tenantId: string, phone: string): Promise<PersonCard | null>;
  leadByPhone(tenantId: string, phone: string): Promise<PersonCard | null>;
  /** wa_auto_optouts or marketing_suppressions for this number (the card/lead opt-out dates are read separately). null = unreadable. */
  numberOptedOut(tenantId: string, phone: string): Promise<boolean | null>;
  /** Her own numbers: owner_phones (verified by SMS). */
  ownerPhones(tenantId: string): Promise<string[]>;
  /** An appointment for this person, made after `sinceIso` and not cancelled. */
  bookedSince(tenantId: string, phone: string, clientId: string | null, sinceIso: string): Promise<boolean>;
  /** She (the client) wrote to the business after `sinceIso` (whatsapp_inbound). */
  clientWroteSince(tenantId: string, phone: string, sinceIso: string): Promise<boolean>;
  /** A message to this phone left the business for real after `sinceIso` (whatsapp_messages 'sent'), excluding `exceptType`. */
  answeredSince(tenantId: string, phone: string, sinceIso: string, exceptType?: string): Promise<boolean>;
  /** Leads created since. */
  recentLeads(tenantId: string, sinceIso: string): Promise<LeadRow[]>;
  /** Her booking page path ('/slug' or '/book?t=...'). */
  bookingPath(tenantId: string): Promise<string>;
}

export type Send = (phone: string, message: string, options: Record<string, unknown>) => Promise<{ ok?: boolean; queued?: boolean; waLink?: string | null; reason?: string; demoBlocked?: boolean; error?: string }>;
export type Notify = (p: { tenantId: string; kind: 'followup_unanswered' | 'followup_callback'; title: string; body: string; whatsapp?: boolean; url?: string; build?: (t: (he: string, args?: Array<string | number>) => string) => { title: string; body: string } }) => Promise<unknown>;

// ── time ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Shabbat: from 20 minutes before Friday's sunset until it is out on Saturday night (lib/shabbat.js restEndsAt). */
export function isShabbat(now: Date): boolean {
  const { weekday } = israelClock(now);
  if (weekday === 6) return now.getTime() < restEndsAt(now).getTime();
  if (weekday === 5) return now.getTime() >= sunsetOn(israelDayKey(now)).getTime() - 20 * 60_000;
  return false;
}

/** 08:00-21:00 Israel time, and not Shabbat: when she is told about unanswered messages, and when nudges are prepared. */
export function inChaseWindow(now: Date): boolean {
  const { hour } = israelClock(now);
  return hour >= WINDOW_START_HOUR && hour < WINDOW_END_HOUR && !isShabbat(now);
}

/** Israel's wall-clock minute of the day. */
function israelMinute(now: Date): number {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const g = (t: string) => Number(p.find((x) => x.type === t)?.value || 0);
  return (g('hour') % 24) * 60 + g('minute');
}

/** The UTC moment of an Israel wall-clock time on an Israel day ('YYYY-MM-DD'). Handles summer and winter time. */
export function israelTimeToDate(dayKey: string, hour: number, minute = 0): Date {
  const [y, m, d] = dayKey.split('-').map(Number);
  const naive = Date.UTC(y, m - 1, d, hour, minute);
  // Israel is UTC+2 or +3: try both, keep the one whose wall clock reads back as asked.
  for (const off of [2, 3]) {
    const t = new Date(naive - off * HOUR_MS);
    if (israelDayKey(t) === dayKey && israelMinute(t) === hour * 60 + minute) return t;
  }
  return new Date(naive - 2 * HOUR_MS);
}

export type CallbackChoice = 'evening' | 'tomorrow' | 'week';
export const CALLBACK_CHOICES: readonly CallbackChoice[] = ['evening', 'tomorrow', 'week'];

/** When "תזכירי לי" fires: this evening (19:00, or in an hour when that has passed), tomorrow 10:00, or a week from today at 10:00. */
export function callbackDueAt(choice: CallbackChoice, now: Date): Date {
  if (choice === 'evening') {
    const at = israelTimeToDate(israelDayKey(now), 19, 0);
    return at.getTime() > now.getTime() + 15 * 60_000 ? at : new Date(now.getTime() + HOUR_MS);
  }
  if (choice === 'week') return israelTimeToDate(israelDayKey(now, 7), 10, 0);
  return israelTimeToDate(israelDayKey(now, 1), 10, 0);
}

// ── phones ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** GreenAPI chat id -> the local form the rest of the product stores ("0521234567"); other countries stay as digits. */
export function chatIdToPhone(chatId: unknown): string {
  const digits = String(chatId ?? '').replace(/@c\.us$/, '').replace(/\D/g, '');
  if (digits.startsWith('972')) return '0' + digits.slice(3);
  return digits;
}

/** One comparable form of a number (international digits), or '' when it is not a number. */
export function phoneKey(p: unknown): string {
  return toWhatsAppNumber(String(p ?? '')) || '';
}

/** The platform's own numbers: never answered, never chased. */
export function platformNumbers(env: Record<string, string | undefined>): string[] {
  return [env.NEXT_PUBLIC_SUPPORT_WHATSAPP, env.GREENAPI_CENTRAL_PHONE, env.KALMEA_WHATSAPP_NUMBER].map(phoneKey).filter(Boolean);
}

// ── the incoming call ────────────────────────────────────────────────────────────────────────────────────────────────────

/** GreenAPI's incomingCall statuses that mean nobody answered. 'offer' is the ring, 'pickUp' answered, 'hangUp' an answered call ending. */
export const UNANSWERED_CALL_STATUSES = new Set(['missed', 'declined', 'timeout']);

export type ParsedCall = { idInstance: string; idMessage: string; phone: string; status: string; unanswered: boolean; ownWid: string };

/**
 * GreenAPI's incomingCall webhook (sent when the instance setting incomingCallWebhook is 'yes'):
 *   { typeWebhook: 'incomingCall', instanceData: { idInstance, wid }, timestamp, from: '972521234567@c.us', status, idMessage }
 * null for anything else, a group, or a call without an id.
 */
export function parseIncomingCall(body: unknown): ParsedCall | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as { typeWebhook?: unknown; from?: unknown; idMessage?: unknown; status?: unknown; instanceData?: { idInstance?: unknown; wid?: unknown } };
  if (b.typeWebhook !== 'incomingCall') return null;
  const from = String(b.from ?? '').trim();
  const idMessage = String(b.idMessage ?? '').trim();
  if (!from.endsWith('@c.us') || !idMessage) return null;
  const phone = chatIdToPhone(from);
  if (!phoneKey(phone)) return null;
  const status = String(b.status ?? '').trim();
  return {
    idInstance: String(b.instanceData?.idInstance ?? '').trim(),
    idMessage: idMessage.slice(0, 200),
    phone,
    status,
    unanswered: UNANSWERED_CALL_STATUSES.has(status),
    ownWid: chatIdToPhone(b.instanceData?.wid),
  };
}

/** The automatic reply to a missed call, in her voice. */
export function missedCallText(o: { name?: string | null; clinic?: string | null; bookUrl: string }): string {
  const first = firstName(o.name);
  const clinic = String(o.clinic || '').trim();
  const sign = clinic && clinic !== CLINIC_FALLBACK ? `\n${clinic}` : '';
  return `היי${first ? ' ' + first : ''}, ראיתי שהתקשרת ולא הספקתי לענות 🌸 אפשר לקבוע כאן: ${o.bookUrl} או לכתוב לי מה צריך ואחזור אלייך${sign}`;
}

/** The two prepared nudges. Promotional after the first contact: the removal line is added (and "פרסומת" by the sender). */
export function nudgeText(kind: 'nudge_1' | 'nudge_2', o: { name?: string | null; service?: string | null; bookUrl: string; clinic?: string | null }): string {
  const first = firstName(o.name);
  const hi = `היי${first ? ' ' + first : ''}`;
  const service = String(o.service || '').trim();
  const clinic = String(o.clinic || '').trim();
  const sign = clinic && clinic !== CLINIC_FALLBACK ? `\n${clinic}` : '';
  const body = kind === 'nudge_1'
    ? `${hi}, רציתי לבדוק אם עוד מתאים לך לקבוע${service ? ` ${service}` : ''} 🌸\nאפשר לבחור זמן כאן: ${o.bookUrl}\nואם יש שאלה, אני כאן${sign}`
    : `${hi}, רק מזכירה בעדינות שאפשר לקבוע כאן: ${o.bookUrl} 🌸\nאם זה לא הזמן, הכל טוב, ואני כאן כשתרצי${sign}`;
  return withMarketingFooter(body);
}

const isoOf = (d: Date) => d.toISOString();

function settingsAutomations(s: SettingsRow | null | undefined): Record<string, unknown> {
  const a = s?.automations;
  return a && typeof a === 'object' && !Array.isArray(a) ? (a as Record<string, unknown>) : {};
}

/** Her own numbers: the instance's own number, her business phone, the alert phone she typed, and the one she verified. */
async function ownNumbers(repo: FollowUpRepo, settings: SettingsRow, extra: string[] = []): Promise<Set<string>> {
  const a = settingsAutomations(settings);
  let verified: string[] = [];
  try { verified = await repo.ownerPhones(settings.tenant_id); } catch { verified = []; }
  return new Set([settings.business_phone, a.owner_phone as string, ...verified, ...extra].map(phoneKey).filter(Boolean));
}

/** Did this person ask to stop (card, lead, "הסר" record, automatic-messages stop)? null = could not be read (treated as yes). */
export async function personOptedOut(repo: FollowUpRepo, tenantId: string, phone: string): Promise<{ out: boolean; client: PersonCard | null; lead: PersonCard | null }> {
  const [client, lead, num] = await Promise.all([
    repo.clientByPhone(tenantId, phone).catch(() => null),
    repo.leadByPhone(tenantId, phone).catch(() => null),
    repo.numberOptedOut(tenantId, phone).catch(() => null),
  ]);
  const out = num !== false || !!client?.marketing_opted_out_at || !!lead?.marketing_opted_out_at;
  return { out, client, lead };
}

export type CallOutcome =
  | { outcome: 'ignored'; reason: 'off' | 'not_a_call' | 'answered' | 'own_number' | 'demo' }
  | { outcome: 'duplicate' }
  | { outcome: 'recorded'; reply: 'sent' | 'queued' | 'failed' | 'paused' | 'opted_out' | 'cooldown' | 'skipped'; id: string };

/**
 * An incomingCall webhook for a business's OWN instance. Idempotent by GreenAPI's idMessage: the row's unique key
 * (tenant, 'missed_call', idMessage) refuses a second insert, and only the insert that won sends.
 */
export async function handleIncomingCall(o: {
  repo: FollowUpRepo; send: Send; body: unknown; settings: SettingsRow | null; now?: Date; env?: Record<string, string | undefined>; appUrl: string;
}): Promise<CallOutcome> {
  const now = o.now || new Date();
  const s = o.settings;
  if (!s || !followUpsOn(s)) return { outcome: 'ignored', reason: 'off' };
  if (isDemoTenantId(s.tenant_id)) return { outcome: 'ignored', reason: 'demo' };
  const call = parseIncomingCall(o.body);
  if (!call) return { outcome: 'ignored', reason: 'not_a_call' };
  if (!call.unanswered) return { outcome: 'ignored', reason: 'answered' };
  const key = phoneKey(call.phone);
  const mine = await ownNumbers(o.repo, s, [call.ownWid]);
  const platform = new Set(platformNumbers(o.env || process.env));
  if (mine.has(key) || platform.has(key)) return { outcome: 'ignored', reason: 'own_number' };

  const tenantId = s.tenant_id;
  const { out, client, lead } = await personOptedOut(o.repo, tenantId, call.phone);
  const name = client?.name || lead?.name || null;
  const ins = await o.repo.insert({
    tenant_id: tenantId, client_id: client?.id || null, lead_id: client ? null : lead?.id || null, phone: call.phone, name,
    kind: 'missed_call', status: 'open', due_at: isoOf(now), source_ref: call.idMessage, message_preview: null,
  });
  if (ins.duplicate || !ins.row) return { outcome: 'duplicate' };
  const row = ins.row;
  const mark = async (reply: string, patch: Partial<FollowUpRow> = {}) => { await o.repo.update(tenantId, row.id, { send_status: reply, ...patch }); };

  // At night and on Shabbat the reply still goes (she contacted us); only the nudges wait for the window.
  if (settingsAutomations(s).paused === true) { await mark('paused'); return { outcome: 'recorded', reply: 'paused', id: row.id }; }
  if (out) { await mark('opted_out'); return { outcome: 'recorded', reply: 'opted_out', id: row.id }; }
  const since = isoOf(new Date(now.getTime() - REPLY_COOLDOWN_MS));
  const earlier = (await o.repo.rows(tenantId, { kinds: ['missed_call'], phone: call.phone, sinceIso: since }))
    .filter((r) => r.id !== row.id && (r.send_status === 'sent' || r.send_status === 'queued'));
  if (earlier.length) { await mark('cooldown'); return { outcome: 'recorded', reply: 'cooldown', id: row.id }; }

  const path = await o.repo.bookingPath(tenantId);
  const bookUrl = `${o.appUrl.replace(/\/+$/, '')}${path}${path.includes('?') ? '&' : '?'}src=call`;
  const text = missedCallText({ name, clinic: clinicName(s), bookUrl });
  let r: Awaited<ReturnType<Send>>;
  try {
    r = await o.send(call.phone, text, { name: name || 'לקוחה', type: MISSED_CALL_TYPE, tenantId });
  } catch {
    r = { ok: false };
  }
  const reply = r?.ok ? 'sent' : r?.queued ? 'queued' : 'failed';
  await mark(reply, { message_preview: text.slice(0, 1000), ...(r?.ok ? { sent_at: isoOf(now) } : {}) });
  return { outcome: 'recorded', reply, id: row.id };
}

// ── her WhatsApp conversation ────────────────────────────────────────────────────────────────────────────────────────────

/**
 * A client wrote on her own number: one open 'unanswered_message' row per client, due in 3 hours. Nothing is told to anyone now;
 * the cron tells HER when it is due and she still has not answered. Never throws.
 */
export async function noteInboundMessage(o: { repo: FollowUpRepo; settings: SettingsRow | null; phone: string; name?: string | null; idMessage: string; now?: Date; env?: Record<string, string | undefined> }): Promise<'off' | 'exists' | 'created' | 'skipped'> {
  try {
    const s = o.settings;
    if (!s || !followUpsOn(s) || isDemoTenantId(s.tenant_id)) return 'off';
    const now = o.now || new Date();
    const key = phoneKey(o.phone);
    if (!key || !String(o.idMessage || '').trim()) return 'skipped';
    if ((await ownNumbers(o.repo, s)).has(key) || platformNumbers(o.env || process.env).includes(key)) return 'skipped';
    const open = await o.repo.rows(s.tenant_id, { kinds: ['unanswered_message'], statuses: ['open'], phone: o.phone });
    if (open.length) return 'exists';
    const client = await o.repo.clientByPhone(s.tenant_id, o.phone).catch(() => null);
    const lead = client ? null : await o.repo.leadByPhone(s.tenant_id, o.phone).catch(() => null);
    const ins = await o.repo.insert({
      tenant_id: s.tenant_id, client_id: client?.id || null, lead_id: lead?.id || null, phone: o.phone,
      name: client?.name || lead?.name || (String(o.name || '').trim().slice(0, 80) || null),
      kind: 'unanswered_message', status: 'open', due_at: isoOf(new Date(now.getTime() + UNANSWERED_AFTER_MS)),
      source_ref: String(o.idMessage).slice(0, 200), message_preview: null,
    });
    return ins.duplicate ? 'exists' : 'created';
  } catch (e) {
    console.error('[followUps] inbound note failed:', (e as Error)?.message || String(e));
    return 'skipped';
  }
}

/** She answered a client herself (outgoingMessageReceived on her own number): that client's open unanswered rows are done. */
export async function noteOwnerReply(o: { repo: FollowUpRepo; settings: SettingsRow | null; phone: string; now?: Date }): Promise<number> {
  try {
    const s = o.settings;
    if (!s || !followUpsOn(s)) return 0;
    const now = o.now || new Date();
    const open = await o.repo.rows(s.tenant_id, { kinds: ['unanswered_message'], statuses: ['open'], phone: o.phone });
    let n = 0;
    for (const r of open) if (await o.repo.update(s.tenant_id, r.id, { status: 'done', closed_at: isoOf(now), closed_reason: 'she_replied' }, ['open'])) n++;
    return n;
  } catch (e) {
    console.error('[followUps] owner reply note failed:', (e as Error)?.message || String(e));
    return 0;
  }
}

// ── the cron ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Is this lead an inquiry that may still be chased (not booked, not closed, not set aside)? */
export function leadChaseable(l: LeadRow): boolean {
  const st = normalizeLeadStatus(l.status);
  if (st !== 'new' && st !== 'in_progress') return false;
  if (l.converted_at || l.first_appointment_id || l.marketing_opted_out_at) return false;
  return !!phoneKey(l.phone);
}

const leadAt = (l: LeadRow) => {
  const raw = String(l.received_at || l.created_at || '');
  // leads.created_at is a timestamp WITHOUT a zone, written in UTC.
  const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(raw) ? raw : raw ? raw.replace(' ', 'T') + 'Z' : '');
  return Number.isFinite(t) ? t : NaN;
};

/**
 * May a nudge be PREPARED for this person (see the marketing-law rule at the top)? She contacted the business (that is what an origin
 * is), nobody asked to stop, and either consent or a fresh inquiry (within INQUIRY_WINDOW_MS).
 */
export function mayNudge(o: { optedOut: boolean; client: PersonCard | null; inquiryAt: number; now: Date }): { ok: boolean; basis: 'consent' | 'inquiry' | null } {
  if (o.optedOut) return { ok: false, basis: null };
  if (o.client && canMarket(o.client)) return { ok: true, basis: 'consent' };
  if (Number.isFinite(o.inquiryAt) && o.now.getTime() - o.inquiryAt <= INQUIRY_WINDOW_MS) return { ok: true, basis: 'inquiry' };
  return { ok: false, basis: null };
}

/** Which nudge is due for an inquiry made at `at`: none, the first (24h), or the last (72h). */
export function nudgeStage(at: number, now: Date): 'nudge_1' | 'nudge_2' | null {
  const age = now.getTime() - at;
  if (!Number.isFinite(age) || age > INQUIRY_WINDOW_MS) return null;
  if (age >= NUDGE_2_AFTER_MS) return 'nudge_2';
  if (age >= NUDGE_1_AFTER_MS) return 'nudge_1';
  return null;
}

type Origin = { ref: string; at: number; phone: string; name: string | null; clientId: string | null; leadId: string | null; service: string | null; originRow?: FollowUpRow };

export type RunResult = { status: 'off' | 'demo' | 'ok'; closed: number; notified: number; nudges: number };

/**
 * One business, every 15 minutes: close what is no longer needed (booked, replied, asked to stop, answered), tell her about what is
 * due (unanswered messages in the window, callbacks), and prepare the nudges. NOTHING is sent to a client here.
 */
export async function runTenant(o: { repo: FollowUpRepo; settings: SettingsRow | null; notify: Notify; now?: Date; appUrl: string }): Promise<RunResult> {
  const s = o.settings;
  const res: RunResult = { status: 'ok', closed: 0, notified: 0, nudges: 0 };
  if (!s || !followUpsOn(s)) return { ...res, status: 'off' };
  if (isDemoTenantId(s.tenant_id)) return { ...res, status: 'demo' };
  const now = o.now || new Date();
  const tenantId = s.tenant_id;
  const repo = o.repo;
  const close = async (r: FollowUpRow, status: FollowUpStatus, reason: string) => {
    if (await repo.update(tenantId, r.id, { status, closed_at: isoOf(now), closed_reason: reason }, ['open'])) res.closed++;
  };

  // 1. Close: a booking, a reply from her client, or a request to stop ends the chase.
  const open = await repo.rows(tenantId, { statuses: ['open'] });
  for (const r of open) {
    if (r.kind === 'callback') continue; // hers to close: she asked to be reminded
    const opt = await personOptedOut(repo, tenantId, r.phone);
    // A request to stop ends the prepared messages; a call or a message from her stays on the list (she reached out herself).
    if (opt.out && (r.kind === 'nudge_1' || r.kind === 'nudge_2')) { await close(r, 'dismissed', 'opted_out'); continue; }
    if (await repo.bookedSince(tenantId, r.phone, r.client_id || opt.client?.id || null, r.created_at)) { await close(r, 'done', 'booked'); continue; }
    if (r.kind === 'unanswered_message') {
      // A real message to her (her queue sent through the app, an automatic answer) counts as answered; the missed-call reply does not.
      if (await repo.answeredSince(tenantId, r.phone, r.created_at, MISSED_CALL_TYPE)) await close(r, 'done', 'answered');
      continue;
    }
    if ((r.kind === 'missed_call' || r.kind === 'nudge_1' || r.kind === 'nudge_2') && await clientRepliedSince(repo, tenantId, r.phone, r.created_at, r.id)) {
      await close(r, 'done', 'replied');
    }
  }

  // 2. Tell her what is due. Unanswered messages only inside the window; callbacks at the time she chose.
  const window = inChaseWindow(now);
  const due = (await repo.rows(tenantId, { statuses: ['open'], kinds: ['unanswered_message', 'callback'] }))
    .filter((r) => !r.notified_at && Date.parse(r.due_at) <= now.getTime());
  for (const r of due) {
    if (r.kind === 'unanswered_message' && !window) continue;
    // Claim first (notified_at), so two overlapping runs never tell her twice.
    if (!(await repo.update(tenantId, r.id, { notified_at: isoOf(now) }, ['open']))) continue;
    try {
      await o.notify({ tenantId, kind: r.kind === 'callback' ? 'followup_callback' : 'followup_unanswered', title: '', body: '', whatsapp: false, url: '/dashboard', build: (t) => followUpNotice(t, r) });
      res.notified++;
    } catch (e) {
      console.error('[followUps] notify failed:', (e as Error)?.message || String(e));
    }
  }

  // 3. Prepare nudges: only in the window, never while her automations are paused.
  if (!window || settingsAutomations(s).paused === true) return res;
  const since = isoOf(new Date(now.getTime() - INQUIRY_WINDOW_MS));
  const origins: Origin[] = [];
  for (const r of await repo.rows(tenantId, { kinds: ['missed_call'], sinceIso: since })) {
    if (r.status !== 'open') continue;
    origins.push({ ref: `call:${r.id}`, at: Date.parse(r.created_at), phone: r.phone, name: r.name, clientId: r.client_id, leadId: r.lead_id, service: null, originRow: r });
  }
  const seen = new Set(origins.map((x) => phoneKey(x.phone)));
  for (const l of await repo.recentLeads(tenantId, since)) {
    if (!leadChaseable(l) || seen.has(phoneKey(l.phone))) continue;
    seen.add(phoneKey(l.phone));
    origins.push({ ref: `lead:${l.id}`, at: leadAt(l), phone: String(l.phone), name: l.name, clientId: l.client_id || null, leadId: l.id, service: l.service_interest });
  }
  if (!origins.length) return res;
  const chain = await repo.rows(tenantId, { kinds: ['nudge_1', 'nudge_2'], refs: origins.map((x) => x.ref) });
  let path: string | null = null;
  for (const og of origins) {
    const stage = nudgeStage(og.at, now);
    if (!stage) continue;
    const mine = chain.filter((c) => c.source_ref === og.ref);
    // Her "לוותר" (or done) on any step ends the chain; the last nudge is prepared once.
    if (mine.some((c) => c.status === 'dismissed' || c.status === 'done')) continue;
    if (mine.some((c) => c.kind === stage)) continue;
    if (stage === 'nudge_1' && mine.length) continue;
    const startedIso = isoOf(new Date(og.at));
    if (await repo.bookedSince(tenantId, og.phone, og.clientId, startedIso)) continue;
    if (await clientRepliedSince(repo, tenantId, og.phone, startedIso, og.originRow?.id)) continue;
    const opt = await personOptedOut(repo, tenantId, og.phone);
    const may = mayNudge({ optedOut: opt.out, client: opt.client, inquiryAt: og.at, now });
    if (!may.ok) continue;
    if (path === null) path = await repo.bookingPath(tenantId);
    const bookUrl = `${o.appUrl.replace(/\/+$/, '')}${path}${path.includes('?') ? '&' : '?'}src=followup`;
    const name = opt.client?.name || og.name;
    const ins = await repo.insert({
      tenant_id: tenantId, client_id: og.clientId || opt.client?.id || null, lead_id: og.leadId, phone: og.phone, name,
      kind: stage, status: 'open', due_at: isoOf(now), source_ref: og.ref,
      message_preview: nudgeText(stage, { name, service: og.service, bookUrl, clinic: clinicName(s) }),
    });
    if (ins.duplicate) continue;
    res.nudges++;
    // The first nudge, still waiting for her when the last one is due, is replaced by it: one card per person.
    if (stage === 'nudge_2') for (const c of mine) if (c.kind === 'nudge_1' && c.status === 'open') await close(c, 'dismissed', 'superseded');
  }
  return res;
}

/** She (the client) wrote after `sinceIso`: an inbound message on record, or a newer unanswered-message row for her number. */
async function clientRepliedSince(repo: FollowUpRepo, tenantId: string, phone: string, sinceIso: string, exceptId?: string): Promise<boolean> {
  if (await repo.clientWroteSince(tenantId, phone, sinceIso)) return true;
  const rows = await repo.rows(tenantId, { kinds: ['unanswered_message'], phone, sinceIso });
  return rows.some((r) => r.id !== exceptId && Date.parse(r.created_at) > Date.parse(sinceIso));
}

// ── her list ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Most urgent first: a missed call, then an unanswered message, a due callback, the prepared nudges; older first within a kind. */
const RANK: Record<FollowUpKind, number> = { missed_call: 0, unanswered_message: 1, callback: 2, nudge_2: 3, nudge_1: 4 };
export function rankRows(rows: FollowUpRow[], now: Date): FollowUpRow[] {
  return rows
    .filter((r) => r.status === 'open' && Date.parse(r.due_at) <= now.getTime())
    .sort((a, b) => (RANK[a.kind] - RANK[b.kind]) || (Date.parse(a.created_at) - Date.parse(b.created_at)));
}

export async function listForOwner(o: { repo: FollowUpRepo; settings: SettingsRow | null; now?: Date }): Promise<{ on: boolean; rows: FollowUpRow[]; upcoming: number }> {
  const s = o.settings;
  if (!s || !followUpsOn(s) || isDemoTenantId(s.tenant_id)) return { on: false, rows: [], upcoming: 0 };
  const now = o.now || new Date();
  const all = await o.repo.rows(s.tenant_id, { statuses: ['open'] });
  const rows = rankRows(all, now).slice(0, 50);
  return { on: true, rows, upcoming: all.filter((r) => r.kind === 'callback' && Date.parse(r.due_at) > now.getTime()).length };
}

export type SendNudgeResult =
  | { status: 'off' | 'demo' | 'not_found' | 'not_a_nudge' | 'closed' | 'paused' | 'opted_out' | 'booked' | 'replied' | 'not_allowed' }
  | { status: 'sent' | 'queued' | 'failed'; waLink?: string | null };

/**
 * Her "שלחי" on a prepared nudge. Everything is checked again (it may have changed since the card loaded), then it goes through
 * sendWhatsApp as NUDGE_TYPE, which is never automatic: it waits in her manual queue with a wa.me link from her own phone.
 */
export async function sendNudge(o: { repo: FollowUpRepo; send: Send; settings: SettingsRow | null; id: string; now?: Date }): Promise<SendNudgeResult> {
  const s = o.settings;
  if (!s || !followUpsOn(s)) return { status: 'off' };
  if (isDemoTenantId(s.tenant_id)) return { status: 'demo' };
  const now = o.now || new Date();
  const tenantId = s.tenant_id;
  const row = await o.repo.get(tenantId, o.id);
  if (!row) return { status: 'not_found' };
  if (row.kind !== 'nudge_1' && row.kind !== 'nudge_2') return { status: 'not_a_nudge' };
  if (row.status !== 'open' || !row.message_preview) return { status: 'closed' };
  if (settingsAutomations(s).paused === true) return { status: 'paused' };
  const opt = await personOptedOut(o.repo, tenantId, row.phone);
  const closeAs = async (status: FollowUpStatus, reason: string) => { await o.repo.update(tenantId, row.id, { status, closed_at: isoOf(now), closed_reason: reason }, ['open']); };
  if (opt.out) { await closeAs('dismissed', 'opted_out'); return { status: 'opted_out' }; }
  if (await o.repo.bookedSince(tenantId, row.phone, row.client_id || opt.client?.id || null, row.created_at)) { await closeAs('done', 'booked'); return { status: 'booked' }; }
  if (await clientRepliedSince(o.repo, tenantId, row.phone, row.created_at)) { await closeAs('done', 'replied'); return { status: 'replied' }; }
  // The inquiry basis is re-read: a nudge prepared on a fresh inquiry may not go out once it is stale, unless she has consent.
  const may = mayNudge({ optedOut: false, client: opt.client, inquiryAt: Date.parse(row.created_at), now });
  if (!may.ok) return { status: 'not_allowed' };
  // Claim it, so a double tap sends once.
  if (!(await o.repo.update(tenantId, row.id, { status: 'queued', send_status: 'sending' }, ['open']))) return { status: 'closed' };
  let r: Awaited<ReturnType<Send>>;
  try {
    r = await o.send(row.phone, row.message_preview, { name: row.name || 'לקוחה', type: NUDGE_TYPE, tenantId });
  } catch {
    r = { ok: false };
  }
  const status: 'sent' | 'queued' | 'failed' = r?.ok ? 'sent' : r?.queued ? 'queued' : 'failed';
  await o.repo.update(tenantId, row.id, { status, send_status: status, sent_at: r?.ok ? isoOf(now) : null, closed_at: isoOf(now), closed_reason: `approved_${status}` });
  return { status, waLink: r?.waLink || null };
}

