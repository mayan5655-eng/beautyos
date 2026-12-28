// app/dashboard/admin/subscribers/loader.ts
//
// SERVER ONLY. The subscribers screen's data, behind requirePlatformAdmin(): a non-admin gets the same plain 404 as
// /dashboard/admin before any service-role query is made. What is read, and what never is, is documented in
// lib/subscribersData.ts (shared with the owner's morning digest).
//
// Contact details leave the server only inside the page rendered for a platform admin. Nothing is sent: the links open HER
// WhatsApp, phone or mail app.
import { notFound } from 'next/navigation'
import { requirePlatformAdmin, createAdminClient } from '@/lib/adminGuard'
import { createClient as createSessionClient } from '@/lib/supabase/server'
import { readSubscriberRows } from '@/lib/subscribersData'
import { sortSubscribers } from '@/lib/subscribers'
import type { SubscriberRow } from '@/lib/subscribers'
import type { FeedbackRow } from '@/lib/feedbackBanner'
import { botDraftSummary, PILOT_DAYS } from '@/lib/pilotTest'
import { readAllRows } from '@/lib/pagedRead'
import type { BotDrafts, BotDraftRow } from '@/lib/pilotTest'

export type SubscribersPage =
  | { ok: true; rows: SubscriberRow[]; notesAvailable: boolean; metricsAvailable: boolean; feedback: Record<string, FeedbackRow>; feedbackAvailable: boolean; now: string; botDrafts: BotDrafts | null }
  | { ok: false }

export async function loadSubscribers(): Promise<SubscribersPage> {
  const admin = await requirePlatformAdmin()
  if (!admin.ok) notFound()
  const db = createAdminClient()

  // Her own business is not a signup (and is never contacted from here). Read on the session client, like the admin page.
  let ownTenantId: string | null = null
  try {
    const session = await createSessionClient()
    const { data } = await session.rpc('get_user_tenant_id')
    ownTenantId = typeof data === 'string' ? data : null
  } catch { /* the list then simply includes it */ }

  const now = new Date()
  const r = await readSubscriberRows(db, ownTenantId ? [ownTenantId] : [], now)
  if (!r.ok) return { ok: false }
  // What each business answered in the feedback banner. Until add_product_feedback_2026-10-30.sql runs the list still loads and says so.
  const fb = await db.from('product_feedback').select('tenant_id, rating, answers, free_text, created_at')
  if (fb.error) console.error('[subscribers] product_feedback read failed:', fb.error.message)
  const feedback = Object.fromEntries(((fb.data || []) as FeedbackRow[]).map((row) => [row.tenant_id, row]))
  // The two-week test (lib/pilotTest.ts): the bot's replies, reduced to which business and what happened to them. Her own business
  // is included on purpose, since the pilot runs on her clinic number. No message body, phone or client name is selected.
  const since = new Date(now.getTime() - PILOT_DAYS * 86_400_000).toISOString()
  // The column is message_type (lib/whatsapp.js logMessage); 'type' does not exist, so this read always failed. Paged to the end
  // (lib/pagedRead): the server caps one read at 1,000 rows. Incomplete shows no counts rather than short ones.
  const bot = await readAllRows(db, 'whatsapp_messages', { columns: 'id, tenant_id, status',
    filter: (q: any) => q.eq('message_type', 'ai_agent_reply').gte('created_at', since) })
  if (bot.error || !bot.complete) console.error('[subscribers] bot draft counts unavailable:', bot.error?.message || 'incomplete read', bot.fetched, bot.total)
  const botDrafts = bot.error || !bot.complete ? null : botDraftSummary((bot.data || []) as BotDraftRow[])
  return { ok: true, rows: sortSubscribers(r.rows, now), notesAvailable: r.notesAvailable, metricsAvailable: r.metricsAvailable, feedback, feedbackAvailable: !fb.error, now: now.toISOString(), botDrafts }
}
