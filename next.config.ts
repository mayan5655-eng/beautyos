import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";
import { securityHeaders } from "./lib/securityHeaders";
import { academyEnabled } from "./lib/academy";
import { metaPixelId, META_PIXEL_PATHS } from "./lib/metaPixel";
import { readdirSync } from "node:fs";
import { join } from "node:path";

// A business's own public page is /<slug> (app/[slug]); every other one-segment address is one of the app's own folders
// (dashboard, admin, pay, signup...). Read from app/ itself so a new folder is excluded automatically. Used only to let a
// business's own ad pixels load on her pages (app/TenantPixels.tsx) and nowhere else.
const APP_ROUTES = (() => {
  try {
    return readdirSync(join(process.cwd(), "app"), { withFileTypes: true })
      .filter((d) => d.isDirectory() && /^[a-z0-9-]+$/i.test(d.name))
      .map((d) => d.name);
  } catch { return ["dashboard", "admin", "api", "pay", "signup", "login"]; }
})();
const TENANT_SLUG_SOURCE = `/:slug((?!(?:${APP_ROUTES.join("|")})$)[^/.]+)`;

// Tenant photos live in Supabase storage and are served by the optimizer, so the
// storage host has to be on the allowlist. Derived from the same env var the
// app talks to Supabase with, and limited to the PUBLIC bucket path - the
// private client-images bucket is signed-URL only and never goes through here.
const supabaseHost = (() => {
  try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '').hostname; } catch { return ''; }
})();

const nextConfig: NextConfig = {
  // ffmpeg-static: kept external so its index.js resolves the binary next to itself in node_modules (bundled, __dirname would
  // point into .next and the path would not exist). The binary is not a require(), so tracing would leave it out: it is
  // listed for the one route that runs it below (~80 MB, inside the 250 MB unzipped function limit; no other route carries it).
  serverExternalPackages: ['@supabase/ssr', '@supabase/supabase-js', 'ffmpeg-static'],

  // "512 פרוטוקולים": the protocol files are read from disk by this one route (it checks the plan first), so they ship with it.
  outputFileTracingIncludes: { '/api/protocol-book/[id]': ['./data/protocol-book/**/*'], '/api/protocol-book/search': ['./data/protocol-book/**/*'], '/api/advisor': ['./data/protocol-book/he/*.json', './data/protocol-book/ar/*.json', './data/protocol-book/en/*.json', './data/protocol-book/forms.json'], '/protocols/q/[slug]': ['./data/protocol-book/he/*.json', './data/protocol-book/forms.json'], '/protocols/ar/q/[slug]': ['./data/protocol-book/ar/*.json', './data/protocol-book/forms.json'], '/api/protocol-book/pdf': ['./data/protocol-book-pdf/*.pdf', './public/design-fonts/Assistant-600.ttf'], '/api/marketing/reel/convert': ['./node_modules/ffmpeg-static/ffmpeg', './node_modules/ffmpeg-static/index.js', './node_modules/ffmpeg-static/package.json'] },

  // The stylesheet is small (a few KB gzipped) and every page needs all of it
  // before first paint, so as a separate file it is nothing but a round trip
  // standing between the HTML and the first pixel - Lighthouse put that at
  // 150-540 ms of render-blocking on every page, on a 150 ms-RTT mobile link.
  // Inlined, it arrives with the document. The cost is a few KB of HTML per
  // navigation that a cached stylesheet would have saved a returning visitor.
  experimental: { inlineCss: true },

  // Which deployment the browser code belongs to (lib/buildId.ts). The update banner compares it with /api/version.
  env: { NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || 'dev' },

  turbopack: {
    resolveAlias: {
      // Next prepends a ~1 KB block to the main chunk that back-fills
      // String.prototype.trimStart, Array.prototype.at/flat/flatMap,
      // Object.fromEntries and Object.hasOwn. Every one of them exists in
      // the browsers Next itself supports (Chrome/Edge/Firefox 111+, Safari
      // 16.4+ - the floor in its docs), so it is dead weight that Lighthouse
      // reports as "Legacy JavaScript" on every page.
      '../build/polyfills/polyfill-module': './lib/emptyPolyfill.js',
    },
  },

  // Brand marks are served by app/BrandImage.tsx through /_next/image as WebP
  // at the width they are drawn at. 85 is the one non-default quality it uses
  // (fine icon strokes); Next 16 rejects any quality not listed here. The
  // files are unhashed and rarely change, so cache the optimized output for 31
  // days instead of the 4-hour default - re-requesting a mark on every visit
  // is exactly what made first load slow.
  images: {
    qualities: [75, 85],
    minimumCacheTTL: 2678400,
    remotePatterns: supabaseHost
      ? [{ protocol: 'https', hostname: supabaseHost, pathname: '/storage/v1/object/public/**' }]
      : [],
  },

  // Every response, pages and API routes alike. Built in lib/securityHeaders.ts
  // so the policy is one readable, testable list rather than a string here.
  // The development flag loosens exactly two things (eval for React Refresh,
  // the hot-reload socket) and drops HSTS, which has no business on localhost.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders({ dev: process.env.NODE_ENV !== "production" }),
      },
      // A business's own ad pixels: her public page and booking page only (lib/securityHeaders.ts, tenantPixels). Before /pay so
      // nothing here can loosen the payment page, and Kalmea's own pages are excluded by APP_ROUTES (and "/" has no slug).
      { source: TENANT_SLUG_SOURCE, headers: securityHeaders({ dev: process.env.NODE_ENV !== "production", tenantPixels: true }) },
      { source: "/book", headers: securityHeaders({ dev: process.env.NODE_ENV !== "production", tenantPixels: true }) },
      // Later rules override earlier ones for the same header: only the Grow payment page may load Grow's wallet (see buildCsp).
      {
        source: "/pay/:token*",
        headers: securityHeaders({ dev: process.env.NODE_ENV !== "production", grow: true }),
      },
      // Kalmea's own Meta Pixel: the landing and the signup page only, and only when NEXT_PUBLIC_META_PIXEL_ID is set
      // (lib/metaPixel.ts). Never the app, never a business's public pages.
      ...(metaPixelId()
        ? META_PIXEL_PATHS.map((source) => ({ source, headers: securityHeaders({ dev: process.env.NODE_ENV !== "production", pixel: true }) }))
        : []),
      // Kalmea Academy (lib/academy.ts): the lesson pages may frame YouTube (nocookie) and Vimeo players, nothing else, and only
      // while NEXT_PUBLIC_ACADEMY is on. Off, this rule does not exist and the Academy pages answer 404 anyway.
      ...(academyEnabled()
        ? [{ source: "/dashboard/academy/:path*", headers: securityHeaders({ dev: process.env.NODE_ENV !== "production", academy: true }) }]
        : []),
      // Apple Pay domain verification (Grow wallet): the file has no extension, so it was served as application/octet-stream and a
      // browser downloaded it. Apple and Grow want it readable as text at this exact path.
      {
        source: "/.well-known/apple-developer-merchantid-domain-association",
        headers: [
          { key: "Content-Type", value: "text/plain; charset=utf-8" },
          { key: "Content-Disposition", value: "inline" },
        ],
      },
    ];
  },
};

// Sentry build plugin. Its job at build time is source maps: without them a
// production stack trace is a list of one-letter names in a minified chunk and
// tells you nothing. With them, a report points at the line in beautyos.jsx.
//
// Every option below is env-driven and the whole step degrades to "skip the
// upload, build normally" when SENTRY_AUTH_TOKEN is absent - which is the state
// on a laptop and on any deploy made before the Sentry project exists. The
// build must never fail because an observability credential is missing.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,

  // Upload maps for the framework chunks too, not just our own files. The
  // hook-order crash that took production down lived in a React internals
  // frame; without this it stays unreadable.
  widenClientFileUpload: true,

  // Delete the .map files after they have been uploaded so they are never
  // served from the public build. Source maps are the whole codebase - this is
  // the difference between Sentry being able to read the app and the internet
  // being able to.
  sourcemaps: {
    deleteSourcemapsAfterUpload: true,
  },

  // NOTE: `disableLogger` (strip Sentry's own debug logging from the client
  // bundle) is deliberately NOT set. It is deprecated in favour of
  // webpack.treeshake.removeDebugLogging, and neither has any effect here -
  // Next 16 builds with Turbopack, which that option does not support. Setting
  // it only produced a deprecation warning on every build.

  // Do not send build telemetry to Sentry.
  telemetry: false,

  // Quiet during local builds, verbose in CI where the log is the only way to
  // find out an upload silently did not happen.
  silent: !process.env.CI,
});
