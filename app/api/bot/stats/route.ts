// app/api/bot/stats/route.ts
//
// GET -> { success, show, replies, clients, waiting, bookings }: what the WhatsApp bot did for HER business this month (lib/botStats.ts), for the
// home card (app/BotResultsCard.jsx). The tenant comes from her session. `show` is false unless her bot is really on (a connected
// number and bot_active) and it replied at least once this month: an empty or inactive card is never shown (owner rule 2026-11-09).
// Read-only, small (one month of one message type), rate-limited like the other light reads.
import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createClient as createSession } from '@/lib/supabase/server';
import { callerTenantId } from '@/lib/tenantScope';
import { checkTenantLimit } from '@/lib/rateLimit';
import { botMonthStats, monthStartIso, type BotReplyRow } from '@/lib/botStats';
import { readAllRows } from '@/lib/pagedRead';

export const dynamic = 'force-dynamic';
const HIDE = { success: true, show: false };
const admin = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });

export async function GET() {
  try {
    const session = await createSession();
    const { data: { user } } = await session.auth.getUser();
    if (!user) return NextResponse.json({ success: false, error: 'לא מחוברת' }, { status: 401 });
    const tenantId = await callerTenantId(session);
    if (!tenantId) return NextResponse.json(HIDE);
    const limited = checkTenantLimit(String(tenantId), 'billing-upgrades');
    if (limited) return limited;
    const db = admin();
    const { data: st } = await db.from('settings').select('green_api_instance, bot_active').eq('tenant_id', tenantId).maybeSingle();
    const on = !!(st && String(st.green_api_instance || '').trim() && (st.bot_active === true || st.bot_active === 'true'));
    if (!on) return NextResponse.json(HIDE);
    const from = monthStartIso();
    // The column is message_type (lib/whatsapp.js logMessage): 'type' does not exist, so this card never showed.
    // The replies are read in full (lib/pagedRead; the server caps one read at 1,000 rows) because the card counts distinct clients.
    // The bookings are only a number: an exact count, no rows. A cancelled one does not count (a NULL status is not cancelled).
    const [msgs, appts] = await Promise.all([
      readAllRows(db, 'whatsapp_messages', { columns: 'id, recipient_phone, status',
        filter: (q: any) => q.eq('tenant_id', tenantId).eq('message_type', 'ai_agent_reply').gte('created_at', from) }),
      db.from('appointments').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId)
        .eq('source', 'bot').gte('created_at', from).or('confirmation_status.is.null,confirmation_status.neq.cancelled'),
    ]);
    if (msgs.error || !msgs.complete) return NextResponse.json(HIDE);
    const s = botMonthStats((msgs.data || []) as BotReplyRow[]);
    // No source column yet (add_booking_source.sql not run) or a failed read: no bookings tile, never a guessed 0 shown as fact.
    const bookings = appts.error || typeof appts.count !== 'number' ? 0 : appts.count;
    return NextResponse.json(s.replies > 0 || bookings > 0 ? { success: true, show: true, ...s, bookings } : HIDE);
  } catch (e) {
    console.error('[bot/stats] failed:', (e as Error)?.message);
    return NextResponse.json(HIDE);
  }
}
