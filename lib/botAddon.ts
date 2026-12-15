// lib/botAddon.ts
//
// The WhatsApp bot as a paid monthly add-on (lib/pricing.ts BOT_ADDON, 149 ₪). Pure rules, shared by the server (who may connect, who the
// bot answers for, what the purchase screen shows) and tested without a database (test-bot-addon.ts).
//
// One row per business in billing_recurring_addons (add_bot_addon_2026-12-13.sql):
//   active    paid through current_period_end, renewed by the daily billing run (lib/billing/service.ts renewBotAddons)
//   canceled  she canceled: the bot keeps working until current_period_end, then stops; nothing more is charged
//   lapsed    a renewal was declined: the bot stopped, she can turn it on again (a new charge, a new month)
// The pilot list (BOT_CONNECT_TENANTS) needs no row and pays nothing.

export type BotAddonStatus = 'active' | 'canceled' | 'lapsed';
export type BotAddonRow = { tenant_id: string; addon: 'bot'; status: BotAddonStatus; price: number; current_period_end: string; started_at?: string | null; canceled_at?: string | null };

/** Israel calendar date, YYYY-MM-DD. Periods are whole days. */
export function israelDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** The same day next month (31 Jan -> 28/29 Feb). */
export function nextMonthDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); // days in the next month
  const t = new Date(Date.UTC(y, m, Math.min(d, last)));
  return t.toISOString().slice(0, 10);
}

/** Paid for today: the bot may answer and she may connect a number. */
export function botAddonPaid(row: BotAddonRow | null | undefined, today: string): boolean {
  return !!row && (row.status === 'active' || row.status === 'canceled') && String(row.current_period_end) > today;
}

/** She once paid and it ran out (lapsed, or canceled past its end). Only this turns a connected bot off; no row never does. */
export function botAddonExpired(row: BotAddonRow | null | undefined, today: string): boolean {
  return !!row && !botAddonPaid(row, today);
}

/** What the purchase screen shows. */
export type BotAddonView = 'offer' | 'active' | 'canceled' | 'lapsed';
export function botAddonView(row: BotAddonRow | null | undefined, today: string): BotAddonView {
  if (!row) return 'offer';
  if (botAddonPaid(row, today)) return row.status === 'canceled' ? 'canceled' : 'active';
  return row.status === 'lapsed' ? 'lapsed' : 'offer';
}

/** "13.01.2027", the way the app writes a date. */
export function dateHe(ymd: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd || ''));
  return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
}
