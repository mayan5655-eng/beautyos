// /api/notify  Grow's server-to-server update (notifyUrl). Not trusted as sent: we re-ask Grow (getPaymentProcessInfo) with the
// process id and token from the update, then call approveTransaction as Grow asks. Logs only the transaction id (no personal data),
// so a code can be recovered later with code_for.mjs. Off (404) unless the Grow flag is on.
import { flags, notFound } from './_lib/core.mjs';
import { processInfo, paidTransaction, approve } from './_lib/grow.mjs';

async function fields(request) {
  const type = request.headers.get('content-type') || '';
  if (type.includes('application/json')) { const b = await request.json(); const d = b?.data || b || {}; return { processId: d.processId, processToken: d.processToken }; }
  const fd = await request.formData(); // Grow: "HTTP POST ... NOT as JSON", keys like data[processId]
  const g = k => fd.get(`data[${k}]`) ?? fd.get(k);
  return { processId: g('processId'), processToken: g('processToken') };
}
const text = (s, status = 200) => new Response(s, { status, headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' } });

export async function POST(request) {
  const env = process.env;
  if (!flags(env).grow) return notFound();
  let f; try { f = await fields(request); } catch { return text('ignored'); }
  const proc = { processId: String(f.processId ?? ''), processToken: String(f.processToken ?? '') };
  if (!/^\d{1,16}$/.test(proc.processId) || !/^[A-Za-z0-9]{8,80}$/.test(proc.processToken)) return text('ignored');
  let info; try { info = await processInfo(env, proc.processId, proc.processToken); } catch { info = null; }
  if (!info) return text('retry', 503); // Grow retries the update later
  if (!info.ok) return text('ignored');
  const t = paidTransaction(info.transactions, Number(env.PB_PRICE));
  if (!t) return text('ignored');
  let approved = false; try { approved = await approve(env, t, proc); } catch { approved = false; }
  console.log(`pb-notify paid tx=${t.transactionId} approved=${approved}`);
  return text('ok');
}
