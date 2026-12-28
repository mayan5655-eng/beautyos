// The step counter on Kalmea's public pages and the "leave your number" form (owner, 2026-12-23: ~1,000 visits from the launch
// ads and not one signup attempt). Checked here without a browser or a database:
//   - the endpoint keeps only a known step from a well-formed body, with no personal data and bounded text;
//   - links on the homepage map to the right step (start free, the clinic check, a demo, the WhatsApp question);
//   - the phone rule takes an Israeli mobile in any common shape and a full international number, and refuses the rest;
//   - the homepage and the sign-up page really carry the counter and the form, and the sign-up form counts every outcome;
//   - an English lead is never messaged automatically (the automatic messages are Hebrew and Arabic);
//   - both endpoints are rate limited, and the table's migration has RLS on with no policy.
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';

register('./testkit/aliasLoader.mjs', import.meta.url);

const F = await import('./lib/funnel.ts');
const L = await import('./lib/siteLead.ts');
const RL = await import('./lib/rateLimit.ts');

let n = 0;
const ok = async (name: string, fn: () => unknown) => { await fn(); n++; console.log('ok -', name); };
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

await ok('a well-formed step is kept, with the campaign and nothing personal', () => {
  const r = F.parseFunnelBody({ s: 'abc123def456', step: 'cta_click', lang: 'ar', path: '/ar?fbclid=x', detail: '#2', us: 'facebook', uc: 'launch', ux: 'AR-B', ad: true, email: 'x@y.z' });
  assert.deepEqual(r, { session_id: 'abc123def456', step: 'cta_click', lang: 'ar', path: '/ar', detail: '#2', utm_source: 'facebook', utm_campaign: 'launch', utm_content: 'AR-B', from_ad: true });
  assert.ok(!('email' in (r as object)));
});

await ok('an unknown step, a bad session id or a non-object stores nothing', () => {
  assert.equal(F.parseFunnelBody({ s: 'abc123def456', step: 'drop_table' }), null);
  assert.equal(F.parseFunnelBody({ s: 'ABC 123', step: 'landing_view' }), null);
  assert.equal(F.parseFunnelBody({ s: 'short', step: 'landing_view' }), null);
  assert.equal(F.parseFunnelBody(null), null);
  assert.equal(F.parseFunnelBody('landing_view'), null);
});

await ok('text is bounded and cleaned; an outside path and an unknown language fall back', () => {
  const r = F.parseFunnelBody({ s: 'abc123def456', step: 'landing_view', lang: 'fr', path: 'https://evil.example/x', detail: '<b>' + 'x'.repeat(200), uc: 'y'.repeat(500) })!;
  assert.equal(r.lang, 'he');
  assert.equal(r.path, null);
  assert.ok(!r.detail!.includes('<') && r.detail!.length <= 60);
  assert.equal(r.utm_campaign!.length, 120);
  assert.equal(r.from_ad, false);
});

await ok('every step the code can send is one the table accepts', () => {
  const sql = read('./supabase/migrations/add_landing_funnel_2026-12-23.sql');
  for (const s of F.FUNNEL_STEPS) assert.ok(sql.includes(`'${s}'`), `migration lacks step ${s}`);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke all on public\.landing_funnel from anon, authenticated/);
  assert.doesNotMatch(sql, /create policy/i);
});

await ok('homepage links map to the right step', () => {
  assert.deepEqual(F.linkStep('/signup'), { step: 'cta_click' });
  assert.deepEqual(F.linkStep('/signup/ar'), { step: 'cta_click' });
  assert.deepEqual(F.linkStep('/bdika?utm_source=landing'), { step: 'quiz_click', detail: 'bdika' });
  assert.deepEqual(F.linkStep('/calculator?utm_source=landing'), { step: 'quiz_click', detail: 'calculator' });
  assert.deepEqual(F.linkStep('/demo/nails'), { step: 'demo_click', detail: 'nails' });
  assert.deepEqual(F.linkStep('https://wa.me/972500000000?text=hi'), { step: 'wa_click' });
  assert.equal(F.linkStep('/login'), null);
  assert.equal(F.linkStep('#faq'), null);
  assert.equal(F.linkStep(null), null);
});

await ok('the phone rule: Israeli mobiles in any shape, full international numbers, nothing else', () => {
  assert.equal(L.sitePhone('050-123-4567'), '972501234567');
  assert.equal(L.sitePhone('+972 50 123 4567'), '972501234567');
  assert.equal(L.sitePhone('0501234567'), '972501234567');
  assert.equal(L.sitePhone('+44 7700 900123'), '447700900123');
  assert.equal(L.sitePhone('03-1234567'), null); // a landline, typed without a country code
  assert.equal(L.sitePhone('abc'), null);
  assert.equal(L.sitePhone(''), null);
  assert.equal(L.sitePhone(12345), null);
});

await ok('the homepage carries the counter and the form; the sign-up page counts every outcome and offers the form', () => {
  const land = read('./app/LandingPage.jsx');
  assert.match(land, /<FunnelTracker lang=\{lang\} \/>/);
  assert.match(land, /<WaLeadForm lang=\{lang\} where="home" \/>/);
  const su = read('./app/signup/SignupForm.tsx');
  for (const step of ['signup_view', 'signup_submit', 'signup_error', 'signup_ok']) assert.ok(su.includes(`'${step}'`), `signup lacks ${step}`);
  assert.match(su, /<WaLeadForm lang=\{lang\} where="signup"/);
});

await ok('an English lead is never messaged automatically; the owner always hears about a lead', () => {
  const route = read('./app/api/site-lead/route.ts');
  assert.match(route, /lang === 'en' && row\.first_status === 'pending'/);
  assert.match(route, /first_status: 'manual'/);
  assert.match(route, /raiseOpsAlert/);
  assert.match(route, /checkIpLimit\(request, 'site-lead'\)/);
});

await ok('both endpoints are rate limited', () => {
  assert.ok((RL.RATE_POLICIES as any)['site-lead']);
  assert.ok((RL.RATE_POLICIES as any).funnel);
  assert.match(read('./app/api/funnel/route.ts'), /checkIpLimit\(request, 'funnel'\)/);
});

await ok('the form\'s words exist in Arabic and English', () => {
  const ar = JSON.parse(read('./lib/i18n/strings/site.ar.json'));
  const en = JSON.parse(read('./lib/i18n/strings/site.en.json'));
  for (const k of ['מעדיפה שנדבר? השאירי מספר ואחזור אלייך בוואטסאפ', 'תודה! אחזור אלייך בוואטסאפ בהקדם 🌸', 'נייד (וואטסאפ)']) {
    assert.ok(ar[k], `ar missing ${k}`);
    assert.ok(en[k], `en missing ${k}`);
  }
});

console.log(`\n${n} checks passed`);
