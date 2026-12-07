// /api/thanks  Grow sends the buyer here after paying (successUrl). Grow's redirect carries no transaction details,
// so we read the encrypted process cookie set by /api/buy and ask Grow (getPaymentProcessInfo) whether it was paid.
// A code is shown only for a transaction Grow itself reports as paid. Off (404) unless the Grow flag is on.
import { flags, unseal, codeFor, revokedSet, isRevoked, notFound } from './_lib/core.mjs';
import { processInfo, paidTransaction } from './_lib/grow.mjs';
import { page, esc, cookie, siteUrl } from './_lib/page.mjs';

const contact = env => /^https:\/\//.test(env.PB_CONTACT_URL || '') ? `<a class="btn soft" href="${esc(env.PB_CONTACT_URL)}">לפנייה אלינו</a>` : '';
const trouble = (env, txid) => page('בודקות את התשלום', `<h1>עוד רגע וזה מסודר</h1>
<p>לא הצלחנו לאשר את התשלום מהדפדפן הזה. אם חויבת, הכסף לא הולך לאיבוד ואנחנו נשלח לך את הקוד האישי.</p>
<p>כתבי לנו ${txid ? `ומסרי את מספר העסקה <b class="ltr">${esc(txid)}</b>` : 'ומסרי את מספר העסקה מאישור התשלום של Grow'}, ונחזור אלייך עם הקוד.</p>${contact(env)}`);

export async function GET(request) {
  const env = process.env, f = flags(env);
  if (!f.grow) return notFound();
  const proc = unseal(cookie(request, '__Host-pb_proc'), f.secret);
  if (!proc || !proc.p || !proc.t) return trouble(env);
  let info;
  try { info = await processInfo(env, proc.p, proc.t); } catch { info = { ok: false }; }
  const url = new URL(request.url), n = Math.min(Number(url.searchParams.get('n')) || 0, 99);
  const wait = () => {
    url.searchParams.set('n', String(n + 1));
    return page('בודקות את התשלום', `<h1>רגע אחד, מאשרות את התשלום</h1><p>זה לוקח בדרך כלל כמה שניות. העמוד יתעדכן לבד.</p>
<a class="btn" href="${esc(url.pathname + url.search)}">לבדיקה שוב</a>`, { refresh: 4 });
  };
  if (!info.ok) return n < 5 ? wait() : trouble(env);
  const t = paidTransaction(info.transactions, Number(env.PB_PRICE));
  if (!t) return n < 8 ? wait() : trouble(env, info.transactions[0]?.transactionId);
  const id = String(t.transactionId);
  if (isRevoked(revokedSet(env.PB_REVOKED), 'w', id)) return trouble(env, id);
  const code = codeFor(id, f.secret), site = siteUrl(request, env);
  return page('קוד הכניסה שלך', `<h1>תודה, הספר שלך מחכה לך</h1>
<p>זה קוד הכניסה האישי שלך למהדורת הטלפון של התנ״ך של הקוסמטיקאית:</p>
<div class="card"><div class="code" id="code">${code}</div><button type="button" id="cp">העתקת הקוד</button>
<a class="btn soft" href="${esc(site)}/index.html#code=${code}">לפתיחת הספר</a></div>
<p><b>חשוב לשמור את הקוד</b>, למשל בצילום מסך או בהערה בטלפון. הוא פותח את הספר בכל טלפון שלך, ובכל טלפון צריך להקליד אותו פעם אחת בלבד.</p>
<p class="note">מספר העסקה שלך: <span class="ltr">${esc(id)}</span>. אם הקוד ילך לאיבוד, כתבי לנו עם המספר הזה ונשלח אותו שוב.</p>
<script>document.getElementById('cp').onclick=function(){var b=this,c=document.getElementById('code').textContent;
var ok=function(){b.textContent='הקוד הועתק'};if(navigator.clipboard)navigator.clipboard.writeText(c).then(ok,function(){});
else{var r=document.createRange();r.selectNodeContents(document.getElementById('code'));var s=getSelection();s.removeAllRanges();s.addRange(r);try{document.execCommand('copy');ok()}catch(e){}}}</script>`);
}
