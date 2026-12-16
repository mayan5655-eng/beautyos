// app/api/book-sale/mine/route.ts
//
// GET -> { bookOnly, path }: is the signed-in account's business "book only" (lib/bookOnly.ts)? The app asks only on its new-account
// path (no settings row, app/beautyos.jsx), so a book buyer lands on the book in her language instead of onboarding.
import { NextResponse } from 'next/server';
import { createClient as createSessionClient } from '@/lib/supabase/server';
import { admin, NO_STORE } from '../_shared';

export async function GET() {
  const session = await createSessionClient();
  const { data: u } = await session.auth.getUser();
  if (!u?.user?.id) return NextResponse.json({ bookOnly: false }, { status: 401, headers: NO_STORE });
  const r = await session.rpc('get_user_tenant_id');
  const tenantId = typeof r?.data === 'string' && r.data ? r.data : null;
  if (!tenantId) return NextResponse.json({ bookOnly: false }, { headers: NO_STORE });
  try {
    const { data, error } = await admin().from('book_purchases').select('lang').eq('tenant_id', tenantId).is('converted_at', null).limit(1);
    if (error || !data?.length) return NextResponse.json({ bookOnly: false }, { headers: NO_STORE });
    const lang = data[0].lang === 'ar' || data[0].lang === 'en' ? data[0].lang : 'he';
    return NextResponse.json({ bookOnly: true, path: lang === 'he' ? '/protocols/read' : `/protocols/read/${lang}` }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ bookOnly: false }, { headers: NO_STORE });
  }
}
