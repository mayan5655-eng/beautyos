// lib/pilotTest.ts
//
// The two-week test from Idan Waller's workshop stress test (2026-12-02), measured on the owner's subscribers screen:
//   - the funnel: signed up in the last 14 days -> set her WhatsApp number -> sent at least one message to a real client,
//     against his success line (at least 8 sign-ups, 3 with WhatsApp, 1 message);
//   - the bot in "draft for approval" mode: how many of its replies the owner opened and sent, and how many she skipped.
// Pure functions over rows the loader already has. The bot counts come from whatsapp_messages reduced to tenant + status:
// never a message body, a phone number or a client name.

export const PILOT_DAYS = 14
export const PILOT_TARGETS = { signups: 8, whatsapp: 3, messaging: 1 } as const

const MS_DAY = 86_400_000

export type PilotRow = {
  createdAt: string | null
  whatsappSet: boolean | null
  whatsappSent30d?: number | null
  cloudMessages30d?: number | null
}

export type PilotFunnel = { signups: number; whatsapp: number; messaging: number }

/** Businesses that signed up in the last PILOT_DAYS days, and how far each got. */
export function pilotFunnel(rows: readonly PilotRow[], now: Date): PilotFunnel {
  const since = now.getTime() - PILOT_DAYS * MS_DAY
  const recent = rows.filter((r) => {
    const t = r.createdAt ? Date.parse(r.createdAt) : NaN
    return Number.isFinite(t) && t >= since && t <= now.getTime()
  })
  const whatsapp = recent.filter((r) => r.whatsappSet === true)
  const messaging = recent.filter((r) => (Number(r.whatsappSent30d) || 0) + (Number(r.cloudMessages30d) || 0) > 0)
  return { signups: recent.length, whatsapp: whatsapp.length, messaging: messaging.length }
}

export type BotDraftRow = { tenant_id: string; status: string | null }
export type BotDrafts = { total: number; sent: number; skipped: number; waiting: number; failed: number; businesses: number }

/**
 * The bot's replies (type ai_agent_reply) in the last PILOT_DAYS days. "sent" means she opened it and sent it from her
 * WhatsApp, maybe after editing it there (Kalmea cannot see that); "skipped" means she took it off the list without sending.
 */
export function botDraftSummary(rows: readonly BotDraftRow[]): BotDrafts {
  const out: BotDrafts = { total: 0, sent: 0, skipped: 0, waiting: 0, failed: 0, businesses: 0 }
  const tenants = new Set<string>()
  for (const r of rows) {
    out.total++
    tenants.add(r.tenant_id)
    if (r.status === 'sent') out.sent++
    else if (r.status === 'dismissed') out.skipped++
    else if (r.status === 'pending_manual') out.waiting++
    else if (r.status === 'failed') out.failed++
  }
  out.businesses = tenants.size
  return out
}

/** Share of decided drafts she sent as they came (a rough "the bot got it right" rate), or null with nothing decided yet. */
export function sentShare(d: BotDrafts): number | null {
  const decided = d.sent + d.skipped
  return decided ? Math.round((d.sent / decided) * 100) : null
}
