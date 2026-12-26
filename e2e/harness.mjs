// e2e/harness.mjs
//
// The browser harness for the E2E suite (e2e/run.mjs). Every page it opens goes through one network guard, installed
// before the page loads anything, so a test cannot reach the outside world or write to a server by accident:
//
//   * Third-party hosts (Meta pixel, Google fonts/maps, vercel.live, wa.me ...) are aborted. Only the app's own origin and
//     the Supabase project (the public page reads its settings there) are reachable.
//   * Images, fonts and media are aborted unless E2E_FULL_ASSETS=1. The flows do not need pixels, and fewer connections
//     through the session proxy means fewer transient 403s on cold Vercel edges (seen while building this suite).
//   * Any request that can WRITE (anything but GET/HEAD/OPTIONS) to the app or to Supabase must be answered by a mock the
//     test installed (page.route, which wins over this guard), or match a read-only rule listed in READ_ONLY_WRITES below.
//     Anything else is aborted and FAILS the test with the URL, so a new POST added to the page shows up here instead of
//     silently booking an appointment or sending a message.
//
// Safety constants: the demo cosmetics tenant is the only business these tests open. The owner's real tenant id is listed
// only so the guard can refuse it if it ever appears in a URL or a body.

import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import path from 'node:path';

export const DEMO_TENANT = '00000000-0000-0000-0000-000000000001';
export const DEMO_SLUG = 'demo-cosmetics';
const REAL_TENANT = '448e9e45-2251-4572-b665-886c5bc7a4c8';
const SUPABASE_HOST = 'bpenguefwgygxiydabmk.supabase.co';

// Playwright is not a dependency of this repo (it would add a browser download to every Vercel build). Resolved from the
// repo first, then from the global install that ships with the dev/agent machines; PLAYWRIGHT_MODULE overrides both.
export function loadPlaywright() {
  const req = createRequire(import.meta.url);
  const tries = [process.env.PLAYWRIGHT_MODULE, 'playwright'];
  try { tries.push(path.join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'playwright')); } catch { /* no npm on PATH */ }
  for (const t of tries.filter(Boolean)) {
    try { return req(t); } catch { /* next */ }
  }
  throw new Error('playwright not found: npm i -g playwright (browsers: npx playwright install chromium), or set PLAYWRIGHT_MODULE');
}

// POSTs that only read. Each rule names where it was proven read-only in the code.
const READ_ONLY_WRITES = [
  // Supabase RPCs the public page calls through anonRpc (app/BookingPage.jsx): get_* functions are SECURITY DEFINER reads.
  { why: 'supabase get_* rpc (public reads)', test: (u) => u.host === SUPABASE_HOST && /^\/rest\/v1\/rpc\/get_[a-z_]+$/.test(u.pathname) },
  // The confirm page's peeks: app/api/confirm/route.ts and app/api/confirm/reschedule/route.ts return before any update
  // when body.peek === true (and the signature is checked before the database is read at all).
  { why: 'confirm peek', test: (u, body) => /^\/api\/confirm(\/reschedule)?$/.test(u.pathname) && body && body.peek === true },
  // Vercel's bot-protection challenge (the edge answers 403 with a proof-of-work page and posts the answer here). Not the app.
  { why: 'vercel challenge', test: (u) => u.pathname.startsWith('/.well-known/vercel/security/') },
];

// Writes that are only counters (no message, no booking) are answered here the way their route answers, so test visits never
// land in Kalmea's own statistics.
const SINKS = [
  // The landing funnel step counter (lib/funnel.ts -> app/api/funnel, which answers 204 with no body).
  { test: (u) => u.pathname === '/api/funnel', answer: { status: 204, body: '' } },
];

function parseBody(req) {
  try { return JSON.parse(req.postData() || 'null'); } catch { return null; }
}

/**
 * A fresh context + page with the guard installed. Returns { page, problems, unsafe, close }.
 *   problems: uncaught page errors, same-origin 5xx answers (fail the test)
 *   warnings: console errors and 4xx on static assets (printed, do not fail)
 *   unsafe:   writes the guard refused (fail the test)
 */
export async function openPage(browser, base, { viewport = { width: 430, height: 900 }, allowWrite = null } = {}) {
  const origin = new URL(base).origin;
  // A normal Chrome user agent: "HeadlessChrome" sends Vercel's bot protection into its challenge page on most first loads.
  const userAgent = `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${browser.version()} Safari/537.36`;
  const context = await browser.newContext({ viewport, locale: 'he-IL', timezoneId: 'Asia/Jerusalem', serviceWorkers: 'block', userAgent });
  const page = await context.newPage();
  const problems = [];
  const warnings = [];
  const unsafe = [];
  const fullAssets = process.env.E2E_FULL_ASSETS === '1';

  await context.route('**/*', async (route) => {
    const req = route.request();
    const u = new URL(req.url());
    const method = req.method();
    const sameOrigin = u.origin === origin;
    const supabase = u.host === SUPABASE_HOST;
    if (u.protocol === 'data:' || u.protocol === 'blob:') return route.continue();
    if (!sameOrigin && !supabase) return route.abort('blockedbyclient');
    if (!fullAssets && ['image', 'font', 'media'].includes(req.resourceType())) return route.abort('blockedbyclient');
    const raw = req.postData() || '';
    if (raw.includes(REAL_TENANT) || u.href.includes(REAL_TENANT)) {
      unsafe.push(`refused: request names the owner's real tenant: ${method} ${u.pathname}`);
      return route.abort('blockedbyclient');
    }
    if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return route.continue();
    const sink = SINKS.find((x) => x.test(u));
    if (sink && sameOrigin) return route.fulfill(sink.answer);
    const body = parseBody(req);
    const rule = READ_ONLY_WRITES.find((r) => r.test(u, body));
    if (rule) return route.continue();
    if (allowWrite && allowWrite(u, body, method)) return route.continue();
    unsafe.push(`unmocked write refused: ${method} ${u.href.replace(origin, '')} ${raw.slice(0, 160)}`);
    return route.abort('blockedbyclient');
  });

  page.on('pageerror', (e) => problems.push(`pageerror: ${String(e.message).slice(0, 300)}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    // Our own aborts and vercel.live's toolbar (preview deployments only) are noise, not the page.
    if (/ERR_BLOCKED_BY_CLIENT|ERR_FAILED|vercel\.live/.test(t)) return;
    warnings.push(`console: ${t.slice(0, 240)}`);
  });
  page.on('response', (r) => {
    const u = new URL(r.url());
    if (u.origin !== origin || u.pathname.startsWith('/.well-known/vercel/')) return;
    if (r.status() >= 500) problems.push(`HTTP ${r.status()} ${r.request().method()} ${u.pathname}${u.search}`);
    else if (r.status() >= 400 && u.pathname.startsWith('/_next/')) warnings.push(`HTTP ${r.status()} ${u.pathname}`);
  });

  return { page, context, problems, warnings, unsafe, close: () => context.close() };
}

/**
 * page.goto that gets past Vercel's bot challenge when the edge serves it anyway: the challenge page solves itself and
 * reloads the real page. Returns the status of the page that finally loaded.
 */
export async function gotoOk(page, url, { timeout = 60000 } = {}) {
  const settle = () => page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  let res = await page.goto(url, { waitUntil: 'load', timeout });
  await settle();
  const challenged = (r) => r && r.status() === 403 && /challenge/i.test(r.headers()['x-vercel-mitigated'] || '');
  for (let i = 0; i < 3 && challenged(res); i++) {
    // The challenge page solves itself and reloads; if it has not by then, load the page again.
    res = await page.waitForEvent('response', { predicate: (r) => r.request().isNavigationRequest() && r.url().split('#')[0] === page.url().split('#')[0], timeout: 20000 }).catch(() => null)
      || await page.goto(url, { waitUntil: 'load', timeout });
    await page.waitForLoadState('load').catch(() => {});
    await settle();
  }
  return res ? res.status() : 0;
}

// ── small assertion helpers ───────────────────────────────────────────────────────────────────────────────────────

export class AssertionError extends Error {}

export function expect(cond, msg) {
  if (!cond) throw new AssertionError(msg);
}

export function expectEqual(actual, expected, msg) {
  if (actual !== expected) throw new AssertionError(`${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

/** Visible text of the page, whitespace collapsed. */
export async function bodyText(page) {
  return (await page.innerText('body')).replace(/\s+/g, ' ');
}

/** Wait until `text` is visible somewhere on the page. */
export async function waitText(page, text, timeout = 15000) {
  await page.getByText(text, { exact: false }).first().waitFor({ state: 'visible', timeout });
}

export function minutesOf(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
}
