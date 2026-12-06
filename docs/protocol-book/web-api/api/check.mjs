// /api/check  POST {code} or {token}  ->  200 {ok:true, token} | 403 {ok:false} | 503 {ok:false, retry:true}
// code  = personal Grow code (verified with PB_CODE_SECRET, no database) or a Gumroad license key (verified with Gumroad).
// token = the device token from a previous check; re-checked about once a week so a revoked or refunded code stops working.
// Off (404) unless PB_PERSONAL_CODES=1 (with Grow settings) or PB_GUMROAD_PRODUCT_ID is set.
import { flags, normalize, kindOf, verifyCode, makeToken, readToken, revokedSet, isRevoked, json, notFound } from './_lib/core.mjs';
import { checkLicense } from './_lib/gumroad.mjs';

const NO = () => json({ ok: false }, 403), LATER = () => json({ ok: false, retry: true }, 503);
const gumKey = n => n.match(/.{8}/g).join('-'); // Gumroad shows keys as 8-8-8-8

export async function POST(request) {
  const env = process.env, f = flags(env);
  if (!f.check) return notFound();
  if (Number(request.headers.get('content-length') || 0) > 2048) return json({ ok: false }, 413);
  let body; try { body = JSON.parse((await request.text()).slice(0, 2048)); } catch { return json({ ok: false }, 400); }
  const revoked = revokedSet(env.PB_REVOKED);
  const issue = (k, id) => json({ ok: true, token: makeToken(k, id, f.secret) });

  if (typeof body?.token === 'string') {
    const t = readToken(body.token, f.secret);
    if (!t || isRevoked(revoked, t.k, t.id)) return NO();
    if (t.k === 'w') return issue('w', t.id);
    if (!f.gumroad) return LATER(); // never lock a buyer out because of our own config
    const r = await checkLicense(env, t.id);
    return r === 'ok' ? issue('g', t.id) : r === 'bad' ? NO() : LATER();
  }
  if (typeof body?.code !== 'string') return NO();
  const n = normalize(body.code), kind = kindOf(n);
  if (kind === 'grow') {
    const id = verifyCode(n, f.secret);
    return id && !isRevoked(revoked, 'w', id) ? issue('w', id) : NO();
  }
  if (kind === 'gumroad' && f.gumroad) {
    const key = gumKey(n);
    if (isRevoked(revoked, 'g', n)) return NO();
    const r = await checkLicense(env, key);
    return r === 'ok' ? issue('g', key) : r === 'bad' ? NO() : LATER();
  }
  return NO();
}
