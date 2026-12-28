// lib/clientColumns.js
//
// Which client columns the dashboard reads for EVERY client, and which it reads only for ONE.
//
// Why this exists (audit 2026-12-28). The boot read every client with select("*"), so the allergies and medical
// conditions of every client of the business sat in the browser's memory from the first second, whether or not
// she ever opened a single card. Health data is a special category under the Israeli Privacy Protection Law
// (Amendment 13): read it when it is needed, for the one client it is needed for, and record that it was read
// (lib/healthAccessLog.js).
//
// So:
//   * CLIENT_LIST_COLUMNS - what the list, search, filters, birthdays, consent and the calendar need. No health.
//   * CLIENT_HEALTH_COLUMNS - read one client at a time (fetchClientHealth), when her card, her edit form or the
//     "next client" card (allergy warning before the appointment) is on screen.
//
// `notes` stays in the list: it is the general free-text note (where she came from, what she likes), it is shown on
// the "next client" card, and it is not a health field. Health goes in allergies / medical.
//
// test-client-health-columns.ts holds the boot read to this list.

export const CLIENT_HEALTH_COLUMNS = ['allergies', 'medical'];

export const CLIENT_LIST_COLUMNS = [
  'id', 'name', 'phone', 'birthday', 'skinType', 'skintype', 'notes', 'status', 'images',
  'total_spent', 'visit_count', 'tenant_id', 'created_at',
  'marketing_consent', 'marketing_consent_at', 'marketing_consent_source', 'marketing_opted_out_at',
  'source', 'referred_by',
].join(',');

// The columns every environment has had from the start. Used only when the full list fails because a later
// migration (marketing consent, source) has not run there (lib/pgError isMissingColumnError), so the boot degrades
// instead of falling back to "*".
export const CLIENT_CORE_COLUMNS = ['id', 'name', 'phone', 'birthday', 'skinType', 'notes', 'status', 'images', 'tenant_id', 'created_at'].join(',');

/** The same row without its health fields - what goes into the client list. */
export function stripHealth(row) {
  if (!row || typeof row !== 'object') return row;
  const out = { ...row };
  for (const k of CLIENT_HEALTH_COLUMNS) delete out[k];
  return out;
}

/** Only the health fields of a row (from a write's returned row, or the one-client read). */
export function healthOf(row) {
  const out = {};
  for (const k of CLIENT_HEALTH_COLUMNS) out[k] = row && row[k] != null ? String(row[k]) : '';
  return out;
}

/** True when there is health data to show (and so a view worth recording). */
export function hasHealthData(h) {
  return !!h && CLIENT_HEALTH_COLUMNS.some((k) => String(h[k] || '').trim() !== '');
}

/**
 * One client's health fields, read on demand. Returns { ok:true, allergies, medical } or { ok:false, error }.
 * Never throws. RLS scopes the read to her own tenant.
 */
export async function fetchClientHealth(db, clientId) {
  if (!clientId) return { ok: false, error: { message: 'no client id' } };
  try {
    const { data, error } = await db.from('clients').select(['id', ...CLIENT_HEALTH_COLUMNS].join(',')).eq('id', clientId).maybeSingle();
    if (error) return { ok: false, error };
    if (!data) return { ok: false, error: { code: 'not_found', message: 'client not found' } };
    return { ok: true, ...healthOf(data) };
  } catch (e) {
    return { ok: false, error: { message: String(e?.message || e) } };
  }
}
