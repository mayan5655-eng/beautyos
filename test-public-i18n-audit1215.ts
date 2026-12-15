// Audit 2026-12-15, client- and visitor-facing language fixes (fix-public-i18n): the membership page and its consent in ar/en,
// the gift voucher card/image/link, the waiting list, link previews, client messages, <html lang dir>, RTL/LTR details, Arabic month
// names, the extractor's public list, the Hebrew-only WhatsApp Cloud templates, the signup WhatsApp opt-in, and the region guard.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { consentTextHe, consentTextFor, consentVersionFor, MEMBERSHIP_CONSENT_VERSION } from './lib/memberships.ts';
import { planLineFor, creditsLabelFor } from './lib/membershipClientText.ts';
import { clientPageMessage } from './lib/clientPageMessage.js';
import { planMessage } from './lib/publicLanding.ts';
import { trFor } from './lib/i18n/publicTr.ts';
import { voucherLook, DEFAULT_DESIGN, TEMPLATE_HEADLINES } from './lib/giftVoucherDesign.ts';
import { ART_TEXT, IMAGE_TEXT, imageLangOf, ogCtaOf } from './lib/voucherWords.ts';
import { linkMeta, LINK_META } from './lib/publicMeta.ts';
import { routeThroughCloud } from './lib/waCloud/send.ts';
import { mockAdapter } from './lib/waCloud/adapter.ts';
import { collect, SURFACES } from './scripts/i18n-extract.mjs';
import AR from './lib/i18n/strings/public.ar.json' with { type: 'json' };
import EN from './lib/i18n/strings/public.en.json' with { type: 'json' };

const HEB = /[֐-׿]/;
const raw = (f: string) => fs.readFileSync(f, { encoding: 'utf8', raw: true } as never).toString().replace(/\r\n/g, '\n');
let n = 0;
const ok = async (name: string, fn: () => unknown) => { await fn(); n++; console.log('ok -', name); };

// ── 1. membership consent and page ──────────────────────────────────────────
const PLAN = { name: 'Glow', price: 260, credits: 2, rollover: false, min_months: 3, services: ['Facial'] };
await ok('consent: Hebrew is consentTextHe unchanged; ar/en carry the same facts, no Hebrew', () => {
  assert.equal(consentTextFor(PLAN, 'Studio', 'he'), consentTextHe(PLAN, 'Studio'));
  assert.equal(consentTextFor(PLAN, 'Studio', null), consentTextHe(PLAN, 'Studio'));
  for (const l of ['ar', 'en'] as const) {
    const t = consentTextFor(PLAN, 'Studio', l);
    assert.ok(!HEB.test(t), `${l}: no Hebrew`);
    for (const must of ['"Glow"', 'Studio', '₪260', 'Grow', '(Facial)']) assert.ok(t.includes(must), `${l}: ${must}`);
  }
  assert.ok(consentTextFor(PLAN, 'Studio', 'en').includes('at least 3 months'));
  assert.ok(consentTextFor(PLAN, 'Studio', 'ar').includes('3 أشهر'));
  assert.ok(consentTextFor({ ...PLAN, min_months: 0 }, '', 'en').includes('the business'), 'no name: neutral');
});
await ok('consent version records the language; Hebrew keeps the existing version', () => {
  assert.equal(consentVersionFor('he'), MEMBERSHIP_CONSENT_VERSION);
  assert.equal(consentVersionFor(undefined), MEMBERSHIP_CONSENT_VERSION);
  assert.equal(consentVersionFor('ar'), `${MEMBERSHIP_CONSENT_VERSION}-ar`);
  assert.equal(consentVersionFor('en'), `${MEMBERSHIP_CONSENT_VERSION}-en`);
  const lib = raw('lib/memberships.ts');
  assert.match(lib, /consent_version: consentVersionFor\(i\.lang\)/);
  assert.match(lib, /consentTextFor\(m\.plan, await d\.repo\.businessName\(m\.tenant_id\), i\.lang\)/);
});
await ok('plan line and credits in the business language', () => {
  assert.equal(planLineFor({ price: 260, credits: 2 }, 'en'), '2 treatments a month for ₪260');
  assert.equal(planLineFor({ price: 260, credits: 1 }, 'ar'), 'علاج واحد في الشهر بـ ₪260');
  const c = { available: 3, currentCredits: 2, currentLeft: 1, carried: 2, rows: [{}] as never, labelHe: 'HE' };
  assert.equal(creditsLabelFor(c, 'he'), 'HE');
  assert.ok(creditsLabelFor(c, 'en').startsWith('3 left'));
  assert.ok(!HEB.test(creditsLabelFor({ ...c, rows: [] as never }, 'ar')));
});
await ok('membership route reads the business language and sends it; page follows it (no hard rtl/he)', () => {
  const route = raw('app/api/memberships/link/route.ts');
  assert.match(route, /select\('business_name, primary_color, branding'\)/);
  assert.match(route, /language: lang/);
  assert.match(route, /consentTextFor\(m\.plan, businessName, lang\)/);
  assert.match(route, /returnUrl: membershipLinkUrl\(t\), lang \}/);
  const page = raw('app/pay/membership/[token]/MembershipLinkClient.jsx');
  assert.ok(!/dir="rtl"|lang="he"/.test(page));
  assert.match(page, /useTr\(lang\)/);
  assert.match(page, /useDocumentLang\(lang\)/);
});

// ── 2. gift vouchers ────────────────────────────────────────────────────────
await ok('GiftVoucherLink uses the page language (useTr), not the owner tr', () => {
  const s = raw('app/GiftVoucherLink.tsx');
  assert.match(s, /useTr\(\)/);
  assert.ok(!/from "@\/lib\/i18n\/tr"/.test(s));
});
await ok('default voucher headline per language; her own headline untouched', () => {
  assert.equal(voucherLook(DEFAULT_DESIGN, '#B5838D').headline, TEMPLATE_HEADLINES.elegant);
  assert.equal(voucherLook(DEFAULT_DESIGN, '#B5838D', 'en').headline, 'Gift voucher');
  assert.equal(voucherLook(DEFAULT_DESIGN, '#B5838D', 'ar').headline, 'قسيمة هدية');
  assert.equal(voucherLook({ ...DEFAULT_DESIGN, headline: 'משלי' }, '#B5838D', 'en').headline, 'משלי');
});
await ok('voucher card words match the public tables; direction by language', () => {
  for (const [l, T] of [['ar', AR], ['en', EN]] as const) {
    const t = T as Record<string, string>;
    assert.equal(ART_TEXT[l].code, t['הקוד למימוש']);
    assert.equal(ART_TEXT[l].from, t['באהבה, {0}']);
    assert.equal(ART_TEXT[l].to, t['ל{0}']);
  }
  assert.match(raw('app/VoucherArt.tsx'), /direction: lang === 'en' \? 'ltr' : 'rtl'/);
});
await ok('voucher image: Hebrew or English words (Arabic falls back to English, no Arabic font), page hides it for Arabic', () => {
  assert.equal(imageLangOf('he'), 'he');
  assert.equal(imageLangOf(null), 'he');
  assert.equal(imageLangOf('en'), 'en');
  assert.equal(imageLangOf('ar'), 'en');
  for (const v of Object.values(IMAGE_TEXT.en)) assert.ok(!HEB.test(String(v)));
  assert.match(raw('app/v/[token]/VoucherView.tsx'), /active && L !== 'ar' && <a className="pub-pill pub-pill-quiet" data-testid="voucher-image"/);
});

// ── 3. waiting list ─────────────────────────────────────────────────────────
await ok('waiting list: day and window chips, phone error through tr(); direction follows the language', () => {
  const s = raw('app/WaitlistJoin.jsx');
  assert.match(s, /\{tr\(label\)\}/);
  assert.match(s, /\{tr\(w\.label\)\}/);
  assert.match(s, /setErr\(tr\(pe\)\)/);
  assert.ok(!/direction: "rtl"/.test(s));
  assert.ok(!/textAlign: "right" \}\}>/.test(s));
  for (const k of ['בכל שעה', 'בוקר', 'צהריים', 'אחר הצהריים וערב', 'א׳', 'ש׳']) assert.ok((AR as Record<string, string>)[k] && (EN as Record<string, string>)[k], k);
});

// ── 4/5. previews and messages ──────────────────────────────────────────────
await ok('share image call to action by language; a non-Hebrew language changes the image version', () => {
  assert.deepEqual(ogCtaOf('he'), { text: 'קביעת תור אונליין', rtl: true });
  assert.deepEqual(ogCtaOf(undefined), { text: 'קביעת תור אונליין', rtl: true });
  assert.deepEqual(ogCtaOf('en'), { text: 'Book online', rtl: false });
  assert.deepEqual(ogCtaOf('ar'), { text: 'Book online', rtl: false });
  const og = raw('lib/og/tenantOg.tsx');
  assert.match(og, /\.\.\.\(lang !== 'he' \? \[lang\] : \[\]\)/, 'a non-Hebrew language is in the image version; Hebrew hashes unchanged');
  assert.match(og, /\{visualRtl\(cta\.text\)\}/);
  for (const [l, T] of [['ar', AR], ['en', EN]] as const) assert.equal((T as Record<string, string>)['קביעת תור אונליין'] ? 'yes' : 'no', 'yes', l);
});
await ok('link previews: every title/description has ar/en; pages that know the business use it', () => {
  for (const k of Object.keys(LINK_META) as (keyof typeof LINK_META)[]) {
    for (const l of ['ar', 'en'] as const) {
      const m = linkMeta(k, l);
      assert.ok(!HEB.test(m.title) && !HEB.test(m.description), `${k}/${l}`);
    }
    assert.equal(linkMeta(k, 'he').title, LINK_META[k].title);
  }
  assert.match(raw('app/v/[token]/page.tsx'), /linkMetadata\('voucher', lang\)/);
  assert.match(raw('app/c/[token]/page.tsx'), /linkMetadata\('clientPage'/);
  assert.match(raw('app/pay/membership/[token]/page.tsx'), /linkMetadata\('membership', lang\)/);
  assert.match(raw('app/[slug]/gift/page.tsx'), /locale: ogLocaleOf\(lang\)/);
});
await ok('client page message and the public-page WhatsApp plan by language', () => {
  assert.equal(clientPageMessage({ name: 'Dana K', url: 'u' }), clientPageMessage({ name: 'Dana K', url: 'u', lang: 'he' }));
  const en = clientPageMessage({ name: 'Dana K', url: 'u', hasPhotos: true, lang: 'en', businessName: 'S' });
  assert.ok(en.startsWith('Hi Dana!') && en.includes('photos') && en.endsWith('\nS'));
  assert.ok(!HEB.test(clientPageMessage({ url: 'u', lang: 'ar' })));
  assert.match(raw('app/api/client-page/route.ts'), /lang: langOfSettings\(st\)/);
  assert.equal(planMessage('S', []), 'היי S!\nאשמח לקבוע תור.\nמתי יש לך מקום?');
  const ar = planMessage('S', ['Facial'], 'נוד', trFor('ar'));
  assert.ok(!/[א-ת]{2}/.test(ar.replace('נוד', '')), ar);
  assert.ok(planMessage('S', ['Facial'], null, trFor('en')).includes("I'd like to book Facial."));
  const g = raw('app/[slug]/gift/GiftPurchase.tsx');
  assert.match(g, /tr\("היי, אשמח לקנות שובר מתנה: \{0\}"/);
});

// ── 6/7. <html lang dir>, alignment, arrows ─────────────────────────────────
await ok('DocumentLang on /en, /calculator/en, /calculator/ar, /c/<token>, /claim/<token>', () => {
  // /en is the shared homepage since 2026-12-15 (app/LandingPage.jsx with lang="en"); its DocLang moves <html lang dir>.
  assert.match(raw('app/en/page.tsx'), /<LandingPage [^>]*lang="en"/);
  assert.match(raw('app/LandingPage.jsx'), /<DocLang lang=\{lang\} \/>/);
  assert.match(raw('app/landing/DocLang.jsx'), /useDocumentLang\(/);
  assert.match(raw('app/calculator/en/page.tsx'), /<DocumentLang lang="en" \/>/);
  assert.match(raw('app/calculator/ar/page.tsx'), /<DocumentLang lang="ar" \/>/);
  assert.match(raw('app/c/[token]/ClientPageView.tsx'), /<DocumentLang lang=\{lang\} \/>/);
  assert.match(raw('app/claim/[token]/page.tsx'), /useDocumentLang\(/);
});
await ok("logical alignment (no textAlign 'right') on gift purchase, pay, reschedule", () => {
  for (const f of ['app/pay/[token]/PayClient.jsx', 'app/confirm/RescheduleFlow.jsx']) assert.ok(!/textAlign: ['"]right['"]/.test(raw(f)), f);
  assert.ok(!/textAlign: 'right' \}\}>|display: 'block', textAlign: 'right'/.test(raw('app/[slug]/gift/GiftPurchase.tsx')));
});
await ok('English arrows point the LTR way; lightbox glyphs flip for LTR', () => {
  const en = EN as Record<string, string>;
  assert.equal(en['→ חזרה'], '← Back');
  assert.equal(en['→ חזרה לעמוד העסק'], '← Back to the business page');
  assert.equal(en['לקביעה ‹'], 'Book ›');
  assert.match(raw('app/BookingPage.jsx'), /\{ltr \? "‹" : "›"\}/);
  assert.match(raw('app/PublicLandingPage.tsx'), /\{fwd === 1 \? "›" : "‹"\}/);
});

// ── 8. Arabic months = what Intl prints ─────────────────────────────────────
await ok('Arabic month names in the table equal Intl ar-u-nu-latn (one name on the page and in messages)', () => {
  const HE = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  HE.forEach((m, i) => assert.equal((AR as Record<string, string>)[m], new Intl.DateTimeFormat('ar-u-nu-latn', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, i, 15))), m));
});

// ── 9. extractor ────────────────────────────────────────────────────────────
await ok('the extractor checks the new public files, and none of their keys is missing', () => {
  const all = [...SURFACES.public.files, ...SURFACES.public.lookups];
  for (const f of ['app/GiftVoucherLink.tsx', 'lib/waitlistMatch.js', 'app/pay/membership/[token]/MembershipLinkClient.jsx', 'lib/voucherWords.ts', 'app/claim/[token]/page.tsx', 'lib/publicMeta.ts', 'lib/planMessage.ts']) assert.ok(all.includes(f), f);
  const keys = collect('public');
  const miss = keys.filter((k: string) => !(AR as Record<string, string>)[k] || !(EN as Record<string, string>)[k]);
  assert.deepEqual(miss, []);
  // The membership route's errors come from lib/memberships.ts (not an extractor file): pinned here.
  for (const k of ['הקישור הזה כבר לא פעיל', 'כדי להמשיך צריך לאשר את תנאי המנוי', 'התנאים בדף התעדכנו. רענני את הדף וקראי אותם שוב.', 'המנוי אינו זמין כרגע, אפשר לפנות לעסק', 'המנוי כבר לא פעיל', 'משהו השתנה בינתיים, רענני ונסי שוב', 'לפי תנאי המנוי אפשר לבטל אחרי החיוב של {0}'])
    assert.ok((AR as Record<string, string>)[k] && (EN as Record<string, string>)[k], k);
});

// ── 10. WhatsApp Cloud: Hebrew-only templates never replace an ar/en message ─
await ok('routeThroughCloud: a non-Hebrew business stays on the normal path, nothing logged', async () => {
  const LIVE = { WA_CLOUD_ENABLED: 'true', WA_CLOUD_MODE: 'live', WA_CLOUD_PHONE_NUMBER_ID: '1', WA_CLOUD_ACCESS_TOKEN: 't' };
  const DAY = new Date('2026-10-19T09:00:00Z');
  const fake = (lang: string) => {
    const inserts: unknown[] = [];
    const from = (table: string) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const q: any = {
        select: () => q, eq: () => q, gte: () => q, in: () => q, order: () => q, limit: () => q,
        maybeSingle: async () => (table === 'settings' ? { data: { branding: { language: lang } }, error: null } : { data: null, error: null }),
        insert: async (row: unknown) => { inserts.push(row); return { error: null }; },
        then: (res: (v: unknown) => unknown) => res({ count: 0, error: null }),
      };
      return q;
    };
    return { db: { from }, inserts };
  };
  for (const lang of ['ar', 'en']) {
    const a = mockAdapter();
    const { db, inserts } = fake(lang);
    const v = await routeThroughCloud({ db, tenantId: 't1', type: 'reminder', digits: '972501234567', params: ['a', 'b', 'c', 'd', 'e', 'f'], now: DAY, env: LIVE, adapter: a });
    assert.deepEqual(v, { route: 'greenapi' }, lang);
    assert.equal(inserts.length, 0);
    assert.equal(a.sent.length, 0);
    const w = await routeThroughCloud({ db: fake('he').db, tenantId: 't1', type: 'reminder', digits: '972501234567', params: ['a', 'b', 'c', 'd', 'e', 'f'], now: DAY, env: LIVE, adapter: mockAdapter(), lang });
    assert.deepEqual(w, { route: 'greenapi' }, `${lang} given by the caller`);
  }
});

// ── 11. region guard ────────────────────────────────────────────────────────
// Grow answers HTTP 403 to sin1 (commit e99ebe1e): nothing that can reach Grow or billing may be pinned to sin1, by a route's
// preferredRegion export or by a vercel.json "functions" entry.
const ROOT = process.cwd();
function resolveImport(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith('@/')) base = path.join(ROOT, spec.slice(2));
  else if (spec.startsWith('.')) base = path.resolve(path.dirname(from), spec);
  else return null;
  for (const c of [base, ...['.ts', '.tsx', '.js', '.jsx', '.mjs'].map((e) => base + e), ...['index.ts', 'index.tsx', 'index.js'].map((i) => path.join(base, i))]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return null;
}
function reachesMoney(entry: string): string | null {
  const seen = new Set<string>();
  const stack = [entry];
  while (stack.length) {
    const f = stack.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    const rel = path.relative(ROOT, f).replace(/\\/g, '/');
    if (/^lib\/grow|^lib\/billing|^app\/api\/(grow|billing)\//.test(rel)) return rel;
    const src = fs.readFileSync(f, { encoding: 'utf8', raw: true } as never).toString();
    for (const m of src.matchAll(/(?:from\s+|import\s*\(\s*|require\(\s*)['"]([^'"]+)['"]/g)) {
      const r = resolveImport(f, m[1]);
      if (r && !/\.json$/.test(r)) stack.push(r);
    }
  }
  return null;
}
function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (/\.(ts|tsx|js|jsx)$/.test(e.name)) out.push(p);
  }
  return out;
}
await ok('no route that can reach Grow or billing is pinned to sin1', () => {
  for (const f of walk(path.join(ROOT, 'app'))) {
    const src = fs.readFileSync(f, { encoding: 'utf8', raw: true } as never).toString();
    const m = src.match(/export\s+const\s+preferredRegion\s*=\s*([^;\n]+)/);
    if (!m || !/sin1/.test(m[1])) continue;
    assert.equal(reachesMoney(f), null, `${path.relative(ROOT, f)} is pinned to sin1 but imports Grow/billing`);
  }
  const vj = JSON.parse(fs.readFileSync('vercel.json', 'utf8')) as { regions?: string[]; functions?: Record<string, { regions?: string[] }> };
  for (const [p, cfg] of Object.entries(vj.functions || {})) {
    if (!(cfg.regions || []).includes('sin1')) continue;
    assert.ok(!/grow|billing|pay|vouchers\/buy|memberships|book-appointment/.test(p), `vercel.json pins ${p} to sin1`);
  }
  // The guard itself works: a Grow route is detected as reaching Grow.
  assert.ok(reachesMoney(path.join(ROOT, 'app/api/memberships/link/route.ts')));
});

// ── 12. signup WhatsApp opt-in only when the welcome is live ────────────────
await ok('signup: the welcome WhatsApp opt-in is shown and saved only when OWNER_WELCOME_WA=live', () => {
  const layout = raw('app/signup/layout.tsx');
  assert.match(layout, /WelcomeOptInProvider live=\{welcomeMode\(\) === 'live'\}/);
  // The form is app/signup/SignupForm.tsx since 2026-12-15 (/signup, /signup/ar, /signup/en all sit under this layout).
  const page = raw('app/signup/SignupForm.tsx');
  assert.match(page, /\{welcomeLive && <label htmlFor="signup-wa-optin"/);
  assert.match(page, /waOptIn && welcomeLive \?/);
});

console.log(`\n${n} checks passed`);
