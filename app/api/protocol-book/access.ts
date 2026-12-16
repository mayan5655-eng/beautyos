// app/api/protocol-book/access.ts
//
// SERVER ONLY. What the signed-in person may read in "512 פרוטוקולים", from the session (never from the URL):
//   * her business's plan, exactly as before (lib/protocolBook.ts bookAccess: an active plan reads all, anyone else the samples);
//   * OR a granted purchase of the book on its own (lib/bookSale.ts hasBookAccess), which opens all of it.
// The purchase can only ADD access: a paying business and a trial account read exactly what they read before.
// null = not signed in. bookViewerForSession also says who she is, for the stamp on her PDF copy (./pdf).
import { createClient as createSessionClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/adminGuard';
import { bookAccess, type BookAccess } from '@/lib/protocolBook';
import { hasBookAccess } from '@/lib/bookSale';
import { supabaseBookRepo } from '@/lib/bookSaleServer';

export type BookViewer = { access: BookAccess; userId: string; email: string | null; name: string | null; phone: string | null };

/** The signed-in person, what she may read, and who she is (for the PDF stamp, ../pdf). null = not signed in. */
export async function bookViewerForSession(): Promise<BookViewer | null> {
  const session = await createSessionClient();
  let user: { id: string; email?: string | null; user_metadata?: Record<string, unknown> } | null = null;
  try { user = (await session.auth.getUser()).data?.user || null; } catch { user = null; }
  if (!user?.id) return null;
  const userId = user.id;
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
  const meta = user.user_metadata || {};
  const base = { userId, email: user.email || null, name: typeof meta.full_name === 'string' ? meta.full_name : null, phone: null as string | null };
  // A purchase names the buyer exactly as she typed it at checkout; prefer it for the stamp.
  let bought = false;
  try {
    const r = await db.from('book_purchases').select('full_name, phone, email').eq('user_id', userId).eq('status', 'granted').order('granted_at', { ascending: false }).limit(1).maybeSingle();
    if (!r.error && r.data) {
      bought = true;
      base.name = r.data.full_name || base.name;
      base.phone = r.data.phone || null;
      base.email = base.email || r.data.email || null;
    }
  } catch { bought = false; }
  if (bookAccess(row) === 'full') return { access: 'full', ...base };
  return { access: bought || (await hasBookAccess(userId, supabaseBookRepo(db))) ? 'full' : 'sample', ...base };
}

export async function bookAccessForSession(): Promise<BookAccess | null> {
  const v = await bookViewerForSession();
  return v ? v.access : null;
}
