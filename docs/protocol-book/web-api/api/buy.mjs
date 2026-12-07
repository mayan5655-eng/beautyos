// /api/buy  GET: short form (Grow requires full name and phone)  POST: creates a Grow payment process and sends her to it.
// The process id and token go into an encrypted, HttpOnly cookie (Grow: never reveal them to the payer), read back by /api/thanks.
// Off (404) unless PB_PERSONAL_CODES=1 and all Grow settings exist.
import { flags, seal, notFound } from './_lib/core.mjs';
import { createProcess } from './_lib/grow.mjs';
import { page, esc, siteUrl } from './_lib/page.mjs';

const price = env => Number(env.PB_PRICE);
const form = (env, { msg = '', name = '', phone = '', email = '' } = {}) => page('התנ״ך של הקוסמטיקאית', `<h1>התנ״ך של הקוסמטיקאית, מהדורת הטלפון</h1>
<p>אחרי התשלום תקבלי מיד קוד כניסה אישי, שפותח את הספר בטלפון שלך.</p>${msg ? `<p class="err" role="alert">${esc(msg)}</p>` : ''}
<form class="card" method="post" action="/api/buy" autocomplete="on">
<label for="n">שם מלא</label><input id="n" name="fullName" required minlength="4" maxlength="60" autocomplete="name" value="${esc(name)}">
<label for="p">טלפון נייד</label><input id="p" name="phone" required inputmode="tel" maxlength="14" autocomplete="tel" class="ltr" value="${esc(phone)}">
<label for="e">אימייל לחשבונית (לא חובה)</label><input id="e" name="email" type="email" maxlength="80" autocomplete="email" class="ltr" value="${esc(email)}">
<button type="submit">למעבר לתשלום מאובטח, ${price(env)}₪</button></form>
<p class="note">התשלום מתבצע בעמוד המאובטח של Grow. פרטי האשראי לא עוברים דרכנו.</p>`);

export function GET(request) {
  const env = process.env;
  if (!flags(env).grow) return notFound();
  const cancelled = new URL(request.url).searchParams.has('c');
  return form(env, { msg: cancelled ? 'התשלום לא הושלם. אפשר לנסות שוב מתי שנוח לך.' : '' });
}

export async function POST(request) {
  const env = process.env, f = flags(env);
  if (!f.grow) return notFound();
  let fd; try { fd = await request.formData(); } catch { return form(env, { msg: 'משהו בטופס לא נקלט. נסי שוב בבקשה.' }); }
  const clean = v => String(v ?? '').replace(/[<>"'`\\{}\[\]|;$%]/g, '').replace(/\s+/g, ' ').trim(); // Grow: no special characters
  const name = clean(fd.get('fullName')).slice(0, 60), email = clean(fd.get('email')).slice(0, 80);
  let phone = String(fd.get('phone') ?? '').replace(/\D/g, '');
  if (phone.startsWith('972')) phone = '0' + phone.slice(3);
  const v = { name, phone: String(fd.get('phone') ?? '').slice(0, 14), email };
  if (name.split(' ').filter(w => w.length > 1).length < 2) return form(env, { ...v, msg: 'כתבי בבקשה שם פרטי ושם משפחה.' });
  if (!/^05\d{8}$/.test(phone)) return form(env, { ...v, msg: 'כתבי בבקשה מספר נייד ישראלי, למשל 0501234567.' });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return form(env, { ...v, msg: 'כתובת האימייל לא נראית תקינה. אפשר גם להשאיר את השדה ריק.' });
  const site = siteUrl(request, env);
  let proc = null;
  try {
    proc = await createProcess(env, { sum: price(env), description: env.PB_PRODUCT_DESC || 'התנ״ך של הקוסמטיקאית, מהדורת הטלפון',
      successUrl: `${site}/api/thanks?r=1`, cancelUrl: `${site}/api/buy?c=1`, notifyUrl: `${site}/api/notify`, fullName: name, phone, email });
  } catch { proc = null; }
  if (!proc) return form(env, { ...v, msg: 'לא הצלחנו לפתוח את עמוד התשלום כרגע. נסי שוב בעוד כמה דקות.' });
  const c = seal({ p: proc.processId, t: proc.processToken, iat: Date.now() }, f.secret);
  return new Response(null, { status: 303, headers: { location: proc.url, 'cache-control': 'no-store',
    'set-cookie': `__Host-pb_proc=${c}; Max-Age=172800; Path=/; Secure; HttpOnly; SameSite=Lax` } });
}
