// lib/greenApi/connect.ts
//
// Connecting a business's OWN WhatsApp number (a GreenAPI instance) so the WhatsApp bot can answer the clients who write to
// her (owner 2026-12-13: "תכין את המסך לחיבור Green API"). Used by app/api/settings/whatsapp/route.ts; the screen is
// app/WhatsAppConnect.jsx.
//
// Until now only SQL could map an instance to a business (lib/settingsColumns.ts). Connecting does three things, in order:
//   1. asks GreenAPI whether the id and token are real (getStateInstance): a wrong pair is refused before anything is saved;
//   2. points the instance's incoming-message webhook at us, with ITS OWN token (setSettings), so she never has to copy a URL or
//      a secret by hand (lib/webhookAuth.js refuses every delivery without it). The token is HMAC-SHA256(GREENAPI_WEBHOOK_SECRET,
//      idInstance) (instanceWebhookToken): she can read it back from her own instance (getSettings), and it is good for her
//      instance id only. Until 2026-12-15 it was the platform-wide secret itself, so any connected business could read it and
//      forge deliveries for every other business and the central number (audit 2026-12-15, bugs-tenancy #1 / bugs-booking #3);
//   3. the route stores the token encrypted (lib/greenApi/credentials.ts) and the instance id in plaintext (the webhook finds
//      the business by it).
//
// SHOWN ONLY WHERE IT CAN WORK (2026-11-09 owner rule): BOT_CONNECT_ENABLED=1, the business in BOT_CONNECT_TENANTS (the pilot
// list), and GREENAPI_WEBHOOK_SECRET set. Without the secret a connected number would be a mute bot.
//
// The api URL she pastes is the one place a tenant chooses where our server sends a request, so it is held to GreenAPI's own
// hosts (no request to an address she types). The token never travels back to the browser.

import { createHmac } from 'node:crypto';

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

export const DEFAULT_GREEN_API_URL = 'https://api.green-api.com';

/** The connect switches are on for the deployment (BOT_CONNECT_ENABLED and the webhook secret), whoever the business is. */
export function botConnectBase(env: Env): boolean {
  return String(env.BOT_CONNECT_ENABLED || '').trim() === '1' && !!String(env.GREENAPI_WEBHOOK_SECRET || '').trim();
}

/** A pilot business (BOT_CONNECT_TENANTS): connects free, no add-on needed. */
export function botPilotTenant(env: Env, tenantId: string | null | undefined): boolean {
  if (!tenantId) return false;
  const list = String(env.BOT_CONNECT_TENANTS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return list.includes(String(tenantId).trim().toLowerCase());
}

/**
 * Is the connect screen on for this business? A pilot business, or (`paid`) one whose bot add-on is paid for today
 * (lib/botAddon.ts botAddonPaid, read by the caller: this stays a pure function).
 */
export function botConnectEnabled(env: Env, tenantId: string | null | undefined, paid = false): boolean {
  if (!tenantId || !botConnectBase(env)) return false;
  return botPilotTenant(env, tenantId) || paid === true;
}

/** The instance id GreenAPI shows ("idInstance"): digits only. */
export function cleanInstanceId(raw: unknown): string | null {
  const v = String(raw ?? '').replace(/\s+/g, '');
  return /^\d{6,15}$/.test(v) ? v : null;
}

/** The instance token ("apiTokenInstance"): letters and digits. */
export function cleanApiToken(raw: unknown): string | null {
  const v = String(raw ?? '').trim();
  return /^[A-Za-z0-9]{20,100}$/.test(v) ? v : null;
}

/**
 * The instance's apiUrl as GreenAPI shows it (e.g. https://7103.api.greenapi.com), or the default when empty.
 * Only GreenAPI's own hosts over https; anything else is null (refused).
 */
export function cleanApiUrl(raw: unknown): string | null {
  const v = String(raw ?? '').trim();
  if (!v) return DEFAULT_GREEN_API_URL;
  let u: URL;
  try { u = new URL(v); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
  const h = u.hostname.toLowerCase();
  const ok = h === 'api.green-api.com' || h === 'api.greenapi.com' || /^[a-z0-9-]+\.api\.green-?api\.com$/.test(h);
  return ok ? `https://${h}` : null;
}

export type StateResult = { ok: true; state: string; authorized: boolean } | { ok: false; reason: 'bad_credentials' | 'unreachable' };

/** GreenAPI's own answer: are these credentials real, and is the WhatsApp session logged in (QR scanned)? */
export async function instanceState(apiUrl: string, id: string, token: string, f: Fetch = fetch): Promise<StateResult> {
  try {
    const r = await f(`${apiUrl}/waInstance${id}/getStateInstance/${token}`, { method: 'GET', signal: AbortSignal.timeout(10_000) });
    if (r.status === 401 || r.status === 403 || r.status === 404 || r.status === 400) return { ok: false, reason: 'bad_credentials' };
    if (!r.ok) return { ok: false, reason: 'unreachable' };
    const j = await r.json().catch(() => null) as { stateInstance?: unknown } | null;
    const state = String(j?.stateInstance || '');
    if (!state) return { ok: false, reason: 'unreachable' };
    return { ok: true, state, authorized: state === 'authorized' };
  } catch {
    return { ok: false, reason: 'unreachable' };
  }
}

/**
 * The webhook token of ONE instance: HMAC-SHA256(secret, idInstance), hex. lib/webhookAuth.js checks it against the instance id
 * in the delivery's own body, so a token read from one instance authenticates nothing for any other. '' without a secret or id.
 */
export function instanceWebhookToken(secret: string, idInstance: string | number): string {
  const s = String(secret || '').trim();
  const id = String(idInstance ?? '').trim();
  if (!s || !/^\d{1,20}$/.test(id)) return '';
  return createHmac('sha256', s).update(id).digest('hex');
}

/**
 * The settings we put on her instance: incoming messages to our webhook, with the instance's own token (instanceWebhookToken).
 * outgoingMessageWebhook 'yes': when she answers a client herself from her phone, the webhook hears it and the bot's waiting
 * draft for that chat leaves her queue, and the bot stops drafting in a conversation she is having herself
 * (app/api/whatsapp-webhook). Only the chat id is used; the text she sent is never read or stored. Messages sent through
 * the API (outgoingAPIMessageWebhook) stay off.
 * outgoingWebhook 'yes' (2026-12-29): the delivery and read statuses of what leaves her number (the bot's automatic answers, the
 * missed-call reply) reach app/api/whatsapp-webhook, which records them; it was the one gap next to the central number's fix
 * (lib/greenApi/centralWebhook.ts). incomingCallWebhook 'yes' (2026-12-29): an unanswered WhatsApp CALL to her number reaches the
 * webhook, which acts on it only for a business with "רשימת מעקב" on (lib/followUps.ts) and ignores it otherwise. A business
 * connected before this date gets the two keys from the daily check (lib/greenApi/followUpsWebhook.ts) once she turns it on.
 */
export function webhookSettings(appUrl: string, secret: string, idInstance: string | number) {
  return {
    webhookUrl: `${appUrl.replace(/\/+$/, '')}/api/whatsapp-webhook`,
    webhookUrlToken: instanceWebhookToken(secret, idInstance),
    incomingWebhook: 'yes',
    outgoingMessageWebhook: 'yes',
    outgoingAPIMessageWebhook: 'no',
    outgoingWebhook: 'yes',
    incomingCallWebhook: 'yes',
  };
}

/** Settings for a partner instance at creation, before its id is known: nothing is delivered until pointWebhook gives it its token. */
export function creationSettings() {
  return { webhookUrl: '', webhookUrlToken: '', incomingWebhook: 'no', outgoingMessageWebhook: 'no', outgoingAPIMessageWebhook: 'no' };
}

/** Point the instance at us. True only when GreenAPI says it saved. */
export async function pointWebhook(apiUrl: string, id: string, token: string, body: Record<string, string>, f: Fetch = fetch): Promise<boolean> {
  try {
    const r = await f(`${apiUrl}/waInstance${id}/setSettings/${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) return false;
    const j = await r.json().catch(() => null) as { saveSettings?: unknown } | null;
    return j?.saveSettings === true;
  } catch {
    return false;
  }
}

/** What the screen shows, in Hebrew (product copy). */
export const CONNECT_MSG = {
  off: 'החיבור לא זמין לעסק הזה',
  badInput: 'צריך למלא מספר מופע וטוקן כפי שהם מופיעים ב-Green API',
  badUrl: 'כתובת ה-API צריכה להיות הכתובת שמופיעה ב-Green API',
  central: 'זה המספר המרכזי של קלמיה ואי אפשר לחבר אותו לעסק',
  taken: 'המספר הזה כבר מחובר לעסק אחר',
  badCredentials: 'Green API לא זיהה את מספר המופע או את הטוקן. כדאי להעתיק אותם שוב',
  unreachable: 'לא הצלחנו להגיע ל-Green API כרגע. כדאי לנסות שוב בעוד כמה דקות',
  webhookFailed: 'הפרטים נכונים, אבל לא הצלחנו להגדיר את קבלת ההודעות ב-Green API. כדאי לנסות שוב',
  saveFailed: 'שמירת החיבור נכשלה. כדאי לנסות שוב',
} as const;

// ── Linking her phone, from inside Kalmea (owner 2026-12-13: "יש דרך שהקוסמטיקאית תתחבר בקלות לגרין?") ─────────────────────
// She runs Kalmea on the same phone as her WhatsApp, so a QR on that screen cannot be scanned. GreenAPI's own recommendation is
// the pairing code: we ask for a code for her number, she types it in WhatsApp > Linked devices > Link with phone number instead.
// The QR stays for when she is on a computer. Docs: /docs/api/account/GetAuthorizationCode/ and /docs/api/account/QR/.

/** Her WhatsApp number, international digits without + (GreenAPI's phoneNumber). Israeli 05x numbers become 9725x. */
export function pairingPhone(raw: unknown): string | null {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = `972${d.slice(1)}`;
  return /^\d{10,15}$/.test(d) ? d : null;
}

export type CodeResult = { ok: true; code: string } | { ok: false; reason: 'already' | 'failed' };

/** A code to type in WhatsApp (valid about 2.5 minutes). status false = already linked, or try again. */
export async function pairingCode(apiUrl: string, id: string, token: string, phone: string, f: Fetch = fetch): Promise<CodeResult> {
  try {
    const r = await f(`${apiUrl}/waInstance${id}/getAuthorizationCode/${token}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phoneNumber: Number(phone) }),
      signal: AbortSignal.timeout(35_000), // the code can take up to 30 seconds to come back
    });
    const j = await r.json().catch(() => null) as { status?: unknown; code?: unknown } | null;
    if (r.ok && j?.status === true && typeof j.code === 'string' && j.code) return { ok: true, code: j.code };
    const st = await instanceState(apiUrl, id, token, f);
    return { ok: false, reason: st.ok && st.authorized ? 'already' : 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

export type QrResult = { ok: true; png: string } | { ok: false; reason: 'already' | 'failed' };

/** The QR as a base64 PNG (it changes every 20 seconds). */
export async function qrCode(apiUrl: string, id: string, token: string, f: Fetch = fetch): Promise<QrResult> {
  try {
    const r = await f(`${apiUrl}/waInstance${id}/qr/${token}`, { method: 'GET', signal: AbortSignal.timeout(15_000) });
    const j = await r.json().catch(() => null) as { type?: unknown; message?: unknown } | null;
    if (j?.type === 'qrCode' && typeof j.message === 'string' && /^[A-Za-z0-9+/=\s]+$/.test(j.message)) return { ok: true, png: j.message.replace(/\s/g, '') };
    if (j?.type === 'alreadyLogged') return { ok: false, reason: 'already' };
    return { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

// ── Partner mode: Kalmea opens the instance for her ──────────────────────────────────────────────────────────────────────
// With a GreenAPI partner token (GREENAPI_PARTNER_TOKEN, given by GreenAPI support to an approved partner) she needs no GreenAPI
// account at all: one button creates her instance, already pointed at our webhook, and she only links her phone. Billed to Kalmea
// per instance per day (partner plan, $0.40/day at 2026-12), so it exists only for businesses on the connect list, an instance is
// never created twice for one business, and disconnecting deletes it (the charge stops). Off while the token is unset.
// Docs: /docs/partners/createInstance/, /docs/partners/deleteInstanceAccount/.

export const partnerEnabled = (env: Env): boolean => !!String(env.GREENAPI_PARTNER_TOKEN || '').trim();
const partnerBase = (env: Env) => (cleanApiUrl(env.GREENAPI_PARTNER_API_URL) || DEFAULT_GREEN_API_URL);

export type CreateResult = { ok: true; idInstance: string; apiToken: string; apiUrl: string } | { ok: false };

export async function partnerCreateInstance(env: Env, name: string, settings: Record<string, string>, f: Fetch = fetch): Promise<CreateResult> {
  const token = String(env.GREENAPI_PARTNER_TOKEN || '').trim();
  if (!token) return { ok: false };
  try {
    const r = await f(`${partnerBase(env)}/partner/createInstance/${token}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, ...settings }), signal: AbortSignal.timeout(20_000),
    });
    const j = await r.json().catch(() => null) as { idInstance?: unknown; apiTokenInstance?: unknown; apiUrl?: unknown } | null;
    const id = cleanInstanceId(j?.idInstance);
    const apiToken = cleanApiToken(j?.apiTokenInstance);
    // Errors come back as HTTP 200 {code, description}: no id, no token, refused here.
    if (!r.ok || !id || !apiToken) return { ok: false };
    return { ok: true, idInstance: id, apiToken, apiUrl: cleanApiUrl(j?.apiUrl) || DEFAULT_GREEN_API_URL };
  } catch {
    return { ok: false };
  }
}

/**
 * The instances Kalmea's partner account owns (GET getInstances), as a set of ids, or null when it cannot be read. Only these may be
 * logged out or deleted: an instance in HER own GreenAPI account is hers, and logging it out would unlink her WhatsApp elsewhere too.
 */
export async function partnerInstanceIds(env: Env, f: Fetch = fetch): Promise<Set<string> | null> {
  const token = String(env.GREENAPI_PARTNER_TOKEN || '').trim();
  if (!token) return null;
  try {
    const r = await f(`${partnerBase(env)}/partner/getInstances/${token}`, { method: 'GET', signal: AbortSignal.timeout(15_000) });
    const j = await r.json().catch(() => null) as unknown;
    const list = Array.isArray(j) ? j : (j && typeof j === 'object' && Array.isArray((j as { instances?: unknown }).instances) ? (j as { instances: unknown[] }).instances : null);
    if (!r.ok || !list) return null;
    const ids = new Set<string>();
    for (const x of list) {
      const id = cleanInstanceId((x as { idInstance?: unknown })?.idInstance);
      if (id && (x as { deleted?: unknown }).deleted !== true) ids.add(id);
    }
    return ids;
  } catch {
    return null;
  }
}

/** Log her phone out of the instance, then delete it (deleting alone leaves the linked device). True when GreenAPI confirms. */
export async function partnerDeleteInstance(env: Env, apiUrl: string, id: string, instanceToken: string, f: Fetch = fetch): Promise<boolean> {
  const token = String(env.GREENAPI_PARTNER_TOKEN || '').trim();
  if (!token) return false;
  try { await f(`${apiUrl}/waInstance${id}/logout/${instanceToken}`, { method: 'GET', signal: AbortSignal.timeout(10_000) }); } catch { /* deleting still matters */ }
  try {
    const r = await f(`${partnerBase(env)}/partner/deleteInstanceAccount/${token}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idInstance: Number(id) }),
      signal: AbortSignal.timeout(15_000),
    });
    const j = await r.json().catch(() => null) as { deleteInstanceAccount?: unknown } | null;
    return j?.deleteInstanceAccount === true;
  } catch {
    return false;
  }
}

export const LINK_MSG = {
  badPhone: 'צריך מספר ווטסאפ מלא של העסק, למשל 0501234567',
  already: 'הווטסאפ כבר מקושר',
  codeFailed: 'לא הצלחנו לקבל קוד כרגע. כדאי לנסות שוב בעוד דקה',
  qrFailed: 'לא הצלחנו להציג קוד QR כרגע. כדאי לנסות שוב',
  notConnected: 'צריך קודם לחבר את המספר',
  createFailed: 'לא הצלחנו לפתוח את החיבור כרגע. כדאי לנסות שוב בעוד כמה דקות',
} as const;
