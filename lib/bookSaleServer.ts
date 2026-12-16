// lib/bookSaleServer.ts
//
// SERVER ONLY. The real database, auth and Grow behind lib/bookSale.ts's interfaces. Every read and write uses the service-role client:
// book_purchases has no row-level policies at all.
//
// Grow: her own account, the same credentials Kalmea's plans are charged with (lib/billing/growBilling.ts growBillingCreds: the
// GROW_BILLING_* values, or the platform's token keys under GROW_BILLING_SHARE_PLATFORM_KEYS=1). Sandbox or production follows
// GROW_BILLING_ENV, exactly like the plans, so a sandbox deployment never takes real money.
import { randomBytes } from 'node:crypto';
import { growBillingCreds } from './billing/growBilling.ts';
import { parseProcessResponse } from './grow/payload.ts';
import type { BookAccounts, BookGrow, BookGrowCreds, BookPurchase, BookRepo, BookStatus } from './bookSale.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export const BOOK_COLUMNS = 'id, created_at, email, full_name, phone, lang, amount, source, status, process_id, transaction_id, asmachta, user_id, existing_user, tenant_id, converted_at, claim_hash, claimed_at, paid_at, granted_at, note';

/** The table is not there yet (the SQL has not run): PostgREST 'PGRST205' / Postgres '42P01'. */
export function bookTableMissing(error: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!error) return false;
  return error.code === '42P01' || error.code === 'PGRST205' || /does not exist|could not find the table/i.test(String(error.message || ''));
}

const num = (r: BookPurchase | null): BookPurchase | null => (r ? { ...r, amount: Number(r.amount) } : null);

export function supabaseBookRepo(db: Db): BookRepo {
  return {
    async insert(row) {
      const { data, error } = await db.from('book_purchases').insert(row).select(BOOK_COLUMNS).single();
      if (error || !data) throw new Error(error?.message || 'insert failed');
      return num(data) as BookPurchase;
    },
    async get(id) {
      const { data, error } = await db.from('book_purchases').select(BOOK_COLUMNS).eq('id', id).maybeSingle();
      if (error) throw new Error(error.message);
      return num(data);
    },
    async update(id, patch, onlyIfStatus?: BookStatus[]) {
      let q = db.from('book_purchases').update(patch).eq('id', id);
      if (onlyIfStatus?.length) q = q.in('status', onlyIfStatus);
      const { data, error } = await q.select(BOOK_COLUMNS);
      if (error) throw new Error(error.message);
      return Array.isArray(data) && data.length ? num(data[0]) : null;
    },
    async claim(id, at) {
      const { data, error } = await db.from('book_purchases').update({ claimed_at: at }).eq('id', id).eq('status', 'granted').is('claimed_at', null).select('id');
      if (error) throw new Error(error.message);
      return Array.isArray(data) && data.length === 1;
    },
    async grantedFor(userId) {
      const { data, error } = await db.from('book_purchases').select('id').eq('user_id', userId).eq('status', 'granted').limit(1);
      if (error) throw new Error(error.message);
      return Array.isArray(data) && data.length > 0;
    },
    async list(limit) {
      const { data, error } = await db.from('book_purchases').select(BOOK_COLUMNS).order('created_at', { ascending: false }).limit(limit);
      if (error) throw Object.assign(new Error(error.message), { code: error.code });
      return (data || []).map((r: BookPurchase) => num(r) as BookPurchase);
    },
  };
}

async function userIdByEmail(db: Db, email: string): Promise<string | null> {
  // auth has no lookup by email in this client version: page through, newest pages are small (a few thousand accounts at most).
  for (let page = 1; page <= 30; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(error.message);
    const users = (data?.users || []) as Array<{ id: string; email?: string | null }>;
    const hit = users.find((u) => String(u.email || '').toLowerCase() === email);
    if (hit) return hit.id;
    if (users.length < 1000) return null;
  }
  return null;
}

export function supabaseBookAccounts(db: Db): BookAccounts {
  return {
    async findOrCreate(email, meta) {
      const existing = await userIdByEmail(db, email);
      if (existing) return { userId: existing, existing: true, tenantId: null };
      const { data, error } = await db.auth.admin.createUser({
        email,
        email_confirm: true,
        // Never used: she chooses her own on the welcome page, or resets it from the login page.
        password: randomBytes(24).toString('base64url'),
        user_metadata: { kl_lang: meta.lang, book_buyer: true, full_name: meta.fullName || undefined },
      });
      if (error || !data?.user?.id) {
        // Made in the meantime (a second callback, two tabs): use it.
        if (/already|exists|registered/i.test(String(error?.message || ''))) {
          const again = await userIdByEmail(db, email);
          if (again) return { userId: again, existing: true, tenantId: null };
        }
        throw new Error(error?.message || 'createUser failed');
      }
      const userId = data.user.id as string;
      // The sign-up trigger made her a business in the same transaction: that one becomes "book only" (lib/bookOnly.ts).
      const m = await db.from('tenant_members').select('tenant_id').eq('user_id', userId).limit(1);
      const tenantId = (m.data?.[0]?.tenant_id as string | undefined) || null;
      return { userId, existing: false, tenantId };
    },
    async setPassword(userId, password) {
      const { error } = await db.auth.admin.updateUserById(userId, { password });
      if (error) throw new Error(error.message);
    },
  };
}

/** Her Grow account's credentials, or null with the missing names (logged, never shown). */
export function bookGrowCreds(env: Record<string, string | undefined> = process.env): { creds: BookGrowCreds | null; missing: string[]; env: 'sandbox' | 'production' } {
  const { creds, missing } = growBillingCreds(env);
  if (!creds) return { creds: null, missing, env: 'sandbox' };
  return { creds: { apiKey: creds.apiKey, pageCode: creds.pageCode, apiBase: creds.apiBase, userId: creds.userId }, missing: [], env: creds.env === 'production' ? 'production' : 'sandbox' };
}

export function liveBookGrow(creds: BookGrowCreds, fetchImpl: typeof fetch = fetch): BookGrow {
  return {
    async createProcess(fields) {
      const form = new FormData();
      for (const [k, v] of fields) form.append(k, v);
      try {
        const res = await fetchImpl(`${creds.apiBase}/createPaymentProcess`, { method: 'POST', body: form, signal: AbortSignal.timeout(15_000) });
        const body = await res.json().catch(() => null);
        return parseProcessResponse(body);
      } catch (e) {
        return { ok: false, reason: `unreachable: ${(e as Error)?.message || ''}`.slice(0, 120) };
      }
    },
    async approve(n) {
      const form = new FormData();
      form.append('apiKey', creds.apiKey);
      form.append('pageCode', creds.pageCode);
      for (const [k, v] of Object.entries(n.echo)) form.append(k, v);
      const res = await fetchImpl(`${creds.apiBase}/approveTransaction`, { method: 'POST', body: form, signal: AbortSignal.timeout(10_000) });
      const j = (await res.json().catch(() => null)) as { status?: unknown } | null;
      if (!j || String(j.status) !== '1') throw new Error('approveTransaction refused');
    },
  };
}
