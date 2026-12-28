// lib/bookSale.ts
//
// SERVER ONLY. "512 פרוטוקולים" sold on its own (owner decisions 2026-12-16):
//   * the buyer gets a Kalmea login that opens the book and nothing else (no calendar, no trial clock);
//   * 179 ₪, launch price 149 ₪, one payment, paid on Grow through HER OWN account (the one Kalmea's plans are charged on,
//     lib/billing/growBilling.ts growBillingCreds), so the receipt comes from Grow as for any payment on that account;
//   * no credit toward a later Kalmea plan. Joining Kalmea at the same moment instead of buying is simply a Kalmea plan, which already
//     includes the book: that is said on the sale page, and nothing here computes a credit.
//
// The flow:
//   1. startPurchase: a pending row, then createPaymentProcess (chargeType 1, one payment) for BOOK_PRICE on her account. The buyer's
//      browser goes to Grow. The success URL carries a one-time claim token; only its sha256 is stored.
//   2. applyBookNotification: Grow's server callback. Trusted only when the process id AND the amount match the row and Grow says paid
//      (statusCode 2). Then the account is found or made for the email she typed, and the row becomes 'granted'. A paid row whose
//      account could not be linked becomes 'needs_review' (her admin screen grants it by hand). A refused payment never grants anything.
//   3. claimBookAccount: on the welcome page, the token lets a NEW account choose its password once. An existing Kalmea account keeps
//      its own password and just logs in.
//   4. hasBookAccess: a granted row for this user. app/api/protocol-book uses it next to the plan check, so nothing changes for paying
//      businesses or trial accounts.
//   5. manualGrant: her admin screen, the backup path (a payment that came another way). It returns the welcome link for her to send.
//
// Pure where it can be: the database and Grow are behind the small interfaces below, so the whole flow is unit-tested
// (test-book-sale.ts) without either.
import { createHash, randomBytes } from 'node:crypto';
import { growFullName, growPhone, growText, readNotification, notificationMatches } from './grow/payload.ts';
import type { Notification } from './grow/payload.ts';

export const BOOK_PRICE = 149;        // launch price (owner, 2026-12-16)
export const BOOK_LIST_PRICE = 179;   // regular price
export const BOOK_DESCRIPTION = '512 פרוטוקולים';

export type BookLang = 'he' | 'ar' | 'en';
export type BookStatus = 'pending' | 'granted' | 'needs_review' | 'failed' | 'revoked';

export type BookPurchase = {
  id: string;
  created_at?: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  lang: BookLang;
  amount: number;
  source: 'grow' | 'manual';
  status: BookStatus;
  process_id: string | null;
  transaction_id?: string | null;
  user_id: string | null;
  existing_user: boolean;
  /** The business the sign-up trigger made for a NEW account (lib/bookOnly.ts); null for an existing Kalmea account. */
  tenant_id?: string | null;
  converted_at?: string | null;
  claim_hash: string | null;
  claimed_at: string | null;
  paid_at?: string | null;
  granted_at?: string | null;
  note?: string | null;
  asmachta?: string | null;
  granted_by?: string | null;
};

type Env = Record<string, string | undefined>;

/** The sale page, the buy button and /api/book-sale/start exist only when this is on. Default OFF. */
export function bookSaleEnabled(env: Env = process.env): boolean {
  return /^(1|true|on|yes)$/i.test(String(env.BOOK_SALE_ENABLED || '').trim());
}

export const bookLang = (v: unknown): BookLang => (v === 'ar' || v === 'en' ? v : 'he');

export function normalEmail(v: unknown): string | null {
  const s = String(v ?? '').trim().toLowerCase();
  return s.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? s : null;
}

export const newClaimToken = (): string => randomBytes(24).toString('hex');
export const hashClaimToken = (t: string): string => createHash('sha256').update(String(t)).digest('hex');

/** A claim token is 48 hex characters; anything else is refused before it reaches the database. */
export const validClaimToken = (t: unknown): t is string => typeof t === 'string' && /^[0-9a-f]{48}$/.test(t);
export const validPurchaseId = (t: unknown): t is string => typeof t === 'string' && /^[0-9a-f-]{36}$/i.test(t);

// ── Interfaces ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export type BookRepo = {
  insert(row: Omit<BookPurchase, 'id'>): Promise<BookPurchase>;
  get(id: string): Promise<BookPurchase | null>;
  update(id: string, patch: Partial<BookPurchase>, onlyIfStatus?: BookStatus[]): Promise<BookPurchase | null>;
  /** Marks the one-time password choice as used, only while it is still unused. True when this call took it. */
  claim(id: string, at: string): Promise<boolean>;
  grantedFor(userId: string): Promise<boolean>;
  list(limit: number): Promise<BookPurchase[]>;
};

export type BookAccounts = {
  /** The auth user for this email: the existing one, or a new confirmed one with a random password. Throws when neither works. */
  findOrCreate(email: string, meta: { lang: BookLang; fullName: string }): Promise<{ userId: string; existing: boolean; tenantId: string | null }>;
  setPassword(userId: string, password: string): Promise<void>;
};

export type BookGrowCreds = { apiKey: string; pageCode: string; apiBase: string; userId: string };

/**
 * cField2 of a book payment: which Grow environment created it. The local server and production share one database, so a sandbox
 * callback that reached production (or the reverse) must not grant anything: applyBookNotification refuses a marker that is not its own.
 */
export const bookMarker = (env: 'sandbox' | 'production'): string => (env === 'production' ? 'book512p' : 'book512s');

export type BookGrow = {
  createProcess(fields: [string, string][]): Promise<{ ok: true; processId: string; url: string } | { ok: false; reason: string }>;
  approve(n: Notification): Promise<void>;
};

// ── 1. Start ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export type StartInput = { email: unknown; fullName: unknown; phone: unknown; lang: unknown; origin: string };
export type StartResult =
  | { ok: true; url: string; purchaseId: string }
  | { ok: false; reason: 'email' | 'name' | 'phone' | 'grow' | 'store' };

/** The page path for a language: /protocols, /protocols/ar, /protocols/en (lib/i18n/core.ts sitePath). */
export const bookPath = (base: string, lang: BookLang): string => (lang === 'he' ? base : `${base}/${lang}`);

/** createPaymentProcess for one payment of `amount` on her account (chargeType 1, no saved card). */
export function buildBookProcessFields(c: BookGrowCreds, i: { amount: number; fullName: string; phone: string; email: string; successUrl: string; cancelUrl: string; notifyUrl: string; purchaseId: string; marker: string }): [string, string][] {
  return [
    ['apiKey', c.apiKey],
    ['userId', c.userId],
    ['pageCode', c.pageCode],
    ['chargeType', '1'],
    ['sum', i.amount.toFixed(2)],
    ['paymentNum', '1'],
    ['maxPaymentNum', '1'],
    ['description', growText(BOOK_DESCRIPTION, 100)],
    ['pageField[fullName]', i.fullName],
    ['pageField[phone]', i.phone],
    ['pageField[email]', i.email],
    ['successUrl', i.successUrl],
    ['cancelUrl', i.cancelUrl],
    ['notifyUrl', i.notifyUrl],
    ['cField1', growText(i.purchaseId.replace(/-/g, ''), 60)],
    ['cField2', i.marker],
  ];
}

export async function startPurchase(i: StartInput, d: { repo: BookRepo; grow: BookGrow; creds: BookGrowCreds; marker: string; amount?: number }): Promise<StartResult> {
  const email = normalEmail(i.email);
  if (!email) return { ok: false, reason: 'email' };
  // Grow's page asks for a first and a last name; one name is padded by growFullName, an empty one is refused here.
  if (growText(i.fullName, 60).length < 2) return { ok: false, reason: 'name' };
  const fullName = growFullName(i.fullName);
  const phone = growPhone(i.phone);
  if (!phone) return { ok: false, reason: 'phone' };
  const lang = bookLang(i.lang);
  const amount = d.amount ?? BOOK_PRICE;
  const token = newClaimToken();
  let row: BookPurchase;
  try {
    row = await d.repo.insert({
      email, full_name: fullName, phone, lang, amount, source: 'grow', status: 'pending', process_id: null, user_id: null,
      existing_user: false, claim_hash: hashClaimToken(token), claimed_at: null,
    });
  } catch {
    return { ok: false, reason: 'store' };
  }
  const origin = i.origin.replace(/\/+$/, '');
  const welcome = `${origin}${bookPath('/protocols/welcome', lang)}?p=${row.id}&k=${token}`;
  const r = await d.grow.createProcess(buildBookProcessFields(d.creds, {
    amount, fullName, phone, email, purchaseId: row.id, marker: d.marker,
    successUrl: welcome,
    cancelUrl: `${origin}${bookPath('/protocols', lang)}?cancelled=1`,
    notifyUrl: `${origin}/api/book-sale/notify?p=${row.id}`,
  }));
  if (!r.ok) {
    await d.repo.update(row.id, { status: 'failed', note: `grow: ${String(r.reason).slice(0, 120)}` }, ['pending']).catch(() => null);
    return { ok: false, reason: 'grow' };
  }
  await d.repo.update(row.id, { process_id: r.processId }, ['pending']);
  return { ok: true, url: r.url, purchaseId: row.id };
}

// ── 2. Grow's callback ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export type NotifyOutcome = 'granted' | 'already' | 'needs_review' | 'failed' | 'ignored' | 'mismatch' | 'unknown';

export async function applyBookNotification(purchaseId: string, raw: Record<string, unknown>, d: { repo: BookRepo; accounts: BookAccounts; grow: BookGrow; marker: string; now?: () => Date }): Promise<NotifyOutcome> {
  const n = readNotification(raw);
  if (!n) return 'ignored';
  if (n.tenantRef && n.tenantRef !== d.marker) return 'mismatch';
  const row = validPurchaseId(purchaseId) ? await d.repo.get(purchaseId) : null;
  if (!row || row.source !== 'grow' || !row.process_id) return 'unknown';
  // The process we created, for the amount we created: a forged or replayed call can do nothing else.
  if (!notificationMatches(n, { processId: row.process_id, amount: Number(row.amount) })) return 'mismatch';
  if (row.status === 'granted' || row.status === 'needs_review' || row.status === 'revoked') return 'already';
  const at = (d.now ? d.now() : new Date()).toISOString();
  if (!n.paid) {
    await d.repo.update(row.id, { status: 'failed', note: `grow status ${n.statusCode}` }, ['pending']);
    return 'failed';
  }
  const paidPatch: Partial<BookPurchase> = { transaction_id: n.transactionId, paid_at: at, asmachta: n.asmachta || null };
  let outcome: NotifyOutcome;
  try {
    const acc = await d.accounts.findOrCreate(row.email, { lang: row.lang, fullName: row.full_name || '' });
    const done = await d.repo.update(row.id, { ...paidPatch, status: 'granted', user_id: acc.userId, existing_user: acc.existing, tenant_id: acc.existing ? null : acc.tenantId, granted_at: at }, ['pending', 'failed']);
    outcome = done ? 'granted' : 'already';
  } catch (e) {
    await d.repo.update(row.id, { ...paidPatch, status: 'needs_review', note: `account: ${String((e as Error)?.message || e).slice(0, 120)}` }, ['pending', 'failed']);
    outcome = 'needs_review';
  }
  // Grow wants the transaction approved once we have it. A failed approve is logged by the caller; the access stays.
  try { await d.grow.approve(n); } catch { /* the route logs it */ }
  return outcome;
}

// ── 3. The welcome page ────────────────────────────────────────────────────────────────────────────────────────────────────────
// paid: what a Grow purchase cost, on the states where the payment went through. Only the welcome page's Meta Pixel Purchase
// event reads it (lib/metaPixel.ts trackPurchase). A manual grant (her admin screen) is not a sale and has none.
export type WelcomeState =
  | { state: 'invalid' }
  | { state: 'waiting' }                                  // Grow has not confirmed yet: the page checks again
  | { state: 'failed' }
  | { state: 'review'; paid?: number }                    // paid, account not linked yet: she will hear from Kalmea
  | { state: 'choose-password'; email: string; lang: BookLang; paid?: number }
  | { state: 'login'; email: string; lang: BookLang; paid?: number };    // an existing account, or the password was already chosen

export async function welcomeState(purchaseId: unknown, token: unknown, repo: BookRepo): Promise<WelcomeState> {
  if (!validPurchaseId(purchaseId) || !validClaimToken(token)) return { state: 'invalid' };
  const row = await repo.get(purchaseId);
  if (!row || !row.claim_hash || row.claim_hash !== hashClaimToken(token)) return { state: 'invalid' };
  if (row.status === 'pending') return { state: 'waiting' };
  if (row.status === 'failed' || row.status === 'revoked') return { state: 'failed' };
  const paid = row.source === 'grow' && row.amount > 0 && (row.status === 'granted' || row.status === 'needs_review') ? { paid: row.amount } : {};
  if (row.status === 'needs_review' || !row.user_id) return { state: 'review', ...(row.status === 'needs_review' ? paid : {}) };
  if (row.existing_user || row.claimed_at) return { state: 'login', email: row.email, lang: row.lang, ...paid };
  return { state: 'choose-password', email: row.email, lang: row.lang, ...paid };
}

export async function claimBookAccount(purchaseId: unknown, token: unknown, password: unknown, d: { repo: BookRepo; accounts: BookAccounts; now?: () => Date }): Promise<{ ok: true; email: string } | { ok: false; reason: 'invalid' | 'password' | 'used' }> {
  const pw = String(password ?? '');
  if (pw.length < 8 || pw.length > 72) return { ok: false, reason: 'password' };
  const s = await welcomeState(purchaseId, token, d.repo);
  if (s.state === 'login') return { ok: false, reason: 'used' };
  if (s.state !== 'choose-password') return { ok: false, reason: 'invalid' };
  const row = await d.repo.get(String(purchaseId));
  if (!row?.user_id) return { ok: false, reason: 'invalid' };
  // Claimed first (only while still unclaimed), then the password: two tabs cannot both set it.
  if (!(await d.repo.claim(row.id, (d.now ? d.now() : new Date()).toISOString()))) return { ok: false, reason: 'used' };
  await d.accounts.setPassword(row.user_id, pw);
  return { ok: true, email: row.email };
}

// ── 4. Access ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** FAILS CLOSED, like the book's plan check: a read error (or the table not there yet) is "no purchase". */
export async function hasBookAccess(userId: string | null | undefined, repo: Pick<BookRepo, 'grantedFor'>): Promise<boolean> {
  if (!userId) return false;
  try { return await repo.grantedFor(userId); } catch { return false; }
}

// ── 5. Her manual grant ────────────────────────────────────────────────────────────────────────────────────────────────────────
export type ManualGrantResult =
  | { ok: true; purchaseId: string; welcomeUrl: string; existing: boolean }
  | { ok: false; reason: 'email' | 'account' | 'store' | 'not-found' };

/** Grant by email (a new row), or grant a 'needs_review' row by its id. Returns the welcome link she sends the buyer herself. */
export async function manualGrant(i: { email?: unknown; fullName?: unknown; phone?: unknown; lang?: unknown; purchaseId?: unknown; adminId: string; origin: string }, d: { repo: BookRepo; accounts: BookAccounts; now?: () => Date }): Promise<ManualGrantResult> {
  const at = (d.now ? d.now() : new Date()).toISOString();
  const token = newClaimToken();
  let row: BookPurchase | null = null;
  if (i.purchaseId) {
    row = validPurchaseId(i.purchaseId) ? await d.repo.get(String(i.purchaseId)) : null;
    if (!row) return { ok: false, reason: 'not-found' };
  } else {
    const email = normalEmail(i.email);
    if (!email) return { ok: false, reason: 'email' };
    try {
      row = await d.repo.insert({
        email, full_name: growFullName(i.fullName) || null, phone: growPhone(i.phone) || null, lang: bookLang(i.lang), amount: 0, source: 'manual',
        status: 'pending', process_id: null, user_id: null, existing_user: false, claim_hash: null, claimed_at: null,
      });
    } catch {
      return { ok: false, reason: 'store' };
    }
  }
  let acc: { userId: string; existing: boolean; tenantId: string | null };
  try {
    acc = await d.accounts.findOrCreate(row.email, { lang: row.lang, fullName: row.full_name || '' });
  } catch {
    return { ok: false, reason: 'account' };
  }
  // A new link for an account THIS purchase made (she lost the first one): it may still choose a password, so it is not "existing".
  const ownAccount = !!row.user_id && row.user_id === acc.userId && !row.existing_user;
  const existing = acc.existing && !ownAccount;
  const updated = await d.repo.update(row.id, {
    status: 'granted', user_id: acc.userId, existing_user: existing, tenant_id: existing ? null : (acc.tenantId ?? row.tenant_id ?? null), granted_at: at,
    claim_hash: hashClaimToken(token), claimed_at: null, granted_by: i.adminId,
  });
  if (!updated) return { ok: false, reason: 'store' };
  const origin = i.origin.replace(/\/+$/, '');
  return { ok: true, purchaseId: row.id, existing, welcomeUrl: `${origin}${bookPath('/protocols/welcome', row.lang)}?p=${row.id}&k=${token}` };
}

export type { Notification };
