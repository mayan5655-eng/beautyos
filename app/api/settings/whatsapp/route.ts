// app/api/settings/whatsapp/route.ts
//
// Connect or disconnect the business's OWN WhatsApp number (a GreenAPI instance), so the WhatsApp bot answers the clients
// who write to it, and link her phone to it from inside Kalmea. Logic and reasons: lib/greenApi/connect.ts; screen:
// app/WhatsAppConnect.jsx.
//
// Session-authenticated; the business comes from HER session (get_user_tenant_id), never from the body. An instance token is
// stored encrypted (lib/greenApi/credentials.ts writeToken) and never comes back out.
//
// GET    -> { success, enabled, partner, connected, idInstance?, state? }   (state: GreenAPI's stateInstance, e.g. "authorized")
// POST   { action: 'connect', idInstance, apiToken, apiUrl? }  her own GreenAPI instance: checked, pointed at our webhook, saved
//        { action: 'create' }                                  partner mode: Kalmea opens the instance for her
//        { action: 'code', phone }                             a pairing code to type in WhatsApp (her phone)
//        { action: 'qr' }                                      the QR, as a base64 PNG (a computer)
// DELETE -> stops the webhook (or, for a partner instance, logs out and deletes it) and removes the instance and token here
//
// Off unless the business may connect (lib/botAccess.ts: BOT_CONNECT_ENABLED and GREENAPI_WEBHOOK_SECRET, and either the pilot list
// BOT_CONNECT_TENANTS or a paid bot add-on): every method answers { enabled: false } / 403 then. 'create' also needs GREENAPI_PARTNER_TOKEN.
// DELETE stays open to a business whose add-on ran out: she must always be able to disconnect her number.

import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createClient as createSessionClient } from '@/lib/supabase/server';
import { requireActiveTenant } from '@/lib/planGuard';
import { hit } from '@/lib/rateLimit';
import { APP_URL } from '@/lib/appUrl';
import { botAccessFor } from '@/lib/botAccess';
import { readCredentials, writeToken, clearToken } from '@/lib/greenApi/credentials';
import {
  botConnectBase, cleanInstanceId, cleanApiToken, cleanApiUrl, instanceState, pointWebhook, webhookSettings, creationSettings, CONNECT_MSG,
  DEFAULT_GREEN_API_URL, pairingPhone, pairingCode, qrCode, partnerEnabled, partnerCreateInstance, partnerDeleteInstance, partnerInstanceIds, LINK_MSG,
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

const mayConnect = async (tenantId: string) => (await botAccessFor(admin(), process.env, tenantId)).connect;

const fail = (error: string, status = 400) => NextResponse.json({ success: false, error }, { status });
const secret = () => String(process.env.GREENAPI_WEBHOOK_SECRET || '');

/** Save a checked instance for her: token first (encrypted), then the id the webhook finds her by. */
async function saveInstance(tenantId: string, id: string, token: string, apiUrl: string): Promise<boolean> {
  const w = await writeToken(tenantId, token);
  if (!w.ok) return false;
  const { error } = await admin().from('settings').update({ green_api_instance: id, green_api_url: apiUrl }).eq('tenant_id', tenantId);
  if (error) { await clearToken(tenantId); return false; }
  return true;
}

/**
 * She switched to another instance: the old one must not keep running on Kalmea's bill (a partner instance, ~$0.40/day) or keep
 * delivering to us. A partner instance (one the partner account lists) is logged out and deleted; her own account's instance only
 * stops sending to us. When it cannot be told whose it is (the partner list unreadable) nothing is deleted and the log names it for
 * cleanup by hand. Never fails the connect that already succeeded.
 */
async function retirePrevious(tenantId: string, previous: { idInstance: string; apiToken: string; apiUrl?: string | null }) {
  try {
    const oldUrl = previous.apiUrl || DEFAULT_GREEN_API_URL;
    const partner = partnerEnabled(process.env);
    const ours = partner ? await partnerInstanceIds(process.env) : null;
    if (partner && !ours) {
      console.error(`[settings/whatsapp] CLEANUP NEEDED: tenant ${tenantId} replaced instance ${previous.idInstance}; the partner list could not be read, so it was not deleted. Delete it in the GreenAPI partner console if it is Kalmea's.`);
      await pointWebhook(oldUrl, previous.idInstance, previous.apiToken, { webhookUrl: '', webhookUrlToken: '' });
      return;
    }
    if (ours && ours.has(String(previous.idInstance))) {
      const deleted = await partnerDeleteInstance(process.env, oldUrl, previous.idInstance, previous.apiToken);
      if (deleted) { console.log(`[settings/whatsapp] tenant ${tenantId}: old partner instance ${previous.idInstance} deleted`); return; }
      console.error(`[settings/whatsapp] CLEANUP NEEDED: tenant ${tenantId} old partner instance ${previous.idInstance} could not be deleted. Delete it in the GreenAPI partner console.`);
    }
    await pointWebhook(oldUrl, previous.idInstance, previous.apiToken, { webhookUrl: '', webhookUrlToken: '' });
  } catch (e) {
    console.error(`[settings/whatsapp] tenant ${tenantId}: retiring instance ${previous.idInstance} failed:`, e instanceof Error ? e.message : String(e));
  }
}

export async function GET() {
  const t = await resolveTenant();
  if (!t.tenantId) return fail(t.error!, t.status);
  if (!(await mayConnect(t.tenantId))) return NextResponse.json({ success: true, enabled: false, connected: false });
  const partner = partnerEnabled(process.env);

  const cred = await readCredentials(t.tenantId);
  if (!cred) return NextResponse.json({ success: true, enabled: true, partner, connected: false });
  const st = await instanceState(cred.apiUrl || DEFAULT_GREEN_API_URL, cred.idInstance, cred.apiToken);
  return NextResponse.json({
    success: true, enabled: true, partner, connected: true, idInstance: cred.idInstance,
    state: st.ok ? st.state : st.reason,
  });
}

export async function POST(request: Request) {
  const t = await resolveTenant();
  if (!t.tenantId) return fail(t.error!, t.status);
  if (!(await mayConnect(t.tenantId))) return fail(CONNECT_MSG.off, 403);
  const guard = await requireActiveTenant(t.session);
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const action = String(body.action || 'connect');

  // Linking her phone: a code every few seconds at most, the QR every 20 seconds is what GreenAPI itself refreshes.
  if (action === 'code' || action === 'qr') {
    const rl = hit(`wa-link:${t.tenantId}`, { limit: 40, windowMs: 10 * 60_000 });
    if (!rl.ok) return fail('יותר מדי ניסיונות. אפשר לנסות שוב בעוד כמה דקות', 429);
    const cred = await readCredentials(t.tenantId);
    if (!cred) return fail(LINK_MSG.notConnected, 409);
    const apiUrl = cred.apiUrl || DEFAULT_GREEN_API_URL;
    if (action === 'code') {
      const phone = pairingPhone(body.phone);
      if (!phone) return fail(LINK_MSG.badPhone);
      const r = await pairingCode(apiUrl, cred.idInstance, cred.apiToken, phone);
      if (r.ok) return NextResponse.json({ success: true, code: r.code });
      return r.reason === 'already' ? NextResponse.json({ success: true, already: true }) : fail(LINK_MSG.codeFailed, 502);
    }
    const q = await qrCode(apiUrl, cred.idInstance, cred.apiToken);
    if (q.ok) return NextResponse.json({ success: true, png: q.png });
    return q.reason === 'already' ? NextResponse.json({ success: true, already: true }) : fail(LINK_MSG.qrFailed, 502);
  }

  // Connecting makes calls to GreenAPI (and, in partner mode, opens a billed instance): a script must not loop on it.
  const rl = hit(`wa-connect:${t.tenantId}`, { limit: 6, windowMs: 10 * 60_000 });
  if (!rl.ok) return fail('יותר מדי ניסיונות. אפשר לנסות שוב בעוד כמה דקות', 429);

  if (action === 'create') {
    if (!partnerEnabled(process.env)) return fail(CONNECT_MSG.off, 403);
    // Never a second billed instance for one business.
    if (await readCredentials(t.tenantId)) return NextResponse.json({ success: true, connected: true, existing: true });
    // Its webhook token is made from its own id (lib/greenApi/connect.ts instanceWebhookToken), so it is created with no webhook
    // and pointed at us right after. A new instance that will not take the settings is deleted, never left billed and mute.
    const made = await partnerCreateInstance(process.env, `kalmea-${t.tenantId.slice(0, 8)}`, creationSettings());
    if (!made.ok) return fail(LINK_MSG.createFailed, 502);
    let madePointed = await pointWebhook(made.apiUrl, made.idInstance, made.apiToken, webhookSettings(APP_URL, secret(), made.idInstance));
    if (!madePointed) {
      await new Promise((r) => setTimeout(r, 2000));
      madePointed = await pointWebhook(made.apiUrl, made.idInstance, made.apiToken, webhookSettings(APP_URL, secret(), made.idInstance));
    }
    if (!madePointed) {
      await partnerDeleteInstance(process.env, made.apiUrl, made.idInstance, made.apiToken);
      return fail(LINK_MSG.createFailed, 502);
    }
    if (!(await saveInstance(t.tenantId, made.idInstance, made.apiToken, made.apiUrl))) {
      await partnerDeleteInstance(process.env, made.apiUrl, made.idInstance, made.apiToken); // do not leave a billed orphan
      return fail(CONNECT_MSG.saveFailed, 500);
    }
    console.log(`[settings/whatsapp] tenant ${t.tenantId} partner instance ${made.idInstance} created`);
    return NextResponse.json({ success: true, connected: true, idInstance: made.idInstance, state: 'notAuthorized' });
  }

  if (action !== 'connect') return fail(CONNECT_MSG.badInput);
  const id = cleanInstanceId(body.idInstance);
  const token = cleanApiToken(body.apiToken);
  if (!id || !token) return fail(CONNECT_MSG.badInput);
  const apiUrl = cleanApiUrl(body.apiUrl);
  if (!apiUrl) return fail(CONNECT_MSG.badUrl);
  if (id === String(process.env.GREENAPI_ID_INSTANCE || '').trim()) return fail(CONNECT_MSG.central);

  // One number, one business: the webhook finds the business by this id, so a second owner would read the first's clients.
  const { data: taken, error: takenErr } = await admin().from('settings').select('tenant_id').eq('green_api_instance', id).neq('tenant_id', t.tenantId).limit(1);
  if (takenErr) return fail(CONNECT_MSG.saveFailed, 500);
  if ((taken || []).length) return fail(CONNECT_MSG.taken, 409);

  const st = await instanceState(apiUrl, id, token);
  if (!st.ok) return fail(st.reason === 'bad_credentials' ? CONNECT_MSG.badCredentials : CONNECT_MSG.unreachable, 400);

  const pointed = await pointWebhook(apiUrl, id, token, webhookSettings(APP_URL, secret(), id));
  if (!pointed) return fail(CONNECT_MSG.webhookFailed, 502);

  // The instance she had before (audit 2026-12-15, bugs-booking #5): read before it is overwritten below.
  const previous = await readCredentials(t.tenantId).catch(() => null);
  if (!(await saveInstance(t.tenantId, id, token, apiUrl))) return fail(CONNECT_MSG.saveFailed, 500);
  console.log(`[settings/whatsapp] tenant ${t.tenantId} connected instance ${id} (${st.state})`);
  if (previous && String(previous.idInstance) !== id) await retirePrevious(t.tenantId, previous);
  return NextResponse.json({ success: true, connected: true, idInstance: id, state: st.state });
}

export async function DELETE() {
  const t = await resolveTenant();
  if (!t.tenantId) return fail(t.error!, t.status);
  if (!botConnectBase(process.env)) return fail(CONNECT_MSG.off, 403);

  const cred = await readCredentials(t.tenantId);
  if (cred) {
    const apiUrl = cred.apiUrl || DEFAULT_GREEN_API_URL;
    // A partner instance is Kalmea's and billed daily: log out and delete it. Only an instance the partner account owns
    // (partnerInstanceIds); her own account's instance is never logged out, it only stops sending to us. Removing the mapping below
    // is what matters either way.
    const ours = partnerEnabled(process.env) ? await partnerInstanceIds(process.env) : null;
    const deleted = !!ours && ours.has(String(cred.idInstance)) && await partnerDeleteInstance(process.env, apiUrl, cred.idInstance, cred.apiToken);
    if (!deleted) await pointWebhook(apiUrl, cred.idInstance, cred.apiToken, { webhookUrl: '', webhookUrlToken: '' });
  }

  const c = await clearToken(t.tenantId);
  const { error } = await admin().from('settings').update({ green_api_instance: null, green_api_url: null }).eq('tenant_id', t.tenantId);
  if (!c.ok || error) return fail(CONNECT_MSG.saveFailed, 500);
  console.log(`[settings/whatsapp] tenant ${t.tenantId} disconnected`);
  return NextResponse.json({ success: true, connected: false });
}
