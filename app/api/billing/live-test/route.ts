// app/api/billing/live-test/route.ts
//
// ONE live test of the Kalmea subscription for 1 ₪ (owner approval 2026-12-16, on her own card), platform admin only, from
// /dashboard/owner/billing-test. Never her real business: a dedicated test business is created for it (LIVE_TEST_MARKER), with the
// plan on hold and its price set to 1 ₪. Saving a card on Grow's real page then runs the real path: Grow's callback
// (/api/billing/grow-notify), saveCard, and, because the plan is on hold, an immediate charge of that price (lib/billing/service.ts
// attempt), with its row in billing_payments. She types the card on Grow's page; nothing here sees it.
//   POST { action: 'start', fullName, phone } -> { ok, url }        opens Grow's save-card page for the test business
//   POST { action: 'status' }                 -> { ok, sub, payments }
//   POST { action: 'stop' }                   -> { ok }               ends the test subscription: no charge ever again, card removed
// The daily charge run skips a cancelled subscription, and a business already on hold is never blocked again, so after 'stop' the
// test business is inert. Nothing is deleted: the payment rows stay as the record of the test.
import { NextResponse } from 'next/server';
import { requirePlatformAdmin } from '@/lib/adminGuard';
import { APP_URL } from '@/lib/appUrl';
import { signCardSession } from '@/lib/billing/session';
import { billingConsentBody, withTerms, BILLING_CONSENT_VERSION } from '@/lib/billing/consent';
import { admin, billing } from '../_shared';

export const maxDuration = 30;
const NO_STORE = { 'Cache-Control': 'private, no-store' };
const REAL_TENANT = '448e9e45-2251-4572-b665-886c5bc7a4c8';
const LIVE_TEST_PRICE = 1;
const LIVE_TEST_MARKER = 'בדיקת חיוב 1 ₪ (Kalmea live test)';
const LIVE_TEST_EMAIL = 'billing-live-test@kalmea.app';

type Db = ReturnType<typeof admin>;

async function findTestTenant(db: Db): Promise<string | null> {
  const { data } = await db.from('settings').select('tenant_id').eq('business_name', LIVE_TEST_MARKER).limit(1);
  const id = (data?.[0]?.tenant_id as string | undefined) || null;
  return id && id !== REAL_TENANT ? id : null;
}

async function createTestTenant(db: Db): Promise<string | null> {
  const password = `${crypto.randomUUID()}Aa1!`;
  const made = await db.auth.admin.createUser({ email: LIVE_TEST_EMAIL, password, email_confirm: true, user_metadata: { full_name: 'Kalmea live test' } });
  if (made.error || !made.data.user) { console.error('[billing-live-test] account:', made.error?.message); return null; }
  const userId = made.data.user.id;
  // The signup trigger creates the business for the new account; give it a moment.
  for (let i = 0; i < 10; i++) {
    const { data } = await db.from('tenant_members').select('tenant_id').eq('user_id', userId).limit(1);
    const id = (data?.[0]?.tenant_id as string | undefined) || null;
    if (id) return id === REAL_TENANT ? null : id;
    await new Promise((r) => setTimeout(r, 700));
  }
  return null;
}

export async function POST(request: Request) {
  const guard = await requirePlatformAdmin();
  if (!guard.ok) return NextResponse.json({ ok: false }, { status: 404 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action || '');
  const db = admin();

  if (action === 'status' || action === 'stop') {
    const tenantId = await findTestTenant(db);
    if (!tenantId) return NextResponse.json({ ok: true, sub: null, payments: [] }, { headers: NO_STORE });
    const { data: sub } = await db.from('billing_subscriptions').select('id, status, price, card_last4, card_brand, next_charge_at, canceled_at').eq('tenant_id', tenantId).maybeSingle();
    if (action === 'stop') {
      if (sub) {
        const now = new Date().toISOString();
        const { error } = await db.from('billing_subscriptions').update({ status: 'canceled', canceled_at: now, ends_at: now, token_ref: null, next_charge_at: null, updated_at: now }).eq('id', sub.id);
        if (error) { console.error('[billing-live-test] stop:', error.message); return NextResponse.json({ ok: false }, { status: 500, headers: NO_STORE }); }
      }
      await db.from('tenants').update({ plan_status: 'expired' }).eq('id', tenantId);
      console.log('[billing-live-test] stopped', { tenantId });
      return NextResponse.json({ ok: true }, { headers: NO_STORE });
    }
    const { data: payments } = await db.from('billing_payments').select('amount, status, provider_payment_id, error, created_at').eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(10);
    return NextResponse.json({ ok: true, sub: sub || null, payments: payments || [] }, { headers: NO_STORE });
  }

  if (action !== 'start') return NextResponse.json({ ok: false, reason: 'action' }, { status: 400, headers: NO_STORE });
  const phone = String(body.phone || '').replace(/[^\d]/g, '');
  const fullName = String(body.fullName || '').trim().slice(0, 80);
  if (!/^05\d{8}$/.test(phone)) return NextResponse.json({ ok: false, reason: 'phone' }, { status: 400, headers: NO_STORE });
  if (fullName.split(/\s+/).filter(Boolean).length < 2) return NextResponse.json({ ok: false, reason: 'name' }, { status: 400, headers: NO_STORE });

  const b = billing();
  if (b.mode !== 'live' || !b.configured || !b.payments) return NextResponse.json({ ok: false, reason: 'not-live' }, { status: 503, headers: NO_STORE });

  let tenantId = await findTestTenant(db);
  if (!tenantId) {
    tenantId = await createTestTenant(db);
    if (!tenantId) return NextResponse.json({ ok: false, reason: 'tenant' }, { status: 500, headers: NO_STORE });
  }
  // A subscription left from an earlier try: one test only. 'stop' first, then a new start replaces the card on the same row.
  const { data: open } = await db.from('billing_subscriptions').select('status').eq('tenant_id', tenantId).maybeSingle();
  if (open && open.status !== 'canceled') return NextResponse.json({ ok: false, reason: 'running' }, { status: 409, headers: NO_STORE });
  // The approval is for ONE charge: once a charge went through, no new start (a new test needs her new approval and a code change).
  const { data: paid } = await db.from('billing_payments').select('id').eq('tenant_id', tenantId).eq('status', 'succeeded').limit(1);
  if (paid && paid.length) return NextResponse.json({ ok: false, reason: 'done' }, { status: 409, headers: NO_STORE });

  // On hold at 1 ₪: saving the card charges that price at once (service.ts saveCard -> attempt).
  const t = await db.from('tenants').update({ plan_status: 'expired', plan_price: LIVE_TEST_PRICE, name: LIVE_TEST_MARKER }).eq('id', tenantId);
  if (t.error) { console.error('[billing-live-test] tenant:', t.error.message); return NextResponse.json({ ok: false, reason: 'tenant' }, { status: 500, headers: NO_STORE }); }
  const s = await db.from('settings').upsert({ tenant_id: tenantId, business_name: LIVE_TEST_MARKER, therapist_name: fullName, business_phone: phone }, { onConflict: 'tenant_id' });
  if (s.error) { console.error('[billing-live-test] settings:', s.error.message); return NextResponse.json({ ok: false, reason: 'tenant' }, { status: 500, headers: NO_STORE }); }
  await db.from('billing_card_consents').insert({
    tenant_id: tenantId, user_id: guard.userId,
    consent_text: `${withTerms(billingConsentBody(LIVE_TEST_PRICE, 'he'), 'he')} (בדיקה חד-פעמית של מנהלת המערכת)`, consent_version: BILLING_CONSENT_VERSION, price: LIVE_TEST_PRICE,
  });

  const base = APP_URL.replace(/\/+$/, '');
  try {
    const session = await b.payments.createCardSession({
      tenantId, businessName: LIVE_TEST_MARKER, email: LIVE_TEST_EMAIL, fullName, phone,
      returnUrl: `${base}/dashboard/owner/billing-test?back=1`,
      notifyUrl: `${base}/api/billing/grow-notify?s=${encodeURIComponent(signCardSession(tenantId))}`,
    });
    console.log('[billing-live-test] card page opened', { tenantId });
    return NextResponse.json({ ok: true, url: session.url }, { headers: NO_STORE });
  } catch (e) {
    console.error('[billing-live-test] card page:', (e as Error)?.message);
    return NextResponse.json({ ok: false, reason: 'grow' }, { status: 502, headers: NO_STORE });
  }
}
