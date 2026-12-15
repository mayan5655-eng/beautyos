// lib/botRelease.ts
//
// SERVER ONLY. A WhatsApp connection Kalmea opened for a business (GreenAPI partner mode, $0.40 a day to Kalmea) is released when her bot
// add-on has not been paid for a week: RELEASE_AFTER_DAYS after the paid month ended (a declined renewal, or a cancel), the daily billing
// run (app/api/billing/charge-due) logs the number out, deletes the instance, and removes it from her settings. Owner 2026-12-13
// ("כן" to "מחיקה אוטומטית של חיבור שלא משלמים עליו").
//
// What it never touches:
//   - an instance in HER own GreenAPI account (not in partnerInstanceIds): it costs Kalmea nothing, and logging it out would unlink
//     her WhatsApp wherever else she uses it. The bot is already off for her (the webhook's paid check).
//   - a business with no add-on row (the pilot list, a number mapped by hand), or one whose add-on is paid again.
//   - anything while partner mode is off (no GREENAPI_PARTNER_TOKEN) or the owned list cannot be read (fail closed: delete nothing).
// The purchase screen tells her the date (releaseDateOf) while the bot is off, and turning the bot on again later opens a fresh
// connection with one button.
import { partnerEnabled, partnerInstanceIds, partnerDeleteInstance, DEFAULT_GREEN_API_URL } from './greenApi/connect.ts';
import { botAddonPaid, israelDate, type BotAddonRow } from './botAddon.ts';

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;

export const RELEASE_AFTER_DAYS = 7;

export function addDays(ymd: string, n: number): string {
  const [y, m, d] = String(ymd).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** The day the connection is released if she does not pay again (the first day it may happen). */
export const releaseDateOf = (row: Pick<BotAddonRow, 'current_period_end'>): string => addDays(row.current_period_end, RELEASE_AFTER_DAYS);

/** Unpaid for at least a week: release is due today. */
export function releaseDue(row: BotAddonRow | null | undefined, today: string): boolean {
  return !!row && !botAddonPaid(row, today) && row.status !== 'active' && releaseDateOf(row) <= today;
}

export type ReleaseDeps = {
  /** Add-on rows that stopped (lapsed / canceled) with current_period_end on or before `cutoff`. */
  listStopped(cutoff: string): Promise<BotAddonRow[]>;
  readCredentials(tenantId: string): Promise<{ idInstance: string; apiToken: string; apiUrl?: string | null } | null>;
  /** Remove the instance and its token from her settings. */
  forget(tenantId: string): Promise<boolean>;
};

export type ReleaseSummary = { checked: number; released: number; notOurs: number; failed: number; skipped?: string };

export async function releaseUnpaidBotInstances(deps: ReleaseDeps, env: Env, opts: { now?: Date; fetch?: Fetch; onReleased?: (row: BotAddonRow) => Promise<void> | void } = {}): Promise<ReleaseSummary> {
  const out: ReleaseSummary = { checked: 0, released: 0, notOurs: 0, failed: 0 };
  if (!partnerEnabled(env)) return { ...out, skipped: 'partner-off' };
  const today = israelDate(opts.now || new Date());
  const rows = (await deps.listStopped(addDays(today, -RELEASE_AFTER_DAYS))).filter((r) => releaseDue(r, today));
  if (!rows.length) return out;
  const ours = await partnerInstanceIds(env, opts.fetch);
  if (!ours) return { ...out, skipped: 'owned-list-unreadable' };
  for (const row of rows) {
    const cred = await deps.readCredentials(row.tenant_id).catch(() => null);
    if (!cred) continue; // already disconnected
    out.checked++;
    if (!ours.has(String(cred.idInstance))) { out.notOurs++; continue; }
    const deleted = await partnerDeleteInstance(env, cred.apiUrl || DEFAULT_GREEN_API_URL, cred.idInstance, cred.apiToken, opts.fetch);
    if (!deleted) { out.failed++; console.warn('[bot-release] GreenAPI did not delete instance', cred.idInstance, 'of tenant', row.tenant_id); continue; }
    if (await deps.forget(row.tenant_id).catch(() => false)) {
      out.released++;
      console.log('[bot-release] released instance', cred.idInstance, 'of tenant', row.tenant_id);
      if (opts.onReleased) await Promise.resolve(opts.onReleased(row)).catch(() => {});
    } else {
      out.failed++;
      console.error('[bot-release] instance deleted but settings not cleared for tenant', row.tenant_id);
    }
  }
  return out;
}
