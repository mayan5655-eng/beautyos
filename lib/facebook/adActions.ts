// lib/facebook/adActions.ts
//
// SERVER ONLY. The record of every campaign created, switched on or stopped from Kalmea (supabase/migrations/add_ad_actions.sql):
// who, which business, which ad account and campaign, what, and a few plain details (template, daily budget). Never a token.
// The activate/stop routes also read it to know which campaigns Kalmea made for THIS business.
//
// Before the migration runs, the write degrades honestly: the same line goes to the server log, and the result says it was
// not stored, so the caller can tell the difference (it never pretends the record exists).
export type AdAction = 'create' | 'create_failed' | 'activate' | 'stop';
type Db = { from: (t: string) => any };

const missing = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42P01' || /ad_actions|does not exist|schema cache/i.test(e.message || ''));

export async function recordAdAction(db: Db, row: { tenant_id: string; user_id: string | null; action: AdAction; ad_account_id: string; campaign_id: string | null; details?: Record<string, unknown> }): Promise<{ stored: boolean }> {
  const details = JSON.stringify(row.details || {});
  console.log(`[ad-action] ${row.action} tenant=${row.tenant_id} account=${row.ad_account_id} campaign=${row.campaign_id || '-'} ${details.slice(0, 300)}`);
  try {
    const { error } = await db.from('ad_actions').insert({ ...row, details: row.details || {} });
    if (error) {
      if (!missing(error)) console.error('[ad-action] insert failed:', error.message);
      return { stored: false };
    }
    return { stored: true };
  } catch (e) {
    console.error('[ad-action] insert threw:', (e as Error)?.message);
    return { stored: false };
  }
}

/** Was this campaign created from Kalmea for this business? null = cannot tell (the table does not exist yet). */
export async function createdHere(db: Db, tenantId: string, campaignId: string): Promise<boolean | null> {
  const { data, error } = await db.from('ad_actions').select('id').eq('tenant_id', tenantId).eq('campaign_id', campaignId).eq('action', 'create').limit(1);
  if (error) return missing(error) ? null : false;
  return Array.isArray(data) && data.length > 0;
}
