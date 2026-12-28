// lib/trialNudges.ts
//
// Which in-app nudge, if any, belongs on this day of the trial. Three of them, and nothing else:
//   day 1   -> send the booking link to one client (the first value)
//   day 10  -> here is what your month looks like, record the first payment
//   day 23  -> the trial ends soon, here is what you built and the regular price
//
// In-app only: a card she can dismiss. No WhatsApp and no email, ever, from here (owner decision 2026-10-18).
// Pure functions, so the days can be tested at any date. Days are counted in Israel's calendar (Asia/Jerusalem), because "day 1" is
// the day she signed up as she lives it, not as UTC sees it.

// The same price line as the urgent banner the next day: the day-23 note said 499 and the banner said 349 (2026-11-02 audit).
import { priceLineText } from './planCopyOwner.ts'
import { tr } from "./i18n/tr.ts";

export type NudgeKey = 'day1' | 'day10' | 'day23'

/** The first day of each nudge, and how many days it stays visible so a busy week does not skip it. */
export const NUDGE_DAYS: Array<{ key: NudgeKey; day: number; visibleDays: number }> = [
  { key: 'day1', day: 1, visibleDays: 2 },
  { key: 'day10', day: 10, visibleDays: 2 },
  { key: 'day23', day: 23, visibleDays: 2 },
]

const jerusalemYmd = (d: Date): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)

/** 1 on the day the trial started, 2 the next calendar day (Israel time), and so on. null when the start is unknown. */
export function trialDayNumber(trialStartedAt: Date | string | null | undefined, now: Date = new Date()): number | null {
  if (!trialStartedAt) return null
  const start = trialStartedAt instanceof Date ? trialStartedAt : new Date(trialStartedAt)
  if (Number.isNaN(start.getTime())) return null
  const a = Date.parse(jerusalemYmd(start) + 'T00:00:00Z')
  const b = Date.parse(jerusalemYmd(now) + 'T00:00:00Z')
  return Math.floor((b - a) / 86_400_000) + 1
}

export interface NudgeInput {
  /** The effective plan status (lib/planState): only a live trial is ever nudged. */
  status: string | null | undefined
  trialStartedAt: Date | string | null | undefined
  now?: Date
}

/** The nudge for today, or null. A paying, blocked or undated tenant never gets one. */
export function pickTrialNudge(input: NudgeInput): { key: NudgeKey; day: number } | null {
  if (input.status !== 'trial') return null
  const day = trialDayNumber(input.trialStartedAt, input.now)
  if (day === null || day < 1) return null
  for (const n of NUDGE_DAYS) {
    if (day >= n.day && day < n.day + n.visibleDays) return { key: n.key, day }
  }
  return null
}

// Counted phrases, in her language (lib/i18n/tr.ts): each whole phrase is a key, with the number as {0}.
const apptsInBook = (n: number) => (n === 1 ? tr('תור אחד ביומן') : tr('{0} תורים ביומן', [n]))
const apptsText = (n: number) => (n === 1 ? tr('תור אחד') : tr('{0} תורים', [n]))
const clientsText = (n: number) => (n === 1 ? tr('לקוחה אחת') : tr('{0} לקוחות', [n]))

export interface NudgeCopy {
  title: string
  body: string
  /** What the button does: the component maps this to a real action. */
  action: 'copy_link' | 'open_cashier' | 'contact'
  actionLabel: string
}

export function nudgeCopy(key: NudgeKey, counts: { appointments: number; clients: number }): NudgeCopy {
  const appts = Math.max(0, Math.floor(counts.appointments || 0))
  const clients = Math.max(0, Math.floor(counts.clients || 0))
  if (key === 'day1') {
    // The first booking can arrive on day 1 (the new-tenant walk got one within minutes). Then "get your first
    // booking" is stale advice on every screen: congratulate, and ask for the next one instead.
    if (appts > 0) {
      return {
        title: tr("התור הראשון כבר ביומן 🌸"),
        body: tr("איזו התחלה! עכשיו שלחי את הקישור לקביעת תור לעוד לקוחה או שתיים, וככה היומן מתמלא בלי להרים טלפון."),
        action: 'copy_link',
        actionLabel: tr("העתקת הקישור לקביעת תור"),
      }
    }
    return {
      title: tr("היום הראשון שלך בקלמיה"),
      body: tr("הצעד הכי שווה עכשיו: לשלוח ללקוחה אחת את הקישור לקביעת תור, אפשר להדביק אותו בוואטסאפ. כך תקבלי את התור הראשון בלי להרים טלפון."),
      action: 'copy_link',
      actionLabel: tr("העתקת הקישור לקביעת תור"),
    }
  }
  if (key === 'day10') {
    // An empty calendar has nothing to charge: send her to the first booking, not to the cashier.
    if (appts === 0) {
      return {
        title: tr("עברו 10 ימים. היומן עוד ריק"),
        body: tr("עוד אין תורים ביומן. שלחי את הקישור לקביעת תור ללקוחה אחת, והתור הראשון ייכנס לבד."),
        action: 'copy_link',
        actionLabel: tr("העתקת הקישור לקביעת תור"),
      }
    }
    return {
      title: tr("עברו 10 ימים. ככה נראה החודש שלך עד עכשיו"),
      body: tr("{0}, {1}. כדאי לרשום עכשיו את התשלום הראשון, כדי לראות את ההכנסות שלך מסודרות.", [apptsInBook(appts), clients === 0 ? tr('עוד אין לקוחות') : clientsText(clients)]),
      action: 'open_cashier',
      actionLabel: tr("פתיחת הקופה"),
    }
  }
  return {
    title: tr("תקופת ההתנסות מסתיימת בקרוב"),
    body: tr("{0} {1} כתבי לנו ונסגור את זה בקלות. כל מה שיצרת נשאר שלך.", [appts === 0 && clients === 0 ? tr('עוד לא קבענו תורים יחד, ואפשר להתחיל מהקישור לקביעת תור שלך.') : clients === 0 ? tr('עד עכשיו יש לך {0}, ועוד אין לקוחות.', [apptsText(appts)]) : tr('עד עכשיו יש לך {0}, {1}.', [apptsText(appts), clientsText(clients)]), priceLineText()]),
    action: 'contact',
    actionLabel: tr("לדבר איתנו"),
  }
}

/** localStorage key for "she closed this one". Per business, so two accounts on one phone do not hide each other's. */
export const nudgeStorageKey = (tenantId: string | null | undefined, key: NudgeKey): string => `kalmea_nudge_${tenantId || 'x'}_${key}`
