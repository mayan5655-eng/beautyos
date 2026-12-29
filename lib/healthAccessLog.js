// lib/healthAccessLog.js
//
// Records that someone viewed a client's health data (Privacy Protection Law, Amendment 13).
// The row is written by the database function log_health_access (supabase/migrations/health_access_log_2026-12-28.sql),
// which takes the user and the business from the session itself; the browser only says which client and what kind.
//
// Rules:
//   * One row per client, per kind, per browser session, per 10 minutes (DEBOUNCE_MS). The database skips duplicates
//     too; this keeps the requests down when a card re-renders or is reopened.
//   * Never blocks and never throws: a failed log must not stop her from seeing an allergy before a treatment.
//   * Until the migration has run the function does not exist: the first "missing function" answer turns logging off
//     for the session, with ONE console.warn, and nothing is retried.
//
// kind: 'health_fields' (allergies / medical on the card or edit form), 'allergies' (the next-client card),
//       'health_form' (the answers of a signed form; refId = the form id).

export const DEBOUNCE_MS = 10 * 60 * 1000;
export const HEALTH_KINDS = ['health_fields', 'allergies', 'health_form'];

/** The RPC does not exist (yet): PostgREST PGRST202, Postgres 42883, or a 404 from the REST layer. */
export function isMissingRpcError(error) {
  if (!error) return false;
  if (error.code === 'PGRST202' || error.code === '42883') return true;
  if (error.status === 404 || error.code === '404') return true;
  return /could not find the function|function .* does not exist/i.test(String(error.message || ''));
}

/**
 * @param {{ rpc: (name: string, args: object) => Promise<{ error?: any }>, now?: () => number, warn?: (...a: any[]) => void }} deps
 */
export function createHealthAccessLogger({ rpc, now = () => Date.now(), warn = (...a) => console.warn(...a) }) {
  const last = new Map();
  let disabled = false;

  /**
   * Fire-and-forget. Resolves to 'logged' | 'debounced' | 'skipped' | 'disabled' | 'failed'; never rejects.
   * @param {string} clientId @param {string} kind @param {string | null} [refId]
   */
  async function log(clientId, kind, refId = null) {
    if (disabled) return 'disabled';
    if (!clientId || !HEALTH_KINDS.includes(kind)) return 'skipped';
    const key = `${clientId}|${kind}`;
    const t = now();
    const prev = last.get(key);
    if (prev != null && t - prev < DEBOUNCE_MS) return 'debounced';
    last.set(key, t);
    try {
      const res = await rpc('log_health_access', { p_client_id: clientId, p_kind: kind, p_ref_id: refId || null });
      const error = res && res.error;
      if (!error) return 'logged';
      if (isMissingRpcError(error)) {
        disabled = true;
        warn('[health access log] log_health_access is not in the database yet (migration health_access_log_2026-12-28.sql); views are not being recorded.');
        return 'disabled';
      }
      last.delete(key); // let the next view try again
      warn('[health access log] could not record a view:', error.message || error);
      return 'failed';
    } catch (e) {
      last.delete(key);
      warn('[health access log] could not record a view:', String((e && e.message) || e));
      return 'failed';
    }
  }

  return { log, isDisabled: () => disabled };
}

// The dashboard's one logger, for this browser tab. Created on first use so importing this file has no side effects.
let shared = null;
/**
 * @param {{ rpc: Function }} db the browser supabase client
 * @param {string} clientId @param {string} kind @param {string | null} [refId]
 */
export function logHealthAccess(db, clientId, kind, refId = null) {
  if (!shared) shared = createHealthAccessLogger({ rpc: (name, args) => db.rpc(name, args) });
  return shared.log(clientId, kind, refId);
}
