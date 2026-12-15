// lib/botAccess.ts
//
// SERVER ONLY. Who may connect a WhatsApp number for the bot, and who is offered the bot add-on, for one business. The rules are pure
// (lib/greenApi/connect.ts botConnectEnabled, lib/botAddon.ts); this only reads her billing_recurring_addons row for them.
//   connect  the connect screen is on: a pilot business (BOT_CONNECT_TENANTS), or one whose bot add-on is paid for today
//   offer    the purchase screen is on: NEXT_PUBLIC_BOT_ADDON, billing on, the connect switches on, the table in place, not a pilot
// Any read failure answers connect false / offer false (hide, never promise) unless she is a pilot business.
import { botConnectBase, botConnectEnabled, botPilotTenant } from './greenApi/connect.ts';
import { botAddonEnabled } from './pricing.ts';
import { botAddonPaid, israelDate, type BotAddonRow } from './botAddon.ts';
import { billingUiEnabled } from './billing/adapter.ts';

type Env = Record<string, string | undefined>;
type Client = { from: (t: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any

export type BotAccess = { connect: boolean; offer: boolean; row: BotAddonRow | null; today: string };

export async function readBotAddonRow(db: Client, tenantId: string): Promise<{ supported: boolean; row: BotAddonRow | null }> {
  const { data, error } = await db.from('billing_recurring_addons').select('tenant_id, addon, status, price, current_period_end, started_at, canceled_at')
    .eq('tenant_id', tenantId).eq('addon', 'bot').maybeSingle();
  if (error) {
    if (error.code === '42P01' || /does not exist|schema cache/i.test(error.message || '')) return { supported: false, row: null };
    throw new Error(`billing_recurring_addons: ${error.message}`);
  }
  return { supported: true, row: data ? { ...data, price: Number(data.price), current_period_end: String(data.current_period_end).slice(0, 10) } : null };
}

export async function botAccessFor(db: Client, env: Env, tenantId: string | null, now: Date = new Date()): Promise<BotAccess> {
  const today = israelDate(now);
  const none: BotAccess = { connect: false, offer: false, row: null, today };
  if (!tenantId || !botConnectBase(env)) return none;
  if (botPilotTenant(env, tenantId)) return { ...none, connect: true };
  if (!botAddonEnabled(env) || !billingUiEnabled(env)) return none;
  try {
    const r = await readBotAddonRow(db, tenantId);
    if (!r.supported) return none;
    return { connect: botConnectEnabled(env, tenantId, botAddonPaid(r.row, today)), offer: true, row: r.row, today };
  } catch (e) {
    console.error('[bot-access] read failed:', (e as Error)?.message);
    return none;
  }
}
