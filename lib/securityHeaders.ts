// lib/securityHeaders.ts
//
// The response headers every page and route gets, built in one place so they
// can be read, argued with, and tested without a browser.
//
// ── Why there were none ────────────────────────────────────────────────────
// next.config.ts had no headers() at all. So the booking page could be framed
// by any site (a clickjack over "confirm my appointment" is a real attack on
// a page whose whole job is one button), nothing pinned the transport, and
// the browser was free to sniff types. The seven-lens review listed this as
// one afternoon; this is that afternoon.
//
// ── What the policy has to allow, and where each line comes from ──────────
//   script-src   'self' plus 'unsafe-inline': Next 16 emits inline scripts
//                for hydration and the install-prompt catcher in layout.tsx
//                is a bare inline <script> by design. No nonce yet - that is
//                a later tightening, not a blocker. cdnjs.cloudflare.com for
//                html2canvas, which PostDesigner.tsx loads from there.
//                'unsafe-eval' in development only, for React Refresh.
//   style-src    'unsafe-inline' because the app is inline-styled end to end;
//                fonts.googleapis.com for the @import in three style blocks.
//   font-src     fonts.gstatic.com for those, data: for next/font inlining.
//                signed URLs, Facebook profile pictures - plus blob: and data:
//                for canvases and previews. Images are the low-risk class.
//   media-src    blob: for the reel studio's player.
//   connect-src  the Supabase project (REST, auth, storage, realtime) and
//                Sentry ingest. The Supabase host is read from
//                NEXT_PUBLIC_SUPABASE_URL at build so a custom domain works;
//                *.supabase.co stays as the fallback. ws: in development for
//                hot reload.
//   worker-src   'self' for the service worker, blob: for anything a library
//                spins up.
//   frame-src    'none': nothing on this product is embedded. The Facebook
//                share is a popup, not a frame. One opt-in exception: Grow's
//                registration form inside the Grow card, ONLY when
//                GROW_REGISTER_FRAME_ORIGIN names one Grow host (growRegisterFrameOrigin).
//                Second opt-in exception: the Academy's lesson video (lib/academy.ts parseVideoUrl), ONLY on /dashboard/academy
//                (next.config.ts passes `academy`) and ONLY while NEXT_PUBLIC_ACADEMY is on: exactly two origins,
//                www.youtube-nocookie.com and player.vimeo.com. Off, the CSP never names a video host.
//   frame-ancestors 'none': the point. Also sent as X-Frame-Options DENY for
//                the browsers that still read it.
//
// Anything blocked shows in the browser console as a CSP violation naming
// the directive, so a future addition that breaks is loud, not silent.

import { metaPixelId, META_PIXEL_SCRIPT_ORIGIN, META_PIXEL_BEACON_ORIGIN } from './metaPixel.ts';
import { academyEnabled, ACADEMY_FRAME_ORIGINS } from './academy.ts';

// The hosts the three ad tags load from and report to (app/PixelScripts.tsx).
export const TENANT_PIXEL_SCRIPT_ORIGINS = ['https://connect.facebook.net', 'https://analytics.tiktok.com', 'https://www.googletagmanager.com'];
export const TENANT_PIXEL_CONNECT_ORIGINS = ['https://connect.facebook.net', 'https://www.facebook.com', 'https://analytics.tiktok.com', 'https://analytics-ipv6.tiktokw.us', 'https://www.googletagmanager.com', 'https://www.google-analytics.com', 'https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://googleads.g.doubleclick.net', 'https://www.google.com'];
export const TENANT_PIXEL_FRAME_ORIGINS = ['https://td.doubleclick.net', 'https://www.googletagmanager.com'];

export type HeaderPair = { key: string; value: string };

function supabaseOrigin(env: Record<string, string | undefined>): string | null {
  const raw = String(env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

/** The Content-Security-Policy value. */
/**
 * The origins Grow's wallet needs on the payment page /pay/<token> and nowhere else: its own hosts and the wallet providers' (Google Pay).
 * Every other page keeps the strict policy: nothing here is added unless `grow` is passed.
 */
export const GROW_WALLET_ORIGINS = ['https://meshulam.co.il', 'https://*.meshulam.co.il', 'https://*.grow.link', 'https://*.grow.business', 'https://pay.google.com'];
/** Google Pay's readiness check inside the wallet connects here. */
const GROW_WALLET_CONNECT_EXTRA = ['https://google.com'];
/** The card form itself is Grow's card processor's page (sandbox ppsuat., live pps.), drawn in a frame. */
const GROW_WALLET_FRAME_EXTRA = ['https://*.creditguard.co.il'];

/**
 * Grow's registration form may be shown inside the Grow card (it posts { action, source: 'growRegister' } back). Off unless
 * GROW_REGISTER_FRAME_ORIGIN is set to ONE https origin on a Grow domain; anything else is ignored, so a typo cannot open
 * frame-src wide. Without it the card sends her to the form by SMS / a new tab instead.
 */
export function growRegisterFrameOrigin(env: Record<string, string | undefined> = process.env): string | null {
  const v = String(env.GROW_REGISTER_FRAME_ORIGIN || '').trim().toLowerCase().replace(/\/+$/, '');
  return /^https:\/\/([a-z0-9-]+\.)+(meshulam\.co\.il|grow\.business|grow\.link)$/.test(v) ? v : null;
}

export function buildCsp(opts: { dev?: boolean; env?: Record<string, string | undefined>; grow?: boolean; pixel?: boolean; academy?: boolean; tenantPixels?: boolean } = {}): string {
  const dev = !!opts.dev;
  const env = opts.env || process.env;
  const supabase = supabaseOrigin(env);
  const supabaseWs = supabase ? supabase.replace(/^https:/, 'wss:') : null;

  const connect = [
    "'self'",
    'https://*.supabase.co',
    'wss://*.supabase.co',
    supabase,
    supabaseWs,
    'https://*.ingest.sentry.io',
    'https://*.ingest.us.sentry.io',
    'https://*.ingest.de.sentry.io',
    dev ? 'ws://localhost:*' : null,
    dev ? 'http://localhost:*' : null,
  ].filter(Boolean);

  // CE.SDK loads its engine (script + wasm + assets) from IMG.LY's CDN. Only
  // when the design studio's editor renderer is CE.SDK (NEXT_PUBLIC_DESIGN_
  // RENDERER=cesdk, app/design/renderers) or the reel POC is on
  // (NEXT_PUBLIC_CESDK_POC=1). Off, the CSP never names the vendor.
  const cesdkPoc = env.NEXT_PUBLIC_CESDK_POC === '1' || env.NEXT_PUBLIC_DESIGN_RENDERER === 'cesdk';
  const cesdkCdn = cesdkPoc ? ['https://cdn.img.ly'] : [];
  if (cesdkPoc) connect.push('https://cdn.img.ly');

  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': ["'self'", "'unsafe-inline'", 'https://cdnjs.cloudflare.com', ...(dev ? ["'unsafe-eval'"] : []), ...cesdkCdn, ...(cesdkPoc ? ["'wasm-unsafe-eval'"] : [])],
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:', ...cesdkCdn],
    'img-src': ["'self'", 'data:', 'blob:', 'https:'],
    'media-src': ["'self'", 'blob:', 'data:'],
    'connect-src': connect as string[],
    'worker-src': ["'self'", 'blob:'],
    'manifest-src': ["'self'"],
    'frame-src': opts.grow ? ["'self'", ...GROW_WALLET_ORIGINS, ...GROW_WALLET_FRAME_EXTRA] : growRegisterFrameOrigin(env) ? [growRegisterFrameOrigin(env) as string] : ["'none'"],
    'frame-ancestors': ["'none'"],
    'form-action': ["'self'"],
    'base-uri': ["'self'"],
    'object-src': ["'none'"],
  };
  if (opts.grow) {
    directives['script-src'].push(...GROW_WALLET_ORIGINS);
    directives['connect-src'].push(...GROW_WALLET_ORIGINS, ...GROW_WALLET_CONNECT_EXTRA);
    directives['style-src'].push(...GROW_WALLET_ORIGINS);
    directives['font-src'].push(...GROW_WALLET_ORIGINS);
  }
  // Kalmea's own Meta Pixel (lib/metaPixel.ts): only on the paths next.config.ts passes `pixel` for (the landing and /signup),
  // and only when NEXT_PUBLIC_META_PIXEL_ID is set. Every other page, and every page while the id is empty, never names Meta.
  if (opts.pixel && metaPixelId(env)) {
    directives['script-src'].push(META_PIXEL_SCRIPT_ORIGIN);
    directives['connect-src'].push(META_PIXEL_BEACON_ORIGIN, META_PIXEL_SCRIPT_ORIGIN);
    directives['img-src'].push(META_PIXEL_BEACON_ORIGIN);
  }
  // A cosmetician's OWN ad pixels (app/PixelScripts.tsx): only on her public page and booking page (next.config.ts passes
  // tenantPixels for /book and a business's /<slug>), never the dashboard, admin, payment or Kalmea's own pages. The tags still load
  // only when she set an id AND her visitor agreed.
  if (opts.tenantPixels) {
    directives['script-src'].push(...TENANT_PIXEL_SCRIPT_ORIGINS);
    directives['connect-src'].push(...TENANT_PIXEL_CONNECT_ORIGINS);
    directives['frame-src'] = [...directives['frame-src'].filter((v) => v !== "'none'"), ...TENANT_PIXEL_FRAME_ORIGINS];
  }
  // Kalmea Academy lesson videos: the two embed origins parseVideoUrl ever produces, on the Academy pages, while the flag is on.
  if (opts.academy && academyEnabled(env)) {
    directives['frame-src'] = [...directives['frame-src'].filter((v) => v !== "'none'"), ...ACADEMY_FRAME_ORIGINS];
  }
  const parts = Object.entries(directives).map(([k, v]) => `${k} ${v.join(' ')}`);
  if (!dev) parts.push('upgrade-insecure-requests');
  return parts.join('; ');
}

/** Every header, for next.config.ts's headers(). */
export function securityHeaders(opts: { dev?: boolean; env?: Record<string, string | undefined>; grow?: boolean; pixel?: boolean; academy?: boolean; tenantPixels?: boolean } = {}): HeaderPair[] {
  const dev = !!opts.dev;
  const headers: HeaderPair[] = [
    { key: 'Content-Security-Policy', value: buildCsp(opts) },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    // Camera for the skin scanner's photo input, microphone for voice booking,
    // both first-party only. Everything else off.
    { key: 'Permissions-Policy', value: `camera=(self), microphone=(self), geolocation=(), payment=${opts.grow ? '(self "https://pay.google.com")' : '()'}, usb=(), interest-cohort=()` },
    { key: 'X-DNS-Prefetch-Control', value: 'on' },
  ];
  // Two years, subdomains included. Not `preload`: that is a one-way door
  // submitted to a browser list, and it belongs to a decision about the
  // final domain, not a config file.
  if (!dev) headers.push({ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' });
  return headers;
}
