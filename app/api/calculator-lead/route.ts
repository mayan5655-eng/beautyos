// app/api/calculator-lead/route.ts
//
// A lead from the public "money waiting in your calendar" calculator (app/calculator). Public, no session: the person is a
// beautician who is not a Kalmea user yet. She sends her name, her WhatsApp number and the four numbers she typed; the amounts
// are recalculated HERE (lib/moneyCalc.ts), so the row records what the page really showed, not what a caller claims.
//
// ── What happens ────────────────────────────────────────────────────────────
//   1. A row in public.calculator_leads (service role; the table is RLS deny-all, see
//      supabase/migrations/pending/add_calculator_leads_2026-12-15.sql).
//   2. The owner hears about it on three channels via raiseOpsAlert (log, ops_events at /dashboard/admin, WhatsApp to
//      NEXT_PUBLIC_SUPPORT_WHATSAPP), at most 10 WhatsApp pings an hour and one per phone a day; past that, logged only.
//
// ── Until the migration runs ─────────────────────────────────────────────────
// The insert fails with "table missing". She still gets her full result (success: true, saved: false): the page is a gift to
// her and our missing table is not her problem. The lead is not lost: the owner's alert carries the name and number.
//
// Nothing is ever sent to the lead from here. Kalmea's central number does not send yet, and a message she did not ask for is
// exactly what Israeli anti-spam law forbids; her optional consent box is stored for later.

import { NextResponse, after } from 'next/server';
import { createClient as createServiceClient } from '@supabase/supabase-js';
import { checkIpLimit } from '@/lib/rateLimit';
import { normalizeIsraeliMobile, isReservedTestNumber } from '@/lib/phone';
import { parseInput, calculate, isCalcLang, ownerAlertText, NAME_MAX, COPY, type CalcLang } from '@/lib/moneyCalc';

const ALERT_SOURCE = 'calculator-lead';
const MAX_WHATSAPP_PER_HOUR = 10;

const cleanName = (v: unknown) =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) : '';
const cleanSource = (v: unknown) =>
  typeof v === 'string' ? v.toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 60) || null : null;

export async function POST(request: Request) {
  const ipLimited = checkIpLimit(request, 'calculator-lead');
  if (ipLimited) return ipLimited;

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return NextResponse.json({ success: false, error: 'bad-request' }, { status: 400 });

  const lang: CalcLang = isCalcLang(body.lang) ? body.lang : 'he';
  const copy = COPY[lang];

  // A filled honeypot is a bot: answer like success, store nothing, tell no one.
  if (typeof body.website === 'string' && body.website.trim()) return NextResponse.json({ success: true, saved: false });

  const name = cleanName(body.name);
  if (!name) return NextResponse.json({ success: false, field: 'name', error: copy.errName }, { status: 400 });
  const phone = normalizeIsraeliMobile(typeof body.phone === 'string' ? body.phone : '');
  if (!phone.ok) return NextResponse.json({ success: false, field: 'phone', error: copy.errPhone }, { status: 400 });
  const input = parseInput(body);
  if (!input) return NextResponse.json({ success: false, error: copy.errGeneric }, { status: 400 });

  const result = calculate(input);
  const consent = body.consent === true;
  const source = cleanSource(body.source);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('[calculator-lead] service role not configured');
    return NextResponse.json({ success: true, saved: false });
  }
  const db = createServiceClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  // Asked before the insert, so the row we are about to write does not count as "already heard about".
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const prior = await db.from('calculator_leads').select('id', { count: 'exact', head: true }).eq('phone_e164', phone.e164).gte('created_at', dayAgo);
  const seenToday = !prior.error && typeof prior.count === 'number' && prior.count > 0;

  const { data: row, error } = await db.from('calculator_leads').insert({
    name,
    phone_e164: phone.e164,
    lang,
    clients: input.clients,
    lapsed: input.lapsed,
    avg_price: input.price,
    rhythm_weeks: input.rhythm,
    waiting_ils: result.waiting,
    monthly_ils: result.monthly,
    marketing_consent: consent,
    source,
  }).select('id').maybeSingle();

  let saved = !error;
  if (error) {
    const missing = /calculator_leads/i.test(error.message) && /does not exist|schema cache|relation/i.test(error.message);
    console.error(`[calculator-lead] insert failed (${missing ? 'table missing: run add_calculator_leads_2026-12-15.sql' : error.code}):`, error.message);
    saved = false;
  }

  if (!seenToday && !isReservedTestNumber(phone.e164)) {
    after(async () => {
      try {
        const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
        const recent = await db.from('ops_events').select('id', { count: 'exact', head: true }).eq('source', ALERT_SOURCE).neq('whatsapp_delivery', 'no_operator_number').gte('created_at', since);
        const overCap = !recent.error && typeof recent.count === 'number' && recent.count >= MAX_WHATSAPP_PER_HOUR;
        const to = String(process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || '').trim();
        const toNumber = to && !overCap ? to : undefined;
        const { raiseOpsAlert } = await import('@/lib/opsAlert.js');
        const send = toNumber ? (await import('@/lib/whatsapp.js')).sendWhatsApp : undefined;
        await raiseOpsAlert({
          db,
          send,
          to: toNumber,
          source: ALERT_SOURCE,
          severity: 'info',
          message: ownerAlertText({ name, phoneE164: phone.e164, lang, input, result, source, consent }) + (saved ? '' : '\n⚠️ לא נשמר בטבלה: צריך להריץ את ה-SQL של המחשבון'),
          details: { lead_id: (row as { id?: string } | null)?.id ?? null, saved },
        });
      } catch (e) {
        console.error('[calculator-lead] owner alert failed:', e instanceof Error ? e.message : 'unknown');
      }
    });
  }

  return NextResponse.json({ success: true, saved });
}
