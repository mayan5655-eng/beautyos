// app/pay/membership/[token]/page.tsx
//
// The client's membership page, from the link her cosmetician sent her or opened for her (lib/memberships.ts): the terms, the consent
// tick (its exact words are frozen once she agrees), the step to save her card on Grow's page, then what is left this month and the
// way to cancel per the plan's terms. Public, no login: the 192-bit id in the link opens that ONE membership. Under /pay, which is
// already public (lib/supabase/middleware.ts). NEXT_PUBLIC_CLIENT_MEMBERSHIPS off: a plain 404, the page does not exist.
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { clientMembershipsEnabled } from '@/lib/membershipFlag';
import { createClient } from '@supabase/supabase-js';
import MembershipLinkClient from './MembershipLinkClient';
import { linkMetadata } from '@/lib/publicMeta';
import { langOfSettings, type Lang } from '@/lib/i18n/core';

/** Her business's language for the tab title and link preview: the link's membership -> its business's settings. Hebrew otherwise. */
async function langOfLink(token: string): Promise<Lang> {
  if (!/^[0-9a-f]{48}$/.test(token) || !process.env.SUPABASE_SERVICE_ROLE_KEY) return 'he';
  try {
    const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: m } = await db.from('client_memberships').select('tenant_id').eq('link_id', token).limit(2);
    if (!m || m.length !== 1) return 'he';
    const { data: st } = await db.from('settings').select('branding').eq('tenant_id', (m[0] as { tenant_id: string }).tenant_id).maybeSingle();
    return langOfSettings(st);
  } catch { return 'he'; }
}

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const lang = clientMembershipsEnabled() ? await langOfLink((await params).token) : 'he';
  return { ...linkMetadata('membership', lang), robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

export default async function MembershipPage({ params }: { params: Promise<{ token: string }> }) {
  if (!clientMembershipsEnabled()) notFound();
  const { token } = await params;
  return <MembershipLinkClient token={token} />;
}
