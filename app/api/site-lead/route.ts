// app/api/site-lead/route.ts
//
// "Leave your number and I'll get back to you on WhatsApp" on Kalmea's own homepage and sign-up page (owner, 2026-12-23:
// the launch ads brought ~1,000 visits and no signups; an email and a password is a big first step for someone who just saw
// an ad, a phone number is a small one). Public, no session.
//
// What happens to one lead, the same as a lead from Kalmea's Facebook Instant Form (lib/kalmeaLeads.ts):
//   1. a row in public.kalmea_leads (leadgen_id "site-<uuid>", page_id "kalmea.app", source "site-he|ar|en");
//   2. the first WhatsApp message right away, only from the SEPARATE leads number and only while KALMEA_LEADS_AUTOSEND is on.
//      Otherwise the row is 'manual' and the owner answers by hand. She asked for it here, so the message is one she agreed to.
//      English: the automatic messages exist in Hebrew and Arabic only, so an English lead is always 'manual'.
//   3. the owner hears about it on WhatsApp (raiseOpsAlert, at most 10 an hour), so a manual lead is answered the same day.
// The same phone twice in 24 hours is saved once; the page still says thank you.

import { NextResponse, after } from 'next/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { checkIpLimit } from '@/lib/rateLimit'
import { isReservedTestNumber } from '@/lib/phone'
import { SITE_LEAD_ERR as ERR, sitePhone } from '@/lib/siteLead'
import { saveLead, sendFirst, TABLE } from '@/lib/kalmeaLeads'

const ALERT_SOURCE = 'site-lead'
const MAX_WHATSAPP_PER_HOUR = 10
const NAME_MAX = 60

const cleanName = (v: unknown) =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) : ''

export async function POST(request: Request) {
  const limited = checkIpLimit(request, 'site-lead')
  if (limited) return limited

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ success: false, error: 'bad-request' }, { status: 400 })
  const lang: 'he' | 'ar' | 'en' = body.lang === 'ar' || body.lang === 'en' ? body.lang : 'he'
  const err = ERR[lang]

  // A filled honeypot is a bot: answer like success, store nothing, tell no one.
  if (typeof body.website === 'string' && body.website.trim()) return NextResponse.json({ success: true })

  const name = cleanName(body.name)
  if (!name) return NextResponse.json({ success: false, field: 'name', error: err.name }, { status: 400 })
  const phone = sitePhone(body.phone)
  if (!phone) return NextResponse.json({ success: false, field: 'phone', error: err.phone }, { status: 400 })
  const where = typeof body.where === 'string' && /^[a-z0-9_-]{1,20}$/.test(body.where) ? body.where : 'home'

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    console.error('[site-lead] service role not configured')
    return NextResponse.json({ success: false, error: err.generic }, { status: 500 })
  }
  const db = createServiceClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
  const prior = await db.from(TABLE).select('id', { count: 'exact', head: true }).eq('phone_e164', phone).gte('received_at', dayAgo)
  if (!prior.error && (prior.count || 0) > 0) return NextResponse.json({ success: true })

  const now = new Date()
  const saved = await saveLead(db, {
    leadgenId: `site-${crypto.randomUUID()}`,
    pageId: 'kalmea.app',
    formId: null,
    adId: null,
    createdTime: null,
    fullName: name,
    phoneRaw: phone,
    source: `site-${lang}-${where}`,
    interest: null,
    platform: 'site',
  }, { now })

  if (saved.status !== 'saved') {
    console.error('[site-lead] save failed:', saved.status, saved.status === 'error' ? saved.error : '')
    return NextResponse.json({ success: false, error: err.generic }, { status: 500 })
  }

  let row = saved.row
  if (lang === 'en' && row.first_status === 'pending') {
    await db.from(TABLE).update({ first_status: 'manual', first_error: 'english-manual' }).eq('id', row.id)
    row = { ...row, first_status: 'manual' }
  }
  // A number outside Israel is answered by hand, never by the automatic first message or its reminder (2026-12-26 audit: the form is
  // public, so any number typed in was messaged from Kalmea's leads number).
  if (row.first_status === 'pending' && !/^9725\d{8}$/.test(phone)) {
    await db.from(TABLE).update({ first_status: 'manual', first_error: 'foreign-manual' }).eq('id', row.id)
    row = { ...row, first_status: 'manual' }
  }

  const test = isReservedTestNumber(phone)
  after(async () => {
    try {
      if (row.first_status === 'pending' && !test) await sendFirst(db, row, { now })
      if (test) return
      const since = new Date(Date.now() - 60 * 60 * 1000).toISOString()
      const recent = await db.from('ops_events').select('id', { count: 'exact', head: true }).eq('source', ALERT_SOURCE).neq('whatsapp_delivery', 'no_operator_number').gte('created_at', since)
      const overCap = !recent.error && typeof recent.count === 'number' && recent.count >= MAX_WHATSAPP_PER_HOUR
      const to = String(process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || '').trim()
      const toNumber = to && !overCap ? to : undefined
      const { raiseOpsAlert } = await import('@/lib/opsAlert.js')
      const send = toNumber ? (await import('@/lib/whatsapp.js')).sendWhatsApp : undefined
      const langHe = lang === 'ar' ? 'ערבית' : lang === 'en' ? 'אנגלית' : 'עברית'
      const how = row.first_status === 'pending' ? 'נשלחה לה הודעה אוטומטית מהמספר של הלידים' : 'צריך לחזור אליה ידנית בוואטסאפ'
      await raiseOpsAlert({
        db,
        send,
        to: toNumber,
        source: ALERT_SOURCE,
        severity: 'info',
        message: `🌸 ליד חדש מהאתר של Kalmea\n${name} · ${phone} · ${langHe}\nמ: ${where === 'signup' ? 'דף ההרשמה' : 'דף הבית'}\n${how}\nhttps://wa.me/${phone}`,
        details: { lead_id: row.id, lang, where },
      })
    } catch (e) {
      console.error('[site-lead] after-work failed:', e instanceof Error ? e.message : 'unknown')
    }
  })

  return NextResponse.json({ success: true })
}
