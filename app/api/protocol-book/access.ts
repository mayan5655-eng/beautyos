// app/api/protocol-book/access.ts
//
// SERVER ONLY. What the signed-in person may read in "512 פרוטוקולים", from the session (never from the URL):
//   * her business's plan, exactly as before (lib/protocolBook.ts bookAccess: an active plan reads all, anyone else the samples);
//   * OR a granted purchase of the book on its own (lib/bookSale.ts hasBookAccess), which opens all of it.
// The purchase can only ADD access: a paying business and a trial account read exactly what they read before.
// null = not signed in.
import { createClient as createSessionClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/adminGuard';
import { bookAccess, type BookAccess } from '@/lib/protocolBook';
import { hasBookAccess } from '@/lib/bookSale';
import { supabaseBookRepo } from '@/lib/bookSaleServer';

export async function bookAccessForSession(): Promise<BookAccess | null> {
  const session = await createSessionClient();
  let userId: string | null = null;
  try { userId = (await session.auth.getUser()).data?.user?.id || null; } catch { userId = null; }
  if (!userId) return null;
  const db = createAdminClient();
  let tenantId: string | null = null;
  try {
    const r = await session.rpc('get_user_tenant_id');
    tenantId = typeof r?.data === 'string' && r.data ? r.data : null;
  } catch { tenantId = null; }
  let row = null;
  if (tenantId) {
    try {
      const r = await db.from('tenants').select('plan_status, trial_started_at, trial_ends_at').eq('id', tenantId).maybeSingle();
      row = r.error ? null : r.data;
    } catch { row = null; }
  }
  if (bookAccess(row) === 'full') return 'full';
  return (await hasBookAccess(userId, supabaseBookRepo(db))) ? 'full' : 'sample';
}
