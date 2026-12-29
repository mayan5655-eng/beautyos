// app/api/advisor/route.ts
// Personal AI business advisor for each cosmetician.
//   GET  -> returns this tenant's saved conversation history
//   POST -> answers a business question, grounded in THIS tenant's real data,
//           and persists both the question and the answer.
//
// SECURITY / MULTI-TENANT: the tenant is always resolved from the AUTHENTICATED
// session (get_user_tenant_id over the user's cookies) - never from the client.
// All business data is read scoped to that tenant only.

import { MODELS, EFFORT } from '@/lib/ai/models'
import { displayName } from '@/lib/personName';
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { requireActiveTenant } from '@/lib/planGuard'
import Anthropic from '@anthropic-ai/sdk'
import { trackedStream } from '@/lib/ai/usage'
import { userMessageForAiError } from '@/lib/ai/aiErrorResponse'
import { readAllRows } from '@/lib/pagedRead'
import { hoursSummaryHe } from '@/lib/businessHours'
import { summarizeTenantSkinTrends } from '@/lib/skinHistory'
import { loadBusinessProfile } from '@/lib/ai/loadBusinessProfile'
import { ownerLangOf, aiLanguageLine } from '@/lib/i18n/ownerServerTr'
import { isServiceActive } from '@/lib/serviceActive'
import { normalizeLeadStatus } from '@/lib/leads/statuses'
import type { BusinessProfile } from '@/lib/ai/marketingAI'
import { editionFor } from '@/lib/protocolBook'
import { protocolDocsFor } from '@/lib/protocolBookDocs'
import { protocolContextForQuestion } from '@/lib/advisor/protocolContext'
import { CARDS_INSTRUCTION, CardStreamFilter, splitAnswer, withCounts, type ActionCard } from '@/lib/advisor/actionCards'
import { lapsedCount, rebookReadyCount } from '@/lib/advisor/cardCounts'
import { readAdvisorHistory, insertAssistantMessage } from '@/lib/advisor/messagesStore'
import { createAdminClient } from '@/lib/adminGuard'
import { bookAccessForSession } from '@/app/api/protocol-book/access'
import { liveReceipts } from '@/lib/till'
import { countsAsAppointment } from '@/lib/apptStats'

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

// A question is a sentence or a paragraph. Bounded so it cannot be used to push an unbounded body through the
// model (and into advisor_messages).
const MAX_QUESTION_CHARS = 2000

// The snapshot reads every client, appointment, receipt, lead and scan she has: seconds on a long history, and
// repeated for every question of one conversation. Kept per tenant for a few minutes so a back-and-forth costs
// one read. Per server instance (not shared): it only ever skips work, and a cold instance simply reads fresh.
// Short on purpose: she asks about today's numbers and acts on the answer.
const SNAPSHOT_TTL_MS = 3 * 60 * 1000
const snapshotCache = new Map<string, { at: number; text: string }>()

// The gap-fill queue (app/api/gap-autopilot/queue) is built separately. Until it ships, a gap_fill card opens the calendar
// (lib/advisor/actionCards.ts targetFor). Flip to true in the same change that ships the queue.
const GAP_QUEUE_AVAILABLE = false

// Resolve the logged-in user's tenant, or return an error response.
async function resolveTenant(supabase: Awaited<ReturnType<typeof createClient>>) {
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: NextResponse.json({ error: 'לא מחובר' }, { status: 401 }) }
  const { data: tenantId } = await supabase.rpc('get_user_tenant_id')
  if (!tenantId) return { error: NextResponse.json({ error: 'לא זוהה עסק' }, { status: 400 }) }
  return { tenantId: tenantId as string }
}

// GET: load the saved conversation (chronological).
export async function GET() {
  try {
    const supabase = await createClient()
    const r = await resolveTenant(supabase)
    if ('error' in r) return r.error

    // With the action cards when advisor_messages.cards exists; the old columns until its migration runs (lib/advisor/messagesStore.ts).
    const { data, error } = await readAdvisorHistory(supabase, r.tenantId)
    if (error) return (console.error("[advisor] failed:", error?.message), NextResponse.json({ error: "משהו נתקע אצלנו, אפשר לנסות שוב בעוד רגע" }, { status: 500 }))
    return NextResponse.json({ messages: data || [] })
  } catch (err: any) {
    return (console.error("[advisor] failed:", err?.message), NextResponse.json({ error: "משהו נתקע אצלנו, אפשר לנסות שוב בעוד רגע" }, { status: 500 }))
  }
}

// Build a compact, tenant-scoped snapshot of the business for the AI.
async function buildBusinessSnapshot(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tenantId: string
) {
  // The history reads go through readAllRows: a plain select returns at most 1,000
  // rows without saying so, and the figures below (revenue, dormant clients, top
  // services) were being worked out from that fragment for any business with a
  // longer history - in answers she then acts on. A read that cannot be finished
  // stops the answer instead of letting it be built on part of her data.
  const mine = (q: any) => q.eq('tenant_id', tenantId)
  const [settingsRes, servicesRes, clientsRes, apptsRes, receiptsRes, leadsRes, scansRes] =
    await Promise.all([
      supabase.from('settings').select('business_name, therapist_name, working_hours_start, working_hours_end, working_days, business_hours').eq('tenant_id', tenantId).limit(1),
      supabase.from('service_prices').select('name, price, duration, active').eq('tenant_id', tenantId),
      readAllRows(supabase, 'clients', { columns: 'id', filter: mine }),
      readAllRows(supabase, 'appointments', { columns: 'id, client_id, service, date, confirmation_status, kind', filter: mine }),
      readAllRows(supabase, 'receipts', { columns: 'id, amount, service, created_at, client_id', filter: mine }),
      readAllRows(supabase, 'leads', { columns: 'id, status', filter: mine }),
      // Connect the AI Skin Scanner's saved history (read-only, aggregate) so the
      // Advisor can reason over skin progress, not just money and bookings.
      readAllRows(supabase, 'skin_scans', { columns: 'id, client_id, score, skin_type, created_at', filter: mine }),
    ])
  for (const [name, r] of [['clients', clientsRes], ['appointments', apptsRes], ['receipts', receiptsRes], ['leads', leadsRes], ['skin_scans', scansRes]] as const) {
    if (r.error || !r.complete) throw new Error(`לא הצלחנו לקרוא את כל נתוני העסק (${name}), אז לא עונים על סמך חלק מהם. נסי שוב בעוד רגע.`)
  }

  const settings: any = settingsRes.data?.[0] || {}
  const services = (servicesRes.data || []).filter(isServiceActive)
  const clients = clientsRes.data || []
  const appts = apptsRes.data || []
  // The same money as her screens (stage 1): voided receipts do not count (lib/till.ts liveReceipts). A void table that
  // cannot be read counts nothing as voided, exactly like the app before the voids load.
  const voidsRes = await supabase.from('receipt_voids').select('receipt_id, credit_status').eq('tenant_id', tenantId).limit(5000)
  const receipts = liveReceipts(receiptsRes.data || [], voidsRes.error ? [] : (voidsRes.data || []))
  const leads = leadsRes.data || []
  const scans = scansRes.data || []

  const now = new Date()
  const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const daysAgoStr = (n: number) => { const d = new Date(now); d.setDate(d.getDate() - n); return ymd(d) }

  // Last visit per client -> dormant (60+ days, or never)
  const lastVisit: Record<string, string> = {}
  appts.forEach((a: any) => {
    if (!a.client_id || !a.date) return
    if (!lastVisit[a.client_id] || a.date > lastVisit[a.client_id]) lastVisit[a.client_id] = a.date
  })
  const cutoff60 = daysAgoStr(60)
  let dormant = 0
  clients.forEach((c: any) => { const lv = lastVisit[c.id]; if (!lv || lv < cutoff60) dormant++ })

  // Revenue this month vs last month
  // Months in Israel time: the server runs in UTC, and a receipt at 01:00 on the 1st belongs to the new month for her.
  const ilYm = (d: Date) => { const [y, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit' }).format(d).split('-').map(Number); return { y, m: m - 1 } }
  const nowIl = ilYm(now)
  const thisM = nowIl.m, thisY = nowIl.y
  const lastM = thisM === 0 ? 11 : thisM - 1, lastY = thisM === 0 ? thisY - 1 : thisY
  let revThis = 0, revLast = 0, revTotal = 0
  receipts.forEach((rr: any) => {
    const amt = Number(rr.amount) || 0
    revTotal += amt
    if (!rr.created_at) return
    const ts = String(rr.created_at)
    const at = ilYm(new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(ts) ? ts : ts + 'Z'))
    if (at.m === thisM && at.y === thisY) revThis += amt
    else if (at.m === lastM && at.y === lastY) revLast += amt
  })
  const avgTransaction = receipts.length > 0 ? Math.round(revTotal / receipts.length) : 0

  // Top services by appointment count + revenue
  const byService: Record<string, { count: number; revenue: number }> = {}
  appts.forEach((a: any) => { if (!a.service || !countsAsAppointment(a)) return; (byService[a.service] ||= { count: 0, revenue: 0 }).count++ })
  receipts.forEach((rr: any) => { if (!rr.service) return; (byService[rr.service] ||= { count: 0, revenue: 0 }).revenue += Number(rr.amount) || 0 })
  const topServices = Object.entries(byService)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 5)
    .map(([name, v]) => `${name}: ${v.count} תורים, ₪${v.revenue.toLocaleString()} הכנסות`)

  // Leads
  // Old stored statuses read as their new one (lib/leads/statuses.ts, owner decision 8): 'lost' is 'irrelevant', 'scheduled' is 'closed'.
  const openLeads = leads.filter((l: any) => !['closed', 'irrelevant'].includes(normalizeLeadStatus(l.status))).length
  const closedLeads = leads.filter((l: any) => normalizeLeadStatus(l.status) === 'closed').length
  const conversionRate = leads.length > 0 ? Math.round((closedLeads / leads.length) * 100) : 0

  // Appointments this week (next 7 days)
  const weekEnd = daysAgoStr(-7)
  const todayStr = ymd(now)
  const weekAppts = appts.filter((a: any) => a.date && a.date >= todayStr && a.date <= weekEnd && countsAsAppointment(a)).length

  const servicesText = services.length > 0
    ? services.map((s: any) => `- ${s.name}${s.price ? ` (₪${s.price})` : ''}${s.duration ? `, ${s.duration} ד'` : ''}`).join('\n')
    : 'לא הוגדרו שירותים'

  const trendPct = revLast > 0 ? Math.round(((revThis - revLast) / revLast) * 100) : null

  // Skin-scan intelligence (aggregate counts only — no per-client scan detail).
  const skin = summarizeTenantSkinTrends(scans, { todayStr, reassessDays: 30 })
  const skinSection = skin.clientsWithScans > 0
    ? `\nאינטליגנציית עור (מתוך היסטוריית הסריקות): לקוחות עם סריקות: ${skin.clientsWithScans} | במגמת שיפור: ${skin.improving} | במגמת נסיגה: ${skin.regressing} | ללא שיפור (פלטו): ${skin.plateaued} | מומלצות להערכה מחדש (30+ ימים): ${skin.dueForReassessment}`
    : ''

  return `שם העסק: ${settings.business_name || 'לא הוגדר'}${displayName(settings.therapist_name) ? ` (מטפלת: ${displayName(settings.therapist_name)})` : ''}
שעות פעילות (לפי יום): ${hoursSummaryHe(settings)}
סך לקוחות: ${clients.length}
לקוחות רדומות (60+ ימים ללא ביקור): ${dormant}
הכנסות החודש: ₪${revThis.toLocaleString()}${trendPct !== null ? ` (${trendPct >= 0 ? '+' : ''}${trendPct}% מהחודש שעבר: ₪${revLast.toLocaleString()})` : ''}
ממוצע עסקה: ₪${avgTransaction.toLocaleString()}
תורים בשבוע הקרוב: ${weekAppts}
לידים פתוחים: ${openLeads} | שיעור המרה כולל: ${conversionRate}%
שירותים מובילים:
${topServices.length ? topServices.join('\n') : 'אין נתונים עדיין'}${skinSection}

תפריט השירותים והמחירים:
${servicesText}`
}

// Render the brand-IDENTITY fields from the shared loadBusinessProfile layer —
// only what the numeric snapshot above doesn't already cover (description, brand
// voice, address, colors, logo). This is the SAME profile the marketing AI uses,
// so the advisor and the marketing engine speak from one accurate business picture.
// Returns '' when nothing is set (name/services are intentionally left to the snapshot).
function renderBrandIdentity(profile: BusinessProfile): string {
  const lines: string[] = []
  if (profile.business_description) lines.push(`תיאור ומיצוב: ${profile.business_description}`)
  if (profile.region) lines.push(`אזור / כתובת העסק: ${profile.region}`)
  if (profile.welcome_headline) lines.push(`משפט המפתח של המותג ללקוחה: ${profile.welcome_headline}`)
  if (profile.welcome_message) lines.push(`טון הפנייה של המותג ללקוחות: ${profile.welcome_message}`)
  if (profile.brand_colors) lines.push(`צבעי המותג: ${profile.brand_colors}`)
  if (profile.has_logo) lines.push('למותג יש לוגו מעוצב')
  if (profile.target_audience) lines.push(`קהל יעד: ${profile.target_audience}`)
  if (profile.brand_tone) lines.push(`סגנון מותג: ${profile.brand_tone}`)
  if (profile.unique_selling_points && profile.unique_selling_points.length > 0) {
    lines.push(`יתרונות תחרותיים: ${profile.unique_selling_points.join(', ')}`)
  }
  return lines.join('\n')
}

// POST: answer one question, grounded in the tenant's data; persist both turns.
// A thinking model can take 20+ seconds; the platform default (10-15 s) would kill the request mid-thought.
export const maxDuration = 120

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    const r = await resolveTenant(supabase)
    if ('error' in r) return r.error
    const tenantId = r.tenantId

    // Plan gate: a tenant whose trial has lapsed or whose account is paused
    // cannot spend or mutate. Placed before the Anthropic call so a blocked
    // tenant never costs money, and before the question is persisted. The GET
    // handler is deliberately NOT gated: reading her own history is a read.
    // Fails open, so it cannot lock out a paying user.
    const guard = await requireActiveTenant(supabase)
    if (!guard.ok) return guard.response

    const body = await request.json()
    const message: string = (body?.message || '').toString().trim().slice(0, MAX_QUESTION_CHARS)
    if (!message) return NextResponse.json({ error: 'חסרה שאלה' }, { status: 400 })

    // Business snapshot (live numbers) + brand identity (shared profile layer) +
    // recent conversation history (last 16 turns). Snapshot and profile run in
    // parallel so the added identity context costs no extra latency.
    const cached = snapshotCache.get(tenantId)
    // Her app's language (settings.branding.language): the prompt below says "עברית בלבד" for a Hebrew business, and
    // aiLanguageLine() at its end turns that into Arabic or English for hers (i18n audit 2026-12-15).
    const answerLang = await ownerLangOf(supabase, tenantId)
    const [snapshot, profile, protocolBlock] = await Promise.all([
      cached && Date.now() - cached.at < SNAPSHOT_TTL_MS
        ? Promise.resolve(cached.text)
        : buildBusinessSnapshot(supabase, tenantId).then((text: string) => {
            snapshotCache.set(tenantId, { at: Date.now(), text })
            if (snapshotCache.size > 200) snapshotCache.delete(snapshotCache.keys().next().value as string)
            return text
          }),
      loadBusinessProfile(supabase, tenantId),
      // "512 פרוטוקולים" excerpts, only for a treatment question and only what her book access opens
      // (lib/advisor/protocolContext.ts). '' otherwise, and then the prompt is exactly what it was.
      protocolContextForQuestion(message, editionFor(answerLang), { getAccess: bookAccessForSession, getDocs: protocolDocsFor }),
    ])
    const identity = renderBrandIdentity(profile)
    const { data: history } = await supabase
      .from('advisor_messages')
      .select('role, content')
      .eq('tenant_id', tenantId)
      .order('created_at', { ascending: false })
      .limit(16)
    const priorTurns = (history || [])
      .reverse()
      .map((m: any) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }))

    const systemPrompt = `את יועצת עסקית בכירה ומנוסה, מומחית לעסקי יופי בישראל (קוסמטיקה וציפורניים) (תמחור, שימור והחזרת לקוחות, שיווק מקומי, ניהול יומן והכנסות).

הנתונים האמיתיים של העסק של המשתמשת (מעודכנים, מסוננים לעסק שלה בלבד):
${snapshot}
${identity ? `\nזהות ומיתוג העסק (מה שהיא בנתה במערכת):\n${identity}\n` : ''}
איך לענות:
- עברית בלבד, חמה אך מקצועית וישירה — כמו יועצת שמכירה את המספרים שלה.
- תמיד התבססי על הנתונים האמיתיים למעלה. אם שואלים "איך אעלה הכנסות" — התייחסי למספרים הספציפיים (לקוחות רדומות, ממוצע עסקה, שירות מוביל וכו').
- תני פתרונות קונקרטיים וברי-ביצוע, ולא כלליות. כשמתאים — בני תוכנית עבודה בצעדים ממוספרים.
- הציעי טקסטים מוכנים (למשל הודעת וואטסאפ להחזרת לקוחה רדומה) כשזה עוזר.
- כשאת מנסחת טקסט/הודעה שמיועדת ללקוחה של בעלת העסק, חתמי והשתמשי תמיד בשם העסק של המשתמשת (שם העסק שמופיע בנתוני העסק למעלה) — לעולם לא "קלמיה" ולא שם המערכת. "קלמיה" הוא שם הפלטפורמה הפנימית בלבד ואסור שיופיע בתקשורת עם לקוחות. אם שם העסק לא הוגדר ("לא הוגדר") — השאירי מקום-שמור [שם העסק] במקום להמציא שם.
- כשמתאים, התאימי את הסגנון, השפה והמסרים לזהות המותג של המשתמשת (תיאור העסק, משפט המפתח וטון הפנייה שהיא כתבה) — כך העצות והטקסטים יישמעו כמו המותג שלה.
- אל תמציאי נתונים שאינם למעלה. אם חסר מידע — אמרי זאת והצעי מה לבדוק.
- שמרי על תשובות ממוקדות; פסקאות קצרות או רשימות, לא קיר טקסט.
- טקסט רגיל בלבד: בלי כוכביות (**), בלי סולמיות (#) ובלי קווי הפרדה. הצג כאן אינו מעבד עיצוב, וסימנים כאלה מופיעים כמו שהם. לרשימה - מקף בתחילת שורה; להדגשה - מילים, לא סימנים.

${CARDS_INSTRUCTION}`

    // STREAMED: she is waiting on this, and the model thinks before it writes, so
    // a whole answer takes 13-18 s. The text is sent as it is written (newline-
    // delimited JSON) and shown as it arrives; the spinner covers only the
    // thinking. The spend ceiling and metering are trackedStream's, exactly as for
    // any other call: a refusal throws HERE, before a response has started, and is
    // answered below as ordinary JSON.
    const s = await trackedStream(anthropic, {
      model: MODELS.writer,
      // Room to think AND answer: she is asking about her own business, and the
      // answer is what she acts on.
      max_tokens: 8000,
      output_config: { effort: EFFORT.advisor },
      // One cached block: within a conversation the snapshot, the identity and the rules are identical for every
      // question, so after the first one the prompt is read from the cache at a tenth of the input price.
      // The protocol excerpts, when there are any, come AFTER the cached block, so they never break its cache.
      system: [
        { type: 'text', text: systemPrompt + aiLanguageLine(answerLang), cache_control: { type: 'ephemeral' } },
        ...(protocolBlock ? [{ type: 'text', text: protocolBlock }] : []),
      ] as any,
      messages: [...priorTurns, { role: 'user', content: message }] as any,
    }, { tenantId, callSite: 'advisor' })

    // Persist the question only now: a cap or demo refusal throws above, and used to leave her question in the
    // history with no answer under it.
    await supabase.from('advisor_messages').insert({ tenant_id: tenantId, role: 'user', content: message })

    const enc = new TextEncoder()
    const line = (o: Record<string, unknown>) => enc.encode(JSON.stringify(o) + '\n')
    const answer = new ReadableStream<Uint8Array>({
      async start(controller) {
        let full = ''
        // The action-cards block at the end of the answer is never streamed: she reads the answer, then sees the cards.
        const filter = new CardStreamFilter()
        try {
          for await (const text of s.deltas) {
            full += text
            const show = filter.push(text)
            if (show) controller.enqueue(line({ t: 'd', x: show }))
          }
          const tail = filter.flush()
          if (tail) controller.enqueue(line({ t: 'd', x: tail }))
          const split = splitAnswer(full, { gapQueueAvailable: GAP_QUEUE_AVAILABLE })
          const reply = split.text
          if (!reply) throw new Error('לא התקבלה תשובה')
          // The number on a winback / rebook card comes from the same rules as the list it opens; an empty list drops the card.
          let cards: ActionCard[] = []
          try {
            const admin = split.cards.some((c) => c.kind === 'winback' || c.kind === 'rebook') ? createAdminClient() : null
            cards = await withCounts(split.cards, admin ? {
              winback: () => lapsedCount(admin, tenantId),
              rebook: () => rebookReadyCount(admin, tenantId),
            } : {})
          } catch (e: any) {
            console.error('[advisor] cards skipped:', e?.message || String(e))
            cards = []
          }
          // Persist the assistant's reply (and its cards), once it is complete.
          await insertAssistantMessage(supabase, tenantId, reply, cards)
          controller.enqueue(line({ t: 'done', ...(cards.length ? { cards } : {}), ...(s.capNotice ? { capNotice: s.capNotice } : {}) }))
        } catch (err: any) {
          console.error('Error streaming /api/advisor:', err)
          controller.enqueue(line({ t: 'error', error: userMessageForAiError(err) }))
        } finally {
          controller.close()
        }
      },
    })
    return new Response(answer, {
      headers: {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        'X-Accel-Buffering': 'no',
      },
    })
  } catch (err: any) {
    console.error('Error in /api/advisor:', err)
    return NextResponse.json({ error: userMessageForAiError(err) }, { status: 500 })
  }
}
