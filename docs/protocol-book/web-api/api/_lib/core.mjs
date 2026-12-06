// Personal access codes for the protocol book web edition: pure logic, no I/O.
// Everything here is stateless and keyed by PB_CODE_SECRET (never hardcoded, never sent to the page).
//
// Grow code  = base32(transactionId) + 6-char HMAC tag, grouped XXXX-XXXX-XXXX (12 chars for ids < 2^30).
// Gumroad    = the license key Gumroad generates (32 hex chars, usually shown as 8-8-8-8).
// Device token (stored by the page) = "v1.<payload>.<tag>", payload {k:'w'|'g', id, iat}.
import { createHmac, timingSafeEqual, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

// digits and uppercase Latin only, no 0/O, 1/I (32 symbols, 5 bits each)
export const ALPHA = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const SIG_LEN = 6, MIN_ID_LEN = 6;

// A buyer on a Hebrew phone keyboard often types the Hebrew letter that sits on the Latin key.
// Map the standard Israeli layout back to the Latin key on the same position.
const HEB = { 'ש': 'A', 'נ': 'B', 'ב': 'C', 'ג': 'D', 'ק': 'E', 'כ': 'F', 'ע': 'G', 'י': 'H', 'ן': 'I', 'ח': 'J', 'ל': 'K', 'ך': 'L', 'צ': 'M',
  'מ': 'N', 'ם': 'O', 'פ': 'P', '/': 'Q', 'ר': 'R', 'ד': 'S', 'א': 'T', 'ו': 'U', 'ה': 'V', "'": 'W', 'ס': 'X', 'ט': 'Y', 'ז': 'Z' };

/** Normalize what the buyer typed: Hebrew-layout letters, case, spaces, dashes, invisible marks. */
export function normalize(input) {
  let s = String(input ?? '').normalize('NFKC').slice(0, 200);
  s = [...s].map(c => HEB[c] ?? c).join('').toUpperCase();
  return s.replace(/[\s\-_.‎‏‪-‮⁦-⁩]/g, '');
}

export function kindOf(norm) {
  if (/^[0-9A-F]{32}$/.test(norm)) return 'gumroad';
  if (norm.length >= MIN_ID_LEN + SIG_LEN && norm.length <= 20 && [...norm].every(c => ALPHA.includes(c))) return 'grow';
  return null;
}

const enc = (n, min) => { let s = ''; n = BigInt(n); do { s = ALPHA[Number(n % 32n)] + s; n /= 32n; } while (n > 0n); return s.padStart(min, ALPHA[0]); };
const dec = s => [...s].reduce((n, c) => n * 32n + BigInt(ALPHA.indexOf(c)), 0n);

export function secretOk(secret) { return typeof secret === 'string' && secret.length >= 32; }
const sub = (secret, label) => { if (!secretOk(secret)) throw new Error('PB_CODE_SECRET missing or shorter than 32 characters'); return createHmac('sha256', secret).update('pb-subkey:' + label).digest(); };
const tag = (key, msg) => createHmac('sha256', key).update(msg).digest();
const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

function sigChars(secret, id) {
  const h = tag(sub(secret, 'code'), 'grow-tx:' + id);
  const n = BigInt('0x' + h.subarray(0, 5).toString('hex')) >> 10n; // first 30 bits
  return enc(n, SIG_LEN).slice(-SIG_LEN);
}

export const group = s => s.match(/.{1,4}/g).join('-');

/** Code for a Grow transaction id (digits). */
export function codeFor(transactionId, secret) {
  const id = String(transactionId).trim();
  if (!/^[1-9]\d{0,15}$/.test(id)) throw new Error('transaction id must be a positive integer');
  return group(enc(id, MIN_ID_LEN) + sigChars(secret, id));
}

/** Verify a Grow-style code. Returns the transaction id (string) or null. Constant-time on the tag. */
export function verifyCode(input, secret) {
  const n = normalize(input);
  if (kindOf(n) !== 'grow') return null;
  const idPart = n.slice(0, -SIG_LEN), sig = n.slice(-SIG_LEN);
  const id = dec(idPart).toString();
  if (id === '0' || enc(id, MIN_ID_LEN) !== idPart) return null; // non-canonical spelling
  return same(sig, sigChars(secret, id)) ? id : null;
}

/** Transaction id inside a code, without checking the tag (support lookups only). */
export function idInCode(input) { const n = normalize(input); return kindOf(n) === 'grow' ? dec(n.slice(0, -SIG_LEN)).toString() : null; }

/** PB_REVOKED: comma separated codes, Grow transaction ids (digits, up to 11), or Gumroad license keys. */
export function revokedSet(env = '') {
  return new Set(String(env).split(/[,\n;]/).map(x => x.trim()).filter(Boolean).map(x => /^\d{1,11}$/.test(x) ? 'w:' + x : (kindOf(normalize(x)) === 'grow' ? 'w:' + idInCode(x) : 'g:' + normalize(x))));
}
export const isRevoked = (set, kind, id) => (kind === 'gumroad' || kind === 'g') ? set.has('g:' + normalize(id)) : set.has('w:' + String(id));

const b64 = b => Buffer.from(b).toString('base64url');
/** Device token the page keeps in localStorage. kind 'w' = Grow transaction id, 'g' = Gumroad license key. */
export function makeToken(kind, id, secret, now = Date.now()) {
  const p = b64(JSON.stringify({ k: kind, id: String(id), iat: Math.floor(now / 1000) }));
  return `v1.${p}.${b64(tag(sub(secret, 'token'), 'v1.' + p).subarray(0, 18))}`;
}
export function readToken(token, secret) {
  if (typeof token !== 'string' || token.length > 400) return null;
  const m = /^v1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(token);
  if (!m) return null;
  if (!same(m[2], b64(tag(sub(secret, 'token'), 'v1.' + m[1]).subarray(0, 18)))) return null;
  try { const o = JSON.parse(Buffer.from(m[1], 'base64url').toString()); return (o.k === 'w' || o.k === 'g') && typeof o.id === 'string' && Number.isInteger(o.iat) ? o : null; } catch { return null; }
}

/** Sealed (encrypted + authenticated) value for the short-lived payment cookie. Grow says never reveal processToken. */
export function seal(obj, secret) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', sub(secret, 'cookie'), iv);
  const body = Buffer.concat([c.update(JSON.stringify(obj)), c.final()]);
  return b64(Buffer.concat([iv, c.getAuthTag(), body]));
}
export function unseal(s, secret) {
  try {
    const b = Buffer.from(String(s), 'base64url'); if (b.length < 29) return null;
    const d = createDecipheriv('aes-256-gcm', sub(secret, 'cookie'), b.subarray(0, 12)); d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString());
  } catch { return null; }
}

/** Feature flags, read per request so a Vercel env change plus redeploy is all it takes. */
export function flags(env = process.env) {
  const secret = env.PB_CODE_SECRET || '';
  const grow = env.PB_PERSONAL_CODES === '1' && secretOk(secret) && !!(env.GROW_API_BASE && env.GROW_USER_ID && env.GROW_PAGE_CODE) && Number(env.PB_PRICE) > 0;
  const gumroad = !!(env.PB_GUMROAD_PRODUCT_ID || '').trim() && secretOk(secret);
  return { grow, gumroad, check: grow || gumroad, secret };
}

export const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' } });
export const notFound = () => new Response('Not found', { status: 404, headers: { 'cache-control': 'no-store' } });
