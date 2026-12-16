// app/protocols/read/en/page.tsx
//
// The protocol book on its own page (en): signed in only (otherwise the login, then back here). What opens is decided by the
// server per protocol (app/api/protocol-book/access.ts). A "book only" account (lib/bookOnly.ts) gets the quiet "try Kalmea" line.
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { createClient as createSessionClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/adminGuard';
import { isBookOnlyTenant } from '@/lib/bookOnly';
import Reader from '.././Reader';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: '512 · Kalmea', robots: { index: false, follow: false } };

export default async function BookReadEN() {
  const session = await createSessionClient();
  const { data } = await session.auth.getUser();
  if (!data?.user) redirect('/login/en?next=' + encodeURIComponent('/protocols/read/en'));
  let tenantId: string | null = null;
  try {
    const r = await session.rpc('get_user_tenant_id');
    tenantId = typeof r?.data === 'string' && r.data ? r.data : null;
  } catch { tenantId = null; }
  const bookOnly = await isBookOnlyTenant(createAdminClient(), tenantId);
  return <Reader lang="en" bookOnly={bookOnly} />;
}
