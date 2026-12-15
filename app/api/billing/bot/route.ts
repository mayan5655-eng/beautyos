// app/api/billing/bot/route.ts
//
// The WhatsApp bot as a paid monthly add-on (lib/pricing.ts BOT_ADDON, 149 ₪), for HER business only (the tenant comes from her session):
//   GET    -> { success, offer, price, view, periodEnd, card, releaseOn }   view: 'offer' | 'active' | 'canceled' | 'lapsed' (lib/botAddon.ts);
//          releaseOn: the day an unpaid connection Kalmea opened is released (lib/botRelease.ts), or null
//   POST   { requestId } -> turn it on: the first month is charged now to the card saved for her subscription (lib/billing/service.ts
//          buyBotAddon), then once a month by the daily billing run until she cancels
//   DELETE -> cancel: nothing more is charged, the bot works until the paid month ends
// Off unless lib/botAccess.ts offers it (NEXT_PUBLIC_BOT_ADDON, BILLING_UI_ENABLED, BOT_CONNECT_ENABLED, GREENAPI_WEBHOOK_SECRET, the
// table from add_bot_addon_2026-12-13.sql, not a pilot business): every method answers { hidden: true } then. Only the owner of the
// business can charge or cancel; a member sees nothing. Double taps: the request id (one per confirm) is never charged twice
// (chargeOnce), and a second request while one is running is answered "in progress".
import { NextResponse } from 'next/server';
import { isDemoTenantId } from '@/lib/demoTenants';
import { buyBotAddon, cancelBotAddon } from '@/lib/billing/service';
import { supabaseBillingRepo } from '@/lib/billing/repo';
import { BOT_ADDON } from '@/lib/pricing';
import { botAccessFor } from '@/lib/botAccess';
import { botAddonView } from '@/lib/botAddon';
import { releaseDateOf } from '@/lib/botRelease';
import { partnerEnabled } from '@/lib/greenApi/connect';
import { checkIpLimit, checkTenantLimit } from '@/lib/rateLimit';
import { admin, billing, caller, callerIsOwner, NOT_OWNER_HE } from '../_shared';

export const dynamic = 'force-dynamic';

const HIDDEN = { success: false, hidden: true };
const running = new Set<string>();
const cleanId = (v: unknown) => (typeof v === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(v) ? v : '');

const REFUSAL_HE: Record<string, string> = {
  'no-card': 'כדי להפעיל את הבוט צריך כרטיס שמור במנוי שלך. אפשר להוסיף אותו במסך המנוי.',
  declined: 'חברת האשראי לא אישרה את החיוב, ולא חויבת. כדאי לעדכן כרטיס ולנסות שוב.',
  pending: 'אנחנו מחכות לאישור מחברת האשראי. אם החיוב עבר, הבוט יופעל ונעדכן אותך.',
  'not-configured': 'התשלום עוד לא זמין. כתבי לנו ונסדר את זה.',
  'in-progress': 'החיוב הקודם עוד בטיפול. אין צורך ללחוץ שוב.',
  unavailable: 'הבוט עוד לא זמין לרכישה. כתבי לנו ונסדר את זה.',
};

/** Signed in, her business, the owner, and the add-on offered to her. */
async function gate(req: Request, write: boolean) {
  const c = await caller();
  if ('error' in c) return { res: c.error } as const;
  const db = admin();
  if (!(await callerIsOwner(db, c.tenantId, c.userId))) {
    return { res: write ? NextResponse.json({ success: false, reason: 'not-owner', error: NOT_OWNER_HE }, { status: 403 }) : NextResponse.json(HIDDEN) } as const;
  }
  const access = await botAccessFor(db, process.env, c.tenantId);
  if (!access.offer) return { res: NextResponse.json(HIDDEN) } as const;
  if (write) {
    if (isDemoTenantId(c.tenantId)) return { res: NextResponse.json({ success: false, error: 'זו תצוגה, בחשבון הדגמה לא מחייבים' }, { status: 403 }) } as const;
    const ip = checkIpLimit(req, 'billing-addon');
    if (ip) return { res: ip } as const;
    const t = checkTenantLimit(c.tenantId, 'billing-addon');
    if (t) return { res: t } as const;
  }
  return { c, db, access } as const;
}

export async function GET(req: Request) {
  const g = await gate(req, false);
  if ('res' in g) return g.res;
  const { data: sub } = await g.db.from('billing_subscriptions').select('status, card_last4').eq('tenant_id', g.c.tenantId).maybeSingle();
  const card = sub && sub.card_last4 && sub.status !== 'canceled' ? { last4: String(sub.card_last4) } : null;
  const view = botAddonView(g.access.row, g.access.today);
  // While the bot is canceled or stopped and Kalmea opened her connection (partner mode): the day it will be released (lib/botRelease.ts).
  let releaseOn: string | null = null;
  if (g.access.row && (view === 'canceled' || view === 'lapsed') && partnerEnabled(process.env)) {
    const { data: st } = await g.db.from('settings').select('green_api_instance').eq('tenant_id', g.c.tenantId).maybeSingle();
    if (st && st.green_api_instance) releaseOn = releaseDateOf(g.access.row);
  }
  return NextResponse.json({
    success: true, offer: true, price: BOT_ADDON.price, view, periodEnd: g.access.row?.current_period_end || null, card, releaseOn,
  });
}

export async function POST(req: Request) {
  const g = await gate(req, true);
  if ('res' in g) return g.res;
  const body = await req.json().catch(() => null);
  const rid = cleanId(body?.requestId);
  if (!rid) return NextResponse.json({ success: false, error: 'בקשה לא תקינה, כדאי לרענן את הדף' }, { status: 400 });
  const lock = g.c.tenantId;
  if (running.has(lock)) return NextResponse.json({ success: false, reason: 'in-progress', error: REFUSAL_HE['in-progress'] }, { status: 409 });
  running.add(lock);
  try {
    const b = billing();
    if (!b.configured || !b.payments || !b.invoicing) return NextResponse.json({ success: false, reason: 'not-configured', error: REFUSAL_HE['not-configured'] }, { status: 402 });
    const r = await buyBotAddon({ repo: supabaseBillingRepo(g.db), payments: b.payments, invoicing: b.invoicing }, g.c.tenantId, { requestId: rid });
    if (!r.ok) {
      console.warn('[billing] bot add-on not bought for tenant', g.c.tenantId, r.reason, r.error);
      const status = r.reason === 'pending' ? 202 : r.reason === 'in-progress' ? 409 : 402;
      return NextResponse.json({ success: false, reason: r.reason, error: REFUSAL_HE[r.reason] || 'החיוב לא הצליח, נסי שוב' }, { status });
    }
    console.log('[billing] bot add-on on for tenant', g.c.tenantId, r.charged ? `charged ${BOT_ADDON.price}` : 'no charge');
    return NextResponse.json({ success: true, view: 'active', periodEnd: r.row.current_period_end, charged: r.charged });
  } catch (e) {
    console.error('[billing] bot add-on failed:', (e as Error)?.message);
    return NextResponse.json({ success: false, error: 'החיוב לא הצליח, נסי שוב' }, { status: 500 });
  } finally {
    running.delete(lock);
  }
}

export async function DELETE(req: Request) {
  const g = await gate(req, true);
  if ('res' in g) return g.res;
  try {
    const r = await cancelBotAddon({ repo: supabaseBillingRepo(g.db), payments: billing().payments!, invoicing: billing().invoicing! }, g.c.tenantId);
    if (!r.ok || !r.row) return NextResponse.json({ success: false, error: 'לא נמצא מנוי פעיל לבוט' }, { status: 404 });
    console.log('[billing] bot add-on canceled for tenant', g.c.tenantId);
    return NextResponse.json({ success: true, view: 'canceled', periodEnd: r.row.current_period_end });
  } catch (e) {
    console.error('[billing] bot add-on cancel failed:', (e as Error)?.message);
    return NextResponse.json({ success: false, error: 'הביטול לא הצליח, נסי שוב' }, { status: 500 });
  }
}
