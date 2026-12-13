// app/api/settings/whatsapp/route.ts
//
// Connect or disconnect the business's OWN WhatsApp number (a GreenAPI instance), so the WhatsApp bot answers the clients
// who write to it. The logic and the reasons are in lib/greenApi/connect.ts; the screen is app/WhatsAppConnect.jsx.
//
// Session-authenticated; the business comes from HER session (get_user_tenant_id), never from the body. The token goes in
// once, is stored encrypted (lib/greenApi/credentials.ts writeToken) and never comes back out.
//
// GET    -> { success, enabled, connected, idInstance?, state? }   (state: GreenAPI's stateInstance, e.g. "authorized")
// POST   { idInstance, apiToken, apiUrl? } -> checks the pair with GreenAPI, points its webhook at us, saves
// DELETE -> stops the webhook on her instance (best effort) and removes the instance and token here
//
// Off unless botConnectEnabled (BOT_CONNECT_ENABLED, BOT_CONNECT_TENANTS, GREENAPI_WEBHOOK_SECRET): every method answers
// { enabled: false } / 403 then.

import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createClient as createSessionClient } from '@/lib/supabase/server';
import { requireActiveTenant } from '@/lib/planGuard';
import { hit } from '@/lib/rateLimit';
import { APP_URL } from '@/lib/appUrl';
import { readCredentials, writeToken, clearToken } from '@/lib/greenApi/credentials';
import {
  botConnectEnabled, cleanInstanceId, cleanApiToken, cleanApiUrl, instanceState, pointWebhook, webhookSettings, CONNECT_MSG,
  DEFAULT_GREEN_API_URL,
} from '@/lib/greenApi/connect';

export const dynamic = 'force-dynamic';

function admin() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function resolveTenant() {
  const session = await createSessionClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return { session, tenantId: null, error: 'לא מחוברת', status: 401 };
  const { data: tenantId, error } = await session.rpc('get_user_tenant_id');
  if (error || !tenantId) return { session, tenantId: null, error: 'לא זוהה עסק', status: 400 };
  return { session, tenantId: String(tenantId), error: null, status: 200 };
}

const fail = (error: string, status = 400) => NextResponse.json({ success: false, error }, { status });

export async function GET() {
  const t = await resolveTenant();
  if (!t.tenantId) return fail(t.error!, t.status);
  if (!botConnectEnabled(process.env, t.tenantId)) return NextResponse.json({ success: true, enabled: false, connected: false });

  const cred = await readCredentials(t.tenantId);
  if (!cred) return NextResponse.json({ success: true, enabled: true, connected: false });
  const st = await instanceState(cred.apiUrl || DEFAULT_GREEN_API_URL, cred.idInstance, cred.apiToken);
  return NextResponse.json({
    success: true, enabled: true, connected: true, idInstance: cred.idInstance,
    state: st.ok ? st.state : st.reason,
  });
}

export async function POST(request: Request) {
  const t = await resolveTenant();
  if (!t.tenantId) return fail(t.error!, t.status);
  if (!botConnectEnabled(process.env, t.tenantId)) return fail(CONNECT_MSG.off, 403);
  const guard = await requireActiveTenant(t.session);
  if (!guard.ok) return guard.response;
  // A connect makes two calls to GreenAPI; a script must not turn this into a token-guessing loop.
  const rl = hit(`wa-connect:${t.tenantId}`, { limit: 6, windowMs: 10 * 60_000 });
  if (!rl.ok) return fail('יותר מדי ניסיונות. אפשר לנסות שוב בעוד כמה דקות', 429);

  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const id = cleanInstanceId(body.idInstance);
  const token = cleanApiToken(body.apiToken);
  if (!id || !token) return fail(CONNECT_MSG.badInput);
  const apiUrl = cleanApiUrl(body.apiUrl);
  if (!apiUrl) return fail(CONNECT_MSG.badUrl);
  if (id === String(process.env.GREENAPI_ID_INSTANCE || '').trim()) return fail(CONNECT_MSG.central);

  const db = admin();
  // One number, one business: the webhook finds the business by this id, so a second owner would read the first's clients.
  const { data: taken, error: takenErr } = await db.from('settings').select('tenant_id').eq('green_api_instance', id).neq('tenant_id', t.tenantId).limit(1);
  if (takenErr) return fail(CONNECT_MSG.saveFailed, 500);
  if ((taken || []).length) return fail(CONNECT_MSG.taken, 409);

  const st = await instanceState(apiUrl, id, token);
  if (!st.ok) return fail(st.reason === 'bad_credentials' ? CONNECT_MSG.badCredentials : CONNECT_MSG.unreachable, 400);

  const pointed = await pointWebhook(apiUrl, id, token, webhookSettings(APP_URL, String(process.env.GREENAPI_WEBHOOK_SECRET || '')));
  if (!pointed) return fail(CONNECT_MSG.webhookFailed, 502);

  // Token first: an instance id without a token still routes inbound messages to her, which is harmless; the reverse order
  // could leave a half-connected row on a failed write.
  const w = await writeToken(t.tenantId, token);
  if (!w.ok) return fail(CONNECT_MSG.saveFailed, 500);
  const { error: upErr } = await db.from('settings').update({ green_api_instance: id, green_api_url: apiUrl }).eq('tenant_id', t.tenantId);
  if (upErr) {
    await clearToken(t.tenantId);
    return fail(CONNECT_MSG.saveFailed, 500);
  }
  console.log(`[settings/whatsapp] tenant ${t.tenantId} connected instance ${id} (${st.state})`);
  return NextResponse.json({ success: true, connected: true, idInstance: id, state: st.state });
}

export async function DELETE() {
  const t = await resolveTenant();
  if (!t.tenantId) return fail(t.error!, t.status);
  if (!botConnectEnabled(process.env, t.tenantId)) return fail(CONNECT_MSG.off, 403);

  const cred = await readCredentials(t.tenantId);
  // Best effort: stop GreenAPI sending us her messages. Removing the mapping below is what matters; an unmapped instance's
  // deliveries are ignored by the webhook ("unknown tenant").
  if (cred) await pointWebhook(cred.apiUrl || DEFAULT_GREEN_API_URL, cred.idInstance, cred.apiToken, { webhookUrl: '', webhookUrlToken: '' });

  const c = await clearToken(t.tenantId);
  const { error } = await admin().from('settings').update({ green_api_instance: null, green_api_url: null }).eq('tenant_id', t.tenantId);
  if (!c.ok || error) return fail(CONNECT_MSG.saveFailed, 500);
  console.log(`[settings/whatsapp] tenant ${t.tenantId} disconnected`);
  return NextResponse.json({ success: true, connected: false });
}
