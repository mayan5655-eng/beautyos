// lib/kalmeaLeadsWebhook.ts
//
// The Facebook webhook's branch for Kalmea's OWN Page (lib/kalmeaLeads.ts says why it is separate). Called by
// app/api/facebook/webhook/route.ts after the signature check and before any per-business routing, so a lead from
// Kalmea's ads is never written into a business's `leads` table, AI-scored or shown in a clinic's lead list.
//
// Returns transient=true when Meta should redeliver (Graph fetch failed, the save failed, the table is missing),
// so the route answers 5xx. A duplicate delivery is a quiet success.

import { FacebookClient, parseLeadFields, extractStandardFields } from './facebook/client'
import { decryptToken } from './facebook/encryption'
import { saveLead, sendFirst, MISSING_TABLE_LOG, type IncomingLead } from './kalmeaLeads.ts'

type Db = { from: (t: string) => any }
type Change = { field: string; value: { leadgen_id: string; page_id: string; form_id: string; ad_id?: string; created_time: number } }
type LogEvent = (db: any, e: { tenant_id: string | null; facebook_page_id: string; leadgen_id: string | null; payload: unknown; processed: boolean; error_message: string | null }) => Promise<void>

/** KALMEA_LEADS_PAGE_TOKEN when set; otherwise the Page token saved when the Page was connected (read only). */
async function pageToken(db: Db, pageId: string): Promise<string | null> {
  const fromEnv = String(process.env.KALMEA_LEADS_PAGE_TOKEN || '').trim()
  if (fromEnv) return fromEnv
  const r = await db.from('facebook_pages').select('page_access_token_encrypted').eq('page_id', pageId).maybeSingle()
  if (r.error || !r.data?.page_access_token_encrypted) return null
  try { return decryptToken(r.data.page_access_token_encrypted) } catch { return null }
}

export async function handleKalmeaLeads(db: Db, pageId: string, changes: Change[], logEvent: LogEvent): Promise<{ transient: boolean }> {
  let transient = false
  const fail = async (change: Change, msg: string, retry: boolean) => {
    if (retry) transient = true
    console.error('[kalmea-leads] lead', change.value.leadgen_id, 'FAILED -', msg)
    await logEvent(db, { tenant_id: null, facebook_page_id: pageId, leadgen_id: change.value.leadgen_id, payload: change.value, processed: false, error_message: `kalmea lead: ${msg}` })
  }

  const token = await pageToken(db, pageId)
  if (!token) {
    for (const c of changes) await fail(c, 'no page access token (set KALMEA_LEADS_PAGE_TOKEN or reconnect the Page)', false)
    return { transient }
  }
  const fb = new FacebookClient(token)

  for (const change of changes) {
    const leadgenId = change.value.leadgen_id
    console.log('[kalmea-leads] lead received:', leadgenId, 'form', change.value.form_id)
    let incoming: IncomingLead
    try {
      const lead: any = await fb.getLeadDetails(leadgenId, token)
      const fields = parseLeadFields(lead.field_data)
      const { name, phone } = extractStandardFields(fields)
      incoming = {
        leadgenId,
        pageId,
        formId: change.value.form_id || lead.form_id || null,
        adId: change.value.ad_id || lead.ad_id || null,
        createdTime: change.value.created_time || null,
        fullName: name,
        phoneRaw: phone,
        source: fields.source || null,
        interest: fields.interest || null,
        platform: lead.platform || null,
      }
      console.log('[kalmea-leads] lead fetched:', leadgenId, 'has phone:', !!phone)
    } catch (e: any) {
      await fail(change, `graph fetch failed: ${String(e?.message || e).slice(0, 200)}`, true)
      continue
    }

    const now = new Date()
    const saved = await saveLead(db, incoming, { now })
    if (saved.status === 'duplicate') { console.log('[kalmea-leads] lead already saved, skipping:', leadgenId); continue }
    if (saved.status === 'table-missing') { console.error(MISSING_TABLE_LOG); await fail(change, 'table kalmea_leads missing', true); continue }
    if (saved.status === 'error') { await fail(change, `save failed: ${saved.error}`, true); continue }
    console.log('[kalmea-leads] lead saved:', leadgenId, 'status', saved.row.first_status, 'lang', saved.row.lang)

    await logEvent(db, { tenant_id: null, facebook_page_id: pageId, leadgen_id: leadgenId, payload: change.value, processed: true, error_message: null })

    // The message itself never fails the webhook: a failed or deferred send stays on the row for the hourly job.
    if (saved.row.first_status === 'pending') await sendFirst(db, saved.row, { now })
  }
  return { transient }
}
