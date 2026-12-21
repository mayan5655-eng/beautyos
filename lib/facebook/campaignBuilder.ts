// lib/facebook/campaignBuilder.ts
//
// Builds ONE campaign from a template in HER ad account, every object PAUSED: campaign, ad set, (lead form,) creative, ad.
// Nothing here can start spending: the only way to ACTIVE is activateCampaign, which the route calls only after she
// confirmed the daily amount on the summary screen. The Graph calls go through an injected client so the whole sequence
// is tested without Meta (test-campaign-templates.ts).
//
// The Marketing API field names below follow Meta's reference for v21 and were NOT run against Meta from here: they are
// checked on the owner's own account (created paused) before anyone else gets this. Marked UNVERIFIED where a field is
// known to move between versions.

import { CAMPAIGN_NAME_PREFIX, MAX_DAILY_BUDGET, fillCopy, templateById, type CampaignChoice, type AdLang } from '../campaignTemplates.ts';

export type Graph = {
  get: (path: string, params: Record<string, string>) => Promise<any>;
  post: (path: string, params: Record<string, string>) => Promise<any>;
};

export type BuildInput = {
  choice: CampaignChoice;
  adAccountId: string;           // digits, without act_
  pageId: string;
  businessName: string;
  privacyUrl: string;            // shown in the lead form (required by Meta)
  mediaUrl: string;              // short-lived signed link to her picture or video
  imageBytesBase64?: string;     // for a picture: its bytes (adimages takes bytes)
};

export type BuildResult = { campaignId: string; adSetId: string; adId: string; creativeId: string; formId: string | null };

const LOCALE: Record<AdLang, string> = { he: 'he_IL', ar: 'ar_AR', en: 'en_US' };
const PRIVACY_LINK_TEXT: Record<AdLang, string> = { he: 'מדיניות פרטיות', ar: 'سياسة الخصوصية', en: 'Privacy policy' };
const THANKS: Record<AdLang, { title: string; body: string }> = {
  he: { title: 'תודה!', body: 'קיבלנו את הפרטים ונחזור אלייך בהקדם.' },
  ar: { title: 'شكرًا!', body: 'وصلتنا تفاصيلك ومنرجعلك بأقرب وقت.' },
  en: { title: 'Thank you!', body: 'We got your details and will get back to you soon.' },
};

export const toMinorUnits = (shekels: number) => Math.round(shekels * 100);

export function campaignName(templateTitle: string, when: Date = new Date()): string {
  return `${CAMPAIGN_NAME_PREFIX}${templateTitle} · ${when.toISOString().slice(0, 10)}`;
}

/** The objects' parameters, without I/O. Every status is PAUSED; the budget is checked against the cap once more here. */
export function campaignSpecs(input: BuildInput) {
  const { choice } = input;
  const t = templateById(choice.templateId);
  if (!t) throw new Error('unknown template');
  if (!(choice.dailyBudget > 0) || choice.dailyBudget > MAX_DAILY_BUDGET) throw new Error('budget over the cap');
  const lang = choice.lang;
  const copy = fillCopy(t, lang, input.businessName, choice.city.name, choice.price ?? null);
  const name = campaignName(t.title.he);
  const leads = choice.objective === 'leads';

  const campaign = {
    name,
    objective: leads ? 'OUTCOME_LEADS' : 'OUTCOME_ENGAGEMENT',
    status: 'PAUSED',
    special_ad_categories: JSON.stringify([]),
    // Required by Meta when the budget lives on the ad set (not on the campaign); without it the campaign is refused.
    is_adset_budget_sharing_enabled: 'false',
  };
  const targeting = {
    // As in her best ad set: women who live in or were recently around the city, and Meta may not widen the area or gender.
    geo_locations: { cities: [{ key: choice.city.key, radius: choice.radiusKm, distance_unit: 'kilometer' }], location_types: ['home', 'recent'] },
    age_min: t.ageMin,
    age_max: t.ageMax,
    genders: [2],
    targeting_automation: { advantage_audience: 0 },
  };
  const adSet = (campaignId: string) => ({
    name,
    campaign_id: campaignId,
    status: 'PAUSED',
    daily_budget: String(toMinorUnits(choice.dailyBudget)),
    billing_event: 'IMPRESSIONS',
    bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
    optimization_goal: leads ? 'LEAD_GENERATION' : 'CONVERSATIONS',
    // Lead form inside Facebook/Instagram (as in her best ad set: destination_type ON_AD), or click-to-WhatsApp.
    destination_type: leads ? 'ON_AD' : 'WHATSAPP', // WHATSAPP is UNVERIFIED for v21
    promoted_object: JSON.stringify({ page_id: input.pageId }),
    targeting: JSON.stringify(targeting),
  });
  const form = leads ? {
    // Meta refuses a second form with the same name on a Page; the campaign name repeats within a day, so the form's is unique.
    name: `${name} · ${Date.now().toString(36)}`,
    locale: LOCALE[lang],
    questions: JSON.stringify([
      { type: 'FULL_NAME' },
      { type: 'PHONE' },
      { type: 'CUSTOM', key: t.question.key, label: t.question.label[lang], options: t.question.options.map((o) => ({ key: o.key, value: o.label[lang] })) },
    ]),
    privacy_policy: JSON.stringify({ url: input.privacyUrl, link_text: PRIVACY_LINK_TEXT[lang] }),
    thank_you_page: JSON.stringify({ title: THANKS[lang].title, body: THANKS[lang].body, button_type: 'NONE' }), // UNVERIFIED field shape
  } : null;
  const cta = (formId: string | null) => (leads
    ? { type: 'LEARN_MORE', value: { lead_gen_form_id: formId } } // her best ad's button
    : { type: 'WHATSAPP_MESSAGE', value: { app_destination: 'WHATSAPP' } });
  const creative = (media: { imageHash?: string; videoId?: string; thumbUrl?: string }, formId: string | null) => {
    const story = media.videoId
      ? { page_id: input.pageId, video_data: { video_id: media.videoId, image_url: media.thumbUrl, message: copy.primary, title: copy.headline, call_to_action: cta(formId) } }
      : { page_id: input.pageId, link_data: { image_hash: media.imageHash, message: copy.primary, name: copy.headline, link: leads ? 'http://fb.me/' : 'https://api.whatsapp.com/send', call_to_action: cta(formId) } };
    return { name, object_story_spec: JSON.stringify(story) };
  };
  const ad = (adSetId: string, creativeId: string) => ({ name, adset_id: adSetId, creative: JSON.stringify({ creative_id: creativeId }), status: 'PAUSED' });
  return { name, copy, campaign, adSet, form, creative, ad };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Creates the paused campaign. `pageGraph` posts with HER Page token (lead forms live on the Page). */
export async function createPausedCampaign(graph: Graph, pageGraph: Graph, input: BuildInput, opts: { waitMs?: number; tries?: number } = {}): Promise<BuildResult> {
  const made: { campaignId?: string } = {};
  let step = 'media';
  try {
    return await buildSteps(graph, pageGraph, input, opts, made, (x) => { step = x; });
  } catch (e) {
    // A half-built campaign is removed (it was paused, so it never spent), and the error says which step Meta refused.
    if (made.campaignId) await graph.post(made.campaignId, { status: 'DELETED' }).catch(() => null);
    throw Object.assign(e instanceof Error ? e : new Error(String(e)), { step });
  }
}

async function buildSteps(graph: Graph, pageGraph: Graph, input: BuildInput, opts: { waitMs?: number; tries?: number }, made: { campaignId?: string }, at: (step: string) => void): Promise<BuildResult> {
  const act = `act_${input.adAccountId}`;
  const s = campaignSpecs(input);

  // The media first: a failed upload must not leave an empty campaign behind.
  let media: { imageHash?: string; videoId?: string; thumbUrl?: string };
  if (input.choice.media.kind === 'image') {
    if (!input.imageBytesBase64) throw new Error('missing image bytes');
    const r = await graph.post(`${act}/adimages`, { bytes: input.imageBytesBase64 });
    const first = r && r.images ? Object.values(r.images)[0] as { hash?: string } : null;
    if (!first?.hash) throw new Error('image upload returned no hash');
    media = { imageHash: first.hash };
  } else {
    const r = await graph.post(`${act}/advideos`, { file_url: input.mediaUrl, name: s.name });
    if (!r?.id) throw new Error('video upload returned no id');
    // Meta needs a thumbnail for a video ad; it exists once the video is processed. Wait a little, then give up honestly.
    let thumb = '';
    for (let i = 0; i < (opts.tries ?? 8) && !thumb; i++) {
      if (i) await sleep(opts.waitMs ?? 4000);
      const th = await graph.get(`${r.id}/thumbnails`, { fields: 'uri,is_preferred' }).catch(() => null);
      const list = Array.isArray(th?.data) ? th.data : [];
      thumb = (list.find((x: any) => x.is_preferred) || list[0])?.uri || '';
    }
    if (!thumb) throw Object.assign(new Error('video still processing'), { code: 'video_processing' });
    media = { videoId: String(r.id), thumbUrl: thumb };
  }

  let formId: string | null = null;
  at('lead_form');
  if (s.form) {
    const f = await pageGraph.post(`${input.pageId}/leadgen_forms`, s.form);
    if (!f?.id) throw new Error('lead form returned no id');
    formId = String(f.id);
  }
  at('campaign');
  const c = await graph.post(`${act}/campaigns`, s.campaign);
  if (!c?.id) throw new Error('campaign returned no id');
  made.campaignId = String(c.id);
  at('ad_set');
  const as = await graph.post(`${act}/adsets`, s.adSet(String(c.id)));
  if (!as?.id) throw new Error('ad set returned no id');
  at('creative');
  const cr = await graph.post(`${act}/adcreatives`, s.creative(media, formId));
  if (!cr?.id) throw new Error('creative returned no id');
  at('ad');
  const ad = await graph.post(`${act}/ads`, s.ad(String(as.id), String(cr.id)));
  if (!ad?.id) throw new Error('ad returned no id');
  return { campaignId: String(c.id), adSetId: String(as.id), adId: String(ad.id), creativeId: String(cr.id), formId };
}

/** The campaign's account, name, and its ad sets' budgets: what the routes check before activating or stopping it. */
export type CampaignOnMeta = { id: string; name: string; accountId: string; adSets: { id: string; dailyBudget: number }[]; ads: { id: string }[] };
export async function readCampaign(graph: Graph, campaignId: string): Promise<CampaignOnMeta> {
  const c = await graph.get(campaignId, { fields: 'id,name,account_id,status,effective_status' });
  const sets = await graph.get(`${campaignId}/adsets`, { fields: 'id,daily_budget,status', limit: '50' });
  const ads = await graph.get(`${campaignId}/ads`, { fields: 'id,status', limit: '50' });
  return {
    id: String(c?.id || ''),
    name: String(c?.name || ''),
    accountId: String(c?.account_id || ''),
    adSets: (Array.isArray(sets?.data) ? sets.data : []).map((x: any) => ({ id: String(x.id), dailyBudget: Number(x.daily_budget) / 100 || 0 })),
    ads: (Array.isArray(ads?.data) ? ads.data : []).map((x: any) => ({ id: String(x.id) })),
  };
}

/** Turns it on: the ads and ad sets first, the campaign last, so nothing can deliver before the whole chain is on. */
export async function activateCampaign(graph: Graph, c: { id: string; adSets: { id: string }[]; ads: { id: string }[] }) {
  for (const a of c.ads) await graph.post(a.id, { status: 'ACTIVE' });
  for (const s of c.adSets) await graph.post(s.id, { status: 'ACTIVE' });
  await graph.post(c.id, { status: 'ACTIVE' });
}

/** Stops it: the campaign alone is enough, and it takes effect at once. */
export async function stopCampaign(graph: Graph, campaignId: string) {
  await graph.post(campaignId, { status: 'PAUSED' });
}
