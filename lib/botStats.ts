// lib/botStats.ts
//
// What the WhatsApp bot did for her this month, for the home card (app/BotResultsCard.jsx; owner 2026-12-13, "the bot pays for itself").
// Only what is really recorded: the bot's replies (whatsapp_messages type ai_agent_reply) and the clients they were for. Nothing here
// claims a booking the bot made: no booking is tagged with the bot today, and a guessed number would be a promise.
export type BotReplyRow = { recipient_phone: string | null; status: string | null };
export type BotMonthStats = { replies: number; clients: number; waiting: number };

export function botMonthStats(rows: readonly BotReplyRow[]): BotMonthStats {
  const phones = new Set<string>();
  let replies = 0;
  let waiting = 0;
  for (const r of rows) {
    if (r.status === 'dismissed' || r.status === 'failed') continue; // she threw it away, or it never went
    replies++;
    if (r.status === 'pending_manual') waiting++;
    const p = String(r.recipient_phone || '').replace(/\D/g, '');
    if (p) phones.add(p);
  }
  return { replies, clients: phones.size, waiting };
}

/** The first moment of this Israel calendar month, as an ISO time (Israel is UTC+2 or +3; the earlier one never drops a reply). */
export function monthStartIso(now: Date = new Date()): string {
  const ym = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit' }).format(now).slice(0, 7);
  return new Date(`${ym}-01T00:00:00+03:00`).toISOString();
}

export type BotBookingRow = { confirmation_status?: string | null };

/** Bookings made through the bot's links this month; a cancelled one does not count. */
export function botBookings(rows: readonly BotBookingRow[]): number {
  return rows.filter((r) => r && r.confirmation_status !== 'cancelled').length;
}
