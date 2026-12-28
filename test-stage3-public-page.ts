// Stage 3 (2026-12-28): her public page (/[slug]) - links on kalmea.app, no stray section padding, one price format, no
// repeated call-to-action pair, empty sections hidden.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { publicPrice } from './lib/publicLanding.ts';
import { APP_URL } from './lib/appUrl.ts';

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };
const raw = (p: string) => readFileSync(p, { encoding: 'utf8', raw: true } as never) as unknown as string;

ok('the app URL falls back to kalmea.app, never a vercel.app alias', () => {
  assert.equal(raw('lib/appUrl.ts').includes("const FALLBACK = 'https://kalmea.app';"), true);
  if (!process.env.NEXT_PUBLIC_APP_URL) assert.equal(APP_URL, 'https://kalmea.app');
  for (const p of ['app/api/whatsapp-webhook/route.js', 'app/api/send-reminder-manual/route.js', 'app/api/skin-scan/link/route.js']) {
    assert.doesNotMatch(raw(p), /beautyos-theta\.vercel\.app/, p);
  }
});

ok('canonical and OpenGraph on her page are built on APP_URL', () => {
  const src = raw('app/[slug]/page.tsx');
  assert.match(src, /metadataBase: new URL\(APP_URL\)/);
  assert.match(src, /alternates: \{ canonical: `\/\$\{slug\}` \}/);
});

ok('her page is public in the session proxy (one top-level segment, and /<slug>/gift)', () => {
  const mw = raw('lib/supabase/middleware.ts');
  assert.match(mw, /single top-level segment/);
});

ok('price: "300 ₪" with a no-break space, in the page locale; nothing for no price', () => {
  assert.equal(publicPrice(300, 'he-IL'), '300\u00a0₪');
  assert.equal(publicPrice(1250, 'he-IL'), '1,250\u00a0₪');
  assert.equal(publicPrice(0, 'he-IL'), '');
  assert.equal(publicPrice(NaN, 'he-IL'), '');
  const src = raw('app/PublicLandingPage.tsx');
  assert.doesNotMatch(src, /`₪\$\{/, 'no "₪300" left on the page');
});

ok('the page resets the landing page\'s .lp-sec padding (globals.css) so sections have no empty bands', () => {
  assert.match(raw('app/globals.css'), /\.lp-sec \{ padding: 52px 20px; \}/, 'the collision this guards against');
  assert.match(raw('app/PublicLandingPage.tsx'), /\.lp-sec \{ margin: 0 16px 28px; padding: 0; \}/);
});

ok('the plan section shows its buttons only after a pick; results are hidden when there are none', () => {
  const src = raw('app/PublicLandingPage.tsx');
  assert.match(src, /\{picked\.length > 0 && \(\n\s*<div style=\{\{ display: "flex", flexDirection: "column", gap: 8, marginTop: 14 \}\}>/);
  assert.doesNotMatch(src, /tr\("שאלה בוואטסאפ"\)/);
  assert.match(src, /\{results\.length > 0 && \(\n\s*<Section title=\{tr\("תוצאות אמיתיות"\)\}>/);
});

console.log(`\n${n} passed`);
