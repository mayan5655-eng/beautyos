// lib/bookingRequestId.js
//
// Idempotency for the public booking (2026-12-27 audit MD-02). The booking page makes one id per booking attempt (crypto.randomUUID) and
// sends the SAME id again when it retries after a lost answer. The route stores it on the appointment (appointments.client_request_id,
// unique per business: supabase/migrations/appointments_client_request_id_2026-12-27.sql) and answers a repeat with the appointment the
// first request already made, instead of "that time was just taken" for the client's own booking, or a second booking.
//
// Until that migration runs the column is missing: the lookup finds nothing and the insert is retried without the column, so booking works
// exactly as before (no idempotency, nothing refused).
import { isMissingColumnError, missingColumnName } from "./pgError.ts";

export const REQUEST_ID_COLUMN = "client_request_id";

/** The id as sent, or null when it is absent or not the shape the page sends (8-64 of hex digits and dashes). */
export function cleanRequestId(raw) {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase();
  return /^[0-9a-f-]{8,64}$/.test(v) ? v : null;
}

/** A missing-column error about client_request_id, never another column (the same rule as lib/apptBuffer.ts). */
export function isMissingRequestIdColumn(error) {
  if (!isMissingColumnError(error)) return false;
  const col = missingColumnName(error);
  if (col) return col === REQUEST_ID_COLUMN;
  return new RegExp(`\\b${REQUEST_ID_COLUMN}\\b`).test(String(error?.message || ""));
}

/**
 * The appointment an earlier request with this id already made for this business AND this phone (the id alone is never enough to read
 * someone's booking). Null when there is none, the id is missing, or the column is not there yet. Never throws.
 */
export async function findByRequestId(db, tenantId, requestId, phoneLocal) {
  if (!requestId) return null;
  try {
    const { data, error } = await db.from("appointments").select("id, date, confirmation_status, client_phone")
      .eq("tenant_id", tenantId).eq(REQUEST_ID_COLUMN, requestId).limit(1);
    if (error) {
      if (!isMissingRequestIdColumn(error)) console.warn("[book-appointment] request id lookup failed:", error.message);
      return null;
    }
    const row = data && data[0];
    if (!row || String(row.client_phone || "") !== String(phoneLocal || "")) return null;
    return row;
  } catch (e) {
    console.warn("[book-appointment] request id lookup threw:", e?.message || String(e));
    return null;
  }
}

/**
 * The insert, with the request id when there is one. A database without the column gets the same row without it (one retry, only for that
 * column). `insert(row)` is the caller's insert, which returns { data, error }.
 */
export async function insertWithRequestId(row, requestId, insert) {
  if (!requestId) return insert(row);
  const res = await insert({ ...row, [REQUEST_ID_COLUMN]: requestId });
  if (res && res.error && isMissingRequestIdColumn(res.error)) return insert(row);
  return res;
}
