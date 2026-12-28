// app/api/billing/card/route.ts
//
// POST { consent: true } -> opens the provider's HOSTED page where she saves her card, and returns its address. Card details are typed on the
// provider's page only; nothing in Kalmea ever sees them, and what comes back is a token reference (see /api/billing/mock-card for the mock
// page, lib/billing/growBilling.ts and /api/billing/grow-notify for Grow).
//
// The consent tick is required, on the server too: the exact words she saw (with her price), the version and the time are stored before the
// card page opens (billing_card_consents, add_kalmea_billing_grow.sql). Without that table the tick is still required, it just is not stored.
import { NextResponse } from 'next/server';
import { isDemoTenantId } from '@/lib/demoTenants';
import { APP_URL } from '@/lib/appUrl';
import { signCardSession } from '@/lib/billing/session';
import { priceOf } from '@/lib/billing/service';
import { isFounder, founderConsentBody, FOUNDER_CONSENT_VERSION } from '@/lib/founder';
import { billingConsentBody, billingAnnualConsentBody, withTerms, consentLang, BILLING_CONSENT_VERSION } from '@/lib/billing/consent';
import { annualPlanEnabled, annualPriceOf } from '@/lib/pricing';
import { admin, billing, caller, callerIsOwner, NOT_OWNER_HE, tableMissing } from '../_shared';
import { billingPayerPhone } from '@/lib/billing/payerPhone';

export async function POST(request: Request) {
  const c = await caller();
  if ('error' in c) return c.error;
  if (isDemoTenantId(c.tenantId)) return NextResponse.json({ success: false, error: 'זו תצוגה, אי אפשר להוסיף כרטיס בחשבון הדגמה' }, { status: 403 });
  // Only the business's owner replaces the card / cancels (lib/billing/owner.ts, fails closed); a member of the business never can.
  if (!(await callerIsOwner(admin(), c.tenantId, c.userId))) return NextResponse.json({ success: false, code: 'not-owner', error: NOT_OWNER_HE }, { status: 403 });

  const body = (await request.json().catch(() => ({}))) as { consent?: unknown; lang?: unknown };
  // The language her screen showed the consent in: the stored text is the one she saw (lib/billing/consent.ts).
  const lang = consentLang(body.lang);
  if (body.consent !== true) {
    return NextResponse.json({ success: false, code: 'consent-required', error: 'כדי לשמור כרטיס צריך לסמן את האישור' }, { status: 400 });
  }

  const b = billing();
  if (!b.configured || !b.payments) {
    return NextResponse.json({ success: false, code: 'not-configured', error: 'התשלום בכרטיס אשראי עוד לא פעיל. נעדכן כשהוא זמין.' }, { status: 409 });
  }

  const db = admin();
  const [{ data: tenant }, { data: st }, { data: sub }] = await Promise.all([
    db.from('tenants').select('id, name, plan_status, trial_ends_at, plan_price, created_at').eq('id', c.tenantId).maybeSingle(),
    db.from('settings').select('business_name, therapist_name, business_phone, automations').eq('tenant_id', c.tenantId).maybeSingle(),
    db.from('billing_subscriptions').select('price').eq('tenant_id', c.tenantId).maybeSingle(),
  ]);
  // A founder (lib/founder.ts) saves a card for add-ons only: her consent says so, and the plan is never charged (lib/billing/service).
  const founder = isFounder(tenant);
  const price = founder ? 0 : sub?.price ? Number(sub.price) : priceOf(tenant || null);
  // A yearly subscriber (NEXT_PUBLIC_ANNUAL_PLAN) agrees to the yearly words with her card; read on its own so a missing column
  // (migration not run) leaves the monthly words, as before.
  let yearly = false;
  if (annualPlanEnabled() && sub && !founder) {
    const ap = await db.from('billing_subscriptions').select('billing_period, pending_period').eq('tenant_id', c.tenantId).maybeSingle();
    yearly = !ap.error && (ap.data?.pending_period ? ap.data.pending_period === 'annual' : ap.data?.billing_period === 'annual');
  }

  // What she agreed to, stored before the card page opens.
  const { data: { user } } = await c.session.auth.getUser();
  const consent = await db.from('billing_card_consents').insert({
    tenant_id: c.tenantId, user_id: user?.id || null, consent_text: withTerms(founder ? founderConsentBody(lang) : yearly ? billingAnnualConsentBody(annualPriceOf(price), '', lang) : billingConsentBody(price, lang), lang), consent_version: founder ? FOUNDER_CONSENT_VERSION : BILLING_CONSENT_VERSION, price: yearly ? annualPriceOf(price) : price,
  });
  if (consent.error && !tableMissing(consent.error)) {
    console.error('[billing] consent not stored:', consent.error.message);
    return NextResponse.json({ success: false, error: 'לא הצלחנו לשמור את האישור, נסי שוב' }, { status: 500 });
  }

  const autos = st?.automations && typeof st.automations === 'object' ? (st.automations as Record<string, unknown>) : {};
  const base = APP_URL.replace(/\/+$/, '');
  // Grow needs an Israeli mobile: the typed numbers first, then the one she verified by SMS (lib/billing/payerPhone.ts).
  const payerPhone = await billingPayerPhone(db, c.tenantId, [autos.owner_phone, st?.business_phone]);
  if (!payerPhone) {
    return NextResponse.json({ success: false, code: 'no-mobile', error: 'כדי לשמור כרטיס צריך מספר נייד שלך. אפשר להוסיף אותו בהגדרות > העסק שלי, או לכתוב לנו בוואטסאפ ונעזור.' }, { status: 409 });
  }
  try {
    const session = await b.payments.createCardSession({
      tenantId: c.tenantId,
      businessName: String(st?.business_name || tenant?.name || ''),
      email: c.email,
      fullName: String(st?.therapist_name || st?.business_name || tenant?.name || ''),
      phone: payerPhone,
      returnUrl: `${base}/dashboard?billing=card`,
      // Grow posts the saved card here; the signed session ties it to THIS business (lib/billing/session.ts).
      notifyUrl: `${base}/api/billing/grow-notify?s=${encodeURIComponent(signCardSession(c.tenantId))}`,
    });
    return NextResponse.json({ success: true, url: session.url });
  } catch (e) {
    console.error('[billing] card session failed:', (e as Error)?.message);
    return NextResponse.json({ success: false, error: 'לא הצלחנו לפתוח את דף הכרטיס. אם חסר מספר נייד בהגדרות העסק, הוסיפי אותו ונסי שוב.' }, { status: 502 });
  }
}
