// lib/facebook/templateRoutes.ts
//
// SERVER ONLY. The five campaign-template routes (app/api/ads/templates/*) as plain functions over an AdsContext, so the
// whole flow is tested end to end with a fake Meta and a fake database (test-campaign-templates-route.ts). The route files
// only resolve the context and call these.
//
// The money rules live here, in one place:
//   - create: everything PAUSED; the budget is one of the fixed choices and never above the cap; the account is hers,
//     open, with a payment method and billed in ₪.
//   - activate: only with confirm === true AND the daily amount she saw on the summary screen equal to the ad sets' budget
//     on Meta, every ad set within the cap, the campaign in one of HER ad accounts and made here (recorded in ad_actions,
//     or, before that table exists, named with Kalmea's prefix).
//   - stop: any campaign in her ad accounts (stopping only ever lowers spend).
import { NextResponse } from 'next/server';
import { PRIVATE_BUCKET } from '@/lib/clientImages';
import { APP_URL } from '@/lib/appUrl';
import { CAMPAIGN_NAME_PREFIX, MAX_DAILY_BUDGET, parseChoice, templateById, fillCopy } from '../campaignTemplates.ts';
import { createPausedCampaign, readCampaign, activateCampaign, stopCampaign } from './campaignBuilder.ts';
import { herAdAccounts, accountBlocker, pageHasWhatsApp, writeErrorCode, pageLeadTosAccepted, leadTosUrl, type AdsContext } from './adsContext.ts';
import { recordAdAction, createdHere } from './adActions.ts';

const json = (body: unknown, status = 200) => NextResponse.json(body, { status });
const no = (code: string, status = 200, extra: Record<string, unknown> = {}) => json({ ok: false, code, ...extra }, status);
const isId = (s: unknown) => typeof s === 'string' && /^\d{5,25}$/.test(s);

/** What Meta said, for the record and the screen: step, codes, Meta's messages. Never a token (Meta's errors carry none). */
export function metaErrorDetails(e: unknown): { step?: string; fb_code?: number; fb_subcode?: number; user_title?: string; user_msg?: string; message?: string } {
  const err = e as any;
  const fb = err?.fbError || {};
  const cut = (v: unknown, n: number) => (v ? String(v).replace(/access_token=[^&\s]+/gi, 'access_token=…').slice(0, n) : undefined);
  return {
    step: typeof err?.step === 'string' ? err.step : undefined,
    fb_code: Number(fb.code) || undefined,
    fb_subcode: Number(fb.error_subcode) || undefined,
    user_title: cut(fb.error_user_title, 120),
    user_msg: cut(fb.error_user_msg, 400),
    message: cut(fb.message || err?.message, 300),
  };
}

/** Can she create here? Her accounts, the chosen one's blocker, whether WhatsApp is possible. */
export async function checkHandler(ctx: AdsContext, adAccountId: string | null) {
  try {
    const { accounts, chosen } = await herAdAccounts(ctx.graph, adAccountId);
    return json({
      ok: true,
      page: ctx.page,
      pages: ctx.pages || [ctx.page],
      businessName: String(ctx.settings.business_name || ''),
      adAccounts: accounts.map((a) => ({ account_id: a.account_id, name: a.name, currency: a.currency })),
      adAccountId: chosen?.account_id || null,
      blocker: accountBlocker(chosen),
      whatsapp: await pageHasWhatsApp(ctx.pageGraph, ctx.page.id),
      leadTosAccepted: await pageLeadTosAccepted(ctx.pageGraph, ctx.page.id),
      leadTosUrl: leadTosUrl(ctx.page.id),
    });
  } catch (e) { return no(writeErrorCode(e)); }
}

/** Cities in Israel for the place she typed (Meta's own keys, which the targeting needs). */
const SEARCH_LOCALE: Record<string, string> = { he: 'he_IL', ar: 'ar_AR', en: 'en_US' };
export async function citiesHandler(ctx: AdsContext, q: string, lang = 'he') {
  const query = String(q || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 40);
  if (query.length < 2) return json({ ok: true, cities: [] });
  try {
    const r = await ctx.graph.get('search', { type: 'adgeolocation', location_types: JSON.stringify(['city']), q: query, country_code: 'IL', limit: '8', locale: SEARCH_LOCALE[lang] || 'he_IL' }); // UNVERIFIED: names in that language
    const cities = (Array.isArray(r?.data) ? r.data : [])
      .filter((c: any) => c && c.type === 'city' && c.country_code === 'IL' && /^\d+$/.test(String(c.key)))
      .map((c: any) => ({ key: String(c.key), name: String(c.name), region: String(c.region || '') }));
    return json({ ok: true, cities });
  } catch (e) { return no(writeErrorCode(e)); }
}

type Storage = { download: (path: string) => Promise<Buffer | null>; signedUrl: (path: string) => Promise<string | null> };

export function supabaseStorage(db: AdsContext['db']): Storage {
  const b = () => (db as any).storage.from(PRIVATE_BUCKET);
  return {
    async download(path) {
      const { data, error } = await b().download(path);
      if (error || !data) return null;
      return Buffer.from(await data.arrayBuffer());
    },
    async signedUrl(path) {
      const { data, error } = await b().createSignedUrl(path, 3600);
      return error ? null : data?.signedUrl || null;
    },
  };
}

/** Creates the campaign, PAUSED. Nothing spends until activate. */
export async function createHandler(ctx: AdsContext, body: any, storage: Storage) {
  let accountId = '';
  try {
    const { chosen } = await herAdAccounts(ctx.graph, body?.adAccountId);
    if (!chosen || String(body?.adAccountId || '').replace(/^act_/, '') !== chosen.account_id) return no('no_ad_account');
    accountId = chosen.account_id;
    const blocker = accountBlocker(chosen);
    if (blocker) return no(blocker);
    const wa = body?.objective === 'whatsapp' ? await pageHasWhatsApp(ctx.pageGraph, ctx.page.id) : false;
    const parsed = parseChoice(body, ctx.tenantId, wa);
    if (!parsed.ok) return no(`bad_${parsed.error}`, 400);
    const choice = parsed.value;

    let imageBytesBase64: string | undefined;
    let mediaUrl = '';
    if (choice.media.kind === 'image') {
      const bytes = await storage.download(choice.media.path);
      if (!bytes || bytes.length > 8 * 1024 * 1024) return no('media_missing');
      imageBytesBase64 = bytes.toString('base64');
    } else {
      mediaUrl = (await storage.signedUrl(choice.media.path)) || '';
      if (!mediaUrl) return no('media_missing');
    }
    const r = await createPausedCampaign(ctx.graph, ctx.pageGraph, {
      choice, adAccountId: accountId, pageId: ctx.page.id,
      businessName: String(ctx.settings.business_name || ''),
      privacyUrl: `${APP_URL}/privacy`, mediaUrl, imageBytesBase64,
    });
    const rec = await recordAdAction(ctx.db, {
      tenant_id: ctx.tenantId, user_id: ctx.userId, action: 'create', ad_account_id: accountId, campaign_id: r.campaignId,
      details: { template: choice.templateId, lang: choice.lang, price: choice.price, daily_budget: choice.dailyBudget, radius_km: choice.radiusKm, city: choice.city.name, objective: choice.objective, ad_set: r.adSetId, ad: r.adId },
    });
    return json({ ok: true, status: 'PAUSED', campaignId: r.campaignId, adAccountId: accountId, dailyBudget: choice.dailyBudget, recorded: rec.stored });
  } catch (e) {
    const code = writeErrorCode(e);
    const meta = metaErrorDetails(e);
    if (accountId) await recordAdAction(ctx.db, { tenant_id: ctx.tenantId, user_id: ctx.userId, action: 'create_failed', ad_account_id: accountId, campaign_id: null, details: { code, template: String(body?.templateId || ''), ...meta } });
    // Meta's own sentence for the person (error_user_msg) is shown as is: it is usually the exact thing to fix.
    return no(code, 200, { step: meta.step || null, metaMessage: code === 'lead_tos' ? null : meta.user_msg || null, ...(code === 'lead_tos' ? { leadTosUrl: leadTosUrl(ctx.page.id) } : {}) });
  }
}

/** The campaign, read from Meta, only if it is in one of her ad accounts. */
type Mine = { ok: false; res: Response } | { ok: true; c: Awaited<ReturnType<typeof readCampaign>> };
async function hersOnMeta(ctx: AdsContext, campaignId: unknown): Promise<Mine> {
  if (!isId(campaignId)) return { ok: false, res: no('bad_campaign', 400) };
  const { accounts } = await herAdAccounts(ctx.graph, null);
  const c = await readCampaign(ctx.graph, String(campaignId));
  if (!c.id || !accounts.some((a) => a.account_id === c.accountId)) return { ok: false, res: no('not_yours', 403) };
  return { ok: true, c };
}

/** Turns it on, after the summary screen. */
export async function activateHandler(ctx: AdsContext, body: any) {
  if (body?.confirm !== true) return no('needs_confirm', 400);
  const amount = Number(body?.dailyBudget);
  if (!(amount > 0) || amount > MAX_DAILY_BUDGET) return no('bad_budget', 400);
  try {
    const got = await hersOnMeta(ctx, body?.campaignId);
    if (!got.ok) return got.res;
    const { c } = got;
    const known = await createdHere(ctx.db, ctx.tenantId, c.id);
    if (known === false || (known === null && !c.name.startsWith(CAMPAIGN_NAME_PREFIX))) return no('not_made_here', 403);
    if (!c.adSets.length || c.adSets.some((s) => s.dailyBudget > MAX_DAILY_BUDGET)) return no('budget_over_cap', 409);
    const total = c.adSets.reduce((n, s) => n + s.dailyBudget, 0);
    if (Math.abs(total - amount) > 0.01) return no('budget_changed', 409, { dailyBudget: total });
    await activateCampaign(ctx.graph, c);
    const rec = await recordAdAction(ctx.db, { tenant_id: ctx.tenantId, user_id: ctx.userId, action: 'activate', ad_account_id: c.accountId, campaign_id: c.id, details: { daily_budget: total } });
    return json({ ok: true, status: 'ACTIVE', campaignId: c.id, recorded: rec.stored });
  } catch (e) { return no(writeErrorCode(e)); }
}

/** Stops it at once. */
export async function stopHandler(ctx: AdsContext, body: any) {
  try {
    const got = await hersOnMeta(ctx, body?.campaignId);
    if (!got.ok) return got.res;
    await stopCampaign(ctx.graph, got.c.id);
    const rec = await recordAdAction(ctx.db, { tenant_id: ctx.tenantId, user_id: ctx.userId, action: 'stop', ad_account_id: got.c.accountId, campaign_id: got.c.id, details: {} });
    return json({ ok: true, status: 'PAUSED', campaignId: got.c.id, recorded: rec.stored });
  } catch (e) { return no(writeErrorCode(e)); }
}

/** The ad as she will see it on the summary screen (the same fill the builder uses). */
export function previewCopy(templateId: unknown, lang: 'he' | 'ar' | 'en', business: string, city: string) {
  const t = templateById(templateId);
  return t ? fillCopy(t, lang, business, city) : null;
}
