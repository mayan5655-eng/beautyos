// app/api/quiz-lead/route.ts
//
// "רוצה שאחזור אלייך?" under the result of the public clinic check (app/bdika). Public, no session: the person is a
// beautician who is not a Kalmea user yet. She sends her name, her WhatsApp number and her answers; the result type is
// recomputed HERE (lib/clinicQuiz.ts resultOf), so the row records what the page really showed.
//
//   1. A row in public.quiz_leads (service role; RLS deny-all, supabase/migrations/pending/add_quiz_leads_2026-12-21.sql).
//   2. The owner hears about it the same way as a calculator lead (raiseOpsAlert: log, ops_events, WhatsApp to
//      NEXT_PUBLIC_SUPPORT_WHATSAPP), at most 10 WhatsApp pings an hour and one per phone a day.
//
// Until the migration runs the insert fails and is logged; she is still told "received" only if the owner alert carries
// the lead, which it always does. Nothing is ever sent to the lead from here: the owner answers her by hand.

import { NextResponse, after } from 'next/server';
import { createClient as createServiceClient } from '@supabase/supabase-js';
import { checkIpLimit } from '@/lib/rateLimit';
import { normalizeIsraeliMobile, isReservedTestNumber } from '@/lib/phone';
import { COPY, NAME_MAX, isQuizLang, parseAnswers, resultOf, wishOf, ownerAlertText, type QuizLang } from '@/lib/clinicQuiz';

const ALERT_SOURCE = 'quiz-lead';
const MAX_WHATSAPP_PER_HOUR = 10;

const cleanName = (v: unknown) =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) : '';
const cleanSource = (v: unknown) =>
  typeof v === 'string' ? v.toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 60) || null : null;

export async function POST(request: Request) {
  const ipLimited = checkIpLimit(request, 'quiz-lead');
  if (ipLimited) return ipLimited;

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') return NextResponse.json({ success: false, error: 'bad-request' }, { status: 400 });

  const lang: QuizLang = isQuizLang(body.lang) ? body.lang : 'he';
  const copy = COPY[lang];

  // A filled honeypot is a bot: answer like success, store nothing, tell no one.
  if (typeof body.website === 'string' && body.website.trim()) return NextResponse.json({ success: true, saved: false });

  const name = cleanName(body.name);
  if (!name) return NextResponse.json({ success: false, field: 'name', error: copy.errName }, { status: 400 });
  const phone = normalizeIsraeliMobile(typeof body.phone === 'string' ? body.phone : '');
  if (!phone.ok) return NextResponse.json({ success: false, field: 'phone', error: copy.errPhone }, { status: 400 });
  const answers = parseAnswers(body.answers, lang);
  if (!answers) return NextResponse.json({ success: false, error: copy.errGeneric }, { status: 400 });

  const result = resultOf(answers);
  const wish = wishOf(answers);
  const consent = body.consent === true;
  const source = cleanSource(body.source);

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error('[quiz-lead] service role not configured');
    return NextResponse.json({ success: false, error: copy.errGeneric }, { status: 503 });
  }
  const db = createServiceClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const prior = await db.from('quiz_leads').select('id', { count: 'exact', head: true }).eq('phone_e164', phone.e164).gte('created_at', dayAgo);
  const seenToday = !prior.error && typeof prior.count === 'number' && prior.count > 0;

  const { data: row, error } = await db.from('quiz_leads').insert({
    name,
    phone_e164: phone.e164,
    lang,
    result_type: result,
    wish,
    answers,
    marketing_consent: consent,
    source,
  }).select('id').maybeSingle();

  const saved = !error;
  if (error) {
    const missing = /quiz_leads/i.test(error.message) && /does not exist|schema cache|relation/i.test(error.message);
    console.error(`[quiz-lead] insert failed (${missing ? 'table missing: run add_quiz_leads_2026-12-21.sql' : error.code}):`, error.message);
  } else {
    console.log('[quiz-lead] saved', (row as { id?: string } | null)?.id, 'result', result, 'lang', lang);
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
          message: ownerAlertText({ name, phoneE164: phone.e164, lang, result, wish, source, consent }) + (saved ? '' : '\n⚠️ לא נשמר בטבלה: צריך להריץ את ה-SQL של הבדיקה'),
          details: { lead_id: (row as { id?: string } | null)?.id ?? null, saved },
        });
      } catch (e) {
        console.error('[quiz-lead] owner alert failed:', e instanceof Error ? e.message : 'unknown');
      }
    });
  }

  return NextResponse.json({ success: true, saved });
}
