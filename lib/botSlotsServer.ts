// lib/botSlotsServer.ts
//
// SERVER ONLY. Reads one business's diary for the WhatsApp bot's free times (lib/botSlots.ts). The same reads and the same
// busy rule as app/api/availability (every appointment until its end plus its buffer, her break, cancelled ones free), so
// the bot never offers a time the booking page would not. Nothing read here leaves the server except the free times.
//
// Returns null (the bot then sends the general booking link, as before) when the flag is off for this business, on the
// team calendar, or when any read fails: a missing time is a link, never a wrong time.

import { botBookingEnabled, nextFreeSlots, pickService, slotsBlockHe, type BotService, type BusyRange } from './botSlots.ts';
import { publicBusyRanges } from './busyIntervals.ts';
import { bufferLookup, businessBufferDefault } from './serviceBuffer.ts';
import { resolveLunch, lunchBusy } from './lunchBreak.js';
import { isMissingColumnError, missingColumnName } from './pgError.ts';
import { teamCalendarEnabled } from './teamFlag.ts';
import { readTeamSafe } from './teamRepo.ts';
import { teamOn } from './team.ts';

const HORIZON_DAYS = 60;
const isoDate = (d: Date) => d.toISOString().slice(0, 10);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

/** The prompt block for this message, or "" when the bot keeps its old behaviour. */
export async function botSlotsBlock({
  db, env, tenantId, settings, services, texts, appUrl, now = new Date(),
}: {
  db: Db;
  env: Record<string, string | undefined>;
  tenantId: string;
  settings: Record<string, unknown>;
  services: BotService[];
  texts: string[];
  appUrl: string;
  now?: Date;
}): Promise<string> {
  if (!botBookingEnabled(env, tenantId)) return '';
  try {
    if (teamCalendarEnabled()) {
      const t = await readTeamSafe(db, tenantId);
      if (t.available && teamOn(t.staff)) return '';
    }
    const service = pickService(services, texts);
    if (!service) return slotsBlockHe({ appUrl, tenantId, service: null, slots: [] });

    const from = new Date(now.getTime() - 86_400_000); // a day back: the business's "today" may still be yesterday in UTC
    const to = new Date(now.getTime() + HORIZON_DAYS * 86_400_000);
    const base = 'date, start_minute, hour, duration, service';
    let optional = ['kind', 'buffer_minutes'];
    const read = (cols: string) => db.from('appointments').select(cols)
      .eq('tenant_id', tenantId)
      .gte('date', isoDate(from)).lte('date', isoDate(to))
      .neq('confirmation_status', 'cancelled')
      .limit(2000);
    let { data, error } = await read([base, ...optional].join(', '));
    while (error && isMissingColumnError(error) && optional.length) {
      const col = missingColumnName(error);
      optional = col && optional.includes(col) ? optional.filter((c) => c !== col) : [];
      ({ data, error } = await read([base, ...optional].join(', ')));
    }
    if (error) return '';

    const branding = settings?.branding ?? null;
    const lunch = lunchBusy(resolveLunch(branding), now, HORIZON_DAYS);
    const bufferOf = bufferLookup(services as never, businessBufferDefault(branding));
    const busy = publicBusyRanges((data || []) as never[], bufferOf as never, lunch as never) as BusyRange[];
    const slots = nextFreeSlots({ settings: settings as never, branding, busy, service, now });
    return slotsBlockHe({ appUrl, tenantId, service, slots });
  } catch {
    return '';
  }
}
