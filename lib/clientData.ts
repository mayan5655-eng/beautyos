// lib/clientData.ts
//
// A client's data, out and gone: the two things Israel's privacy law lets a person ask for (a copy of what is held about her, and
// erasure), done for real and scoped to ONE business.
//
//   exportClientData  -> everything held about one client in one business, as an object (and a CSV for people who open it in Excel)
//   eraseClientData   -> removes her personal data; keeps what the business is legally bound to keep, without her identity
//
// What "erase" means here, table by table (the reasoning is the point, so it is written down):
//   deleted outright   health declarations, skin scans, photos (rows and files), her personal results-page links (client_pages), reviews, reminder log, her WhatsApp messages, waitlist,
//                      her leads and slot offers, the owner's notifications about her bookings, then the client card itself
//   anonymised         appointments and payment records (receipts, packages, client memberships: billing stopped, link revoked): a business must keep its accounting records for years,
//                      so the amounts and dates stay, but the name, phone, note and the link to her card are removed
//   deleted too        her before/after results (treatment_results linked to her card by client_id) and their photo files, in the
//                      private bucket and, once published, the public one (audit 2026-12-27, MD-13)
//   NOT covered        results never linked to her card (client_id empty: the owner did not pick a client for them): the result says so
//
// The business is always the one named by the caller (taken from the signed-in session by the route, never from the request body), and
// every query carries tenant_id. Nothing here talks to another business's rows.
//
// HONEST, NOT HOPEFUL: only a table that does not exist on this install may be skipped. A column that does not exist (a wrong name, a
// stale schema) is a FAILURE, because that is exactly how a delete quietly does nothing: the first version of this file filtered the
// message log by a column called `phone` that is really `recipient_phone`, reported "skipped", and deleted the card with every message
// still in the database. If any step fails the client card is NOT deleted and the result says so, so the owner can run it again.

import { createHash, randomUUID } from 'node:crypto'
import { feedbackNotice } from './reviewRequests.ts'
import { normalizeIsraeliMobile } from './phone.ts'

/** The slice of the Supabase client this uses, so tests can pass a fake. */
export type Db = { from: (table: string) => any; storage: { from: (bucket: string) => any } }

export const ANONYMOUS_NAME_HE = 'לקוחה שנמחקה'
const PRIVATE_BUCKET = 'client-images'
const PUBLIC_BUCKET = 'community-images'

type Step = { table: string; action: 'deleted' | 'anonymised' | 'skipped' | 'none' | 'failed'; count?: number; note?: string }
export type EraseResult = { ok: boolean; steps: Step[]; error?: string }
export type ClientExport = { exportedAt: string; businessId: string; client: Record<string, unknown>; sections: Record<string, Record<string, unknown>[]>; notes: string[] }
type Err = { code?: string; message?: string } | null | undefined

/** The TABLE is not on this install (a migration that was never run). The only thing that may be skipped. */
export const isTableMissing = (e: Err): boolean => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /relation .* does not exist|Could not find the table/i.test(e.message || ''))
/** A COLUMN is not there: a bug or a stale schema, never to be shrugged off. */
export const isColumnMissing = (e: Err): boolean => !!e && (e.code === '42703' || e.code === 'PGRST204' || /column .* does not exist|Could not find the '.*' column/i.test(e.message || ''))

/** The kept record that a number asked to stop receiving marketing, once her card is gone: a hash, never the number (marketing_suppressions, add_audit_hardening SQL). */
export const suppressionHash = (tenantId: string, e164: string): string => createHash('sha256').update(`${tenantId}:${e164}`).digest('hex')

/** Every shape a phone number may be stored in, for the tables that keep only a phone. */
export function phoneVariants(raw: unknown): string[] {
  const r = normalizeIsraeliMobile(String(raw ?? ''))
  if (!r.ok) return []
  const e164 = r.e164
  const local = '0' + e164.slice(3)
  const dashed = `${local.slice(0, 3)}-${local.slice(3)}`
  const dashed3 = `${local.slice(0, 3)}-${local.slice(3, 6)}-${local.slice(6)}`
  return [...new Set([e164, local, '+' + e164, dashed, dashed3, String(raw).trim()])].filter(Boolean)
}

const SECRET_KEY = /token|secret|password|api_key|hash/i
function scrub(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(row)) if (!SECRET_KEY.test(k)) out[k] = v
  return out
}

/** Tables read by client_id, and the heading each gets in the export. */
const BY_CLIENT_ID: Array<[string, string]> = [
  ['appointments', 'appointments'],
  ['receipts', 'payments'],
  ['forms', 'forms'],
  ['skin_scans', 'skin_scans'],
  ['client_photos', 'photos'],
  ['packages', 'packages'],
  ['reviews', 'reviews'],
  ['auto_reminders_log', 'automatic_reminders'],
  ['leads', 'leads'],
  ['slot_offers', 'slot_offers'],
  ['treatment_results', 'before_after_results'],
]
/** Tables that hold only a phone, with the column it is in. */
const BY_PHONE: Array<[string, string, string]> = [
  ['whatsapp_messages', 'recipient_phone', 'whatsapp_messages'],
  ['waitlist', 'phone', 'waitlist'],
  ['leads', 'phone', 'leads_by_phone'],
  // what she wrote to the business on WhatsApp (the central number and the bot): her words, sometimes about her health (2026-12-27 audit)
  ['whatsapp_inbound', 'phone', 'whatsapp_inbound'],
]

/** Another card in the same business with the same phone: then the phone is not ONLY hers, and phone-based deletes must not run. */
async function phoneShared(db: Db, tenantId: string, clientId: string, phones: string[]): Promise<boolean> {
  if (!phones.length) return false
  const { data, error } = await db.from('clients').select('id').eq('tenant_id', tenantId).in('phone', phones).neq('id', clientId)
  if (error) return true // cannot tell: be careful, do not delete by phone
  return (data || []).length > 0
}

export async function exportClientData(db: Db, tenantId: string, clientId: string): Promise<{ ok: true; data: ClientExport } | { ok: false; status: number; error: string }> {
  const { data: client, error } = await db.from('clients').select('*').eq('tenant_id', tenantId).eq('id', clientId).maybeSingle()
  if (error && !isTableMissing(error)) return { ok: false, status: 500, error: 'read failed' }
  if (!client) return { ok: false, status: 404, error: 'not found' }

  const sections: Record<string, Record<string, unknown>[]> = {}
  const notes: string[] = []
  const read = async (heading: string, q: Promise<{ data: any[] | null; error: Err }>) => {
    const { data, error: e } = await q
    if (e) { if (!isTableMissing(e)) notes.push(`${heading}: could not be read`); return }
    sections[heading] = (data || []).map(scrub)
  }
  for (const [table, heading] of BY_CLIENT_ID) await read(heading, db.from(table).select('*').eq('tenant_id', tenantId).eq('client_id', clientId))

  const phones = phoneVariants((client as Record<string, unknown>).phone)
  if (phones.length) {
    for (const [table, col, heading] of BY_PHONE) await read(heading, db.from(table).select('*').eq('tenant_id', tenantId).in(col, phones))
    // the owner's own copy of messages about her (notifications and the log of messages sent to the owner) quote her name and phone
    await read('messages_to_owner_about_her', db.from('whatsapp_messages').select('*').eq('tenant_id', tenantId).or(phones.map((p) => `message_body.ilike.%${p}%`).join(',')))
  }
  const apptIds = (sections.appointments || []).map((a) => a.id).filter(Boolean)
  if (apptIds.length) await read('owner_notifications', db.from('owner_notifications').select('*').eq('tenant_id', tenantId).in('appointment_id', apptIds))
  const receiptIds = (sections.payments || []).map((r) => r.id).filter(Boolean)
  if (receiptIds.length) await read('payment_cancellations', db.from('receipt_voids').select('*').eq('tenant_id', tenantId).in('receipt_id', receiptIds))
  notes.push('treatment_results: only before/after results linked to this client card are included; results saved without choosing a client are not')
  return { ok: true, data: { exportedAt: new Date().toISOString(), businessId: tenantId, client: scrub(client as Record<string, unknown>), sections, notes } }
}

// ── CSV: one file a person can open in Excel. Sections one after another, each with its own header row. ──
const csvCell = (v: unknown): string => {
  let t = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)
  // a value that starts like a formula would run in Excel (names come from a public form)
  // (a phone written as +9725... is not a formula: it keeps its plus sign)
  if (typeof v !== 'number' && !/^\+?\d[\d\s-]*$/.test(t) && /^[=+\-@|\t\r\n]/.test(t)) t = "'" + t
  return `"${t.replace(/"/g, '""')}"`
}
/** A plain table as a CSV Excel opens in Hebrew (BOM, CRLF): one header row from every key seen, then a row each. */
export function rowsToCsv(rows: Array<Record<string, unknown>>): string {
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))]
  const out = [cols.map(csvCell).join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))]
  return '\uFEFF' + out.join('\r\n') + '\r\n'
}

const SECTION_TITLES_HE: Record<string, string> = {
  appointments: 'תורים', payments: 'תשלומים', forms: 'טפסים', skin_scans: 'סריקות עור', photos: 'תמונות', packages: 'חבילות', reviews: 'ביקורות',
  automatic_reminders: 'תזכורות אוטומטיות', leads: 'פניות', leads_by_phone: 'פניות לפי טלפון', slot_offers: 'הצעות לתורים שהתפנו', whatsapp_messages: 'הודעות וואטסאפ',
  waitlist: 'רשימת המתנה', payment_cancellations: 'ביטולי תשלום', owner_notifications: 'התראות לבעלת העסק', messages_to_owner_about_her: 'הודעות לבעלת העסק עליה',
}
export function exportToCsv(data: ClientExport): string {
  const out: string[] = []
  out.push(csvCell('לקוחה'))
  out.push(['שדה', 'ערך'].map(csvCell).join(','))
  for (const [k, v] of Object.entries(data.client)) out.push([k, v].map(csvCell).join(','))
  for (const [heading, rows] of Object.entries(data.sections)) {
    out.push('')
    out.push(csvCell(`${SECTION_TITLES_HE[heading] || heading} (${rows.length})`))
    if (!rows.length) continue
    const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))]
    out.push(cols.map(csvCell).join(','))
    for (const r of rows) out.push(cols.map((c) => csvCell(r[c])).join(','))
  }
  if (data.notes.length) { out.push(''); for (const n of data.notes) out.push(csvCell(n)) }
  return '﻿' + out.join('\r\n') + '\r\n'
}

/** Every object under a folder, however deep and however many: list is one level and one page at a time. Returns the paths and whether it could read them all. */
async function listAllFiles(bucket: any, folder: string, depth = 0): Promise<{ paths: string[]; ok: boolean }> {
  const paths: string[] = []
  let ok = true
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await bucket.list(folder, { limit: 100, offset })
    if (error) return { paths, ok: false }
    const entries: Array<{ name: string; id?: string | null }> = data || []
    for (const f of entries) {
      if (f.id === null || f.id === undefined) {
        // a sub-folder has no id: remove what is inside it
        if (depth < 4) { const sub = await listAllFiles(bucket, `${folder}/${f.name}`, depth + 1); paths.push(...sub.paths); ok = ok && sub.ok } else ok = false
      } else paths.push(`${folder}/${f.name}`)
    }
    if (entries.length < 100) break
  }
  return { paths, ok }
}

/**
 * Client memberships (supabase/migrations/add_client_memberships_2026-11-11.sql): kept for the books (the months she paid), but nothing
 * of her remains and nothing more is charged. Each membership is cancelled ('erased'), loses her card id, name, phone and Grow process,
 * and gets a new link id that no link can match (her old link stops working at once). The cards saved for her memberships are revoked
 * and unlinked, and her credits lose her card id. A table not created yet (the migration not run) is nothing to erase.
 */
async function eraseMemberships(db: Db, tenantId: string, clientId: string): Promise<Step[]> {
  const out: Step[] = []
  const read = await db.from('client_memberships').select('id, token_id').eq('tenant_id', tenantId).eq('client_id', clientId)
  if (read.error) return [{ table: 'client_memberships', action: isTableMissing(read.error) ? 'skipped' : 'failed', note: isTableMissing(read.error) ? 'table not on this install' : 'read' }]
  const rows: Array<{ id: string; token_id: string | null }> = read.data || []
  const tokenIds = rows.map((r) => r.token_id).filter(Boolean) as string[]
  if (tokenIds.length) {
    const t = await db.from('grow_card_tokens').update({ revoked_at: new Date().toISOString(), client_id: null }).eq('tenant_id', tenantId).in('id', tokenIds).select('id')
    out.push(t.error ? { table: 'grow_card_tokens (membership cards)', action: isTableMissing(t.error) ? 'skipped' : 'failed' } : { table: 'grow_card_tokens (membership cards)', action: 'anonymised', count: (t.data || []).length })
  }
  let done = 0
  for (const r of rows) {
    const u = await db.from('client_memberships').update({
      status: 'cancelled', cancelled_by: 'erased', cancelled_at: new Date().toISOString(), client_id: null, client_name: ANONYMOUS_NAME_HE, client_phone: null,
      token_id: null, process_id: null, next_retry_on: null, charge_lock_at: null, link_id: `erased-${randomUUID()}`,
    }).eq('tenant_id', tenantId).eq('id', r.id).select('id')
    if (u.error) { out.push({ table: 'client_memberships', action: 'failed', note: isColumnMissing(u.error) ? 'column missing' : String(u.error.code || 'error') }); return out }
    done++
  }
  out.push({ table: 'client_memberships', action: done ? 'anonymised' : 'none', count: done })
  const c = await db.from('membership_redemptions').update({ client_id: null }).eq('tenant_id', tenantId).eq('client_id', clientId).select('id')
  out.push(c.error ? { table: 'membership_redemptions', action: isTableMissing(c.error) ? 'skipped' : 'failed' } : { table: 'membership_redemptions', action: (c.data || []).length ? 'anonymised' : 'none', count: (c.data || []).length })
  return out
}

/** The storage object a stored result photo value names, and in which bucket; null for anything not in her results folder. */
export function resultPhotoRef(tenantId: string, value: unknown): { bucket: string; path: string } | null {
  const v = String(value ?? '').trim()
  if (!v) return null
  const pub = v.match(new RegExp(`/object/public/${PUBLIC_BUCKET}/([^?#]+)`))
  const isUrl = /^https?:\/\//i.test(v)
  if (isUrl && !pub) return null
  let path = v
  if (isUrl) { try { path = decodeURIComponent(pub![1]) } catch { return null } }
  if (!path.startsWith(`${tenantId}/results/`) || path.includes('..')) return null
  return { bucket: isUrl ? PUBLIC_BUCKET : PRIVATE_BUCKET, path }
}

/** Her before/after results (linked by client_id) and their files: files first, so a failure leaves the rows to find again. */
async function eraseResults(db: Db, tenantId: string, clientId: string): Promise<Step[]> {
  const read = await db.from('treatment_results').select('id, before_url, after_url').eq('tenant_id', tenantId).eq('client_id', clientId)
  if (read.error) {
    if (isTableMissing(read.error)) return [{ table: 'treatment_results', action: 'skipped', note: 'table not on this install' }]
    // add_client_pages_2026-10-25.sql not run: no result can be linked to a client, so there is nothing of hers to find
    if (isColumnMissing(read.error)) return [{ table: 'treatment_results', action: 'skipped', note: 'results cannot be linked to a client on this install (client_id missing)' }]
    return [{ table: 'treatment_results', action: 'failed', note: 'read' }]
  }
  const rows: Array<{ id: string; before_url?: unknown; after_url?: unknown }> = read.data || []
  const steps: Step[] = []
  const byBucket = new Map<string, Set<string>>()
  for (const r of rows) for (const v of [r.before_url, r.after_url]) {
    const ref = resultPhotoRef(tenantId, v)
    if (ref) { if (!byBucket.has(ref.bucket)) byBucket.set(ref.bucket, new Set()); byBucket.get(ref.bucket)!.add(ref.path) }
  }
  let removed = 0, filesOk = true
  for (const [bucket, set] of byBucket) {
    try {
      const { error } = await db.storage.from(bucket).remove([...set])
      if (error) filesOk = false; else removed += set.size
    } catch { filesOk = false }
  }
  steps.push(filesOk ? { table: 'result photos', action: removed ? 'deleted' : 'none', count: removed } : { table: 'result photos', action: 'failed' })
  if (!filesOk) return steps // the rows stay, so a retry finds the files again
  if (!rows.length) { steps.push({ table: 'treatment_results', action: 'none', count: 0, note: 'results saved without choosing a client are not covered' }); return steps }
  const del = await db.from('treatment_results').delete().eq('tenant_id', tenantId).eq('client_id', clientId).select('id')
  if (del.error) steps.push({ table: 'treatment_results', action: 'failed', note: String(del.error.code || 'error') })
  else steps.push({ table: 'treatment_results', action: 'deleted', count: (del.data || []).length, note: 'results saved without choosing a client are not covered' })
  return steps
}

export async function eraseClientData(db: Db, tenantId: string, clientId: string): Promise<EraseResult> {
  const steps: Step[] = []
  const { data: client, error } = await db.from('clients').select('id, name, phone').eq('tenant_id', tenantId).eq('id', clientId).maybeSingle()
  if (error) return { ok: false, steps, error: 'read failed' }
  if (!client) return { ok: false, steps, error: 'not found' }
  const variants = phoneVariants((client as { phone?: unknown }).phone)
  const shared = await phoneShared(db, tenantId, clientId, variants)
  const phones = shared ? [] : variants // a phone two cards share is not erased by phone: it would take the other card's rows too
  if (shared) steps.push({ table: 'phone-based tables', action: 'skipped', note: 'another card in this business has the same phone' })
  let failed = false

  // her appointments (by link, and the old online bookings that never got one: by phone)
  const apptIds: string[] = []
  {
    const byLink = await db.from('appointments').select('id').eq('tenant_id', tenantId).eq('client_id', clientId)
    if (byLink.error) { failed = true; steps.push({ table: 'appointments', action: 'failed', note: 'read' }) } else apptIds.push(...(byLink.data || []).map((a: { id: string }) => a.id))
    if (phones.length) {
      const byPhone = await db.from('appointments').select('id').eq('tenant_id', tenantId).is('client_id', null).in('client_phone', phones)
      if (!byPhone.error) apptIds.push(...(byPhone.data || []).map((a: { id: string }) => a.id))
    }
  }

  // 1. private files under her own folder, every level, every page
  try {
    const folder = `${tenantId}/clients/${clientId}`
    const bucket = db.storage.from(PRIVATE_BUCKET)
    const { paths, ok } = await listAllFiles(bucket, folder)
    let removedOk = true
    for (let i = 0; i < paths.length; i += 100) { const { error: re } = await bucket.remove(paths.slice(i, i + 100)); if (re) removedOk = false }
    if (!ok || !removedOk) { failed = true; steps.push({ table: 'files', action: 'failed' }) } else steps.push({ table: 'files', action: paths.length ? 'deleted' : 'none', count: paths.length })
  } catch { failed = true; steps.push({ table: 'files', action: 'failed' }) }

  // Her answers to "איך היה?" (public.visit_feedback, add_visit_feedback_2026-11-09.sql): the names written on them, read BEFORE
  // they are deleted, so the owner notifications that quoted a note (kind visit_feedback) can be found too, including the ones
  // written before notifications carried their appointment id. A table not created yet is nothing to erase.
  const feedbackTitles: string[] = []
  {
    const reads = [db.from('visit_feedback').select('client_name').eq('tenant_id', tenantId).eq('client_id', clientId)]
    if (apptIds.length) reads.push(db.from('visit_feedback').select('client_name').eq('tenant_id', tenantId).in('appointment_id', apptIds))
    for (const fr of await Promise.all(reads)) {
      if (fr.error) {
        if (isTableMissing(fr.error)) continue
        steps.push({ table: 'visit_feedback', action: 'failed', note: 'read' })
        return { ok: false, steps, error: 'some steps failed; the client card was kept so this can be run again' }
      }
      for (const row of fr.data || []) { const t = feedbackNotice({ clientName: String(row.client_name || ''), body: '' }).title; if (!feedbackTitles.includes(t)) feedbackTitles.push(t) }
    }
  }

  // ONE AT A TIME, AND BEFORE ANY APPOINTMENT IS ANONYMISED. The notes on an old booking never linked to her card are found
  // only through that booking's id, and that id only through its phone, which the anonymising below removes. So the notes and
  // the notifications quoting them go first, notifications before notes (the notes name her, which is how a retry finds the
  // old unlinked notifications), and any failure stops the whole erasure here: nothing anonymised, the card kept, and a retry
  // finds everything again. A table not created yet is skipped.
  {
    const pre: Array<[string, () => Promise<{ error: any; data?: any[] | null }>]> = []
    if (apptIds.length) pre.push(['owner_notifications', () => db.from('owner_notifications').delete().eq('tenant_id', tenantId).in('appointment_id', apptIds).select('id')])
    // the notifications that quoted a note but carry no appointment id (sent before they did): matched by the title naming her
    if (feedbackTitles.length) pre.push(['owner_notifications (private notes)', () => db.from('owner_notifications').delete().eq('tenant_id', tenantId).eq('kind', 'visit_feedback').is('appointment_id', null).in('title', feedbackTitles).select('id')])
    // her private notes: by her card AND by the appointments collected above, so a note on a visit never linked to her card goes too
    pre.push(['visit_feedback', () => db.from('visit_feedback').delete().eq('tenant_id', tenantId).eq('client_id', clientId).select('id')])
    if (apptIds.length) pre.push(['visit_feedback (by appointment)', () => db.from('visit_feedback').delete().eq('tenant_id', tenantId).in('appointment_id', apptIds).select('id')])
    for (const [table, op] of pre) {
      const res = await op()
      if (res.error) {
        if (isTableMissing(res.error)) { steps.push({ table, action: 'skipped', note: 'table not on this install' }); continue }
        steps.push({ table, action: 'failed', note: isColumnMissing(res.error) ? 'column missing' : String(res.error.code || 'error') })
        return { ok: false, steps, error: 'some steps failed; nothing was anonymised and the client card was kept so this can be run again' }
      }
      const n = Array.isArray(res.data) ? res.data.length : undefined
      steps.push({ table, action: n === 0 ? 'none' : 'deleted', count: n })
    }
  }

  // The tables are independent of each other, so they are cleaned in parallel. Steps are reported in a fixed order.
  const jobs: Array<Promise<Step>> = []
  const run = (table: string, action: 'deleted' | 'anonymised', op: () => Promise<{ error: any; count?: number | null; data?: any[] | null }>) => {
    jobs.push(op().then((r): Step => {
      if (r.error) {
        if (isTableMissing(r.error)) return { table, action: 'skipped', note: 'table not on this install' }
        failed = true
        return { table, action: 'failed', note: isColumnMissing(r.error) ? 'column missing' : String(r.error.code || 'error') }
      }
      const n = Array.isArray(r.data) ? r.data.length : (r.count ?? undefined)
      return { table, action: n === 0 ? 'none' : action, count: n }
    }))
  }

  // 2. deleted outright
  for (const table of ['forms', 'skin_scans', 'client_photos', 'reviews', 'auto_reminders_log', 'leads', 'slot_offers', 'client_pages', 'follow_ups']) {
    run(table, 'deleted', () => db.from(table).delete().eq('tenant_id', tenantId).eq('client_id', clientId).select('id'))
  }
  if (phones.length) {
    for (const [table, col] of BY_PHONE) run(`${table} (by phone)`, 'deleted', () => db.from(table).delete().eq('tenant_id', tenantId).in(col, phones).select('id'))
    run('slot_offers (by phone)', 'deleted', () => db.from('slot_offers').delete().eq('tenant_id', tenantId).in('phone', phones).select('id'))
    // "רשימת מעקב" (lib/followUps.ts): her name and phone on the owner's follow-up list (add_follow_ups_2026-12-29.sql; skipped until it runs)
    run('follow_ups (by phone)', 'deleted', () => db.from('follow_ups').delete().eq('tenant_id', tenantId).in('phone', phones).select('id'))
    // the owner's copies: the log of messages sent to HER about this client quotes the name and phone
    run('messages to the owner', 'deleted', () => db.from('whatsapp_messages').delete().eq('tenant_id', tenantId).or(phones.map((p) => `message_body.ilike.%${p}%`).join(',')).select('id'))
  }
  // (owner_notifications and visit_feedback were deleted above, before anything is anonymised)

  // 3. kept for the books, without her identity
  const scrubAppt = { client_id: null, name: ANONYMOUS_NAME_HE, client_phone: null, note: null }
  run('appointments', 'anonymised', () => db.from('appointments').update(scrubAppt).eq('tenant_id', tenantId).eq('client_id', clientId).select('id'))
  if (phones.length) run('appointments (old bookings by phone)', 'anonymised', () => db.from('appointments').update(scrubAppt).eq('tenant_id', tenantId).is('client_id', null).in('client_phone', phones).select('id'))
  run('receipts', 'anonymised', () => db.from('receipts').update({ client_id: null, client_name: ANONYMOUS_NAME_HE, note: null }).eq('tenant_id', tenantId).eq('client_id', clientId).select('id'))
  run('packages', 'anonymised', () => db.from('packages').update({ client_id: null, client_name: ANONYMOUS_NAME_HE }).eq('tenant_id', tenantId).eq('client_id', clientId).select('id'))
  run('grow_payments', 'anonymised', () => db.from('grow_payments').update({ client_id: null, client_name: ANONYMOUS_NAME_HE }).eq('tenant_id', tenantId).eq('client_id', clientId).select('id'))
  // her client membership (lib/memberships.ts): billing stops, her name, phone and public link go, the card saved for it is revoked
  const membershipSteps = await eraseMemberships(db, tenantId, clientId)
  if (membershipSteps.some((x) => x.action === 'failed')) failed = true
  steps.push(...(await Promise.all(jobs)), ...membershipSteps)
  // her before/after results and their photos (public ones are on her business page): before the card goes, because the link
  // (treatment_results.client_id, on delete set null) is the only way to find them
  const resultSteps = await eraseResults(db, tenantId, clientId)
  if (resultSteps.some((x) => x.action === 'failed')) failed = true
  steps.push(...resultSteps)

  // 3b. someone who asked to stop messages must not become messageable again because her card is gone: keep a hash of the number, not the number
  try {
    const opt = await db.from('clients').select('marketing_opted_out_at').eq('tenant_id', tenantId).eq('id', clientId).maybeSingle()
    const e164 = normalizeIsraeliMobile(String((client as { phone?: unknown }).phone ?? ''))
    if (!opt.error && opt.data?.marketing_opted_out_at && e164.ok) {
      const up = await db.from('marketing_suppressions').upsert({ tenant_id: tenantId, phone_hash: suppressionHash(tenantId, e164.e164) })
      steps.push(up.error ? { table: 'marketing_suppressions', action: isTableMissing(up.error) ? 'skipped' : 'failed', note: 'opt-out record' } : { table: 'marketing_suppressions', action: 'anonymised', note: 'hash kept so she is not messaged again' })
      if (up.error && !isTableMissing(up.error)) failed = true
    }
  } catch { /* the column or table may not exist on this install: nothing to keep */ }

  // 4. the card itself, only if nothing above failed
  if (failed) return { ok: false, steps, error: 'some steps failed; the client card was kept so this can be run again' }
  const del = await db.from('clients').delete().eq('tenant_id', tenantId).eq('id', clientId).select('id')
  if (del.error) { steps.push({ table: 'clients', action: 'failed', note: String(del.error.code || 'error') }); return { ok: false, steps, error: 'the client card could not be deleted' } }
  steps.push({ table: 'clients', action: 'deleted', count: Array.isArray(del.data) ? del.data.length : 1 })
  // a booking that arrived while this ran can point at the card that was just deleted: one more idempotent pass over what was found
  if (apptIds.length) await db.from('appointments').update(scrubAppt).eq('tenant_id', tenantId).in('id', apptIds)
  return { ok: true, steps }
}
