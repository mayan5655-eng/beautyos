// lib/settingsReadColumns.ts
//
// Which settings and facebook_pages columns a signed-in browser (the `authenticated` role) may READ, and the dashboard's
// settings read that uses that list. Audit LO-10 (2026-12-28).
//
// ── Why a list ──────────────────────────────────────────────────────────────
// The dashboard used to read `settings` with select('*'). That sent the encrypted WhatsApp token and the encrypted legacy
// Facebook Page token to every browser, on every load. Ciphertext, but ciphertext of a live credential that only the
// server ever needs. supabase/migrations/revoke_secret_columns_from_browser_2026-12-28.sql takes table-level SELECT away
// from `authenticated` and grants it back column by column, every column except the secrets below. Once that has run, a
// select('*') from the browser or a session client is refused by Postgres outright ("permission denied for table
// settings"), so every such read names its columns, and the dashboard's columns live here.
//
// ── Adding a column ─────────────────────────────────────────────────────────
// A migration that adds a settings column must, in the same file:
//   1. GRANT SELECT (the_column) ON public.settings TO authenticated   (unless it is a secret: then add it below), and
//   2. add the column to SETTINGS_DASHBOARD_COLUMNS here.
// test-settings-read-columns.ts fails while either is missing. Until both are done the dashboard still loads: the read
// below drops a column the database says does not exist and retries (the deploy-before-migration window).

/** Never readable by `authenticated`. Read with the service role only, after the route's own tenant check. */
export const SETTINGS_SECRET_COLUMNS = [
  'green_api_token_encrypted',      // her own GreenAPI token (lib/greenApi/credentials.ts)
  'facebook_page_token_encrypted',  // legacy Facebook Page token, nothing writes it any more
  'lead_api_key_hash',              // the lead-intake key's hash: only app/api/settings/lead-key and app/api/leads/intake read it
] as const;

/** Columns that existed once and were dropped; listed so the migration scan in the test does not ask for them. */
export const SETTINGS_DROPPED_COLUMNS = ['green_api_token'] as const;

/**
 * The columns revoke_secret_columns_from_browser_2026-12-28.sql granted to `authenticated`: the whole live row on that day
 * (information_schema) minus the secrets. FROZEN: never edit this list. A column added later goes into
 * SETTINGS_DASHBOARD_COLUMNS below, with its own GRANT in its migration.
 */
export const SETTINGS_BASE_GRANTED_COLUMNS = [
  'id',
  'business_name',
  'therapist_name',
  'primary_color',
  'working_hours_start',
  'working_hours_end',
  'tenant_id',
  'business_phone',
  'working_days',
  'bot_active',
  'bot_mode',
  'review_url',
  'business_tax_status',
  'send_receipt_auto',
  'gap_fill_enabled',
  'reminders_enabled',
  'review_requests_enabled',
  'winback_enabled',
  'package_reminders_enabled',
  'business_hours',
  'faq',
  'green_api_instance',
  'green_api_url',
  'automations',
  'branding',
  'facebook_page_id',
  'facebook_page_name',
  'facebook_connected_at',
  'facebook_page_subscribed',
  'ai_generation_cap',
  'business_fields',
  'business_tax_status_set_at',
  'meta_pixel_id',
  'tiktok_pixel_id',
  'google_tag_id',
] as const;

/** Every settings column the dashboard reads. Add new (non-secret) columns here, after the base. */
export const SETTINGS_DASHBOARD_COLUMNS: readonly string[] = [
  ...SETTINGS_BASE_GRANTED_COLUMNS,
];

/** facebook_pages columns never readable by `authenticated`. */
export const FACEBOOK_PAGES_SECRET_COLUMNS = ['page_access_token_encrypted', 'user_access_token_encrypted'] as const;

/** True for a column name the browser must never be granted: every *_encrypted column, and the listed secrets. */
export function isSecretColumn(table: 'settings' | 'facebook_pages', column: string): boolean {
  if (/_encrypted$/.test(column)) return true;
  const list: readonly string[] = table === 'settings' ? SETTINGS_SECRET_COLUMNS : FACEBOOK_PAGES_SECRET_COLUMNS;
  return list.includes(column);
}

type PgErr = { code?: string | null; message?: string | null } | null | undefined;
type Result = { data: unknown; error: PgErr; count?: number | null };
type Client = { from: (t: string) => { select: (cols: string) => PromiseLike<Result> } };

function missingColumn(error: PgErr): string | null {
  if (!error) return null;
  const isMissing = error.code === '42703' || error.code === 'PGRST204' || /column .* does not exist|could not find the '.*' column/i.test(String(error.message || ''));
  if (!isMissing) return null;
  const m = String(error.message || '');
  const hit = m.match(/could not find the '([^']+)' column/i) || m.match(/column "?(?:[a-z_]+\.)?([a-z_]+)"? (?:of relation "?[a-z_]+"? )?does not exist/i);
  return hit ? hit[1] : null;
}

/**
 * The dashboard's settings read: every row RLS lets her see (the caller picks her tenant's), with the columns above.
 * - A column the database does not have yet is dropped ALONE, by the name in the error, and the read retried.
 * - "permission denied" (a column added by a migration that forgot its GRANT) falls back once to the base columns, which
 *   the revoke migration granted, so the dashboard still loads; the error is logged loudly.
 * - Any other error is returned as it came, so the boot's "a failed read is not an empty read" check still sees it.
 */
export async function readDashboardSettings(supabase: Client, columns: readonly string[] = SETTINGS_DASHBOARD_COLUMNS): Promise<Result> {
  let cols = [...columns];
  let fellBack = false;
  let last: Result = { data: null, error: { code: 'no_columns', message: 'no settings columns left to read' } };
  for (let i = 0; i <= columns.length && cols.length; i++) {
    last = await supabase.from('settings').select(cols.join(', '));
    if (!last?.error) return last;
    if (last.error.code === '42501' && !fellBack) {
      const base = new Set<string>(SETTINGS_BASE_GRANTED_COLUMNS);
      const kept = cols.filter((c) => base.has(c));
      if (kept.length === cols.length) return last; // the base itself is refused: nothing to fall back to
      console.error('[settings] permission denied on a settings column; read the granted base only. Dropped:', cols.filter((c) => !base.has(c)).join(', '));
      cols = kept;
      fellBack = true;
      continue;
    }
    const gone = missingColumn(last.error);
    if (!gone || !cols.includes(gone)) return last;
    console.warn('[settings] column not in the database yet, read without it:', gone);
    cols.splice(cols.indexOf(gone), 1);
  }
  return last;
}
