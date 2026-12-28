// app/api/memberships/link/route.ts
//
// The client's side of a membership, from the link her cosmetician sent her (/pay/membership/<link id>). Public, no login: the 192-bit
// link id is the authorisation and opens that ONE membership only. It shows nothing else of the business or of other clients.
//   GET  ?t=<link id>                                    -> the terms she is asked to agree to (or agreed to), the status, her credits
//   POST { t, action: 'start', agree: true, consentText } -> freezes the consent words and opens Grow's save-only card page { url }
//   POST { t, action: 'cancel' }                          -> cancels per the plan's terms (after the minimum months), also while her
//                                                            business is closed (its Kalmea subscription lapsed); joining is not
// NEXT_PUBLIC_CLIENT_MEMBERSHIPS off -> 404. Rate limited per device and per business. Sends no message to anyone but an in-app
// notice to the business owner when the client cancels.
import { NextResponse } from 'next/server';
import { clientMembershipsEnabled } from '@/lib/membershipFlag';
import { BUSINESS_CLOSED_HE, consentTextFor, startCardPage, clientCancel, creditsOf, clientCancelFrom, israelDay, dayHe, commitMonths } from '@/lib/memberships';
import { planLineFor, creditsLabelFor, creditsEmpty } from '@/lib/membershipClientText';
import { langOfSettings, type Lang } from '@/lib/i18n/core';
import { trFor } from '@/lib/i18n/publicTr';
import { checkIpLimit, checkTenantLimit } from '@/lib/rateLimit';
import { admin } from '../../grow/_shared';
import { membershipDeps, readyFor, membershipLinkUrl } from '../_deps';

const notFound = () => NextResponse.json({ success: false, error: 'הקישור לא נמצא' }, { status: 404 });
const LINK_RE = /^[0-9a-f]{48}$/;
const UNAVAILABLE_HE = 'ההצטרפות לא זמינה כרגע. אפשר לפנות לבעלת העסק.';
const FIRST_MONTH_HE = 'החודש הראשון מחויב עכשיו, הטיפולים יופיעו כאן מיד אחרי';
const MIN_TERM_HE = 'לפי תנאי המנוי אפשר לבטל אחרי החיוב של {0}';

/** The business's language (settings.branding.language): every word this route sends the client follows it. */
async function langOf(tenantId: string): Promise<Lang> {
  try {
    const { data } = await admin().from('settings').select('branding').eq('tenant_id', tenantId).maybeSingle();
    return langOfSettings(data);
  } catch { return 'he'; }
}

export async function GET(request: Request) {
  if (!clientMembershipsEnabled()) return notFound();
  const limited = checkIpLimit(request, 'membership-link');
  if (limited) return limited;
  const t = new URL(request.url).searchParams.get('t') || '';
  if (!LINK_RE.test(t)) return notFound();
  const d = membershipDeps();
  if (!d) return notFound();
  try {
    const m = await d.repo.findMembershipByLink(t);
    if (!m) return notFound();
    const tl = checkTenantLimit(m.tenant_id, 'membership-link');
    if (tl) return tl;
    const ready = await readyFor(d, m.tenant_id);
    // Her business's Kalmea subscription lapsed: the page still shows the client her status, and cancel still works; no payment step.
    const open = await d.repo.tenantActive(m.tenant_id);
    const { data: st } = await admin().from('settings').select('business_name, primary_color, branding').eq('tenant_id', m.tenant_id).maybeSingle();
    const lang = langOfSettings(st);
    const tr = trFor(lang);
    const businessName = String((st as { business_name?: unknown } | null)?.business_name || '').trim();
    const periods = await d.repo.listPeriods(m.tenant_id, [m.id]);
    const reds = await d.repo.listRedemptions(m.tenant_id, [m.id]);
    const today = israelDay(new Date());
    const waiting = m.status === 'awaiting_consent' || m.status === 'awaiting_card';
    const from = clientCancelFrom(m, periods);
    const cr = creditsOf(m, periods, reds, today, new Date().toISOString());
    return NextResponse.json({
      success: true,
      businessName,
      language: lang,
      accent: String((st as { primary_color?: unknown } | null)?.primary_color || ''),
      clientFirstName: String(m.client_name || '').trim().split(/\s+/)[0] || '',
      plan: { name: m.plan.name, line: planLineFor(m.plan, lang), price: m.plan.price, credits: m.plan.credits, rollover: m.plan.rollover, minMonths: commitMonths(m.plan.min_months), services: m.plan.services },
      status: m.status,
      // The words to tick: the frozen ones once she agreed, otherwise the ones computed from the plan as it was when she was enrolled.
      consentText: m.consent_text || consentTextFor(m.plan, businessName, lang),
      consentedAt: m.consented_at,
      // A link whose business can no longer take a card (Grow disconnected) does not offer the step.
      canStart: waiting && ready.ready && open,
      // Why there is no step: her business is closed (neutral words), or joining is not available for another reason.
      unavailableNote: waiting && !(ready.ready && open) ? tr(open ? UNAVAILABLE_HE : BUSINESS_CLOSED_HE) : null,
      nextChargeOn: m.next_charge_on ? dayHe(m.next_charge_on) : null,
      // Right after the card is saved the first month is still being charged: say so, rather than "nothing available".
      credits: waiting ? null : m.status === 'active' && !periods.some((p) => p.status === 'paid') ? tr(FIRST_MONTH_HE) : creditsLabelFor(cr, lang),
      creditsEmpty: waiting ? true : creditsEmpty(cr),
      // By the count of paid months only (lib/memberships.ts clientCancelFrom); the date is for her to read.
      canCancel: m.status !== 'cancelled' && !waiting && !from,
      cancelFrom: from ? dayHe(from) : null,
    });
  } catch (e) {
    console.error('[memberships] link read failed:', (e as Error)?.message);
    return NextResponse.json({ success: false, error: 'משהו נתקע, נסי שוב בעוד רגע' }, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (!clientMembershipsEnabled()) return notFound();
  const limited = checkIpLimit(request, 'membership-link');
  if (limited) return limited;
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const t = String(b.t || '');
  if (!LINK_RE.test(t)) return notFound();
  const d = membershipDeps();
  if (!d) return notFound();
  try {
    const m = await d.repo.findMembershipByLink(t);
    if (!m) return notFound();
    const tl = checkTenantLimit(m.tenant_id, 'membership-link');
    if (tl) return tl;
    const lang = await langOf(m.tenant_id);
    const tr = trFor(lang);
    if (b.action === 'start') {
      const ready = await readyFor(d, m.tenant_id);
      if (!ready.ready) return NextResponse.json({ success: false, error: tr(UNAVAILABLE_HE) }, { status: 409 });
      // lang: the consent words compared and frozen are the ones this page showed, and consent_version records their language.
      const r = await startCardPage(d, { linkId: t, agree: b.agree === true, consentText: String(b.consentText || ''), returnUrl: membershipLinkUrl(t), lang });
      return r.ok ? NextResponse.json({ success: true, url: r.url }) : NextResponse.json({ success: false, code: r.code, error: tr(r.error) }, { status: r.code === 'gone' ? 410 : 409 });
    }
    if (b.action === 'cancel') {
      const r = await clientCancel(d, { linkId: t });
      if (r.ok) return NextResponse.json({ success: true });
      const error = r.code === 'min-term' && r.until ? tr(MIN_TERM_HE, [dayHe(r.until)]) : tr(r.error);
      return NextResponse.json({ success: false, code: r.code, error }, { status: 409 });
    }
    return NextResponse.json({ success: false, error: tr('בקשה לא מוכרת') }, { status: 400 });
  } catch (e) {
    console.error('[memberships] link action failed:', (e as Error)?.message);
    return NextResponse.json({ success: false, error: 'משהו נתקע, נסי שוב בעוד רגע' }, { status: 500 });
  }
}
