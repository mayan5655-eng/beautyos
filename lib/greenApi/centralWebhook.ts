// lib/greenApi/centralWebhook.ts
//
// Audit HI-13 (2026-12-28): not one delivery status was ever recorded (0 of 456 messages). app/api/whatsapp-webhook records
// GreenAPI's outgoingMessageStatus callbacks, but GreenAPI sends them only when the instance's `outgoingWebhook` setting is
// 'yes', and the central instance (GREENAPI_ID_INSTANCE, the number every automatic message leaves from) was set up by hand.
//
// The hourly watchdog (app/api/watchdog) calls ensureCentralStatusWebhook. It reads the central instance's settings
// (getSettings) and, when `outgoingWebhook` is not 'yes' while the instance's webhookUrl is OUR webhook, turns that one
// setting on: setSettings with exactly { outgoingWebhook: 'yes' }, nothing else. GreenAPI's setSettings changes only the
// fields it is given, so the webhook URL, its token and every other setting stay as they are. This code never writes
// webhookUrl or webhookUrlToken, and never logs either.
//
// AT MOST ONCE A DAY. Every attempt (and every "the webhook is not ours, left alone") is recorded in ops_events under
// SOURCE through raiseOpsAlert; before acting, the last 24 hours of that source are read, and any row there means "already
// tried today". If that read fails, nothing is attempted (a broken log must not turn into an hourly setSettings).

export const SOURCE = 'wa-central-webhook';
export const RETRY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_API_URL = 'https://api.green-api.com';
const WEBHOOK_PATH = '/api/whatsapp-webhook';

type Env = Record<string, string | undefined>;
type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
type Alert = (a: { source: string; severity: 'info' | 'warning' | 'error'; message: string; details: Record<string, unknown> }) => Promise<unknown>;

export type CentralWebhookResult =
  | { action: 'skipped'; reason: 'not_configured' | 'tried_today' | 'log_unreadable' }
  | { action: 'unknown'; reason: string }
  | { action: 'ok' }
  | { action: 'not_ours'; reported: boolean }
  | { action: 'enabled' }
  | { action: 'enable_failed'; reason: string };

/** Production aliases of this same Vercel project (not other apps). */
export const OWN_ALIASES: readonly string[] = ['beautyos-theta.vercel.app'];

/** Is `webhookUrl` our own webhook (same host as the app, or its www twin, and the webhook path)? A token in the query is ignored. */
export function isOurWebhookUrl(webhookUrl: unknown, appUrl: string): boolean {
  try {
    const w = new URL(String(webhookUrl || ''));
    const a = new URL(appUrl);
    const bare = (h: string) => h.toLowerCase().replace(/^www\./, '');
    // The project's own Vercel production alias serves the same deployment as kalmea.app (checked 2026-12-28: the central
    // instance's webhook still points there and /api/health there answers with the production build).
    const hosts = new Set([bare(a.hostname), ...OWN_ALIASES]);
    return w.protocol === 'https:' && hosts.has(bare(w.hostname)) && w.pathname.replace(/\/+$/, '') === WEBHOOK_PATH;
  } catch {
    return false;
  }
}

/** Was something already done (or reported) in the last 24 hours? null = the log could not be read. */
export async function triedRecently(db: any, now: Date, ignoreNotOurs = false): Promise<boolean | null> {
  try {
    const since = new Date(now.getTime() - RETRY_MS).toISOString();
    const { data, error } = await db.from('ops_events').select('id, details').eq('source', SOURCE).gte('created_at', since).limit(20);
    if (error) return null;
    // A "not ours" report does not block a real attempt once the URL is recognised as ours (2026-12-28: our own Vercel
    // alias was first reported as foreign).
    const rows = Array.isArray(data) ? data : [];
    return rows.some((r: any) => !(ignoreNotOurs && r?.details?.action === 'not_ours'));
  } catch {
    return null;
  }
}

export async function ensureCentralStatusWebhook(o: { db: any; env?: Env; appUrl: string; now?: Date; fetch: Fetch; alert: Alert }): Promise<CentralWebhookResult> {
  const env = o.env || process.env;
  const now = o.now || new Date();
  const id = String(env.GREENAPI_ID_INSTANCE || '').trim();
  const token = String(env.GREENAPI_API_TOKEN || '').trim();
  if (!/^\d{1,20}$/.test(id) || !token) return { action: 'skipped', reason: 'not_configured' };
  const apiUrl = String(env.GREENAPI_API_URL || DEFAULT_API_URL).trim().replace(/\/+$/, '');
  const base = `${apiUrl}/waInstance${id}`;

  // 1. What the instance says now.
  let settings: Record<string, unknown>;
  try {
    const r = await o.fetch(`${base}/getSettings/${token}`, { method: 'GET', signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return { action: 'unknown', reason: `getSettings HTTP ${r.status}` };
    const j = await r.json().catch(() => null);
    if (!j || typeof j !== 'object') return { action: 'unknown', reason: 'getSettings: no JSON' };
    settings = j as Record<string, unknown>;
  } catch (e) {
    return { action: 'unknown', reason: `getSettings: ${e instanceof Error ? e.name : 'error'}` };
  }
  const outgoing = String(settings.outgoingWebhook ?? '').trim().toLowerCase();
  if (outgoing === 'yes') return { action: 'ok' };
  const ours = isOurWebhookUrl(settings.webhookUrl, o.appUrl);

  // 2. Once a day at most, whatever happens next.
  const tried = await triedRecently(o.db, now, ours);
  if (tried === null) return { action: 'skipped', reason: 'log_unreadable' };
  if (tried) return { action: 'skipped', reason: 'tried_today' };

  // The host only, never the URL itself: the central console may carry the secret as ?token=.
  let webhookHost = '';
  try { webhookHost = new URL(String(settings.webhookUrl || '')).hostname; } catch { webhookHost = ''; }
  const details = { outgoingWebhook: outgoing || null, webhookHost: webhookHost || null, instance: id };

  if (!ours) {
    await o.alert({
      source: SOURCE, severity: 'warning',
      message: `וואטסאפ המרכזי לא שולח עדכוני מסירה (outgoingWebhook=${outgoing || 'ריק'}), וכתובת ה-webhook שלו לא מצביעה על קלמיה (${webhookHost || 'ריקה'}). לא שיניתי כלום. כדאי לבדוק ב-GreenAPI.`,
      details: { ...details, action: 'not_ours' },
    });
    return { action: 'not_ours', reported: true };
  }

  // 3. Turn on exactly the one setting.
  let saved = false;
  let reason = '';
  try {
    const r = await o.fetch(`${base}/setSettings/${token}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ outgoingWebhook: 'yes' }),
      signal: AbortSignal.timeout(10_000),
    });
    const j = r.ok ? await r.json().catch(() => null) as { saveSettings?: unknown } | null : null;
    saved = j?.saveSettings === true;
    if (!saved) reason = r.ok ? 'saveSettings was not true' : `HTTP ${r.status}`;
  } catch (e) {
    reason = e instanceof Error ? e.name : 'error';
  }

  if (saved) {
    await o.alert({
      source: SOURCE, severity: 'info',
      message: 'וואטסאפ המרכזי לא שלח עדכוני מסירה (outgoingWebhook כבוי). הפעלתי את ההגדרה הזו בלבד ב-GreenAPI; מעכשיו נרשם אם הודעה נמסרה ונקראה. כתובת ה-webhook והטוקן לא השתנו.',
      details: { ...details, action: 'set_outgoing_webhook', ok: true },
    });
    return { action: 'enabled' };
  }
  await o.alert({
    source: SOURCE, severity: 'error',
    message: `וואטסאפ המרכזי לא שולח עדכוני מסירה (outgoingWebhook כבוי), וההפעלה האוטומטית נכשלה (${reason}). צריך להפעיל ב-GreenAPI את "Receive notifications about outgoing messages statuses". אנסה שוב מחר.`,
    details: { ...details, action: 'set_outgoing_webhook', ok: false, reason },
  });
  return { action: 'enable_failed', reason };
}
