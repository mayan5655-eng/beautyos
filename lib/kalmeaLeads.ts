// lib/kalmeaLeads.ts
//
// Leads for KALMEA ITSELF: a cosmetician who filled the Instant Form on Kalmea's own Facebook/Instagram ads (Page
// 1311273198744196). Not a business's client and not a row in any business's `leads` table: they are kept in
// public.kalmea_leads (supabase/migrations/pending/add_kalmea_leads_2026-12-21.sql), and the Facebook webhook hands
// them here BEFORE its per-business routing, so they never land in the owner's own clinic lead list (the Page is
// registered in facebook_pages under her clinic, from when she connected her Pages).
//
// What happens to one lead:
//   1. the webhook saves it once (leadgen_id is unique, so a redelivery from Meta is a no-op);
//   2. a WhatsApp message right away ("first"), in Hebrew or Arabic by the form it came from;
//   3. ~24 hours later one reminder, only if nobody signed up with that phone in the meantime.
//
// THE SENDING NUMBER (owner's decision, 2026-12-20). Never the central GreenAPI instance (GREENAPI_ID_INSTANCE): that
// number sends every business's reminders, and a block on it would stop them all. These messages go only from a
// SEPARATE GreenAPI instance set in KALMEA_LEADS_GREENAPI_* and only while KALMEA_LEADS_AUTOSEND=true. Until both are
// set, every lead is saved with first_status 'manual' and nothing is sent; she answers them by hand. An instance id
// equal to the central one is refused outright, whatever the switch says.
//
// Limits (owner's decision): at most KALMEA_LEADS_DAILY_CAP (default 20) messages a day for first+reminder together,
// one first message and one reminder per lead, never more. Nothing is sent between 21:00 and 08:00 Israel time: a
// lead that arrives at night is sent at the next hourly run after 08:00. A lead older than 3 days is never messaged
// automatically (she is answered by hand by then, or not at all).

import { toWhatsAppNumber, isReservedTestNumber } from './phone.ts'

export const KALMEA_LEADS_PAGE_ID_DEFAULT = '1311273198744196'
export const DEFAULT_DAILY_CAP = 20
export const QUIET_FROM_HOUR = 21 // 21:00 Israel: stop
export const QUIET_UNTIL_HOUR = 8 // 08:00 Israel: start
export const REMINDER_AFTER_MS = 24 * 60 * 60 * 1000
export const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000
export const MAX_FIRST_ATTEMPTS = 3
export const DEFAULT_GREENAPI_URL = 'https://api.green-api.com'
export const TABLE = 'kalmea_leads'

export type Env = Record<string, string | undefined>
export type Lang = 'he' | 'ar'

const s = (v: unknown) => String(v ?? '').trim()

export function kalmeaLeadsPageId(env: Env = process.env): string {
  return s(env.KALMEA_LEADS_PAGE_ID) || KALMEA_LEADS_PAGE_ID_DEFAULT
}

export type SenderConfig =
  | { ok: true; idInstance: string; apiToken: string; apiUrl: string }
  | { ok: false; reason: 'autosend-off' | 'no-instance' | 'same-as-central' }

/** The separate leads instance, or why there is none. Never the central GREENAPI_ID_INSTANCE. */
export function leadsSender(env: Env = process.env): SenderConfig {
  if (s(env.KALMEA_LEADS_AUTOSEND).toLowerCase() !== 'true') return { ok: false, reason: 'autosend-off' }
  const idInstance = s(env.KALMEA_LEADS_GREENAPI_ID_INSTANCE)
  const apiToken = s(env.KALMEA_LEADS_GREENAPI_API_TOKEN)
  if (!idInstance || !apiToken) return { ok: false, reason: 'no-instance' }
  const central = s(env.GREENAPI_ID_INSTANCE)
  if (central && central === idInstance) return { ok: false, reason: 'same-as-central' }
  return { ok: true, idInstance, apiToken, apiUrl: (s(env.KALMEA_LEADS_GREENAPI_API_URL) || DEFAULT_GREENAPI_URL).replace(/\/+$/, '') }
}

export function dailyCap(env: Env = process.env): number {
  const n = Number(env.KALMEA_LEADS_DAILY_CAP)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DEFAULT_DAILY_CAP
}

/** Israel-time hour (0-23) and calendar day (YYYY-MM-DD) of a moment. */
export function israelClock(at: Date): { hour: number; day: string } {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })
    .formatToParts(at)
  const get = (t: string) => parts.find((p) => p.type === t)?.value || ''
  return { hour: Number(get('hour')), day: `${get('year')}-${get('month')}-${get('day')}` }
}

export function inSendingHours(at: Date): boolean {
  const { hour } = israelClock(at)
  return hour >= QUIET_UNTIL_HOUR && hour < QUIET_FROM_HOUR
}

/** Start of the Israel calendar day that contains `at`, as an ISO instant (for "sent today" counts). */
export function israelDayStartIso(at: Date): string {
  // Walk back from `at` to the last moment whose Israel day differs; hour-granular is enough (DST shifts are whole hours).
  const { day } = israelClock(at)
  let t = at.getTime() - (at.getUTCMinutes() * 60 + at.getUTCSeconds()) * 1000 - at.getUTCMilliseconds()
  while (israelClock(new Date(t - 1)).day === day) t -= 60 * 60 * 1000
  return new Date(t).toISOString()
}

// ── who the lead is ─────────────────────────────────────────────────────────

/** "he" unless the form's tracking source or the form id says Arabic (leadform-ar, leadform-ar-wa, KALMEA_LEADS_AR_FORM_IDS). */
export function leadLang(o: { source?: unknown; formId?: unknown }, env: Env = process.env): Lang {
  const src = s(o.source).toLowerCase()
  if (/(^|[-_])ar($|[-_])/.test(src)) return 'ar'
  const arForms = s(env.KALMEA_LEADS_AR_FORM_IDS).split(/[\s,]+/).filter(Boolean)
  if (arForms.includes(s(o.formId))) return 'ar'
  return 'he'
}

/** The first word of what she typed as her name ("נופר כהן קוסמטיקאית..." -> "נופר"), or '' when nothing usable is left. */
export function firstName(full: unknown): string {
  const cleaned = s(full)
    .replace(/[\u0000-\u001f\u200e\u200f\u202a-\u202e]/g, ' ')
    .replace(/\S+@\S+/g, ' ')
    .replace(/[0-9+()<>{}\[\]*_#|\\/=~`"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const word = cleaned.split(' ')[0] || ''
  return word.slice(0, 20)
}

/** 9725XXXXXXXX for an Israeli mobile in any common shape (+972..., 05..., 5...), else whatever toWhatsAppNumber makes of it. */
export function leadPhone(raw: unknown): string | null {
  const n = toWhatsAppNumber(s(raw))
  if (!n) return null
  if (isReservedTestNumber(n)) return null
  return n
}

// ── the messages (owner's wording, 2026-12-20; Arabic shown to her before it goes live) ────────────────────────

export function firstMessage(name: string, lang: Lang): string {
  if (lang === 'ar') {
    const hi = name ? `مرحبا ${name}،` : 'مرحبا،'
    return `${hi} أنا معيان من Kalmea. شكراً إنك تركتي تفاصيلك. هاد الرابط للشهر الأول مجاناً، بدون بطاقة ائتمان: kalmea.app/ar. إذا علقتي بإشي أو بدك أفرجيكي كيف بيشتغل، بس ردّي عليّ هون.`
  }
  const hi = name ? `היי ${name},` : 'היי,'
  return `${hi} זאת מעיין מ־Kalmea. תודה שהשארת פרטים. הנה הקישור לחודש ראשון חינם, בלי כרטיס אשראי: kalmea.app. אם נתקעת במשהו או רוצה שאראה לך איך זה עובד, פשוט תעני לי כאן.`
}

export function reminderMessage(name: string, lang: Lang): string {
  if (lang === 'ar') {
    const hi = name ? `مرحبا ${name}،` : 'مرحبا،'
    return `${hi} بس حبيت أتأكد إنك ما علقتي بالتسجيل. بدك أساعدك تبلشي؟ إذا سجّلتي من قبل، تجاهلي هالرسالة.`
  }
  const hi = name ? `היי ${name},` : 'היי,'
  return `${hi} רק בודקת שלא נתקעת בהרשמה. רוצה שאעזור לך להתחיל? אם כבר נרשמת, אפשר להתעלם מההודעה הזו.`
}

// ── sending through the separate instance ──────────────────────────────────────────────────────────────────

export type SendResult = { ok: true; id: string | null } | { ok: false; error: string }
type Fetch = (url: string, init?: any) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>

export async function sendViaLeadsInstance(cfg: Extract<SenderConfig, { ok: true }>, phone: string, message: string, fetchImpl: Fetch = fetch as any): Promise<SendResult> {
  const url = `${cfg.apiUrl}/waInstance${cfg.idInstance}/sendMessage/${cfg.apiToken}`
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 10_000)
  try {
    const res = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chatId: `${phone}@c.us`, message }), signal: ctrl.signal })
    const text = await res.text()
    if (!res.ok) return { ok: false, error: `greenapi ${res.status}: ${text.slice(0, 200)}` }
    let id: string | null = null
    try { id = JSON.parse(text)?.idMessage ?? null } catch { /* not json */ }
    return { ok: true, id }
  } catch (e: any) {
    return { ok: false, error: `greenapi request failed: ${String(e?.name === 'AbortError' ? 'timeout' : e?.message || e).slice(0, 200)}` }
  } finally {
    clearTimeout(timer)
  }
}

// ── database ───────────────────────────────────────────────────────────────────────────────────────────────

type Db = { from: (t: string) => any }

export function isMissingTable(err: any): boolean {
  return !!err && (err.code === '42P01' || err.code === 'PGRST205' || /relation .* does not exist|Could not find the table/i.test(String(err.message || '')))
}

export const MISSING_TABLE_LOG = '[kalmea-leads] table kalmea_leads missing - run supabase/migrations/pending/add_kalmea_leads_2026-12-21.sql'

/** How many messages (first + reminder) went out since the start of today, Israel time. */
export async function sentToday(db: Db, now: Date): Promise<number> {
  const since = israelDayStartIso(now)
  const a = await db.from(TABLE).select('id', { count: 'exact', head: true }).gte('first_sent_at', since)
  const b = await db.from(TABLE).select('id', { count: 'exact', head: true }).gte('reminder_sent_at', since)
  if (a.error || b.error) throw new Error(`count failed: ${(a.error || b.error).message}`)
  return (a.count || 0) + (b.count || 0)
}

/** True when a business already signed up with this phone (settings.business_phone, saved at the "business details" step). */
export async function phoneSignedUp(db: Db, phone: string): Promise<boolean> {
  const tail = phone.slice(-7)
  const r = await db.from('settings').select('business_phone').ilike('business_phone', `%${tail.slice(0, 3)}%${tail.slice(3)}%`).limit(50)
  if (r.error) throw new Error(`signup lookup failed: ${r.error.message}`)
  return (r.data || []).some((row: any) => toWhatsAppNumber(row?.business_phone) === phone)
}

export type LeadRow = {
  id: string
  leadgen_id: string
  first_name: string | null
  phone_e164: string | null
  lang: Lang
  received_at: string
  first_status: string
  first_attempts: number
  first_sent_at: string | null
  reminder_status: string | null
}

export type IncomingLead = {
  leadgenId: string
  pageId: string
  formId: string | null
  adId: string | null
  createdTime: number | null
  fullName: string | null
  phoneRaw: string | null
  source: string | null
  interest: string | null
  platform: string | null
}

export type SaveResult = { status: 'saved'; row: LeadRow } | { status: 'duplicate' } | { status: 'table-missing' } | { status: 'error'; error: string }

export async function saveLead(db: Db, lead: IncomingLead, o: { now: Date; env?: Env }): Promise<SaveResult> {
  const env = o.env || process.env
  const phone = leadPhone(lead.phoneRaw)
  const sender = leadsSender(env)
  const row = {
    leadgen_id: lead.leadgenId,
    page_id: lead.pageId,
    form_id: lead.formId,
    ad_id: lead.adId,
    full_name: s(lead.fullName).slice(0, 120) || null,
    first_name: firstName(lead.fullName) || null,
    phone_e164: phone,
    lang: leadLang({ source: lead.source, formId: lead.formId }, env),
    interest: s(lead.interest).slice(0, 40) || null,
    source: s(lead.source).slice(0, 60) || null,
    platform: s(lead.platform).slice(0, 20) || null,
    received_at: new Date(lead.createdTime ? lead.createdTime * 1000 : o.now.getTime()).toISOString(),
    first_status: !phone ? 'skipped_invalid_phone' : sender.ok ? 'pending' : 'manual',
    first_error: sender.ok ? null : sender.reason,
  }
  const r = await db.from(TABLE).insert(row).select('id, leadgen_id, first_name, phone_e164, lang, received_at, first_status, first_attempts, first_sent_at, reminder_status').maybeSingle()
  if (r.error) {
    if (r.error.code === '23505') return { status: 'duplicate' }
    if (isMissingTable(r.error)) return { status: 'table-missing' }
    return { status: 'error', error: `${r.error.code || ''} ${r.error.message}`.trim() }
  }
  return { status: 'saved', row: r.data as LeadRow }
}

export type StepOutcome = 'sent' | 'failed' | 'skipped' | 'deferred' | 'capped' | 'off'

/** The first message for one saved lead, if it may go now. Updates the row; never throws. */
export async function sendFirst(db: Db, row: LeadRow, o: { now: Date; env?: Env; fetchImpl?: Fetch }): Promise<StepOutcome> {
  const env = o.env || process.env
  const tag = `[kalmea-leads] first ${row.leadgen_id}:`
  try {
    const sender = leadsSender(env)
    if (!sender.ok) { console.log(tag, 'not sent -', sender.reason); return 'off' }
    if (!row.phone_e164) { console.log(tag, 'skipped - no valid phone'); return 'skipped' }
    if (!['pending', 'failed'].includes(row.first_status)) return 'skipped'
    if ((row.first_attempts || 0) >= MAX_FIRST_ATTEMPTS) { console.log(tag, 'gave up after', row.first_attempts, 'attempts'); return 'skipped' }
    if (o.now.getTime() - new Date(row.received_at).getTime() > MAX_AGE_MS) {
      await db.from(TABLE).update({ first_status: 'expired' }).eq('id', row.id)
      console.log(tag, 'too old for an automatic message - left for her'); return 'skipped'
    }
    if (!inSendingHours(o.now)) { console.log(tag, 'deferred - quiet hours'); return 'deferred' }
    if (await sentToday(db, o.now) >= dailyCap(env)) { console.log(tag, 'deferred - daily cap reached'); return 'capped' }
    if (await phoneSignedUp(db, row.phone_e164)) {
      await db.from(TABLE).update({ first_status: 'skipped_signed_up', reminder_status: 'skipped_signed_up' }).eq('id', row.id)
      console.log(tag, 'skipped - already signed up'); return 'skipped'
    }
    // Claim the row first (only if still pending/failed with the same attempt count), so two runs never both send.
    const claim = await db.from(TABLE).update({ first_status: 'sending', first_attempts: (row.first_attempts || 0) + 1 })
      .eq('id', row.id).in('first_status', ['pending', 'failed']).eq('first_attempts', row.first_attempts || 0).select('id')
    if (claim.error || !claim.data?.length) { console.log(tag, 'skipped - claimed elsewhere', claim.error?.message || ''); return 'skipped' }
    const res = await sendViaLeadsInstance(sender, row.phone_e164, firstMessage(row.first_name || '', row.lang), o.fetchImpl)
    if (res.ok) {
      await db.from(TABLE).update({ first_status: 'sent', first_sent_at: o.now.toISOString(), first_message_id: res.id, first_error: null }).eq('id', row.id)
      console.log(tag, 'sent'); return 'sent'
    }
    await db.from(TABLE).update({ first_status: 'failed', first_error: res.error }).eq('id', row.id)
    console.error(tag, 'FAILED -', res.error); return 'failed'
  } catch (e: any) {
    console.error(tag, 'THREW -', e?.message || e); return 'failed'
  }
}

/** The one reminder, ~24h after the first message, only if she has not signed up. Updates the row; never throws. */
export async function sendReminder(db: Db, row: LeadRow, o: { now: Date; env?: Env; fetchImpl?: Fetch }): Promise<StepOutcome> {
  const env = o.env || process.env
  const tag = `[kalmea-leads] reminder ${row.leadgen_id}:`
  try {
    const sender = leadsSender(env)
    if (!sender.ok) return 'off'
    if (row.first_status !== 'sent' || !row.first_sent_at || row.reminder_status || !row.phone_e164) return 'skipped'
    const since = o.now.getTime() - new Date(row.first_sent_at).getTime()
    if (since < REMINDER_AFTER_MS) return 'skipped'
    if (since > MAX_AGE_MS) {
      await db.from(TABLE).update({ reminder_status: 'expired' }).eq('id', row.id)
      console.log(tag, 'too late for a reminder'); return 'skipped'
    }
    if (!inSendingHours(o.now)) return 'deferred'
    if (await phoneSignedUp(db, row.phone_e164)) {
      await db.from(TABLE).update({ reminder_status: 'skipped_signed_up' }).eq('id', row.id)
      console.log(tag, 'skipped - signed up'); return 'skipped'
    }
    if (await sentToday(db, o.now) >= dailyCap(env)) { console.log(tag, 'deferred - daily cap reached'); return 'capped' }
    const claim = await db.from(TABLE).update({ reminder_status: 'sending' }).eq('id', row.id).is('reminder_status', null).select('id')
    if (claim.error || !claim.data?.length) return 'skipped'
    const res = await sendViaLeadsInstance(sender, row.phone_e164, reminderMessage(row.first_name || '', row.lang), o.fetchImpl)
    if (res.ok) {
      await db.from(TABLE).update({ reminder_status: 'sent', reminder_sent_at: o.now.toISOString(), reminder_error: null }).eq('id', row.id)
      console.log(tag, 'sent'); return 'sent'
    }
    // One reminder only: a failed one is not retried.
    await db.from(TABLE).update({ reminder_status: 'failed', reminder_error: res.error }).eq('id', row.id)
    console.error(tag, 'FAILED -', res.error); return 'failed'
  } catch (e: any) {
    console.error(tag, 'THREW -', e?.message || e); return 'failed'
  }
}

const ROW_COLS = 'id, leadgen_id, first_name, phone_e164, lang, received_at, first_status, first_attempts, first_sent_at, reminder_status'

/** The hourly job: first messages that waited (night, cap, a failed try) and the due reminders. */
export async function runDue(db: Db, o: { now: Date; env?: Env; fetchImpl?: Fetch }) {
  const out = { first: {} as Record<string, number>, reminder: {} as Record<string, number>, note: '' }
  const sender = leadsSender(o.env || process.env)
  if (!sender.ok) { out.note = sender.reason; console.log('[kalmea-leads] run: nothing sent -', sender.reason); return out }
  const oldest = new Date(o.now.getTime() - MAX_AGE_MS - 24 * 60 * 60 * 1000).toISOString()
  const firsts = await db.from(TABLE).select(ROW_COLS).in('first_status', ['pending', 'failed']).gte('received_at', oldest).order('received_at', { ascending: true }).limit(50)
  if (firsts.error) {
    if (isMissingTable(firsts.error)) { console.error(MISSING_TABLE_LOG); out.note = 'table-missing'; return out }
    throw new Error(firsts.error.message)
  }
  for (const row of firsts.data || []) {
    const r = await sendFirst(db, row as LeadRow, o)
    out.first[r] = (out.first[r] || 0) + 1
    if (r === 'capped' || r === 'deferred') break
  }
  const dueBefore = new Date(o.now.getTime() - REMINDER_AFTER_MS).toISOString()
  const rems = await db.from(TABLE).select(ROW_COLS).eq('first_status', 'sent').is('reminder_status', null).lte('first_sent_at', dueBefore).order('first_sent_at', { ascending: true }).limit(50)
  if (rems.error) throw new Error(rems.error.message)
  for (const row of rems.data || []) {
    const r = await sendReminder(db, row as LeadRow, o)
    out.reminder[r] = (out.reminder[r] || 0) + 1
    if (r === 'capped' || r === 'deferred') break
  }
  console.log('[kalmea-leads] run:', JSON.stringify(out))
  return out
}
