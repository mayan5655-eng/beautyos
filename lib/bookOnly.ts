// lib/bookOnly.ts
//
// SERVER ONLY (service-role client). A "book only" business: the one the sign-up trigger (handle_new_user) makes for a NEW account
// created for someone who bought "512 פרוטוקולים" on its own (lib/bookSale.ts). Every account gets a business from that trigger, so the
// buyer's is marked in book_purchases.tenant_id, and while converted_at is empty:
//   * /dashboard sends her to the book (app/dashboard/page.tsx), so she never sees a calendar or a trial clock;
//   * her business has no public booking page (lib/tenantActive.ts tenantPublicClosed);
//   * she is not counted as a sign-up or a trial (lib/subscribersData.ts, app/dashboard/owner/loader.ts).
// "נסי את Kalmea חודש חינם" (app/api/book-sale/try) sets converted_at and gives that business a fresh 30-day trial.
//
// FAILS OPEN to "not book only": a read error, or the table not there yet (the SQL not run), changes nothing for anyone. That is the
// safe side here: the worst case is a book buyer seeing the regular app, never a business losing its calendar or booking page.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (t: string) => any };

export async function bookOnlyTenantIds(db: Db): Promise<Set<string>> {
  try {
    const { data, error } = await db.from('book_purchases').select('tenant_id').not('tenant_id', 'is', null).is('converted_at', null).limit(5000);
    if (error || !Array.isArray(data)) return new Set();
    return new Set(data.map((r: { tenant_id: string | null }) => String(r.tenant_id || '')).filter(Boolean));
  } catch {
    return new Set();
  }
}

export async function isBookOnlyTenant(db: Db, tenantId: string | null | undefined): Promise<boolean> {
  if (!tenantId) return false;
  try {
    const { data, error } = await db.from('book_purchases').select('id').eq('tenant_id', tenantId).is('converted_at', null).limit(1);
    return !error && Array.isArray(data) && data.length > 0;
  } catch {
    return false;
  }
}
