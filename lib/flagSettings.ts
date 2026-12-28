// lib/flagSettings.ts
//
// The settings fields every server-side feature-flag check needs, read for ONE tenant (stage 1, 2026-12-28).
//
// A flag that only hides a button is a suggestion: the route behind it still answers anyone who calls it directly. The
// routes that gate a feature (content plan items, the skin scanner) read the same fields the screen reads, through this,
// so the browser and the server can never disagree about whether a feature is on.
//
// settings.feature_flags is its own column on some databases and absent on others (lib/featureFlags.ts): the read
// degrades to automations + business_fields alone, exactly like app/api/content/plan does.
//
// `ok: false` means the row could not be read at all. Callers decide: a check that guards spend or data refuses, a
// check that only guards polish may fail open. Each call site says which.

type Db = { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

export type FlagSettings = { automations?: unknown; business_fields?: unknown; feature_flags?: unknown } | null;

export async function loadFlagSettings(db: Db, tenantId: string): Promise<{ ok: boolean; settings: FlagSettings }> {
  try {
    const full = await db.from('settings').select('automations, business_fields, feature_flags').eq('tenant_id', tenantId).maybeSingle();
    if (!full.error) return { ok: true, settings: (full.data as FlagSettings) || null };
    const basic = await db.from('settings').select('automations, business_fields').eq('tenant_id', tenantId).maybeSingle();
    if (!basic.error) return { ok: true, settings: (basic.data as FlagSettings) || null };
    return { ok: false, settings: null };
  } catch {
    return { ok: false, settings: null };
  }
}
