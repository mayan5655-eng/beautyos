// app/api/book-sale/try/route.ts
//
// POST -> { ok }: "נסי את Kalmea חודש חינם" from inside the book. Only for a signed-in "book only" business (lib/bookOnly.ts): it stops
// being book only (book_purchases.converted_at) and gets a fresh 30-day trial from today, exactly like a new sign-up. The browser then
// continues to /onboarding. The book stays open to her (her purchase is still granted). No credit and no refund: owner decision 2026-12-16.
import { NextResponse } from 'next/server';
import { createClient as createSessionClient } from '@/lib/supabase/server';
import { isBookOnlyTenant } from '@/lib/bookOnly';
import { admin, NO_STORE } from '../_shared';

const TRIAL_DAYS = 30;

export async function POST() {
  const session = await createSessionClient();
  const { data: u } = await session.auth.getUser();
  if (!u?.user?.id) return NextResponse.json({ ok: false }, { status: 401, headers: NO_STORE });
  const r = await session.rpc('get_user_tenant_id');
  const tenantId = typeof r?.data === 'string' && r.data ? r.data : null;
  const db = admin();
  if (!tenantId || !(await isBookOnlyTenant(db, tenantId))) return NextResponse.json({ ok: true, already: true }, { headers: NO_STORE });
  const now = new Date();
  const conv = await db.from('book_purchases').update({ converted_at: now.toISOString() }).eq('tenant_id', tenantId).is('converted_at', null);
  if (conv.error) return NextResponse.json({ ok: false }, { status: 503, headers: NO_STORE });
  const t = await db.from('tenants').update({
    plan_status: 'trial', trial_started_at: now.toISOString(), trial_ends_at: new Date(now.getTime() + TRIAL_DAYS * 86_400_000).toISOString(),
  }).eq('id', tenantId);
  if (t.error) console.error('[book-sale] trial reset failed:', t.error.message);
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
