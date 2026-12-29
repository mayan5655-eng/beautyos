// app/api/followups/_shared.ts
//
// SERVER ONLY. What the "רשימת מעקב" owner routes share: her session and business (the same helper the Smart Gap routes use:
// get_user_tenant_id from her session, never from the request), the service-role client, and her settings row for the two switches.
import { admin, ownerCaller } from '../gap-autopilot/_shared';
import type { SettingsRow } from '@/lib/followUps';

export { admin, ownerCaller };

export const SETTINGS_COLUMNS = 'tenant_id, automations, business_name, business_phone';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const uuidOrNull = (v: unknown): string | null => (UUID.test(String(v ?? '')) ? String(v) : null);

/** Her settings row (service role, filtered by her business). null when it cannot be read: everything is then off. */
export async function settingsOf(tenantId: string): Promise<SettingsRow | null> {
  const { data, error } = await admin().from('settings').select(SETTINGS_COLUMNS).eq('tenant_id', tenantId).maybeSingle();
  if (error || !data) return null;
  return data as SettingsRow;
}

/** add_follow_ups_2026-12-29.sql has not run yet. */
export const missingTable = (msg: string) => /follow_ups|followup_|does not exist|schema cache|PGRST20[25]|42P01|42883/i.test(msg || '');
