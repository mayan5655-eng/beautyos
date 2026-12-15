// lib/botNoticesRun.ts
//
// SERVER ONLY. Sends the bot add-on notices (lib/botNotices.ts) to the business owner, from the daily billing run. `tell` is what the
// renewal (onLapse) and the release (onReleased) call, and `sendScheduledBotNotices` finds the two date-based ones (renewal tomorrow,
// release in two days). Every send checks owner_notifications first, so a second run on the same day never repeats one.
import { botNotice, BOT_NOTICE_KIND, renewsTomorrow, releaseSoon, type BotNoticeKey } from './botNotices.ts';
import { addDays, releaseDateOf } from './botRelease.ts';
import { israelDate, type BotAddonRow } from './botAddon.ts';
import { partnerEnabled, partnerInstanceIds } from './greenApi/connect.ts';
import { langOfSettings } from './i18n/core.ts';

type Env = Record<string, string | undefined>;
type Client = { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
type Notify = (p: { tenantId: string; kind: 'bot_billing'; title: string; body: string; settingsRow?: object | null; url?: string }) => Promise<void>;

export function botNoticeSender(db: Client, notify: Notify, now: Date = new Date()) {
  return async function tell(key: BotNoticeKey, row: BotAddonRow): Promise<boolean> {
    const { data: st } = await db.from('settings').select('automations, business_phone, branding').eq('tenant_id', row.tenant_id).maybeSingle();
    // In her business's language (Hebrew, Arabic or English).
    const n = botNotice(key, row, langOfSettings(st));
    const since = new Date(now.getTime() - 20 * 3600 * 1000).toISOString();
    const { data: seen, error } = await db.from('owner_notifications').select('id').eq('tenant_id', row.tenant_id).eq('kind', BOT_NOTICE_KIND)
      .eq('title', n.title).gte('created_at', since).limit(1);
    if (!error && seen && seen.length) return false; // already told today
    await notify({ tenantId: row.tenant_id, kind: BOT_NOTICE_KIND, title: n.title, body: n.body, settingsRow: st || null });
    return true;
  };
}

export async function sendScheduledBotNotices(db: Client, env: Env, tell: (k: BotNoticeKey, r: BotAddonRow) => Promise<boolean>, now: Date = new Date()): Promise<{ renew: number; releaseSoon: number }> {
  const out = { renew: 0, releaseSoon: 0 };
  const today = israelDate(now);
  const cols = 'tenant_id, addon, status, price, current_period_end';
  const norm = (r: Record<string, unknown>) => ({ ...r, price: Number(r.price), current_period_end: String(r.current_period_end).slice(0, 10) }) as BotAddonRow;

  const { data: renewing, error: e1 } = await db.from('billing_recurring_addons').select(cols).eq('addon', 'bot').eq('status', 'active').eq('current_period_end', addDays(today, 1)).limit(500);
  if (e1) { if (/does not exist|schema cache/i.test(e1.message || '')) return out; throw new Error(e1.message); }
  for (const r of (renewing || []).map(norm)) if (renewsTomorrow(r, today) && await tell('renew_tomorrow', r).catch(() => false)) out.renew++;

  // Only where a release can really happen: partner mode, still connected, and an instance Kalmea's partner account owns.
  if (!partnerEnabled(env)) return out;
  const releaseDay = addDays(today, 2);
  const { data: stopped, error: e2 } = await db.from('billing_recurring_addons').select(cols).eq('addon', 'bot').in('status', ['lapsed', 'canceled']).eq('current_period_end', addDays(releaseDay, -7)).limit(500);
  if (e2) throw new Error(e2.message);
  const due = (stopped || []).map(norm).filter((r: BotAddonRow) => releaseSoon(r, today) && releaseDateOf(r) === releaseDay);
  if (!due.length) return out;
  const ours = await partnerInstanceIds(env);
  if (!ours) return out;
  for (const r of due) {
    const { data: st } = await db.from('settings').select('green_api_instance').eq('tenant_id', r.tenant_id).maybeSingle();
    if (!st || !st.green_api_instance || !ours.has(String(st.green_api_instance))) continue;
    if (await tell('release_soon', r).catch(() => false)) out.releaseSoon++;
  }
  return out;
}
