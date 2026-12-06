// Gumroad license check (official: https://gumroad.com/help/article/76-license-keys).
// POST https://api.gumroad.com/v2/licenses/verify  product_id, license_key, increment_uses_count=false. No access token needed.
// Success: {success:true, uses, purchase:{product_id, refunded, disputed, dispute_won, chargebacked, ...}}. Failure: HTTP 404 with a message.
// UNVERIFIED against a live product: no credentials existed when this was written.
export const GUMROAD_VERIFY = 'https://api.gumroad.com/v2/licenses/verify';

/** Returns 'ok' | 'bad' (unknown key or refunded/chargebacked/disputed) | 'retry' (Gumroad unreachable or unexpected). */
export async function checkLicense(env, key) {
  const product = String(env.PB_GUMROAD_PRODUCT_ID || '').trim();
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(GUMROAD_VERIFY, { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ product_id: product, license_key: key, increment_uses_count: 'false' }) });
    if (r.status === 404) return 'bad';
    if (!r.ok) return 'retry';
    const b = await r.json().catch(() => null);
    if (!b || b.success !== true || !b.purchase) return b && b.success === false ? 'bad' : 'retry';
    const p = b.purchase;
    if (p.product_id && p.product_id !== product) return 'bad';
    if (p.refunded || p.chargebacked || (p.disputed && !p.dispute_won)) return 'bad';
    return 'ok';
  } catch { return 'retry'; } finally { clearTimeout(t); }
}
