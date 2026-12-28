// lib/bookingFlood.js
//
// The public booking page's cap, counted in the DATABASE (2026-12-27 audit HI-07). The limits in lib/rateLimit.ts live in each
// serverless instance's memory, so a spread-out script could still fill a solo business's calendar with fake bookings, each one
// sending a WhatsApp to a stranger's number. These two counts read what is already stored, so every instance sees the same number:
//   per phone     the active future bookings this number made itself at this business (a real client holds one or two)
//   per business  the bookings made through her link in the last hour (a solo business does not get 20 in one hour)
// A read that fails lets the booking through: a database hiccup must never cost her a real client.

export const MAX_ACTIVE_PER_PHONE = 5;
export const MAX_PER_BUSINESS_HOUR = 20;

export const FLOOD_PHONE_HE = "יש לך כבר כמה תורים פתוחים אצלנו. לתור נוסף או לשינוי, אפשר לכתוב לעסק ישירות.";
export const FLOOD_BUSINESS_HE = "נכנסו הרבה הזמנות בזמן קצר, אז ההזמנה דרך הקישור נעצרה לרגע. אפשר לנסות שוב מאוחר יותר או לכתוב לעסק ישירות.";

/** @returns {Promise<{ ok: true } | { ok: false, reason: "phone" | "business", error: string }>} */
export async function checkBookingFlood(db, { tenantId, phone, today, now = Date.now() }) {
  try {
    if (phone) {
      const { count, error } = await db.from("appointments").select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId).eq("self_booked", true).eq("client_phone", phone)
        .gte("date", today).neq("confirmation_status", "cancelled");
      if (!error && (count || 0) >= MAX_ACTIVE_PER_PHONE) return { ok: false, reason: "phone", error: FLOOD_PHONE_HE };
    }
    const since = new Date(now - 60 * 60_000).toISOString();
    const { count, error } = await db.from("appointments").select("id", { count: "exact", head: true })
      .eq("tenant_id", tenantId).eq("self_booked", true).gte("created_at", since);
    if (!error && (count || 0) >= MAX_PER_BUSINESS_HOUR) return { ok: false, reason: "business", error: FLOOD_BUSINESS_HE };
  } catch (e) {
    console.error("[bookingFlood] count failed, letting the booking through:", e?.message || String(e));
  }
  return { ok: true };
}
