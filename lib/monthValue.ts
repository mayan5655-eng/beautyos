// lib/monthValue.ts
//
// "מה קלמיה עשתה בשבילך החודש": the value a month of Kalmea brought her, counted only from what the app actually recorded.
// Pure, so the home card and its test share one definition. Nothing is estimated: no "hours saved", no projected money.
//
//   bookedOnline    appointments a client booked herself through the booking page (appointments.self_booked), not cancelled
//   onlineRevenue   what was paid (non-voided receipts) for those appointments
//   confirmed       appointments the client confirmed from the WhatsApp confirmation (confirmation_sent + confirmed)
//   newClients      client cards created this month
//   filled          freed slots (a cancellation) that a client took again through an offer link this month: distinct slots with a
//                   claimed slot_offers row (the smart waitlist's "wl" offers and her own offer from the calendar alike). Read by
//                   app/api/month-value/route.js, counted by filledSlots below. Zero, or not read, shows nothing.
//
// Month = the calendar month of `now` in the app's own YYYY-MM-DD dates (appointments.date), and created_at's first 10 chars.

export type MonthValueAppt = { id?: unknown; date?: string | null; self_booked?: unknown; confirmation_status?: unknown; confirmation_sent?: unknown };
export type MonthValueReceipt = { appointment_id?: unknown; amount?: unknown; voided?: unknown };
export type MonthValueClient = { created_at?: string | null };

export type MonthValue = { bookedOnline: number; onlineRevenue: number; confirmed: number; newClients: number; filled?: number };
export type MonthValueOffer = { slot_date?: string | null; slot_start_minute?: unknown; slot_hour?: unknown; status?: unknown; claimed_at?: unknown };

/** Distinct slots in `month` ('YYYY-MM') that a client claimed from an offer. A cancelled row (the send failed) never counts. */
export function filledSlots(rows: MonthValueOffer[], month: string): number {
  const slots = new Set<string>();
  for (const r of rows || []) {
    if (!r || r.status === 'cancelled' || monthKey(r.slot_date) !== month) continue;
    if (r.status !== 'claimed' && !r.claimed_at) continue;
    const minute = r.slot_start_minute != null ? Number(r.slot_start_minute) : r.slot_hour != null ? Number(r.slot_hour) * 60 : NaN;
    slots.add(`${r.slot_date}|${Number.isFinite(minute) ? minute : ''}`);
  }
  return slots.size;
}

const monthKey = (iso: string | null | undefined) => String(iso || '').slice(0, 7);

// throughDay: count only days 1..throughDay of the month (a fair "same days last month" against a month still in progress).
export function monthValue(o: { appointments: MonthValueAppt[]; receipts: MonthValueReceipt[]; clients: MonthValueClient[]; month: string; throughDay?: number }): MonthValue {
  const m = o.month; // 'YYYY-MM'
  const inDays = (s: string | null | undefined) => !o.throughDay || Number(String(s || '').slice(8, 10)) <= o.throughDay;
  const online = new Set<string>();
  let bookedOnline = 0;
  let confirmed = 0;
  for (const a of o.appointments || []) {
    if (monthKey(a.date) !== m || !inDays(a.date) || a.confirmation_status === 'cancelled') continue;
    if (a.self_booked === true) { bookedOnline++; online.add(String(a.id ?? '')); }
    if (a.confirmation_sent === true && a.confirmation_status === 'confirmed') confirmed++;
  }
  let onlineRevenue = 0;
  for (const r of o.receipts || []) {
    if (r.voided) continue;
    const id = String(r.appointment_id ?? '');
    if (id && online.has(id)) onlineRevenue += Number(r.amount) || 0;
  }
  let newClients = 0;
  for (const c of o.clients || []) if (monthKey(c.created_at) === m && inDays(c.created_at)) newClients++;
  return { bookedOnline, onlineRevenue: Math.round(onlineRevenue), confirmed, newClients };
}

/** 'YYYY-MM' for a Date, in its local calendar (the app's dates are local YYYY-MM-DD). */
export function monthOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** 'YYYY-MM' of the month before. */
export function prevMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/** The card's lines, only the ones with something to say. Empty means the card is not shown at all.
 *  prev (optional): the same days of last month; each line then carries `was`, last month's figure, when it differs. */
export function monthValueLines(v: MonthValue, prev?: MonthValue): Array<{ key: string; big: string; text: string; was?: string }> {
  const out: Array<{ key: string; big: string; text: string; was?: string }> = [];
  // First: a cancellation that became a booking again is the money she would otherwise have lost.
  if ((v.filled || 0) > 0) out.push({ key: 'filled', big: String(v.filled), text: v.filled === 1 ? 'תור שהתבטל ונתפס מחדש' : 'תורים שהתבטלו ונתפסו מחדש' });
  if (v.bookedOnline > 0) {
    out.push({
      key: 'online',
      big: String(v.bookedOnline),
      text: v.bookedOnline === 1 ? 'תור שלקוחה קבעה לבד דרך הקישור' : 'תורים שלקוחות קבעו לבד דרך הקישור',
    });
    if (v.onlineRevenue > 0) out.push({ key: 'revenue', big: `₪${v.onlineRevenue.toLocaleString('he-IL')}`, text: 'שולמו על התורים האלה' });
  }
  if (v.confirmed > 0) out.push({ key: 'confirmed', big: String(v.confirmed), text: v.confirmed === 1 ? 'לקוחה אישרה הגעה בוואטסאפ' : 'לקוחות אישרו הגעה בוואטסאפ' });
  if (v.newClients > 0) out.push({ key: 'new', big: String(v.newClients), text: v.newClients === 1 ? 'לקוחה חדשה נוספה' : 'לקוחות חדשות נוספו' });
  if (prev) {
    const before: Record<string, number> = { online: prev.bookedOnline, revenue: prev.onlineRevenue, confirmed: prev.confirmed, new: prev.newClients };
    const now: Record<string, number> = { online: v.bookedOnline, revenue: v.onlineRevenue, confirmed: v.confirmed, new: v.newClients };
    for (const l of out) {
      const b = before[l.key];
      if (b === undefined || b === now[l.key]) continue;
      l.was = l.key === 'revenue' ? `₪${b.toLocaleString('he-IL')}` : String(b);
    }
  }
  return out;
}
