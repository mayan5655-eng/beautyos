// lib/greenApi/followUpsWebhook.ts
//
// "רשימת מעקב" (lib/followUps.ts) hears an unanswered WhatsApp call only when the business's OWN instance sends incomingCall
// webhooks (setting incomingCallWebhook 'yes'), and the delivery status of what leaves her number only with outgoingWebhook 'yes'.
// A business connected from 2026-12-29 gets both at connect time (lib/greenApi/connect.ts webhookSettings). One connected earlier
// gets them here.
//
// The hourly watchdog (app/api/watchdog) calls ensureFollowUpsWebhooks. For every business with "רשימת מעקב" on (both switches) and
// her own instance connected, AT MOST ONCE A DAY per business, it reads her instance's settings (getSettings) and, when its
// webhookUrl is OUR webhook, sets ONLY the missing keys among { incomingCallWebhook: 'yes', outgoingWebhook: 'yes' }. GreenAPI's
// setSettings changes only the fields it is given, so the webhook URL, its token and every other setting stay as they are. This code
// never writes webhookUrl or webhookUrlToken, and never logs either (or her api token). A webhook URL that is not ours is left alone
// and reported. Every attempt is recorded in ops_events under SOURCE (details.tenant); the last 24 hours of that source are read
// first, and if that read fails nothing is attempted.

import { followUpsOn } from '../followUpsFlag.js';
import { isOurWebhookUrl } from './centralWebhook.ts';

export const SOURCE = 'wa-followups-webhook';
export const RETRY_MS = 24 * 60 * 60 * 1000;
export const WANTED: Readonly<Record<string, 'yes'>> = { incomingCallWebhook: 'yes', outgoingWebhook: 'yes' };

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
type Alert = (a: { source: string; severity: 'info' | 'warning' | 'error'; message: string; details: Record<string, unknown> }) => Promise<unknown>;
type Creds = { idInstance: string; apiToken: string; apiUrl?: string | null } | null;

export type TenantWebhookResult = { tenant: string; action: 'ok' | 'tried_today' | 'no_credentials' | 'unknown' | 'not_ours' | 'enabled' | 'enable_failed'; keys?: string[] };

/** The keys still missing on an instance's settings. */
export function missingKeys(settings: Record<string, unknown>): string[] {
  return Object.keys(WANTED).filter((k) => String(settings[k] ?? '').trim().toLowerCase() !== 'yes');
}

/**
 * @param o.tenants the settings rows of businesses with their own instance (tenant_id, automations, green_api_instance)
 * @param o.credentials her instance's credentials (lib/greenApi/credentials.ts readCredentials)
 */
export async function ensureFollowUpsWebhooks(o: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any; tenants: Array<{ tenant_id: string; automations?: unknown; feature_flags?: unknown; green_api_instance?: string | null }>;
  credentials: (tenantId: string) => Promise<Creds>; appUrl: string; now?: Date; fetch: Fetch; alert: Alert;
}): Promise<{ action: 'skipped'; reason: 'none' | 'log_unreadable' } | { action: 'checked'; results: TenantWebhookResult[] }> {
  const now = o.now || new Date();
  const on = (o.tenants || []).filter((t) => followUpsOn(t) && String(t.green_api_instance || '').trim());
  if (!on.length) return { action: 'skipped', reason: 'none' };

  // Once a day per business.
  let recent: Set<string>;
  try {
    const since = new Date(now.getTime() - RETRY_MS).toISOString();
    const { data, error } = await o.db.from('ops_events').select('details').eq('source', SOURCE).gte('created_at', since).limit(500);
    if (error) return { action: 'skipped', reason: 'log_unreadable' };
    recent = new Set((data || []).map((r: { details?: { tenant?: unknown } | null }) => String(r?.details?.tenant || '')).filter(Boolean));
  } catch {
    return { action: 'skipped', reason: 'log_unreadable' };
  }

  const results: TenantWebhookResult[] = [];
  for (const t of on.slice(0, 50)) {
    const tenant = String(t.tenant_id);
    if (recent.has(tenant)) { results.push({ tenant, action: 'tried_today' }); continue; }
    const c = await o.credentials(tenant).catch(() => null);
    if (!c?.idInstance || !c?.apiToken) { results.push({ tenant, action: 'no_credentials' }); continue; }
    const base = `${String(c.apiUrl || 'https://api.green-api.com').replace(/\/+$/, '')}/waInstance${c.idInstance}`;
    let settings: Record<string, unknown>;
    try {
      const r = await o.fetch(`${base}/getSettings/${c.apiToken}`, { method: 'GET', signal: AbortSignal.timeout(10_000) });
      const j = r.ok ? await r.json().catch(() => null) : null;
      if (!j || typeof j !== 'object') { results.push({ tenant, action: 'unknown' }); continue; }
      settings = j as Record<string, unknown>;
    } catch {
      results.push({ tenant, action: 'unknown' });
      continue;
    }
    const keys = missingKeys(settings);
    if (!keys.length) { results.push({ tenant, action: 'ok' }); continue; }
    const details = { tenant, instance: c.idInstance, missing: keys };
    if (!isOurWebhookUrl(settings.webhookUrl, o.appUrl)) {
      await o.alert({ source: SOURCE, severity: 'warning', message: `ה-webhook של הוואטסאפ של עסק עם רשימת מעקב לא מצביע על קלמיה, ולכן שיחות שלא נענו לא יגיעו. לא שיניתי כלום.`, details: { ...details, action: 'not_ours' } });
      results.push({ tenant, action: 'not_ours', keys });
      continue;
    }
    const body: Record<string, string> = {};
    for (const k of keys) body[k] = WANTED[k];
    let saved = false;
    try {
      const r = await o.fetch(`${base}/setSettings/${c.apiToken}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
      const j = r.ok ? await r.json().catch(() => null) as { saveSettings?: unknown } | null : null;
      saved = j?.saveSettings === true;
    } catch {
      saved = false;
    }
    await o.alert({
      source: SOURCE, severity: saved ? 'info' : 'warning',
      message: saved
        ? `הפעלתי בוואטסאפ של עסק עם רשימת מעקב רק את ההגדרות החסרות (${keys.join(', ')}). כתובת ה-webhook והטוקן לא השתנו.`
        : `לא הצלחתי להפעיל בוואטסאפ של עסק עם רשימת מעקב את ההגדרות (${keys.join(', ')}). אנסה שוב מחר.`,
      details: { ...details, action: 'set_settings', ok: saved },
    });
    results.push({ tenant, action: saved ? 'enabled' : 'enable_failed', keys });
  }
  return { action: 'checked', results };
}
