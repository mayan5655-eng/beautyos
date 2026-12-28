// lib/scanToken.ts
//
// SERVER ONLY. Never import this into a client component - it reads a secret.
//
// Signs the public skin-scanner link so that the tenant it names cannot be
// forged.
//
// ── What this fixes, and what it does NOT ──────────────────────────────────
// /api/skin-scan is a PUBLIC route with no session, and it took tenantId
// straight from the request body. Anyone could therefore attribute the cost of
// the app's single most expensive call to any business they cared to name -
// which is why skin-scan usage records `attribution: 'claimed'`.
//
// A signature fixes exactly that: naming a tenant whose link you never had.
//
// It does NOT stop abuse by someone who HAS a link, because the link is public
// by design - it lives in an Instagram bio, on printed cards, in a QR code.
// Anyone who can see it can use it. The defence against that is the monthly
// ceiling in lib/skinScanQuota.ts, not this file. Do not let a valid signature
// convince you the route is protected from volume; it is protected from
// misattribution.
//
// ── No expiry, deliberately ────────────────────────────────────────────────
// This is the one real departure from lib/confirmToken.ts, which signs a
// short-lived action link. A scanner link is a DURABLE PUBLIC ARTEFACT: it is
// printed, screenshotted and pasted into a bio, and it has to keep working for
// as long as those exist. A token that expired would break her funnel silently
// - the QR code on the counter would simply stop producing leads, with no error
// she would ever see. Rotation, if it is ever needed, is by changing the
// secret, which invalidates every link at once and is a deliberate act.

import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

// The signing key: SCAN_LINK_SECRET if set, else CONFIRM_LINK_SECRET (the
// historical choice, namespaced by PURPOSE below), else the service-role key
// with the loud warning lib/linkSecret.ts prints. Verification tries every
// key in that chain, so setting a dedicated variable later does not turn the
// QR code on her counter into a dead link - the durable-artefact rule at the
// top of this file is exactly why.
import { signingSecret, legacySecrets } from './linkSecret.ts';

function secret(): string {
  const dedicated = String(process.env.SCAN_LINK_SECRET || '').trim();
  if (dedicated) return dedicated;
  return signingSecret('CONFIRM_LINK_SECRET');
}

function allSecrets(): string[] {
  const out: string[] = [];
  for (const s of [String(process.env.SCAN_LINK_SECRET || '').trim(), ...legacySecrets('CONFIRM_LINK_SECRET')]) {
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

// Namespaced so a scanner signature can never be replayed as a confirm-link
// signature, or vice versa, even though they share a secret.
const PURPOSE = 'skin-scan';

/** Signature binding one tenant id to the scanner link. URL-safe, 32 chars. */
export function signScanLink(tenantId: string): string {
  return createHmac('sha256', secret())
    .update(`${PURPOSE}:${tenantId}`)
    .digest('base64url')
    .slice(0, 32);
}

/**
 * Constant-time check. Returns false rather than throwing on malformed input,
 * so a garbage query string is an ordinary rejection and not a 500.
 */
export function verifyScanLink(tenantId: string, token: string | null | undefined): boolean {
  if (!tenantId || !token) return false;
  const b = Buffer.from(String(token));
  let keys: string[];
  try {
    keys = allSecrets();
  } catch {
    return false;
  }
  for (const key of keys) {
    const expected = createHmac('sha256', key).update(`${PURPOSE}:${tenantId}`).digest('base64url').slice(0, 32);
    const a = Buffer.from(expected);
    // timingSafeEqual throws on a length mismatch, which would itself leak
    // length. Compare lengths first and return the same false either way.
    if (a.length === b.length && timingSafeEqual(a, b)) return true;
  }
  return false;
}

/** The full public scanner URL for a tenant, signed. */
export function buildScanUrl(baseUrl: string, tenantId: string): string {
  const base = String(baseUrl || '').replace(/\/+$/, '');
  return `${base}/skin-scan?t=${encodeURIComponent(tenantId)}&s=${signScanLink(tenantId)}`;
}

// ── The report itself, signed ──────────────────────────────────────────────────────────────
//
// /api/skin-scan/send used to take the whole report (and the phone) from the request body and
// WhatsApp it from the Kalmea number: anyone could make the platform number send text of their
// choosing, labelled with any business's name. Now the scan route signs the exact report it
// produced, and /send builds its message only from a report whose signature verifies - so the
// text is always what the model wrote for a real scan, never what the caller typed.
//
// Bound to the tenant (a report signed for one business cannot be sent as another's) and to the
// canonical JSON of the report (one changed character fails). Short-lived: she reads the report
// and sends it within minutes; a token found in a log tomorrow is dead. Namespaced like the
// link signature so neither can be replayed as the other.
//
// Bound to the BROWSER that ran the scan (2026-12-26 audit): until then the token was bound to the
// tenant and the report but not to the client it was issued to, so a report + token copied out of
// a log, a shared screenshot of the network tab or a forwarded request body could be sent from
// anywhere, by anyone, for six hours. Now /api/skin-scan sets a random, HttpOnly, path-scoped
// cookie (SCAN_BIND_COOKIE) on the visitor's browser and folds it into the MAC; /send reads the
// cookie from the request and the token verifies only with it. Page script cannot read the cookie,
// so the token alone is useless anywhere but the browser it was issued to.
//
// What this still does NOT do: stop the holder of that browser sending her own report to several
// numbers. That needs the report stored and marked used (a table); the caps in lib/outboundCap.js
// and lib/rateLimit.ts bound it, and what could be sent is a real AI report, not chosen text.

const REPORT_PURPOSE = 'skin-scan-report';
export const REPORT_TOKEN_TTL_MS = 6 * 60 * 60 * 1000;

/** JSON with object keys sorted at every depth, so the same report always hashes the same. */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}

/** The cookie that binds a report token to the browser that ran the scan. HttpOnly, scoped to /api/skin-scan. */
export const SCAN_BIND_COOKIE = 'k_scan_bind';
const BINDING_RE = /^[A-Za-z0-9_-]{24,64}$/;

/** True for a value this module could have minted as a binding (shape only; the MAC does the rest). */
export function isScanBinding(v: unknown): v is string {
  return typeof v === 'string' && BINDING_RE.test(v);
}

/** A fresh, unguessable binding for one visitor's browser. */
export function newScanBinding(): string {
  return randomBytes(24).toString('base64url');
}

/** The binding from a Cookie header, or null when absent or malformed. */
export function bindingFromCookieHeader(header: string | null | undefined): string | null {
  for (const part of String(header || '').split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== SCAN_BIND_COOKIE) continue;
    const v = part.slice(eq + 1).trim();
    return isScanBinding(v) ? v : null;
  }
  return null;
}

/** The Set-Cookie value that hands a binding to the scanning browser, alive as long as a report token is. */
export function scanBindingSetCookie(binding: string): string {
  return `${SCAN_BIND_COOKIE}=${binding}; Path=/api/skin-scan; Max-Age=${Math.floor(REPORT_TOKEN_TTL_MS / 1000)}; HttpOnly; Secure; SameSite=Strict`;
}

// A bound token folds the binding into the message; an unbound one (binding '') signs the old message, which /send no
// longer accepts because lib/skinScanGuard.ts checkSendPayload refuses a request without a valid binding.
const reportMac = (key: string, tenantId: string, iat: string, report: unknown, binding = '') =>
  createHmac('sha256', key)
    .update(binding
      ? `${REPORT_PURPOSE}:${tenantId}:${iat}:b=${binding}:${canonicalJson(report)}`
      : `${REPORT_PURPOSE}:${tenantId}:${iat}:${canonicalJson(report)}`)
    .digest('base64url').slice(0, 32);

export function signScanReport(tenantId: string, report: unknown, now: number = Date.now(), binding = ''): string {
  const iat = Math.floor(now / 1000).toString(36);
  return `${iat}.${reportMac(secret(), tenantId, iat, report, binding)}`;
}

export function verifyScanReport(tenantId: string, report: unknown, token: string | null | undefined, now: number = Date.now(), binding = ''): boolean {
  if (!tenantId || !report || typeof token !== 'string') return false;
  if (binding && !isScanBinding(binding)) return false;
  const dot = token.indexOf('.');
  if (dot < 1) return false;
  const iat = token.slice(0, dot);
  const issuedMs = parseInt(iat, 36) * 1000;
  if (!Number.isFinite(issuedMs) || now - issuedMs > REPORT_TOKEN_TTL_MS || issuedMs - now > 5 * 60 * 1000) return false;
  const b = Buffer.from(token.slice(dot + 1));
  let keys: string[];
  try { keys = allSecrets(); } catch { return false; }
  for (const key of keys) {
    const a = Buffer.from(reportMac(key, tenantId, iat, report, binding));
    if (a.length === b.length && timingSafeEqual(a, b)) return true;
  }
  return false;
}
