// Stage 3 of "המודעות שלי": campaigns from a ready template. Every money rule is checked here, without Meta:
//   - the copy (all templates, all languages) carries no promise, medical claim or before/after, and keeps the structure
//     of the owner's best ad (city first, bullets, "leave details below");
//   - the choice the browser sends is reduced to the fixed options (budget 20/30/50, cap 50, radius 17/25/40, her folder);
//   - every object is created PAUSED, in the right order, with the budget in agorot, women only, her city;
//   - activate needs confirm + the same amount as on Meta + a campaign made here, in HER ad account;
//   - stop works on any campaign in her ad accounts and never on someone else's;
//   - every create/activate/stop is recorded, and no token ever reaches the record;
//   - the switch is off by default, and ?create=1 asks for ads_management only when it is on.
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';

register('./testkit/aliasLoader.mjs', import.meta.url);

const T = await import('./lib/campaignTemplates.ts');
const B = await import('./lib/facebook/campaignBuilder.ts');
const R = await import('./lib/facebook/templateRoutes.ts');
const F = await import('./lib/featureFlags.ts');

const TENANT = '11111111-1111-4111-8111-111111111111';
let n = 0;
const ok = async (name: string, fn: () => unknown) => { await fn(); n++; console.log('ok -', name); };

// ── copy ──
await ok('every template text in every language is free of forbidden claims', () => {
  for (const t of T.TEMPLATES) for (const lang of ['he', 'ar', 'en'] as const) {
    const c = T.fillCopy(t, lang, 'סטודיו נועה', 'רמת גן');
    for (const s of [c.primary, c.headline, t.title[lang], t.question.label[lang]]) {
      for (const re of T.FORBIDDEN_COPY) assert.ok(!re.test(s), `${t.id}/${lang}: forbidden "${s.match(re)?.[0]}"`);
      assert.ok(!/\{(business|city)\}/.test(s), `${t.id}/${lang}: placeholder left`);
      assert.ok(!/\d+\s*₪|₪\s*\d+/.test(s), `${t.id}/${lang}: a price number in a template`);
    }
    assert.ok(c.headline.length <= 40, `${t.id}/${lang}: headline too long`);
  }
});

await ok('the forbidden list catches what her older ads said', () => {
  const he = T.FORBIDDEN_COPY[0];
  for (const s of ['תוצאות נראות לעין', 'ללא צלקות', 'חידוש תאים', 'מינימום כאב', 'עור חדש תוך 5 ימים', 'טשטוש כתמים']) assert.ok(he.test(s), s);
  assert.ok(T.FORBIDDEN_COPY[2].test('instant results'));
});

await ok('the copy keeps the winning structure: city first, bullets, leave details below', () => {
  for (const t of T.TEMPLATES) {
    const he = T.fillCopy(t, 'he', 'נועה', 'חיפה').primary.split('\n');
    assert.equal(he[0].startsWith('תושבות חיפה והסביבה'), true, t.id);
    assert.ok(he.filter((l) => l.startsWith('🌿')).length >= 3, t.id);
    assert.ok(he.some((l) => l.startsWith('📍 נועה, חיפה')), t.id);
    assert.ok(/השאירי פרטים למטה/.test(he[he.length - 1]), t.id);
    const ar = T.fillCopy(t, 'ar', 'نوعا', 'الناصرة').primary;
    assert.ok(ar.startsWith('لساكنات الناصرة'), t.id);
  }
});

await ok('her business name cannot inject a placeholder, markup or a line break', () => {
  const c = T.fillCopy(T.TEMPLATES[0], 'he', 'נועה <b>{city}</b>\nהיי', 'חיפה');
  assert.ok(!c.primary.includes('<b') && !/[{}]/.test(c.primary));
  assert.ok(c.primary.includes('📍 נועה b city /b היי, חיפה'));
});

await ok('price: priced copy has "₪249" glued, no forbidden words, headline fits; no price = no number', () => {
  for (const t of T.TEMPLATES) for (const lang of ['he', 'ar', 'en'] as const) {
    const c = T.fillCopy(t, lang, 'סטודיו נועה', 'רמת גן', 3000);
    if (!t.priced) { assert.ok(!/₪\d/.test(c.primary + c.headline), t.id); continue; }
    assert.ok(c.headline.includes('₪3000') && c.primary.includes('₪3000'), `${t.id}/${lang}`);
    assert.ok(!/₪\s+\d|\d\s+₪/.test(c.primary + c.headline), `${t.id}/${lang}: ₪ split from digits`);
    assert.ok(c.headline.length <= 40, `${t.id}/${lang}: headline too long`);
    for (const s of [c.primary, c.headline]) for (const re of T.FORBIDDEN_COPY) assert.ok(!re.test(s), `${t.id}/${lang}: ${s.match(re)?.[0]}`);
    assert.ok(!/\{price\}/.test(c.primary + c.headline));
  }
  assert.ok(T.TEMPLATES.find((t) => t.id === 'we_miss_you')!.priced === undefined);
  assert.equal(T.cleanPrice('249'), 249); assert.equal(T.cleanPrice(2490 * 10), null); assert.equal(T.cleanPrice(19.5), null); assert.equal(T.cleanPrice(''), null);
});

// ── the choice ──
const good = { templateId: 'new_facial', lang: 'he', dailyBudget: 30, radiusKm: 17, city: { key: '1014712', name: 'Ramat Gan' }, objective: 'leads', media: { kind: 'video', path: `${TENANT}/ads/t1.mp4` } };
await ok('a valid choice passes; defaults are the middle budget and 17 km', () => {
  assert.equal(T.DEFAULT_BUDGET, 30); assert.equal(T.MAX_DAILY_BUDGET, 50); assert.equal(T.DEFAULT_RADIUS, 17);
  assert.deepEqual([...T.BUDGET_CHOICES], [20, 30, 50]);
  const r = T.parseChoice(good, TENANT, false);
  assert.equal(r.ok, true);
});
await ok('a budget outside the fixed choices, or above the cap, is refused', () => {
  for (const b of [25, 51, 100, 0, -30, '30abc', 1e9]) assert.deepEqual(T.parseChoice({ ...good, dailyBudget: b }, TENANT, false), { ok: false, error: 'budget' });
});
await ok('a radius Meta would refuse for a city (under 17 km) is refused', () => {
  for (const r of [5, 10, 16]) assert.deepEqual(T.parseChoice({ ...good, radiusKm: r }, TENANT, false), { ok: false, error: 'radius' });
});
await ok('only a file in her own ads folder, with a matching kind', () => {
  for (const p of [`22222222-2222-4222-8222-222222222222/ads/t1.mp4`, `${TENANT}/content/t1.mp4`, `${TENANT}/ads/../x.mp4`, `${TENANT}/ads/t1.exe`]) {
    assert.deepEqual(T.parseChoice({ ...good, media: { kind: 'video', path: p } }, TENANT, false), { ok: false, error: 'media' }, p);
  }
  assert.deepEqual(T.parseChoice({ ...good, media: { kind: 'image', path: `${TENANT}/ads/t1.mp4` } }, TENANT, false), { ok: false, error: 'media' });
});
await ok('price: optional, whole ₪ in bounds, only for a priced template', () => {
  assert.equal((T.parseChoice({ ...good, price: 249 }, TENANT, false) as any).value.price, 249);
  assert.equal((T.parseChoice(good, TENANT, false) as any).value.price, null);
  for (const p of [5, 99999, 'abc', 24.9]) assert.deepEqual(T.parseChoice({ ...good, price: p }, TENANT, false), { ok: false, error: 'price' }, String(p));
  assert.deepEqual(T.parseChoice({ ...good, templateId: 'we_miss_you', price: 249 }, TENANT, false), { ok: false, error: 'price' });
});
await ok('WhatsApp only when her Page has it', () => {
  assert.deepEqual(T.parseChoice({ ...good, objective: 'whatsapp' }, TENANT, false), { ok: false, error: 'whatsapp' });
  assert.equal(T.parseChoice({ ...good, objective: 'whatsapp' }, TENANT, true).ok, true);
});

// ── the builder ──
const choice = (T.parseChoice(good, TENANT, false) as any).value;
const input = { choice, adAccountId: '777', pageId: '555', businessName: 'נועה', privacyUrl: 'https://x/privacy', mediaUrl: 'https://signed/v.mp4' };
await ok('every object is PAUSED, budget in agorot, women in her city, the lead form button', () => {
  const s = B.campaignSpecs(input);
  assert.equal(s.campaign.status, 'PAUSED');
  assert.equal(s.campaign.objective, 'OUTCOME_LEADS');
  assert.equal(s.campaign.is_adset_budget_sharing_enabled, 'false');
  assert.equal(s.adSet('1').destination_type, 'ON_AD');
  const as = s.adSet('1');
  assert.equal(as.status, 'PAUSED');
  assert.equal(as.daily_budget, '3000');
  const tg = JSON.parse(as.targeting);
  assert.deepEqual(tg.genders, [2]);
  assert.deepEqual(tg.geo_locations.cities, [{ key: '1014712', radius: 17, distance_unit: 'kilometer' }]);
  assert.deepEqual(tg.geo_locations.location_types, ['home', 'recent']);
  assert.equal(s.ad('1', '2').status, 'PAUSED');
  const story = JSON.parse(s.creative({ videoId: 'v', thumbUrl: 'th' }, 'F1').object_story_spec);
  assert.deepEqual(story.video_data.call_to_action, { type: 'LEARN_MORE', value: { lead_gen_form_id: 'F1' } });
  assert.ok(s.name.startsWith(T.CAMPAIGN_NAME_PREFIX));
});
await ok('the builder puts her price in the ad text', () => {
  const s = B.campaignSpecs({ ...input, choice: { ...choice, price: 249 } });
  assert.equal(s.copy.headline, 'טיפול פנים עכשיו ב־₪249 בלבד >>');
  assert.ok(s.copy.primary.includes('במחיר היכרות של ₪249 בלבד'));
});
await ok('the lead form gets a unique name (Meta refuses a repeated one on the same Page)', async () => {
  const a = B.campaignSpecs(input).form!.name;
  await new Promise((r) => setTimeout(r, 5));
  const b = B.campaignSpecs(input).form!.name;
  assert.notEqual(a, b);
  assert.ok(a.startsWith(T.CAMPAIGN_NAME_PREFIX));
});
await ok('connect: a Page owned by another business is skipped, not reported as a save failure', () => {
  const cb = readFileSync('app/api/facebook/oauth/callback/route.ts', 'utf8');
  assert.ok(cb.includes("if (takenElsewhere.has(String(page.id))) { skippedOther++; continue; }"));
  assert.ok(cb.includes("fb_error=page_taken"));
});
await ok('the builder refuses a budget above the cap even if one slipped through', () => {
  assert.throws(() => B.campaignSpecs({ ...input, choice: { ...choice, dailyBudget: 51 } }), /cap/);
});

// ── a fake Meta ──
function fakeGraph(opts: { accounts?: any[]; campaign?: any; budgets?: number[]; fail?: string } = {}) {
  const calls: string[] = [];
  const posts: Record<string, any>[] = [];
  let id = 100;
  const accounts: any[] = opts.accounts || [{ account_id: '777', name: 'Noa', currency: 'ILS', account_status: 1, funding_source: '9' }];
  const g = {
    calls, posts,
    get: async (path: string, _p: any) => {
      calls.push(`GET ${path}`);
      if (path === 'me/adaccounts') return { data: accounts };
      if (path === 'search') return { data: [{ key: '1014712', name: 'Ramat Gan', type: 'city', country_code: 'IL', region: 'Tel Aviv' }, { key: '9', name: 'Ramallah', type: 'city', country_code: 'PS' }] };
      if (/\/thumbnails$/.test(path)) return { data: [{ uri: 'https://th', is_preferred: true }] };
      if (/\/adsets$/.test(path)) return { data: (opts.budgets || [3000]).map((b, i) => ({ id: `S${i}`, daily_budget: String(b) })) };
      if (/\/ads$/.test(path)) return { data: [{ id: 'AD1' }] };
      if (opts.campaign && path === opts.campaign.id) return opts.campaign;
      if (path === '555') return { whatsapp_number: '' };
      return {};
    },
    post: async (path: string, p: Record<string, string>) => {
      calls.push(`POST ${path}`); posts.push({ path, ...p });
      if (opts.fail && path.endsWith(opts.fail)) throw Object.assign(new Error('nope'), { fbError: { code: 100, message: 'Invalid parameter' } });
      if (path.endsWith('/adimages')) return { images: { a: { hash: 'H' } } };
      return { id: String(++id) };
    },
  };
  return g;
}
function fakeDb(opts: { missing?: boolean; created?: string[] } = {}) {
  const rows: any[] = [];
  return {
    rows,
    from: (t: string) => {
      assert.equal(t, 'ad_actions');
      const f: [string, unknown][] = [];
      const err = opts.missing ? { code: '42P01', message: 'relation "ad_actions" does not exist' } : null;
      const api: any = {
        insert: async (r: any) => { if (!err) rows.push(r); return { error: err }; },
        select: () => api, limit: () => api,
        eq: (c: string, v: unknown) => { f.push([c, v]); return api; },
        then: (res: any, rej: any) => Promise.resolve(err ? { data: null, error: err } : {
          data: [...rows, ...(opts.created || []).map((c) => ({ tenant_id: TENANT, campaign_id: c, action: 'create' }))].filter((r) => f.every(([c, v]) => r[c] === v)).map(() => ({ id: 1 })), error: null,
        }).then(res, rej),
      };
      return api;
    },
  };
}
const ctx = (graph: any, db: any = fakeDb()) => ({ tenantId: TENANT, userId: 'u1', db, settings: { business_name: 'נועה' }, page: { id: '555', name: 'Noa' }, graph, pageGraph: graph });
const storage = { download: async () => Buffer.from('jpg'), signedUrl: async () => 'https://signed/v.mp4' };
const body = (r: Response) => r.json();

await ok('create: media, lead form, then campaign, ad set, creative, ad; all PAUSED; recorded without a token', async () => {
  const g = fakeGraph(); const db = fakeDb();
  const r = await body(await R.createHandler(ctx(g, db) as any, { ...good, adAccountId: '777' }, storage));
  assert.equal(r.ok, true); assert.equal(r.status, 'PAUSED');
  const order = g.calls.filter((c) => c.startsWith('POST')).map((c) => c.replace(/^POST (act_777\/|555\/)/, ''));
  assert.deepEqual(order, ['advideos', 'leadgen_forms', 'campaigns', 'adsets', 'adcreatives', 'ads']);
  for (const p of g.posts) if ('status' in p) assert.equal(p.status, 'PAUSED');
  assert.equal(db.rows.length, 1); assert.equal(db.rows[0].action, 'create'); assert.equal(db.rows[0].details.daily_budget, 30);
  assert.ok(!JSON.stringify(db.rows).match(/token|EAAB/i));
});
await ok('create: an ad account that is not hers is refused before anything is made', async () => {
  const g = fakeGraph();
  const r = await body(await R.createHandler(ctx(g) as any, { ...good, adAccountId: '999' }, storage));
  assert.equal(r.code, 'no_ad_account');
  assert.equal(g.calls.some((c) => c.startsWith('POST')), false);
});
await ok('create: no payment method, an unpaid or a non-ILS account is refused before anything is made', async () => {
  for (const [acc, code] of [[{ funding_source: '' }, 'no_payment_method'], [{ account_status: 3 }, 'account_unpaid'], [{ currency: 'USD' }, 'currency']] as const) {
    const g = fakeGraph({ accounts: [Object.assign({ account_id: '777', name: 'N', currency: 'ILS', account_status: 1, funding_source: '9' }, acc)] });
    const r = await body(await R.createHandler(ctx(g) as any, { ...good, adAccountId: '777' }, storage));
    assert.equal(r.code, code);
    assert.equal(g.calls.some((c) => c.startsWith('POST')), false);
  }
});
await ok('create: a budget not in the choices never reaches Meta', async () => {
  const g = fakeGraph();
  const r = await body(await R.createHandler(ctx(g) as any, { ...good, adAccountId: '777', dailyBudget: 200 }, storage));
  assert.equal(r.code, 'bad_budget');
  assert.equal(g.calls.some((c) => c.startsWith('POST')), false);
});
await ok('create: Meta refusing midway answers honestly and records the failure', async () => {
  const g = fakeGraph({ fail: '/adsets' }); const db = fakeDb();
  const r = await body(await R.createHandler(ctx(g, db) as any, { ...good, adAccountId: '777' }, storage));
  assert.equal(r.ok, false); assert.equal(r.code, 'meta_refused'); assert.equal(r.step, 'ad_set');
  assert.equal(db.rows[0].action, 'create_failed');
  assert.equal(db.rows[0].details.step, 'ad_set'); assert.equal(db.rows[0].details.fb_code, 100);
  // the half-built (paused) campaign is removed
  const campId = g.posts.find((p) => p.path === 'act_777/campaigns');
  assert.ok(campId); assert.ok(g.posts.some((p) => p.status === 'DELETED'));
});

const camp = (over: any = {}) => ({ id: '42424242', name: `${T.CAMPAIGN_NAME_PREFIX}x`, account_id: '777', ...over });
await ok('activate: refused without confirm, with another amount, or above the cap', async () => {
  const g = fakeGraph({ campaign: camp() });
  assert.equal((await body(await R.activateHandler(ctx(g, fakeDb({ created: ['42424242'] })) as any, { campaignId: '42424242', dailyBudget: 30 }))).code, 'needs_confirm');
  assert.equal((await body(await R.activateHandler(ctx(g, fakeDb({ created: ['42424242'] })) as any, { campaignId: '42424242', dailyBudget: 20, confirm: true }))).code, 'budget_changed');
  assert.equal((await body(await R.activateHandler(ctx(fakeGraph({ campaign: camp(), budgets: [8000] }), fakeDb({ created: ['42424242'] })) as any, { campaignId: '42424242', dailyBudget: 80, confirm: true }))).code, 'bad_budget');
  assert.equal((await body(await R.activateHandler(ctx(fakeGraph({ campaign: camp(), budgets: [3000, 3000] }), fakeDb({ created: ['42424242'] })) as any, { campaignId: '42424242', dailyBudget: 50, confirm: true }))).code, 'budget_changed');
  assert.equal(g.calls.some((c) => c.startsWith('POST')), false);
});
await ok('activate: a campaign in someone else\'s account, or not made here, is refused', async () => {
  const other = fakeGraph({ campaign: camp({ account_id: '888' }) });
  assert.equal((await body(await R.activateHandler(ctx(other, fakeDb({ created: ['42424242'] })) as any, { campaignId: '42424242', dailyBudget: 30, confirm: true }))).code, 'not_yours');
  const notHere = fakeGraph({ campaign: camp({ name: 'My own campaign' }) });
  assert.equal((await body(await R.activateHandler(ctx(notHere, fakeDb()) as any, { campaignId: '42424242', dailyBudget: 30, confirm: true }))).code, 'not_made_here');
  assert.equal([...other.calls, ...notHere.calls].some((c) => c.startsWith('POST')), false);
});
await ok('activate: ads and ad sets first, the campaign last; recorded', async () => {
  const g = fakeGraph({ campaign: camp() }); const db = fakeDb({ created: ['42424242'] });
  const r = await body(await R.activateHandler(ctx(g, db) as any, { campaignId: '42424242', dailyBudget: 30, confirm: true }));
  assert.equal(r.ok, true);
  assert.deepEqual(g.calls.filter((c) => c.startsWith('POST')), ['POST AD1', 'POST S0', 'POST 42424242']);
  assert.ok(g.posts.every((p) => p.status === 'ACTIVE'));
  assert.equal(db.rows.find((x) => x.action === 'activate').details.daily_budget, 30);
});
await ok('activate before the ad_actions migration: only a campaign named by Kalmea', async () => {
  const g = fakeGraph({ campaign: camp() });
  assert.equal((await body(await R.activateHandler(ctx(g, fakeDb({ missing: true })) as any, { campaignId: '42424242', dailyBudget: 30, confirm: true }))).ok, true);
});
await ok('stop: any campaign in her accounts, paused at once; never another account\'s', async () => {
  const g = fakeGraph({ campaign: camp({ name: 'An old campaign of hers' }) }); const db = fakeDb();
  const r = await body(await R.stopHandler(ctx(g, db) as any, { campaignId: '42424242' }));
  assert.equal(r.ok, true);
  assert.deepEqual(g.posts, [{ path: '42424242', status: 'PAUSED' }]);
  assert.equal(db.rows[0].action, 'stop');
  const other = fakeGraph({ campaign: camp({ account_id: '888' }) });
  assert.equal((await body(await R.stopHandler(ctx(other) as any, { campaignId: '42424242' }))).code, 'not_yours');
  assert.equal((await body(await R.stopHandler(ctx(other) as any, { campaignId: '../me' }))).code, 'bad_campaign');
});
await ok('lead ads terms: Meta subcode 1815089 becomes lead_tos with the link to accept them', async () => {
  const g = fakeGraph();
  const orig = g.post;
  g.post = async (path: string, p: any) => {
    if (path.endsWith('/adsets')) { g.calls.push(`POST ${path}`); throw Object.assign(new Error('x'), { fbError: { code: 100, error_subcode: 1815089, error_user_msg: 'tos' } }); }
    return orig(path, p);
  };
  const r = await body(await R.createHandler(ctx(g) as any, { ...good, adAccountId: '777' }, storage));
  assert.equal(r.code, 'lead_tos');
  assert.equal(r.leadTosUrl, 'https://www.facebook.com/ads/leadgen/tos?page_id=555');
  const c = await body(await R.checkHandler(ctx(fakeGraph()) as any, '777'));
  assert.equal(c.leadTosUrl, 'https://www.facebook.com/ads/leadgen/tos?page_id=555');
});
await ok('check: lists her Pages and her ad accounts; another account id falls back to hers', async () => {
  const c2 = { ...ctx(fakeGraph()), pages: [{ id: '555', name: 'Kalmea' }, { id: '556', name: 'Kalmea.ar' }] };
  const r = await body(await R.checkHandler(c2 as any, '999'));
  assert.deepEqual(r.pages.map((p: any) => p.id), ['555', '556']);
  assert.equal(r.adAccountId, '777');
  const src = readFileSync('lib/facebook/adsContext.ts', 'utf8');
  assert.ok(src.includes("mine.find((r) => String(r.page_id) === String(wantedPageId || '')) || mine[0]"));
});
await ok('cities: Israel only, Meta\'s keys', async () => {
  const r = await body(await R.citiesHandler(ctx(fakeGraph()) as any, 'ramat'));
  assert.deepEqual(r.cities, [{ key: '1014712', name: 'Ramat Gan', region: 'Tel Aviv' }]);
});

// ── the switch ──
await ok('off by default; needs Facebook on AND (env or her flag)', () => {
  assert.equal(F.campaignTemplatesVisible({} as any, '', true), false);
  assert.equal(F.campaignTemplatesVisible({} as any, '1', false), false);
  assert.equal(F.campaignTemplatesVisible({} as any, '1', true), true);
  assert.equal(F.campaignTemplatesVisible({ automations: { feature_flags: { campaign_templates: true } } } as any, '', true), true);
});
await ok('Facebook for one business: env for everyone, or her facebook_connect flag; templates follow it', () => {
  const one = { automations: { feature_flags: { facebook_connect: true } } } as any;
  assert.equal(F.fbConnectVisible({} as any, ''), false);
  assert.equal(F.fbConnectVisible({} as any, '1'), true);
  assert.equal(F.fbConnectVisible(one, ''), true);
  const both = { automations: { feature_flags: { facebook_connect: true, campaign_templates: true } } } as any;
  assert.equal(F.campaignTemplatesVisible(both, '', F.fbConnectVisible(both, '')), true);
  assert.equal(F.campaignTemplatesVisible({ automations: { feature_flags: { campaign_templates: true } } } as any, '', F.fbConnectVisible({} as any, '')), false);
  const app = readFileSync('app/beautyos.jsx', 'utf8');
  assert.ok(app.includes('const FB_ON = FB_ON_FOR_ALL || fbConnectVisible(settings);'));
});
await ok('source: the create permission is asked only with ?create=1 and the switch on; UI hides behind tplOn', () => {
  const start = readFileSync('app/api/facebook/oauth/start/route.ts', 'utf8');
  assert.ok(/get\('create'\) === '1' && await createAllowed\(supabase\)/.test(start));
  assert.ok(!/'ads_management'/.test(start.split('const CREATE_SCOPES')[0]), 'ads_management in the default scopes');
  const app = readFileSync('app/beautyos.jsx', 'utf8');
  assert.ok(app.includes('const tplOn = FB_ON && campaignTemplatesVisible(settings);'));
  assert.ok(app.includes('{tplOn&&fbPage&&('));
  assert.ok(app.includes('{tplOn&&(c.effectiveStatus||c.status)==="ACTIVE"&&('));
  const wiz = readFileSync('app/CampaignTemplateWizard.jsx', 'utf8');
  assert.ok(wiz.includes("confirm: true") && wiz.includes('disabled={!agree || busy}'));
});

console.log(`\n${n} checks passed`);
