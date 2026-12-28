// lib/facebook/adsContext.ts
//
// SERVER ONLY. What every campaign-template route needs, resolved the same way each time, and refused the same way:
//   - a logged-in user and HER business (from the session, never the body);
//   - the switch on for this business (campaignTemplatesVisible) - off answers 404, as if the feature did not exist;
//   - her active Facebook connection, with the permission to create (ads_management; pages_manage_ads for lead forms);
//   - her ad accounts, and the one asked for only if it is one of them.
// Every refusal carries a `code` the screen turns into a sentence in her language.
import { NextResponse } from 'next/server';
import { createClient as createSessionClient } from '@/lib/supabase/server';
import { createClient } from '@supabase/supabase-js';
import { callerTenantId } from '@/lib/tenantScope';
import { decryptToken } from '@/lib/facebook/encryption';
import { campaignTemplatesVisible } from '@/lib/featureFlags';
import { makeGraph } from './graphClient.ts';
import { graphErrorKind, accountProblem } from './insights.js';
import type { Graph } from './campaignBuilder.ts';

export const CREATE_SCOPES = ['ads_management', 'pages_manage_ads'];

export type AdAccount = { account_id: string; name: string; currency: string; account_status: number; funding_source?: string };

export type AdsContext = {
  tenantId: string;
  userId: string;
  db: any;          // the service-role client (typed loosely: the schema has no generated types)
  settings: Record<string, any>;
  page: { id: string; name: string };
  pages: { id: string; name: string }[]; // every active Page of this business (she picks which one the ad comes from)
  graph: Graph;      // her user token
  pageGraph: Graph;  // her Page token
};

const refuse = (code: string, status = 200) => NextResponse.json({ ok: false, code }, { status });

export async function adsContext(wantedPageId?: string | null): Promise<{ ctx: AdsContext } | { error: Response }> {
  const session = await createSessionClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return { error: refuse('not_logged_in', 401) };
  const tenantId = await callerTenantId(session);
  if (!tenantId) return { error: refuse('no_business', 403) };

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: settings } = await db.from('settings').select('*').eq('tenant_id', tenantId).maybeSingle();
  if (!campaignTemplatesVisible((settings || {}) as never)) return { error: refuse('hidden', 404) };

  const { data: rows, error } = await db.from('facebook_pages')
    .select('tenant_id, page_id, page_name, page_access_token_encrypted, user_access_token_encrypted, granted_scopes, long_lived_token_expires_at')
    .eq('tenant_id', tenantId).eq('is_active', true).limit(50);
  if (error) return { error: refuse('error', 500) };
  const mine = (rows || []).filter((r: any) => r.tenant_id === tenantId) as any[];
  // The Page she chose, only if it is one of this business's; otherwise the first one.
  const row = mine.find((r) => String(r.page_id) === String(wantedPageId || '')) || mine[0];
  if (!row) return { error: refuse('not_connected') };
  if (row.long_lived_token_expires_at && new Date(row.long_lived_token_expires_at).getTime() < Date.now()) return { error: refuse('token_expired') };
  const granted = String(row.granted_scopes || '').split(',');
  if (!row.user_access_token_encrypted || !CREATE_SCOPES.every((s) => granted.includes(s))) return { error: refuse('needs_create_permission') };
  let userToken: string, pageToken: string;
  try { userToken = decryptToken(row.user_access_token_encrypted); pageToken = decryptToken(row.page_access_token_encrypted); }
  catch { return { error: refuse('token_expired') }; }
  return {
    ctx: {
      tenantId, userId: user.id, db, settings: settings || {},
      page: { id: String(row.page_id), name: String(row.page_name || '') },
      pages: mine.map((r) => ({ id: String(r.page_id), name: String(r.page_name || r.page_id) })),
      graph: makeGraph(userToken), pageGraph: makeGraph(pageToken),
    },
  };
}

/** Her ad accounts, with what is needed to judge them; a requested id is kept only if it is hers. */
export async function herAdAccounts(graph: Graph, wanted?: string | null): Promise<{ accounts: AdAccount[]; chosen: AdAccount | null }> {
  const r = await graph.get('me/adaccounts', { fields: 'account_id,name,currency,account_status,funding_source', limit: '50' });
  const accounts: AdAccount[] = (Array.isArray(r?.data) ? r.data : []).map((a: any) => ({
    account_id: String(a.account_id), name: String(a.name || a.account_id), currency: String(a.currency || ''),
    account_status: Number(a.account_status), funding_source: a.funding_source ? String(a.funding_source) : undefined,
  }));
  const w = String(wanted || '').replace(/^act_/, '');
  return { accounts, chosen: accounts.find((a) => a.account_id === w) || accounts[0] || null };
}

/** Why this ad account cannot run a template campaign, or null. ₪ budgets need an account billed in ILS. */
export function accountBlocker(a: AdAccount | null): string | null {
  if (!a) return 'no_ad_account';
  const p = accountProblem(a);
  if (p) return `account_${p}`;
  if (!a.funding_source) return 'no_payment_method';
  if (a.currency && a.currency !== 'ILS') return 'currency';
  return null;
}

/** Does her Page have a WhatsApp number linked (so a click-to-WhatsApp ad can work)? Best effort: any error is "no". */
export async function pageHasWhatsApp(pageGraph: Graph, pageId: string): Promise<boolean> {
  try {
    const r = await pageGraph.get(pageId, { fields: 'whatsapp_number' }); // UNVERIFIED field name for v21
    return typeof r?.whatsapp_number === 'string' && r.whatsapp_number.trim().length > 0;
  } catch { return false; }
}

/** Has her Page accepted Meta's Lead Ads terms? null = could not tell (then the create step says so if it matters). */
export async function pageLeadTosAccepted(pageGraph: Graph, pageId: string): Promise<boolean | null> {
  try {
    const r = await pageGraph.get(pageId, { fields: 'leadgen_tos_accepted' });
    return typeof r?.leadgen_tos_accepted === 'boolean' ? r.leadgen_tos_accepted : null;
  } catch { return null; }
}

/** Where she accepts them (opens in Facebook, logged in as herself). */
export const leadTosUrl = (pageId: string) => `https://www.facebook.com/ads/leadgen/tos?page_id=${encodeURIComponent(pageId)}`;

/** A Graph error from a write, as a code for the screen. */
export function writeErrorCode(e: unknown): string {
  const k = graphErrorKind(e);
  if (k === 'token_expired') return 'token_expired';
  if (k === 'no_permission') return 'needs_create_permission';
  if (k === 'rate_limited') return 'rate_limited';
  if ((e as any)?.code === 'video_processing') return 'video_processing';
  // The Page has not accepted Meta's Lead Ads terms (a one-time click by the Page's admin, in Facebook).
  if (Number((e as any)?.fbError?.error_subcode) === 1815089) return 'lead_tos';
  return 'meta_refused';
}
