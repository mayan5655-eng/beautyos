// Grow (formerly Meshulam) server calls. UNVERIFIED against a live account: no credentials existed when this was written.
// Endpoints and field names come from developers.grow.business (see web-api/README.md for the exact pages).
// All Grow calls are POST multipart/form-data from the server only (Grow blocks browser calls).
// Same Grow credentials as Kalmea (Grow, Dec 2026: "no need to open anything new, you already built it through KALMEA").
// GROW_API_BASE may be given with or without the /api/light/server/1.0 path (Kalmea's value includes it).
const BASE = env => String(env.GROW_API_BASE || '').replace(/\/+$/, '').replace(/\/api\/light\/server\/1\.0$/, '') + '/api/light/server/1.0/';

async function call(env, method, fields) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== null && v !== '') fd.append(k, String(v));
  if (env.GROW_API_KEY) fd.append('apiKey', String(env.GROW_API_KEY)); // platform key, as Kalmea sends it: a body field (Grow refuses a header, error 701)
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await fetch(BASE(env) + method, { method: 'POST', body: fd, signal: ctl.signal });
    const body = await r.json().catch(() => null);
    return { http: r.status, body };
  } finally { clearTimeout(t); }
}

/** createPaymentProcess. Documented required: pageCode, userId, sum, successUrl, cancelUrl, description, pageField[fullName], pageField[phone].
 *  Response shape is NOT documented on the reference page; we expect data.url, data.processId, data.processToken (UNVERIFIED). */
export async function createProcess(env, { sum, description, successUrl, cancelUrl, notifyUrl, fullName, phone, email }) {
  const { body } = await call(env, 'createPaymentProcess', {
    pageCode: env.GROW_PAGE_CODE, userId: env.GROW_USER_ID, sum, description, successUrl, cancelUrl, notifyUrl,
    'pageField[fullName]': fullName, 'pageField[phone]': phone, 'pageField[email]': email,
  });
  const d = body && String(body.status) === '1' ? body.data || {} : null;
  if (!d || !/^https:\/\//.test(d.url || '') || !d.processId || !d.processToken) return null;
  return { url: d.url, processId: String(d.processId), processToken: String(d.processToken) };
}

/** getPaymentProcessInfo(pageCode, processId, processToken). Documented response (reference/response-get-payment-info):
 *  {status:1, err:'', data:{processId, processToken, transactions:[{statusCode:'2', status:'שולם', sum:'3', transactionId:'33123456', ...}]}} */
export async function processInfo(env, processId, processToken) {
  const { body } = await call(env, 'getPaymentProcessInfo', { pageCode: env.GROW_PAGE_CODE, processId, processToken });
  if (!body || String(body.status) !== '1' || !body.data) return { ok: false };
  return { ok: true, data: body.data, transactions: Array.isArray(body.data.transactions) ? body.data.transactions : [] };
}

/** The paid transaction of a process, or null. Paid = statusCode "2" ("שולם" in the docs' examples), sum at least the price. */
export function paidTransaction(transactions, minSum) {
  for (const t of transactions || []) {
    const sum = Number(t.sum), id = String(t.transactionId ?? '');
    if (String(t.statusCode) === '2' && /^[1-9]\d{0,15}$/.test(id) && sum > 0 && sum + 1e-9 >= (minSum || 0)) return t;
  }
  return null;
}

/** approveTransaction: acknowledges the server update. Grow processes the payment even if this fails. */
export async function approve(env, t, proc) {
  const f = { pageCode: env.GROW_PAGE_CODE, processId: proc.processId, processToken: proc.processToken };
  for (const k of ['transactionId', 'transactionToken', 'transactionTypeId', 'paymentType', 'sum', 'firstPaymentSum', 'periodicalPaymentSum', 'paymentsNum',
    'allPaymentsNum', 'paymentDate', 'asmachta', 'description', 'fullName', 'payerPhone', 'payerEmail', 'cardSuffix', 'cardType', 'cardTypeCode', 'cardBrand', 'cardBrandCode', 'cardExp'])
    if (t[k] !== undefined) f[k] = t[k];
  const { body } = await call(env, 'approveTransaction', f);
  return !!body && String(body.status) === '1';
}
