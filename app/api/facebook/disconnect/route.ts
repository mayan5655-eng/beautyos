// app/api/facebook/disconnect/route.ts
//
// Settings > Facebook and Instagram > "ניתוק החיבור".
//   POST (no body) -> { success, removed }
//
// Removes every Facebook connection of the caller's business and the tokens stored with it (lib/facebook/userData.ts
// disconnectTenantFacebook). Before that, best effort, each Page is unsubscribed from the app's lead webhook so Meta
// stops sending events for it. A Meta failure never blocks the disconnect: what Kalmea holds is removed either way.
// Leads already received stay in her list.
//
// Not gated on the plan: taking her data out must work even when the account is read-only.
// Tenant comes from the session, never the body.
import { NextResponse } from 'next/server';
import { createClient as createSessionClient } from '@/lib/supabase/server';
import { createClient } from '@supabase/supabase-js';
import { FacebookClient } from '@/lib/facebook/client';
import { decryptToken } from '@/lib/facebook/encryption';
import { callerTenantId } from '@/lib/tenantScope';
import { disconnectTenantFacebook } from '@/lib/facebook/userData';

export async function POST() {
  const session = await createSessionClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return NextResponse.json({ success: false, error: 'לא מחוברת' }, { status: 401 });
  const tenantId = await callerTenantId(session);
  if (!tenantId) return NextResponse.json({ success: false, error: 'לא זוהה עסק' }, { status: 400 });

  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  const { data: rows, error: readErr } = await db
    .from('facebook_pages')
    .select('page_id, page_access_token_encrypted, is_active')
    .eq('tenant_id', tenantId);
  if (readErr) {
    console.error('[facebook/disconnect] read failed:', readErr.message);
    return NextResponse.json({ success: false, error: 'לא הצלחנו לנתק. נסי שוב בעוד רגע.' }, { status: 500 });
  }

  let metaFailed = 0;
  for (const r of rows || []) {
    if (!r.is_active) continue; // already unsubscribed when it was paused
    try {
      const token = decryptToken(r.page_access_token_encrypted);
      await new FacebookClient(token).unsubscribePageFromWebhook(r.page_id, token);
    } catch (e) {
      metaFailed++;
      console.error('[facebook/disconnect] unsubscribe failed for a page:', e instanceof Error ? e.message.slice(0, 200) : 'unknown');
    }
  }

  try {
    const { removed } = await disconnectTenantFacebook(db, tenantId);
    console.log(`[facebook/disconnect] removed=${removed} metaFailed=${metaFailed}`);
    return NextResponse.json({ success: true, removed });
  } catch (e) {
    console.error('[facebook/disconnect] delete failed:', e instanceof Error ? e.message : e);
    return NextResponse.json({ success: false, error: 'לא הצלחנו לנתק. נסי שוב בעוד רגע.' }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({ error: 'method not allowed' }, { status: 405 });
}
