// lib/greenApi/connect.ts
//
// Connecting a business's OWN WhatsApp number (a GreenAPI instance) so the WhatsApp bot can answer the clients who write to
// her (owner 2026-12-13: "תכין את המסך לחיבור Green API"). Used by app/api/settings/whatsapp/route.ts; the screen is
// app/WhatsAppConnect.jsx.
//
// Until now only SQL could map an instance to a business (lib/settingsColumns.ts). Connecting does three things, in order:
//   1. asks GreenAPI whether the id and token are real (getStateInstance): a wrong pair is refused before anything is saved;
//   2. points the instance's incoming-message webhook at us, with GREENAPI_WEBHOOK_SECRET as its token (setSettings), so she
//      never has to copy a URL or a secret by hand (lib/webhookAuth.js refuses every delivery without it);
//   3. the route stores the token encrypted (lib/greenApi/credentials.ts) and the instance id in plaintext (the webhook finds
//      the business by it).
//
// SHOWN ONLY WHERE IT CAN WORK (2026-11-09 owner rule): BOT_CONNECT_ENABLED=1, the business in BOT_CONNECT_TENANTS (the pilot
// list), and GREENAPI_WEBHOOK_SECRET set. Without the secret a connected number would be a mute bot.
//
// The api URL she pastes is the one place a tenant chooses where our server sends a request, so it is held to GreenAPI's own
// hosts (no request to an address she types). The token never travels back to the browser.

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

export const DEFAULT_GREEN_API_URL = 'https://api.green-api.com';

/** Is the connect screen on for this business? */
export function botConnectEnabled(env: Env, tenantId: string | null | undefined): boolean {
  if (String(env.BOT_CONNECT_ENABLED || '').trim() !== '1' || !tenantId) return false;
  if (!String(env.GREENAPI_WEBHOOK_SECRET || '').trim()) return false;
  const list = String(env.BOT_CONNECT_TENANTS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return list.includes(String(tenantId).trim().toLowerCase());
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

/** The settings we put on her instance: incoming messages to our webhook, with the shared secret as its token. */
export function webhookSettings(appUrl: string, secret: string) {
  return {
    webhookUrl: `${appUrl.replace(/\/+$/, '')}/api/whatsapp-webhook`,
    webhookUrlToken: secret,
    incomingWebhook: 'yes',
    // What she sends from her own phone is hers; we neither need nor want a copy.
    outgoingMessageWebhook: 'no',
    outgoingAPIMessageWebhook: 'no',
  };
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
