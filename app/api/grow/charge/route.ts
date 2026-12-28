// app/api/grow/charge/route.ts
//
// POST { amount, description, clientName, phone, clientId?, appointmentId?, method?, loyalty? } -> { url, paymentId }
// method: card (default) | bit | apple_pay | google_pay, each Grow page code from the environment (lib/grow/methods.ts).
// loyalty: { reward, stampsUsed } when she applied the loyalty card's reward to this visit at the till. It is stored WITH the payment
// (grow_payments.loyalty_redemption), so the server consumes the reward when Grow says the link was paid, however late and whether or
// not her browser is still open (lib/grow/service.ts). Before 2026-11-08 only the browser's onPaid recorded it, so a link paid after
// the till stopped polling left the card "ready" and the same reward could be given again (Vercel security review, PR #20).
// credit / deposit (2026-12-15 audit): the client credit (a number) and the booking deposit ({ used }) she took off this link. Validated
// here (hers, unused, enough of it), stored WITH the payment (grow_payments.till_adjustments) and marked used by the server when Grow
// says the link was paid (lib/grow/tillAdjustments.ts). The answer's serverConsumes says whether they were stored: true -> the till must
// NOT mark them itself; false (the column is not there yet) -> the till marks them on onPaid, as before. Older tills send neither.
//
// She asks, from the cashier, for a card payment page for a client. This does NOT charge anyone: it asks Grow
// for a payment page on HER Grow account and returns the link; the client pays there. Refused, with a plain
// sentence, when the platform keys are not configured, when she has not connected and enabled Grow, and for the
// demo business. Nothing here sends a message: she opens or shares the link herself.
import { NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { isDemoTenantId } from '@/lib/demoTenants';
import { APP_URL } from '@/lib/appUrl';
import { resolveGrow } from '@/lib/grow/adapter';
import { createCharge } from '@/lib/grow/service';
import { isPayMethod } from '@/lib/grow/methods';
import { supabaseGrowRepo } from '@/lib/grow/repo';
import { walletAsCreds } from '@/lib/grow/wallet';
import { parseLoyaltyIntent } from '@/lib/loyalty';
import { admin, caller, tableMissing, DEMO_NOTE } from '../_shared';
import { reserveCredit, attachReservation, releaseReservation } from '@/lib/memberships';
import { membershipDeps, readyFor } from '../../memberships/_deps';
import { moneyAlert } from '@/lib/moneyAlert.js';
import { parseTillRequest, validateTillAdjustments } from '@/lib/grow/tillAdjustments';
import { cancelDeps } from '../_cancel';

export async function POST(request: Request) {
  const c = await caller();
  if ('error' in c) return c.error;
  if (isDemoTenantId(c.tenantId)) return NextResponse.json({ success: false, error: DEMO_NOTE }, { status: 403 });

  const grow = resolveGrow(process.env, APP_URL);
  const creds = grow.creds || walletAsCreds(grow.wallet);
  if (!creds) return NextResponse.json({ success: false, code: 'platform-not-connected', error: 'הסליקה בכרטיס אשראי עוד לא פעילה במערכת. נעדכן כשהיא זמינה.' }, { status: 409 });

  const db = admin();
  const acc = await db.from('grow_accounts').select('user_id, enabled').eq('tenant_id', c.tenantId).maybeSingle();
  if (acc.error) {
    if (tableMissing(acc.error)) return NextResponse.json({ success: false, code: 'platform-not-connected', error: 'הסליקה בכרטיס אשראי עוד לא פעילה בחשבון' }, { status: 409 });
    return NextResponse.json({ success: false, error: 'שגיאה, נסי שוב' }, { status: 500 });
  }
  if (!acc.data || acc.data.enabled !== true) {
    return NextResponse.json({ success: false, code: 'account-not-connected', error: 'כדי לחייב בכרטיס אשראי צריך לחבר ולהפעיל את Grow בהגדרות > תשלומים וקבלות.' }, { status: 409 });
  }

  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  // The client and the appointment must be HERS: the ids are copied onto the payment and its receipt (and a legal document reads the
  // client by them), so an id from another business is refused rather than trusted (2026-11-02 audit). Absent ids stay allowed.
  const clientId = b.clientId != null && String(b.clientId).trim() ? String(b.clientId).trim() : null;
  const appointmentId = b.appointmentId != null && String(b.appointmentId).trim() ? String(b.appointmentId).trim() : null;
  const [cl, ap] = await Promise.all([
    clientId ? db.from('clients').select('id').eq('tenant_id', c.tenantId).eq('id', clientId).maybeSingle() : Promise.resolve({ data: true, error: null }),
    appointmentId ? db.from('appointments').select('id').eq('tenant_id', c.tenantId).eq('id', appointmentId).maybeSingle() : Promise.resolve({ data: true, error: null }),
  ]);
  if (cl.error || ap.error) return NextResponse.json({ success: false, error: 'שגיאה, נסי שוב' }, { status: 500 });
  if (!cl.data || !ap.data) return NextResponse.json({ success: false, error: 'הלקוחה או התור לא נמצאו' }, { status: 404 });
  // The reward belongs to a client of HERS (checked just above) and nothing else is taken from the browser: the tenant is the caller's,
  // the client is the payment's own. stamps_used must be a whole number from 1 to 100. A malformed reward, or one with no client, is
  // refused rather than dropped: the discount on this link was given for it, so the card must be told.
  let loyalty: { client_id: string; reward: string; stamps_used: number } | null = null;
  if (b.loyalty != null) {
    const intent = parseLoyaltyIntent(b.loyalty);
    if (!intent || !clientId) return NextResponse.json({ success: false, error: 'מתנת הכרטיסייה לא תקינה. הסירי אותה ונסי שוב.' }, { status: 400 });
    loyalty = { client_id: clientId, ...intent };
  }
  // A client membership credit took a treatment off this amount (app/MembershipTill.jsx): the credit is HELD now, server side, before the
  // link exists (her membership, this client, a covered treatment, a credit left), and used when Grow's verified callback says the link
  // was paid, however late (lib/memberships.ts reserveCredit / consumeReservation). Refused rather than dropped: the discount needs it.
  // Credit and deposit taken off this link: checked before the link (and before any membership hold) exists.
  const tillReq = parseTillRequest(b);
  if (tillReq === 'bad') return NextResponse.json({ success: false, error: 'ניכוי הקרדיט או המקדמה לא תקין. הסירי אותו ונסי שוב.' }, { status: 400 });
  let tillAdjustments: Record<string, unknown> | null = null;
  if (tillReq.credit !== null || tillReq.depositUsed !== null) {
    let v: Awaited<ReturnType<typeof validateTillAdjustments>>;
    try { v = await validateTillAdjustments(cancelDeps(), { tenantId: c.tenantId, clientId, appointmentId, ...tillReq }); } catch (e) {
      console.error('[grow] checking credit/deposit for a link failed:', (e as Error)?.message);
      return NextResponse.json({ success: false, error: 'שגיאה, נסי שוב' }, { status: 500 });
    }
    if (!v.ok) return NextResponse.json({ success: false, error: v.error }, { status: v.status });
    tillAdjustments = v.adjustments as Record<string, unknown> | null;
  }
  // A package session took a treatment off this amount: checked now (her package, this client, a session left) and stored with the link,
  // so the server draws it when Grow says the link was paid, however late (2026-12-26 audit; the till's browser stopped asking after 4 minutes).
  if (b.package != null) {
    const pkId = String((b.package as Record<string, unknown> | null)?.packageId ?? '').trim();
    if (!clientId || !/^[0-9a-f-]{36}$/i.test(pkId)) return NextResponse.json({ success: false, error: 'ניכוי החבילה לא תקין. הסירי אותו ונסי שוב.' }, { status: 400 });
    const pk = await db.from('packages').select('id, client_id, active, used_sessions, total_sessions').eq('tenant_id', c.tenantId).eq('id', pkId).maybeSingle();
    if (pk.error) return NextResponse.json({ success: false, error: 'שגיאה, נסי שוב' }, { status: 500 });
    if (!pk.data || String(pk.data.client_id) !== clientId || pk.data.active === false || Number(pk.data.used_sessions) >= Number(pk.data.total_sessions)) {
      return NextResponse.json({ success: false, error: 'בחבילה הזו כבר לא נשאר טיפול. פתחי את הקופה מחדש ונסי שוב.' }, { status: 409 });
    }
    tillAdjustments = { ...(tillAdjustments || {}), package: { package_id: pkId, client_id: clientId, appointment_id: appointmentId } };
  }
  let held: { deps: NonNullable<ReturnType<typeof membershipDeps>>; reservationId: string } | null = null;
  if (b.membership != null) {
    const md = membershipDeps();
    const mb = (b.membership && typeof b.membership === 'object' ? b.membership : {}) as Record<string, unknown>;
    if (!md || !clientId || !(await readyFor(md, c.tenantId)).ready) return NextResponse.json({ success: false, error: 'הניכוי מהמנוי לא זמין כרגע. הסירי אותו ונסי שוב.' }, { status: 409 });
    const r = await reserveCredit(md, { tenantId: c.tenantId, membershipId: String(mb.membershipId ?? ''), clientId, service: String(mb.service ?? '') });
    if (!r.ok) return NextResponse.json({ success: false, error: `${r.error}. הסירי את הניכוי מהמנוי ונסי שוב.` }, { status: 409 });
    held = { deps: md, reservationId: r.redemption.id };
  }
  const release = async () => { if (held) await releaseReservation(held.deps, { tenantId: c.tenantId, reservationId: held.reservationId }).catch(() => false); };
  let result: Awaited<ReturnType<typeof createCharge>>;
  try {
  result = await createCharge(
    {
      tenantId: c.tenantId,
      userId: String(acc.data.user_id),
      amount: b.amount,
      description: String(b.description ?? 'טיפול'),
      clientName: String(b.clientName ?? ''),
      phone: b.phone,
      clientId,
      appointmentId,
      method: isPayMethod(b.method) ? b.method : undefined,
      wallet: !!grow.wallet,
      loyalty,
      tillAdjustments,
      origin: 'till',
    },
    { repo: supabaseGrowRepo(db), creds, fetchImpl: grow.fetchImpl, appUrl: APP_URL, newToken: () => randomBytes(24).toString('hex') },
  );
  } catch (e) { await release(); throw e; }
  if (!result.ok) {
    await release();
    const status = result.code === 'bad-amount' || result.code === 'bad-phone' ? 400 : 502;
    return NextResponse.json({ success: false, code: result.code, error: result.message }, { status });
  }
  if (held && !(await attachReservation(held.deps, { tenantId: c.tenantId, reservationId: held.reservationId, paymentId: result.paymentId }))) {
    // The hold ran out in the seconds it took Grow to answer (it should not): when this link is paid, the credit is taken again or she is told.
    await moneyAlert('memberships:hold', 'a membership credit hold could not be tied to its Grow link', { paymentId: result.paymentId, tenantId: c.tenantId }, { severity: 'warning', key: String(result.paymentId) });
  }
  // Read back: the repo drops till_adjustments until its column exists, and then the till must keep marking them itself.
  let stored = false;
  if (tillAdjustments) {
    try { stored = !!(await supabaseGrowRepo(db).tillAdjustmentsOf!(result.paymentId)); } catch { stored = false; }
  }
  const t = tillAdjustments as { credit?: unknown; deposit?: unknown; package?: unknown } | null;
  const serverConsumes = { credit: stored && !!t?.credit, deposit: stored && !!t?.deposit, package: stored && !!t?.package };
  return NextResponse.json({ success: true, paymentId: result.paymentId, url: result.url, serverConsumes });
}
