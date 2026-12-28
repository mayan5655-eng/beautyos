// lib/grow/cancelFees.ts
//
// Cancellation fees and deposits on top of the Grow card payments, with every outside dependency injected (the database as a small repo, the
// Grow operations, the clock), so the whole life cycle is exercised in tests without a network or a database.
//
//   consent      at booking the client sees the policy and ticks a required box. What she agreed to is frozen per appointment (the text, the
//                mode, the amounts, when): a later change of policy never rewrites it.
//   saved_card   the client saves a card on Grow's hosted page (a token, NO charge). A late cancel or a no-show creates a PENDING fee item;
//                nothing is charged until the cosmetician taps "charge". Then the token is charged on HER Grow account, Grow issues the receipt,
//                and the payment is stored like any other Grow payment (client card, cashier history, revenue reports).
//   deposit      the client pays a deposit on Grow's page. Attended: the cashier deducts it. Late cancel or no-show: she keeps it.
//                Timely cancel (or one she makes herself): refunded through Grow or kept as client credit, per her setting.
//
// Money never passes through Kalmea; card numbers never touch it. Only Grow's token references are stored.
import type { SupabaseClient } from '@supabase/supabase-js';
import { classify, distanceSaleCancel, feeQuestionHe, snapshotOf, DEPOSIT_HOLD_MINUTES } from '../cancellationPolicy.ts';
import { isYomTov } from '../greetings/calendar.ts';
import type { CancelPolicy, ConsentSnapshot, Event, Verdict } from '../cancellationPolicy.ts';
import { minutesUntilSlot } from '../bookingPolicy.ts';
import { createCharge } from './service.ts';
import type { GrowRepo } from './service.ts';
import type { GrowOps } from './ops.ts';
import { chargeSavedCard } from './tokenCharge.ts';
import type { LedgerRepo, LedgerRow, SavedCard } from './tokenCharge.ts';
import { CARD_CONSENT_TEXT_HE, CARD_CONSENT_VERSION } from './tokenFlow.ts';
import type { CardTokenNotification } from './tokenFlow.ts';
import { growText } from './payload.ts';
import { walletLink } from './wallet.ts';
import { moneyAlert } from '../moneyAlert.js';

export type Account = { user_id: string; enabled: boolean };

export type ConsentRow = {
  id: string;
  tenant_id: string;
  appointment_id: string;
  client_id: string | null;
  client_name: string | null;
  mode: 'saved_card' | 'deposit';
  consented_at: string;
  token_id: string | null;
  status: 'awaiting_card' | 'card_saved' | 'awaiting_deposit' | 'deposit_paid' | 'step_failed' | 'hold_expired';
  /** Deposit mode: the booking is held as pending until this moment; unpaid by then it is released. Null otherwise and once paid. */
  hold_expires_at: string | null;
  snapshot: ConsentSnapshot;
  deposit_applied_receipt_id: string | null;
};

/** The saved card. token_ref holds the token ENCRYPTED when token_encrypted is true (every real token); only the mock tokens are stored plain. */
export type TokenRow = { id: string; tenant_id: string; client_id: string | null; appointment_id: string; token_ref: string; token_encrypted?: boolean; card_last4: string | null; card_brand: string | null };

/** The required tick on the booking page, as stored: the exact words, the client and the booking, the moment, and the Grow process that followed. */
export type CardConsentRow = {
  id: string;
  tenant_id: string;
  appointment_id: string;
  client_id: string | null;
  consent_text: string;
  consent_version: string;
  consented_at: string;
  mode: 'save_only' | 'charge_and_save';
  process_id: string | null;
  process_token: string | null;
  status: 'awaiting' | 'saved' | 'failed';
  token_id: string | null;
};

/**
 * deposit_duplicate (2026-12-15 audit): a SECOND paid deposit for a booking whose deposit was already paid (two payment pages, both
 * completed). It is refunded automatically, like a deposit_return, but has its own kind so the real deposit's own return (a timely
 * cancel later) is never blocked by it (cancellation_fee_items is unique on appointment_id + kind). The kind check allows it
 * (supabase/migrations/money-server-2026-12-15.sql, live). If the insert still fails (any reason), the extra payment is flagged
 * for her and the operator instead.
 */
export type FeeKind = 'late_cancel' | 'no_show' | 'deposit_return' | 'deposit_duplicate';
export type FeeStatus = 'pending' | 'charging' | 'charged' | 'waived' | 'retained' | 'refunded' | 'credited' | 'refund_failed' | 'voided';
export type FeeItem = {
  id: string;
  tenant_id: string;
  appointment_id: string;
  client_id: string | null;
  client_name: string | null;
  service: string | null;
  kind: FeeKind;
  amount: number;
  status: FeeStatus;
  grow_payment_id: string | null;
  receipt_id: string | null;
  error: string | null;
  created_at: string;
};

export type ApptRow = { id: string; tenant_id: string; client_id: string | null; client_phone?: string | null; name: string | null; service: string | null; date: string; start_minute: number | null; hour: number | null; price: number | string | null; confirmation_status: string | null };

export type PaymentRow = {
  id: string; tenant_id: string; status: string; amount: number; transaction_id: string | null; receipt_id: string | null; appointment_id: string | null;
  /** Read so an open wallet deposit link is handed back instead of a second one (freshDepositLink). */
  notify_token?: string | null; created_at?: string | null;
  /** When the callback marked it paid: the EARLIEST paid deposit of a booking is the one kept (getDepositPayment). */
  paid_at?: string | null;
};

export type CancelRepo = LedgerRepo & {
  getAccount(tenantId: string): Promise<Account | null>;
  getPolicy(tenantId: string): Promise<CancelPolicy | null>;
  savePolicy(tenantId: string, policy: CancelPolicy): Promise<void>;
  getAppointment(tenantId: string, appointmentId: string): Promise<ApptRow | null>;
  getConsent(tenantId: string, appointmentId: string): Promise<ConsentRow | null>;
  insertConsent(row: Omit<ConsentRow, 'id' | 'deposit_applied_receipt_id'>): Promise<ConsentRow>;
  updateConsent(id: string, patch: Partial<ConsentRow>): Promise<void>;
  /** `patch` only while the consent is still in `from`; true when THIS call changed it. Optional: older in-memory repos fall back to updateConsent. */
  updateConsentIf?(id: string, from: ConsentRow['status'], patch: Partial<ConsentRow>): Promise<boolean>;
  /** Deposit holds that ran out: consents still awaiting the deposit whose hold_expires_at is before `nowIso`. */
  listExpiredHolds(nowIso: string, tenantId?: string): Promise<ConsentRow[]>;
  /** pending -> cancelled (by the system) if the appointment is still pending; true when it was released. */
  releaseAppointment(tenantId: string, appointmentId: string): Promise<boolean>;
  /** Hold a booking the cosmetician made herself: confirmed or pending -> pending (never un-cancels). True when it is pending after the call. */
  holdAppointment(tenantId: string, appointmentId: string): Promise<boolean>;
  /** pending -> confirmed; true when it is confirmed after the call (already confirmed counts). */
  confirmAppointment(tenantId: string, appointmentId: string): Promise<boolean>;
  /** A released booking whose deposit arrived late: confirm it again if its slot is still free. */
  restoreAppointment(tenantId: string, appointmentId: string): Promise<'restored' | 'slot-taken' | 'missing'>;
  insertCardConsent(row: Omit<CardConsentRow, 'id'>): Promise<CardConsentRow>;
  /** The card consent whose Grow process is `processId` (the callback carries only the process id); null when there is none. */
  findCardConsentByProcess(processId: string): Promise<CardConsentRow | null>;
  /** The card consent of one booking (its deposit page saves the card too); null when the client gave none. */
  getCardConsent(tenantId: string, appointmentId: string): Promise<CardConsentRow | null>;
  updateCardConsent(id: string, patch: Partial<CardConsentRow>): Promise<void>;
  insertToken(row: Omit<TokenRow, 'id'>): Promise<TokenRow>;
  getToken(id: string): Promise<TokenRow | null>;
  /** Insert unless this appointment already has an item of this kind: returns null when it exists (detection is idempotent). */
  insertFeeIfAbsent(row: Omit<FeeItem, 'id' | 'created_at' | 'grow_payment_id' | 'receipt_id' | 'error'> & { grow_payment_id?: string | null }): Promise<FeeItem | null>;
  getFee(tenantId: string, feeId: string): Promise<FeeItem | null>;
  /** Move an item from one status to another only if it is still in `from`; null when it is not (two taps, or a second device). */
  transitionFee(tenantId: string, feeId: string, from: FeeStatus[], patch: Partial<FeeItem> & { status: FeeStatus }): Promise<FeeItem | null>;
  listFees(tenantId: string, filter: { status?: FeeStatus[]; appointmentId?: string; clientId?: string }): Promise<FeeItem[]>;
  /**
   * The deposit payment of an appointment (kind 'deposit'). When one or more are PAID, the earliest paid one (paid_at, then id): the deposit
   * the booking keeps, so a second paid page never hides the first from the cashier or from a refund. Otherwise the newest, whatever its
   * status (an open page, a cancelled one).
   */
  getDepositPayment(tenantId: string, appointmentId: string): Promise<PaymentRow | null>;
  /**
   * Compare-and-set: deposit_applied_receipt_id becomes `receiptId` only while it is still empty. True when THIS call set it. Optional so
   * older in-memory repos keep working (applyDeposit then falls back to a plain update).
   */
  claimDepositApplied?(tenantId: string, consentId: string, receiptId: string): Promise<boolean>;
  getPayment(tenantId: string, paymentId: string): Promise<PaymentRow | null>;
  markRefunded(paymentId: string, refundRef: string): Promise<void>;
  voidReceipt(tenantId: string, receiptId: string, reason: string): Promise<void>;
  addCredit(row: { tenant_id: string; client_id: string; amount: number; appointment_id: string | null; source: string }): Promise<void>;
  creditBalance(tenantId: string, clientId: string): Promise<number>;
  /** Mark credit as used, oldest first, up to `amount`; returns how much was really used. */
  useCredit(tenantId: string, clientId: string, amount: number, receiptId: string | null): Promise<number>;
};

export type Deps = {
  repo: CancelRepo;
  grow: GrowRepo;
  ops: GrowOps;
  /** Everything createCharge needs (platform credentials, fetch, public origin, token generator): used for the deposit payment page. */
  chargeDeps: Parameters<typeof createCharge>[1];
  /** Seals a card token before it is stored and opens it before it is charged (AES-256-GCM, like the other secrets). */
  seal?: { encrypt(plain: string): string; decrypt(sealed: string): string };
  /** Where Grow posts the token after the client types the card (our /api/grow/webhook). */
  notifyUrl?: string;
  /** Test hook: the identifier generator for token charges. */
  newChargeId?: () => number;
  /**
   * Booking deposits open on the wallet (lib/grow/wallet.ts depositsOnWallet: the wallet is configured and there is no GROW_PAGE_CODE).
   * The deposit link is then a Kalmea /pay/<token> page (card, Bit, Apple Pay, Google Pay); the wallet keeps no card, so no card-save
   * consent is recorded for it. Everything else (the policy consent, the 30-minute hold, the amount from the snapshot) is unchanged.
   */
  depositWallet?: boolean;
  /** Refunds of deposits paid on the wallet page: the wallet's own credentials (the token credentials belong to another page). */
  depositRefundOps?: GrowOps;
  now?: () => Date;
  /** The operator alert (lib/moneyAlert.js by default). Injected by tests. Never throws. */
  alert?: (code: string, message: string, details: Record<string, unknown>, opts?: { severity?: 'error' | 'warning'; key?: string }) => Promise<unknown>;
};

const clock = (d: Deps) => (d.now || (() => new Date()))();
const raise = async (d: Deps, code: string, message: string, details: Record<string, unknown>, opts?: { severity?: 'error' | 'warning'; key?: string }) => {
  try { await (d.alert || moneyAlert)(code, message, details, opts); } catch { /* an alert never fails the money path */ }
};
const round2 = (n: number) => Math.round(n * 100) / 100;
const startOf = (a: ApptRow): number | null => (a.start_minute != null ? Number(a.start_minute) : a.hour != null ? Number(a.hour) * 60 : null);
const priceOf = (a: ApptRow) => { const p = Number(a.price); return Number.isFinite(p) && p > 0 ? p : 0; };

/** The policy that applies to NEW bookings now: set to something other than off, and the business has Grow connected and switched on. */
export async function activePolicy(d: Deps, tenantId: string): Promise<CancelPolicy | null> {
  const [policy, account] = await Promise.all([d.repo.getPolicy(tenantId), d.repo.getAccount(tenantId)]);
  if (!policy || policy.mode === 'off') return null;
  if (!account || account.enabled !== true) return null;
  return policy;
}

// ── booking ──────────────────────────────────────────────────────────────────

export type BookingStep = { kind: 'saved_card' | 'deposit'; url: string | null; error?: string };

/**
 * Called by the public booking route AFTER the appointment exists. Stores what she agreed to, then opens the Grow page for the next step. The
 * booking stands whatever happens here: a failed Grow page leaves a consent marked step_failed, which the cosmetician can see.
 */
export async function recordConsentAndStart(
  d: Deps,
  i: { tenantId: string; appointmentId: string; clientId: string | null; clientName: string; phone: string; servicePrice: number; serviceName: string; policy: CancelPolicy; returnUrl: string; cardConsentText?: string; via?: 'booking_page' | 'owner' },
): Promise<{ consent: ConsentRow; step: BookingStep }> {
  const snapshot = snapshotOf(i.policy, i.servicePrice, i.via || 'booking_page');
  if (!snapshot) throw new Error('policy is off');
  const account = await d.repo.getAccount(i.tenantId);
  const nowD = clock(d);
  // Deposit mode with a real deposit: the booking is held as pending for 30 minutes (its slot stays blocked) and released if the deposit is not paid.
  const holds = snapshot.mode === 'deposit' && snapshot.deposit_amount > 0;
  let consent = await d.repo.insertConsent({
    tenant_id: i.tenantId, appointment_id: i.appointmentId, client_id: i.clientId, client_name: i.clientName,
    mode: snapshot.mode, consented_at: nowD.toISOString(), token_id: null,
    status: snapshot.mode === 'deposit' ? 'awaiting_deposit' : 'awaiting_card',
    hold_expires_at: holds ? new Date(nowD.getTime() + DEPOSIT_HOLD_MINUTES * 60000).toISOString() : null, snapshot,
  });

  // A held deposit whose page could not open stays 'awaiting_deposit' (round-2 audit 2026-11-16): the booking was saved as PENDING with no
  // confirmation sent, and 'step_failed' was a state nothing ever left, so the slot stayed blocked forever and the client believed she was
  // booked. Kept on hold, the client can press "pay" again (freshDepositLink reads this status), and the hold-release cron frees the slot
  // when the 30 minutes run out, exactly like an unpaid deposit. Everything else (saved card, nothing held) is step_failed as before.
  const fail = async (kind: BookingStep['kind'], error: string): Promise<{ consent: ConsentRow; step: BookingStep }> => {
    const status: ConsentRow['status'] = holds ? 'awaiting_deposit' : 'step_failed';
    await d.repo.updateConsent(consent.id, { status });
    consent = { ...consent, status };
    return { consent, step: { kind, url: null, error } };
  };
  if (!account || !account.enabled) return fail(snapshot.mode, 'not connected');

  if (snapshot.mode === 'saved_card') {
    const r = await d.ops.createTokenSession({ tenantId: i.tenantId, userId: account.user_id, appointmentId: i.appointmentId, returnUrl: i.returnUrl, mode: 'save_only', fullName: i.clientName, phone: i.phone, notifyUrl: d.notifyUrl });
    if (!r.ok) return fail('saved_card', r.error);
    // The tick she gave, with its exact words and the Grow process that follows (the callback finds this row by that process id).
    await d.repo.insertCardConsent({
      tenant_id: i.tenantId, appointment_id: i.appointmentId, client_id: i.clientId, consent_text: i.cardConsentText || CARD_CONSENT_TEXT_HE, consent_version: CARD_CONSENT_VERSION,
      consented_at: nowD.toISOString(), mode: 'save_only', process_id: r.processId || null, process_token: r.processToken || null, status: 'awaiting', token_id: null,
    });
    return { consent, step: { kind: 'saved_card', url: r.url } };
  }

  if (!(snapshot.deposit_amount > 0)) return fail('deposit', 'deposit amount is zero');
  // A deposit the CLIENT pays on the booking page also keeps her card (charge and save), under the same required tick as saved_card mode. A deposit the
  // cosmetician asked for herself (via 'owner') has no tick to give, so it saves nothing. A deposit on the wallet page keeps no card either.
  const wallet = d.depositWallet === true;
  const saveCard = !wallet && (i.via || 'booking_page') !== 'owner' && !!i.cardConsentText;
  const charge = await createCharge(
    { tenantId: i.tenantId, userId: account.user_id, amount: snapshot.deposit_amount, description: `מקדמה ל${i.serviceName || 'טיפול'}`, clientName: i.clientName, phone: i.phone, clientId: i.clientId, appointmentId: i.appointmentId, kind: 'deposit', returnUrl: i.returnUrl, saveCard, wallet, origin: (i.via || 'booking_page') === 'owner' ? 'owner_deposit' : 'booking_deposit' },
    d.chargeDeps,
  );
  if (!charge.ok) return fail('deposit', charge.message);
  if (saveCard) {
    await d.repo.insertCardConsent({
      tenant_id: i.tenantId, appointment_id: i.appointmentId, client_id: i.clientId, consent_text: i.cardConsentText || CARD_CONSENT_TEXT_HE, consent_version: CARD_CONSENT_VERSION,
      consented_at: nowD.toISOString(), mode: 'charge_and_save', process_id: null, process_token: null, status: 'awaiting', token_id: null,
    });
  }
  return { consent, step: { kind: 'deposit', url: charge.url } };
}

export type OwnerDepositResult =
  | { ok: true; url: string; amount: number; minutes: number; clientName: string; phone: string }
  | { ok: false; code: 'not-deposit' | 'no-appointment' | 'exists' | 'no-phone' | 'zero' | 'step-failed'; error: string };

/**
 * A booking the cosmetician made herself in the calendar, with "request deposit" on: the same 30-minute pending hold as a public booking, and the
 * Grow payment link for her to send the client (a wa.me link in the app). The agreement is recorded as asked by the owner (snapshot.via = 'owner'),
 * so every refund, keep and credit rule applies exactly as for a deposit taken on the booking page.
 */
export async function requestDepositForAppointment(d: Deps, i: { tenantId: string; appointmentId: string; returnUrl: string }): Promise<OwnerDepositResult> {
  const policy = await activePolicy(d, i.tenantId);
  if (!policy || policy.mode !== 'deposit') return { ok: false, code: 'not-deposit', error: 'מצב המקדמה לא פעיל' };
  const appt = await d.repo.getAppointment(i.tenantId, i.appointmentId);
  if (!appt) return { ok: false, code: 'no-appointment', error: 'התור לא נמצא' };
  if (await d.repo.getConsent(i.tenantId, i.appointmentId)) return { ok: false, code: 'exists', error: 'כבר נשלחה בקשת מקדמה לתור הזה' };
  const phone = String(appt.client_phone || '').trim();
  if (!phone) return { ok: false, code: 'no-phone', error: 'צריך מספר נייד של הלקוחה כדי לשלוח לה את קישור התשלום' };
  const price = priceOf(appt);
  const r = await recordConsentAndStart(d, { tenantId: i.tenantId, appointmentId: i.appointmentId, clientId: appt.client_id, clientName: appt.name || '', phone, servicePrice: price, serviceName: appt.service || '', policy, returnUrl: i.returnUrl, via: 'owner' });
  if (!r.step.url) return { ok: false, code: r.consent.snapshot.deposit_amount > 0 ? 'step-failed' : 'zero', error: 'לא הצלחנו לפתוח דף תשלום, נסי שוב' };
  await d.repo.holdAppointment(i.tenantId, i.appointmentId);
  return { ok: true, url: r.step.url, amount: r.consent.snapshot.deposit_amount, minutes: DEPOSIT_HOLD_MINUTES, clientName: appt.name || '', phone };
}

/**
 * The client presses "pay the deposit" on the booking page. Grow's page link lasts about 10 minutes while the hold lasts 30, so each press opens a NEW
 * deposit page for the same agreement (amount from the stored snapshot, never from the browser), and only while the hold is still open.
 */
export async function freshDepositLink(
  d: Deps,
  i: { tenantId: string; appointmentId: string; returnUrl: string },
): Promise<{ ok: true; url: string } | { ok: false; code: 'none' | 'paid' | 'expired' | 'step-failed'; error: string }> {
  const consent = await d.repo.getConsent(i.tenantId, i.appointmentId);
  if (!consent || consent.mode !== 'deposit') return { ok: false, code: 'none', error: 'לא נמצאה מקדמה לתור הזה' };
  if (consent.status === 'deposit_paid') return { ok: false, code: 'paid', error: 'המקדמה כבר שולמה. התור שלך מאושר.' };
  const holdEnds = consent.hold_expires_at ? new Date(consent.hold_expires_at).getTime() : NaN;
  if (consent.status !== 'awaiting_deposit' || !(holdEnds > clock(d).getTime())) return { ok: false, code: 'expired', error: 'הזמן לתשלום המקדמה עבר והתור שוחרר. אפשר לקבוע תור חדש.' };
  const [account, appt] = await Promise.all([d.repo.getAccount(i.tenantId), d.repo.getAppointment(i.tenantId, i.appointmentId)]);
  if (!account || !account.enabled || !appt || appt.confirmation_status === 'cancelled') return { ok: false, code: 'none', error: 'התשלום לא זמין כרגע' };
  const amount = consent.snapshot.deposit_amount;
  if (!(amount > 0)) return { ok: false, code: 'none', error: 'לא נמצאה מקדמה לתור הזה' };
  const wallet = d.depositWallet === true;
  // A deposit already paid whose callback is still being processed (the consent still says awaiting): never a second page for it
  // (2026-12-15 audit: two completed pages = the deposit taken twice). getDepositPayment returns a paid one first.
  const open = await d.repo.getDepositPayment(i.tenantId, i.appointmentId);
  if (open && open.status === 'paid') return { ok: false, code: 'paid', error: 'המקדמה כבר שולמה. התור שלך מאושר.' };
  if (wallet) {
    // The wallet link lives 24 hours (the hold ends it sooner), so an open one for this deposit is handed back: two open links for one
    // deposit could both be paid. The release cron closes it when the hold ends.
    if (open && open.status === 'created' && open.notify_token && round2(Number(open.amount)) === round2(amount)) {
      return { ok: true, url: walletLink(d.chargeDeps.appUrl, String(open.notify_token)) };
    }
  }
  // Card mode: Grow's page URL is not stored, so an open card page cannot be handed back; a fresh one is opened (it lasts ~10 minutes).
  // If the client completes both, onDepositPaid refunds the second one automatically (or flags it for her).
  // The card-save tick was given (and stored) with the first page; a fresh page keeps the same choice. The wallet keeps no card.
  const saveCard = !wallet && (consent.snapshot.via || 'booking_page') !== 'owner';
  const charge = await createCharge(
    { tenantId: i.tenantId, userId: account.user_id, amount, description: `מקדמה ל${appt.service || 'טיפול'}`, clientName: appt.name || consent.client_name || '', phone: String(appt.client_phone || ''), clientId: consent.client_id, appointmentId: i.appointmentId, kind: 'deposit', returnUrl: i.returnUrl, saveCard, wallet, origin: (consent.snapshot.via || 'booking_page') === 'owner' ? 'owner_deposit' : 'booking_deposit' },
    d.chargeDeps,
  );
  if (!charge.ok) return { ok: false, code: 'step-failed', error: 'לא הצלחנו לפתוח את דף התשלום, נסי שוב' };
  return { ok: true, url: charge.url };
}

/**
 * The client presses "save the card" on the booking page. Like the deposit page, Grow's card page (createPaymentProcess) lasts about 10 minutes, so
 * a later press opens a NEW save-only page for the same booking. The card-save tick she gave is one row per booking (grow_card_consents is unique
 * on the booking): its process id moves to the new page, so the callback of the new page finds it. Also the way back when the first page never opened.
 */
export async function freshCardLink(
  d: Deps,
  i: { tenantId: string; appointmentId: string; returnUrl: string },
): Promise<{ ok: true; url: string } | { ok: false; code: 'none' | 'saved' | 'step-failed'; error: string }> {
  const consent = await d.repo.getConsent(i.tenantId, i.appointmentId);
  if (!consent || consent.mode !== 'saved_card') return { ok: false, code: 'none', error: 'לא נמצאה שמירת כרטיס לתור הזה' };
  const card = await d.repo.getCardConsent(i.tenantId, i.appointmentId);
  if (consent.status === 'card_saved' || consent.token_id || card?.status === 'saved') return { ok: false, code: 'saved', error: 'הכרטיס כבר נשמר. התור שלך קבוע.' };
  const [account, appt] = await Promise.all([d.repo.getAccount(i.tenantId), d.repo.getAppointment(i.tenantId, i.appointmentId)]);
  if (!account || !account.enabled || !appt || appt.confirmation_status === 'cancelled') return { ok: false, code: 'none', error: 'שמירת הכרטיס לא זמינה כרגע' };
  const r = await d.ops.createTokenSession({ tenantId: i.tenantId, userId: account.user_id, appointmentId: i.appointmentId, returnUrl: i.returnUrl, mode: 'save_only', fullName: appt.name || consent.client_name || '', phone: String(appt.client_phone || ''), notifyUrl: d.notifyUrl });
  if (!r.ok) return { ok: false, code: 'step-failed', error: 'לא הצלחנו לפתוח את הדף המאובטח, נסי שוב' };
  if (card) {
    await d.repo.updateCardConsent(card.id, { process_id: r.processId || null, process_token: r.processToken || null, status: 'awaiting' });
  } else {
    // The first page never opened, so its tick was not stored yet; the booking page does not book in this mode without it.
    await d.repo.insertCardConsent({
      tenant_id: i.tenantId, appointment_id: i.appointmentId, client_id: consent.client_id, consent_text: CARD_CONSENT_TEXT_HE, consent_version: CARD_CONSENT_VERSION,
      consented_at: consent.consented_at, mode: 'save_only', process_id: r.processId || null, process_token: r.processToken || null, status: 'awaiting', token_id: null,
    });
  }
  if (consent.status === 'step_failed') await d.repo.updateConsent(consent.id, { status: 'awaiting_card' });
  return { ok: true, url: r.url };
}

/** A card was saved on Grow's hosted page. Stores the token reference and links it to the booking. Idempotent for the same token. */
export async function saveToken(d: Deps, i: { tenantId: string; appointmentId: string; tokenRef: string; last4?: string; brand?: string; fromDeposit?: boolean }): Promise<{ ok: boolean; tokenId?: string }> {
  const consent = await d.repo.getConsent(i.tenantId, i.appointmentId);
  if (!consent || (consent.mode !== 'saved_card' && !(i.fromDeposit && consent.mode === 'deposit'))) return { ok: false };
  if (consent.token_id) return { ok: true, tokenId: consent.token_id };
  // The token is stored sealed, bound to THIS business and THIS booking's client (from the consent row we wrote, never from the request).
  const sealed = d.seal ? d.seal.encrypt(i.tokenRef) : i.tokenRef;
  const token = await d.repo.insertToken({
    tenant_id: i.tenantId, client_id: consent.client_id, appointment_id: i.appointmentId, token_ref: sealed, token_encrypted: !!d.seal,
    card_last4: i.last4 || null, card_brand: i.brand || null,
  });
  // In deposit mode the booking's own status (awaiting / paid deposit) must not change: only the card is linked.
  await d.repo.updateConsent(consent.id, consent.mode === 'saved_card' ? { token_id: token.id, status: 'card_saved' } : { token_id: token.id });
  return { ok: true, tokenId: token.id };
}

/**
 * A deposit that was paid on a charge-and-save page: the notification carries the card token (the first transaction of that token). Stored sealed for
 * the business and client of THAT booking, but only when the client gave the card-save tick for it (a card consent in charge_and_save mode).
 */
export async function onDepositCardToken(d: Deps, n: CardTokenNotification, p: { tenant_id: string; appointment_id: string | null }): Promise<TokenCallbackResult> {
  if (!p.appointment_id) return { status: 'unknown-process' };
  const consent = await d.repo.getCardConsent(p.tenant_id, p.appointment_id);
  if (!consent || consent.mode !== 'charge_and_save') return { status: 'unknown-process' };
  if (consent.status === 'saved') return { status: 'already-saved' };
  try {
    const saved = await saveToken(d, { tenantId: consent.tenant_id, appointmentId: consent.appointment_id, tokenRef: n.cardToken, last4: n.last4, brand: n.brand, fromDeposit: true });
    if (!saved.ok) { await d.repo.updateCardConsent(consent.id, { status: 'failed' }); return { status: 'failed' }; }
    await d.repo.updateCardConsent(consent.id, { status: 'saved', token_id: saved.tokenId || null });
    return { status: 'saved' };
  } catch (e) {
    console.error('[grow-token] could not store the deposit card token:', (e as Error)?.message);
    return { status: 'failed' };
  }
}

export type TokenCallbackResult = { status: 'saved' | 'already-saved' | 'unknown-process' | 'mismatch' | 'failed' };

/**
 * Grow's callback after the client typed the card on the hosted page: the first transaction of a token. Trusted only when the process id is
 * one we opened (grow_card_consents) AND the tenant and booking we echoed in cField2 / cField1 are the ones on that row. Stores the sealed token
 * for that row's business and client, then acknowledges with approveTransaction (needed for the first transaction of a token only).
 */
export async function onCardTokenNotification(d: Deps, n: CardTokenNotification, approve?: () => Promise<void>): Promise<TokenCallbackResult> {
  const consent = await d.repo.findCardConsentByProcess(n.processId);
  if (!consent) return { status: 'unknown-process' };
  const tenantRef = consent.tenant_id.replace(/[^0-9a-zA-Z]/g, '').toLowerCase();
  const apptRef = growText(String(consent.appointment_id).replace(/-/g, ''), 60);
  if ((n.tenantRef && n.tenantRef !== tenantRef) || (n.appointmentRef && n.appointmentRef !== apptRef)) return { status: 'mismatch' };
  if (consent.status === 'saved') { if (approve) await approve().catch(() => {}); return { status: 'already-saved' }; }
  try {
    const saved = await saveToken(d, { tenantId: consent.tenant_id, appointmentId: consent.appointment_id, tokenRef: n.cardToken, last4: n.last4, brand: n.brand });
    if (!saved.ok) { await d.repo.updateCardConsent(consent.id, { status: 'failed' }); return { status: 'failed' }; }
    await d.repo.updateCardConsent(consent.id, { status: 'saved', token_id: saved.tokenId || null });
  } catch (e) {
    console.error('[grow-token] could not store the card token:', (e as Error)?.message);
    return { status: 'failed' };
  }
  if (approve) await approve().catch((e) => console.warn('[grow-token] approveTransaction failed:', (e as Error)?.message));
  return { status: 'saved' };
}

/** Opens a stored token for use. Null when it cannot be opened (sealed but no key): the charge then does not happen. */
function openCard(d: Deps, t: TokenRow): SavedCard | null {
  try {
    const token = t.token_encrypted ? (d.seal ? d.seal.decrypt(t.token_ref) : '') : t.token_ref;
    return token ? { id: t.id, tenant_id: t.tenant_id, client_id: t.client_id, token } : null;
  } catch {
    return null;
  }
}

// ── detection ────────────────────────────────────────────────────────────────

export type DetectEvent = Event | 'restore';
export type DetectResult =
  | { status: 'no-policy' | 'no-card' | 'no-deposit' | 'timely' | 'zero' | 'exists' | 'not-cancelled' }
  | { status: 'pending'; item: FeeItem }
  | { status: 'retained' | 'refunded' | 'credited' | 'refund_failed'; item: FeeItem }
  | { status: 'restored'; voided: number };

/**
 * An appointment was cancelled (by the client's link or by her) or marked no-show. Decides, from what the client AGREED TO (the stored snapshot,
 * not today's policy), whether a fee is owed. A fee never becomes a charge here: it becomes a pending item that waits for her tap.
 * `restore` (she undid the cancel or the no-show) voids what is still waiting.
 */
export async function detect(d: Deps, i: { tenantId: string; appointmentId: string; event: DetectEvent; actor: 'client' | 'owner' }): Promise<DetectResult> {
  if (i.event === 'restore') {
    const open = await d.repo.listFees(i.tenantId, { appointmentId: i.appointmentId, status: ['pending'] });
    let n = 0;
    for (const f of open) if (await d.repo.transitionFee(i.tenantId, f.id, ['pending'], { status: 'voided' })) n++;
    return { status: 'restored', voided: n };
  }

  const consent = await d.repo.getConsent(i.tenantId, i.appointmentId);
  if (!consent) return { status: 'no-policy' };
  const appt = await d.repo.getAppointment(i.tenantId, i.appointmentId);
  if (!appt) return { status: 'no-policy' };
  if (i.event === 'cancel' && appt.confirmation_status !== 'cancelled') return { status: 'not-cancelled' };

  const snap = consent.snapshot;
  const start = startOf(appt);
  const minutes = start === null ? null : minutesUntilSlot(appt.date, start, clock(d));
  let verdict: Verdict = classify(i.event, minutes, snap.window_hours);
  // A deposit is her client's money: when SHE cancels, it goes back whatever the window says.
  if (snap.mode === 'deposit' && i.event === 'cancel' && i.actor === 'owner') verdict = 'timely';
  // The client's legal right on an online booking (lib/cancellationPolicy.ts distanceSaleCancel): no fee, and money back, not credit.
  const lawful = i.event === 'cancel' && snap.via !== 'owner'
    && distanceSaleCancel({ bookedAt: consent.consented_at, cancelledAt: clock(d), apptDay: appt.date, isRestDay: isYomTov });
  if (lawful) verdict = 'timely';

  const base = { tenant_id: i.tenantId, appointment_id: i.appointmentId, client_id: appt.client_id, client_name: appt.name, service: appt.service };

  if (snap.mode === 'saved_card') {
    if (verdict === 'timely') return { status: 'timely' };
    if (!consent.token_id) return { status: 'no-card' };
    const amount = verdict === 'no_show' ? snap.noshow_fee_amount : snap.late_fee_amount;
    if (!(amount > 0)) return { status: 'zero' };
    const item = await d.repo.insertFeeIfAbsent({ ...base, kind: verdict === 'no_show' ? 'no_show' : 'late_cancel', amount, status: 'pending' });
    return item ? { status: 'pending', item } : { status: 'exists' };
  }

  // deposit
  const dep = await d.repo.getDepositPayment(i.tenantId, i.appointmentId);
  if (!dep || dep.status !== 'paid') return { status: 'no-deposit' };
  const amount = round2(Number(dep.amount));
  if (verdict !== 'timely') {
    const item = await d.repo.insertFeeIfAbsent({ ...base, kind: verdict === 'no_show' ? 'no_show' : 'late_cancel', amount, status: 'retained' });
    return item ? { status: 'retained', item } : { status: 'exists' };
  }
  return returnDeposit(d, i.tenantId, consent, dep, base, amount, lawful);
}

async function returnDeposit(d: Deps, tenantId: string, consent: ConsentRow, dep: PaymentRow, base: Omit<FeeItem, 'id' | 'created_at' | 'grow_payment_id' | 'receipt_id' | 'error' | 'kind' | 'amount' | 'status'>, amount: number, moneyBack = false): Promise<DetectResult> {
  const item = await d.repo.insertFeeIfAbsent({ ...base, kind: 'deposit_return', amount, status: 'refund_failed', grow_payment_id: dep.id });
  if (!item) return { status: 'exists' };

  if (consent.snapshot.timely_cancel === 'credit' && base.client_id && !moneyBack) {
    await d.repo.addCredit({ tenant_id: tenantId, client_id: base.client_id, amount, appointment_id: base.appointment_id, source: 'deposit_timely_cancel' });
    const done = await d.repo.transitionFee(tenantId, item.id, ['refund_failed'], { status: 'credited', grow_payment_id: dep.id });
    return { status: 'credited', item: done || item };
  }
  return doRefund(d, tenantId, item, dep);
}

async function doRefund(d: Deps, tenantId: string, item: FeeItem, dep: PaymentRow, voidReason = 'מקדמה הוחזרה ללקוחה (ביטול בזמן)'): Promise<DetectResult> {
  const account = await d.repo.getAccount(tenantId);
  if (!account || !dep.transaction_id) {
    await d.repo.transitionFee(tenantId, item.id, ['refund_failed'], { status: 'refund_failed', error: 'no Grow transaction to refund' });
    return { status: 'refund_failed', item: { ...item, error: 'no Grow transaction to refund' } };
  }
  // The claim, as for a fee charge: exactly one caller may send this refund to Grow. A second tap, or the same retry from another
  // device, finds it already 'charging' and stops. (Grow's live refund call has no idempotency key, so this is the only guard.)
  const claimed = await d.repo.transitionFee(tenantId, item.id, ['refund_failed'], { status: 'charging', error: null });
  if (!claimed) return { status: 'exists' };
  const r = await (d.depositRefundOps || d.ops).refund({ userId: account.user_id, transactionId: dep.transaction_id, amount: Number(dep.amount), idempotencyKey: `refund:${item.id}` });
  if (!r.ok) {
    if (r.code === 'unreachable') {
      // No answer: the money may already be on its way back. Never retried automatically, and the button stays away until a person
      // checks Grow's dashboard (the item stays 'charging' with this note).
      await d.repo.transitionFee(tenantId, item.id, ['charging'], { status: 'charging', error: 'unknown: no answer from Grow, check the dashboard before retrying' });
      console.warn('[grow] deposit refund outcome unknown for payment', dep.id);
      return { status: 'refund_failed', item: { ...item, error: 'unknown' } };
    }
    await d.repo.transitionFee(tenantId, item.id, ['charging'], { status: 'refund_failed', error: r.error.slice(0, 160) });
    console.warn('[grow] deposit refund failed for payment', dep.id, r.code);
    return { status: 'refund_failed', item: { ...item, error: r.error } };
  }
  await d.repo.markRefunded(dep.id, r.refundId);
  // The deposit receipt no longer stands: the money went back, so it leaves her takings through the normal void.
  if (dep.receipt_id) await d.repo.voidReceipt(tenantId, dep.receipt_id, voidReason).catch((e) => console.warn('[grow] void of the refunded deposit receipt failed:', (e as Error)?.message));
  const done = await d.repo.transitionFee(tenantId, item.id, ['charging'], { status: 'refunded', grow_payment_id: dep.id });
  return { status: 'refunded', item: done || item };
}

/** Retry a refund that failed (the cosmetician taps "try again"). */
export async function retryRefund(d: Deps, tenantId: string, feeId: string): Promise<{ ok: boolean; error?: string }> {
  const item = await d.repo.getFee(tenantId, feeId);
  if (!item || (item.kind !== 'deposit_return' && item.kind !== 'deposit_duplicate') || item.status !== 'refund_failed') return { ok: false, error: 'nothing to retry' };
  // The item names its own payment (since 2026-12-15): a duplicate deposit is refunded, never the deposit the booking keeps.
  const dep = item.grow_payment_id ? await d.repo.getPayment(tenantId, item.grow_payment_id) : item.kind === 'deposit_return' ? await d.repo.getDepositPayment(tenantId, item.appointment_id) : null;
  if (dep && dep.status !== 'paid') return { ok: false, error: 'not paid' };
  if (!dep) return { ok: false, error: 'no deposit' };
  const r = await doRefund(d, tenantId, item, dep, item.kind === 'deposit_duplicate' ? DUPLICATE_VOID_HE : undefined);
  return r.status === 'refunded' ? { ok: true } : { ok: false, error: 'refund failed' };
}

// ── her tap ──────────────────────────────────────────────────────────────────

export type DecideResult =
  | { ok: true; status: 'charged' | 'waived'; receiptId?: string | null }
  | { ok: false; code: 'gone' | 'no-card' | 'declined' | 'not-connected'; error: string };

export async function decide(d: Deps, i: { tenantId: string; feeId: string; decision: 'charge' | 'waive' }): Promise<DecideResult> {
  const item = await d.repo.getFee(i.tenantId, i.feeId);
  if (!item || item.status !== 'pending') return { ok: false, code: 'gone', error: 'הבקשה כבר טופלה' };

  if (i.decision === 'waive') {
    const done = await d.repo.transitionFee(i.tenantId, i.feeId, ['pending'], { status: 'waived' });
    return done ? { ok: true, status: 'waived' } : { ok: false, code: 'gone', error: 'הבקשה כבר טופלה' };
  }

  // The claim: exactly one tap can charge. A second one, or the same tap from another device, finds it already 'charging'.
  const claimed = await d.repo.transitionFee(i.tenantId, i.feeId, ['pending'], { status: 'charging' });
  if (!claimed) return { ok: false, code: 'gone', error: 'הבקשה כבר טופלה' };
  const back = async (error: string) => { await d.repo.transitionFee(i.tenantId, i.feeId, ['charging'], { status: 'pending', error: error.slice(0, 160) }); };

  const [account, consent] = await Promise.all([d.repo.getAccount(i.tenantId), d.repo.getConsent(i.tenantId, item.appointment_id)]);
  if (!account || !account.enabled) { await back('not connected'); return { ok: false, code: 'not-connected', error: 'כדי לחייב צריך שחיבור ה-Grow יהיה פעיל' }; }
  const token = consent?.token_id ? await d.repo.getToken(consent.token_id) : null;
  if (!token) { await back('no saved card'); return { ok: false, code: 'no-card', error: 'אין כרטיס שמור ללקוחה הזו' }; }
  const card = openCard(d, token);
  if (!card) { await back('card cannot be opened'); return { ok: false, code: 'no-card', error: 'אין כרטיס שמור ללקוחה הזו' }; }
  // The client comes from the appointment in OUR database; the saved card must belong to this business and this very client.
  const appt = await d.repo.getAppointment(i.tenantId, item.appointment_id);

  const label = item.kind === 'no_show' ? 'אי הגעה' : 'ביטול מאוחר';
  const payment = await d.grow.insertPayment({
    tenant_id: i.tenantId, status: 'created', amount: item.amount, kind: 'fee', origin: 'cancel_fee', description: `${label}${item.service ? ` - ${item.service}` : ''}`.slice(0, 100),
    client_id: item.client_id, client_name: item.client_name, appointment_id: item.appointment_id, notify_token: d.chargeDeps.newToken(),
  });

  const r = await chargeSavedCard({ ops: d.ops, ledger: d.repo, newId: d.newChargeId }, {
    tenantId: i.tenantId, clientId: appt?.client_id ?? null, appointmentId: item.appointment_id, card, userId: account.user_id, amount: item.amount,
    description: `${label}${item.service ? ` - ${item.service}` : ''}`.slice(0, 100), purpose: 'fee', feeItemId: item.id,
    fullName: item.client_name || appt?.name || '', phone: String(appt?.client_phone || ''),
  });
  if (!r.ok) {
    await d.grow.updatePayment(payment.id, { status: 'failed', error: r.error.slice(0, 120) });
    console.warn('[grow] fee charge not completed for item', item.id, r.code);
    if (r.code === 'unknown') {
      // Grow may or may not have taken the money. The item stays "charging" so a second tap cannot charge twice; she checks Grow first.
      await d.repo.transitionFee(i.tenantId, i.feeId, ['charging'], { status: 'charging', error: 'check-grow' });
      return { ok: false, code: 'declined', error: 'לא הצלחנו לוודא אם החיוב עבר. בדקי ב-Grow לפני שמנסים שוב, כדי שלא יחויב פעמיים.' };
    }
    await back(r.error);
    if (r.code === 'wrong-owner') return { ok: false, code: 'no-card', error: 'הכרטיס השמור לא שייך ללקוחה של התור הזה, ולכן לא חויב.' };
    return { ok: false, code: 'declined', error: 'החיוב לא עבר. הכרטיס סורב או שיש תקלה, אפשר לנסות שוב או לוותר.' };
  }

  const now = clock(d).toISOString();
  await d.grow.markPaid(payment.id, { status: 'paid', paid_at: now, transaction_id: r.transactionId, transaction_token: r.transactionToken || null, asmachta: r.asmachta || null, updated_at: now });
  let receiptId: string | null = null;
  try {
    const receipt = await d.grow.insertReceipt({
      tenant_id: i.tenantId, client_id: item.client_id, client_name: item.client_name || 'לקוחה', appointment_id: item.appointment_id,
      service: `${label}${item.service ? ` - ${item.service}` : ''}`, amount: item.amount, payment_method: 'אשראי',
      note: `חיוב ${label} בכרטיס שמור דרך Grow (אסמכתא ${r.asmachta || r.transactionId})`, items: '[]', discount: 0, tip: 0, legal_provider: 'grow',
    });
    receiptId = receipt.id;
    await d.grow.updatePayment(payment.id, { receipt_id: receipt.id });
    if (r.invoiceUrl) { await d.grow.updatePayment(payment.id, { invoice_url: r.invoiceUrl }); await d.grow.setReceiptDocument(receipt.id, r.invoiceUrl, r.invoiceNumber); }
  } catch (e) {
    // The money was taken and is recorded on the payment; only the receipt row failed. The item still ends as charged, with the error visible.
    console.error('[grow] fee receipt creation failed for payment', payment.id, (e as Error)?.message);
  }
  await d.repo.transitionFee(i.tenantId, i.feeId, ['charging'], { status: 'charged', grow_payment_id: payment.id, receipt_id: receiptId, error: null });
  return { ok: true, status: 'charged', receiptId };
}

// ── deposit holds ────────────────────────────────────────────────────────────

/**
 * Whether a booking deposit may still be paid: its consent is awaiting the deposit and the 30-minute hold has not run out. The wallet
 * page (/pay/<token>) asks this before opening Grow, so a slot that was released (or is about to be) is never paid for.
 */
export function depositHoldOpen(consent: Pick<ConsentRow, 'mode' | 'status' | 'hold_expires_at'> | null, now: Date): boolean {
  if (!consent || consent.mode !== 'deposit' || consent.status !== 'awaiting_deposit') return false;
  const ends = consent.hold_expires_at ? new Date(consent.hold_expires_at).getTime() : NaN;
  return ends > now.getTime();
}

/**
 * Releases the bookings whose 30-minute deposit hold ran out: the appointment is cancelled (by the system), so its slot is free again, the unpaid
 * payment page is closed, and the consent is marked. A deposit that was paid in the meantime confirms the booking instead. Safe to run often
 * and from several places at once (the cron, the booking route and the availability route all call it); each release is a conditional update.
 */
// onReleased (optional): told about each appointment this released, so the freed slot can go to the waiting list
// (lib/waitlistRuntime.js). Called after the release is committed; whatever it does or throws never changes the release.
export async function releaseExpiredHolds(d: Deps, tenantId?: string, onReleased?: (tenantId: string, appointmentId: string) => unknown): Promise<{ released: number; confirmed: number; errors: number }> {
  const out = { released: 0, confirmed: 0, errors: 0 };
  const expired = await d.repo.listExpiredHolds(clock(d).toISOString(), tenantId);
  for (const c of expired) {
    // One bad row must not stop every other business's holds from being released (the loop used to throw out on the first error,
    // so the 5-minute cron failed for everyone, every run). Each hold is its own try; the caller is told how many failed.
    try {
      const released = await releaseOneHold(d, c, out);
      if (released && onReleased) { try { await onReleased(c.tenant_id, c.appointment_id); } catch (e) { console.warn('[grow] after-release hook failed', (e as Error)?.message); } }
    } catch (e) {
      out.errors++;
      console.error('[grow] releasing hold failed for consent', c.id, (e as Error)?.message);
    }
  }
  return out;
}

async function releaseOneHold(d: Deps, c: ConsentRow, out: { released: number; confirmed: number; errors: number }): Promise<boolean> {
  {
    const dep = await d.repo.getDepositPayment(c.tenant_id, c.appointment_id);
    if (dep && dep.status === 'paid') {
      // Paid just before the hold ran out: the callback may not have been processed yet. Confirm now.
      await d.repo.confirmAppointment(c.tenant_id, c.appointment_id);
      await d.repo.updateConsent(c.id, { status: 'deposit_paid', hold_expires_at: null });
      out.confirmed++;
      return false;
    }
    // The open page is closed FIRST, and only while it is still open (2026-12-27 audit HI-06): a client paying in the last seconds can
    // be marked paid by the callback between the read above and this write. The old plain update then overwrote 'paid' with
    // 'cancelled' and the consent with 'hold_expired': the money taken, the till charging again, the deposit out of the books.
    // A page paid after it is closed here goes through markPaid's late path (restore, or refund when the slot is gone), as before.
    if (dep && dep.status === 'created') {
      const patch = { status: 'cancelled', error: 'deposit hold expired', updated_at: clock(d).toISOString() };
      const closed = d.grow.cancelIfCreated ? await d.grow.cancelIfCreated(dep.id, patch) : (await d.grow.updatePayment(dep.id, patch), true);
      if (!closed) {
        // Paid in between: the callback confirms it; nothing is released here.
        const now = await d.repo.getDepositPayment(c.tenant_id, c.appointment_id);
        if (now && now.status === 'paid') {
          await d.repo.confirmAppointment(c.tenant_id, c.appointment_id);
          if (d.repo.updateConsentIf) await d.repo.updateConsentIf(c.id, 'awaiting_deposit', { status: 'deposit_paid', hold_expires_at: null });
          out.confirmed++;
        }
        return false;
      }
    }
    const released = await d.repo.releaseAppointment(c.tenant_id, c.appointment_id);
    if (released) out.released++;
    // Only a consent still waiting for the deposit expires: one the paid callback already moved on is left as it is.
    if (d.repo.updateConsentIf) await d.repo.updateConsentIf(c.id, 'awaiting_deposit', { status: 'hold_expired', hold_expires_at: null });
    else await d.repo.updateConsent(c.id, { status: 'hold_expired', hold_expires_at: null });
    return released;
  }
}

export type DepositPaidResult =
  | { outcome: 'confirmed' | 'restored'; appointmentId: string }
  | { outcome: 'refunded' | 'refund_failed'; appointmentId: string }
  /** A second paid deposit for a booking that already had one: refunded automatically when possible, otherwise flagged. No message. */
  | { outcome: 'duplicate'; appointmentId: string; refunded: boolean }
  | { outcome: 'none' };

/** The void reason of the receipt of a duplicate deposit that went back (it leaves her takings). */
export const DUPLICATE_VOID_HE = 'מקדמה כפולה הוחזרה ללקוחה';

/**
 * A deposit payment came back paid (the Grow callback). A paid deposit CONFIRMS the booking. If the hold had already run out and the slot is still
 * free, the booking is restored. If the slot was taken in the meantime the client's deposit is returned automatically, so she is never left
 * paying for a slot that is not hers.
 *
 * 2026-12-15 audit: a booking can have two paid deposits (two payment pages, both completed). The deposit the booking KEEPS is the earliest
 * paid one (getDepositPayment); any other paid one is a duplicate: it confirms nothing, sends no second confirmation, and is refunded
 * automatically (its own fee item, kind deposit_duplicate) or, when that cannot be done, flagged on the payment and alerted.
 */
export async function onDepositPaid(d: Deps, i: { tenantId: string; appointmentId: string | null; paymentId: string }): Promise<DepositPaidResult> {
  if (!i.appointmentId) return { outcome: 'none' };
  const consent = await d.repo.getConsent(i.tenantId, i.appointmentId);
  if (!consent || consent.mode !== 'deposit') return { outcome: 'none' };

  const kept = await d.repo.getDepositPayment(i.tenantId, i.appointmentId);
  if (kept && kept.status === 'paid' && String(kept.id) !== String(i.paymentId)) {
    const dup = await d.repo.getPayment(i.tenantId, i.paymentId);
    if (dup && dup.status === 'paid') return refundExtraDeposit(d, i.tenantId, consent, dup, kept.id);
  }

  if (consent.status === 'hold_expired') {
    const r = await d.repo.restoreAppointment(i.tenantId, i.appointmentId);
    if (r === 'restored') {
      await d.repo.updateConsent(consent.id, { status: 'deposit_paid', hold_expires_at: null });
      return { outcome: 'restored', appointmentId: i.appointmentId };
    }
    if (r === 'slot-taken') return returnUnwantedDeposit(d, i, consent);
    return { outcome: 'none' };
  }

  const confirmed = await d.repo.confirmAppointment(i.tenantId, i.appointmentId);
  await d.repo.updateConsent(consent.id, { status: 'deposit_paid', hold_expires_at: null });
  // Paid for a booking that is no longer there (2026-11-18 audit): she cancelled it during the hold, or the hold was being released
  // at that moment, while the client's payment page was still open. No "you're booked" message, and the money goes back.
  if (!confirmed) return returnUnwantedDeposit(d, i, consent);
  return { outcome: 'confirmed', appointmentId: i.appointmentId };
}

/** The slot is not hers (taken, or the booking is gone): this deposit goes back. A deposit_return already used up is handled as an extra one. */
async function returnUnwantedDeposit(d: Deps, i: { tenantId: string; appointmentId: string | null; paymentId: string }, consent: ConsentRow): Promise<DepositPaidResult> {
  const appointmentId = String(i.appointmentId);
  const dep = await d.repo.getPayment(i.tenantId, i.paymentId);
  const appt = await d.repo.getAppointment(i.tenantId, appointmentId);
  if (!dep) return { outcome: 'none' };
  const item = await d.repo.insertFeeIfAbsent({ tenant_id: i.tenantId, appointment_id: appointmentId, client_id: consent.client_id, client_name: consent.client_name, service: appt?.service ?? null, kind: 'deposit_return', amount: round2(Number(dep.amount)), status: 'refund_failed', grow_payment_id: dep.id });
  // This booking's deposit_return is already used (an earlier payment of it went back): this one must not be kept silently either.
  if (!item) return refundExtraDeposit(d, i.tenantId, consent, dep, null);
  const res = await doRefund(d, i.tenantId, item, dep);
  return { outcome: res.status === 'refunded' ? 'refunded' : 'refund_failed', appointmentId };
}

/**
 * An extra paid deposit (a second page completed, or a late payment whose return slot is used). Refunded through the same claimed path as
 * any deposit return, under its own kind; when no item can be written (the pending SQL has not run, or a third payment) or the refund does
 * not go through, the payment is flagged and the operator alerted, so it is never kept silently.
 */
async function refundExtraDeposit(d: Deps, tenantId: string, consent: ConsentRow, dup: PaymentRow, keptId: string | null): Promise<DepositPaidResult> {
  const appointmentId = consent.appointment_id;
  const details = { tenantId, appointmentId, paymentId: dup.id, keptPaymentId: keptId };
  console.warn('[grow] extra paid deposit for appointment', appointmentId, 'payment', dup.id, 'kept', keptId);
  let item: FeeItem | null = null;
  let why = 'exists';
  try {
    const appt = await d.repo.getAppointment(tenantId, appointmentId);
    item = await d.repo.insertFeeIfAbsent({ tenant_id: tenantId, appointment_id: appointmentId, client_id: consent.client_id, client_name: consent.client_name, service: appt?.service ?? null, kind: 'deposit_duplicate', amount: round2(Number(dup.amount)), status: 'refund_failed', grow_payment_id: dup.id });
  } catch (e) {
    why = (e as Error)?.message || 'insert failed';
  }
  if (item) {
    const res = await doRefund(d, tenantId, item, dup, DUPLICATE_VOID_HE);
    if (res.status === 'refunded') {
      await raise(d, 'grow:duplicate-deposit', 'a booking deposit was paid twice; the extra payment was refunded automatically', details, { severity: 'warning', key: String(dup.id) });
      return { outcome: 'duplicate', appointmentId, refunded: true };
    }
    // Refused or unanswered: the item stays in her list ("ההחזר לא עבר", retry) or as "check Grow" for an unknown outcome.
    await raise(d, 'grow:duplicate-deposit', 'a booking deposit was paid twice and the automatic refund of the extra payment did not complete: check Grow', details, { key: String(dup.id) });
    return { outcome: 'duplicate', appointmentId, refunded: false };
  }
  // Nothing to track it with: mark the payment itself (her Grow card shows it) and alert, never silence.
  try { await d.grow.updatePayment(dup.id, { error: `duplicate_deposit:${keptId || ''}`.slice(0, 120) }); } catch { /* the alert below stays */ }
  await raise(d, 'grow:duplicate-deposit', `a booking deposit was paid twice and the extra payment could NOT be refunded automatically (${why.slice(0, 80)}): refund it from Grow`, details, { key: String(dup.id) });
  return { outcome: 'duplicate', appointmentId, refunded: false };
}

// ── cashier: deposit and credit ──────────────────────────────────────────────

/** What the cashier should deduct for this appointment: the deposit she already received, if it was not used yet. */
export async function depositForCashier(d: Deps, tenantId: string, appointmentId: string): Promise<{ amount: number; paymentId: string } | null> {
  const consent = await d.repo.getConsent(tenantId, appointmentId);
  if (!consent || consent.mode !== 'deposit' || consent.deposit_applied_receipt_id) return null;
  const dep = await d.repo.getDepositPayment(tenantId, appointmentId);
  if (!dep || dep.status !== 'paid') return null;
  return { amount: round2(Number(dep.amount)), paymentId: dep.id };
}

/** The receipt that used the deposit: remembered, so it is deducted once. Anything above the visit's total becomes client credit. */
export async function applyDeposit(d: Deps, i: { tenantId: string; appointmentId: string; receiptId: string; used: number }): Promise<void> {
  const consent = await d.repo.getConsent(i.tenantId, i.appointmentId);
  if (!consent || consent.deposit_applied_receipt_id) return;
  // Compare-and-set (2026-12-15 audit): two calls at once (two devices, a retried request, the server and the browser for a Grow link)
  // both passed the read above; only the one that really sets the receipt adds the leftover credit.
  if (d.repo.claimDepositApplied) {
    if (!(await d.repo.claimDepositApplied(i.tenantId, consent.id, i.receiptId))) return;
  } else {
    await d.repo.updateConsent(consent.id, { deposit_applied_receipt_id: i.receiptId });
  }
  const dep = await d.repo.getDepositPayment(i.tenantId, i.appointmentId);
  const left = dep ? round2(Number(dep.amount) - i.used) : 0;
  if (left > 0 && consent.client_id) await d.repo.addCredit({ tenant_id: i.tenantId, client_id: consent.client_id, amount: left, appointment_id: i.appointmentId, source: 'deposit_leftover' });
}

export const feeQuestion = (f: Pick<FeeItem, 'kind' | 'amount' | 'client_name'>) => (f.kind === 'deposit_return' || f.kind === 'deposit_duplicate' ? '' : feeQuestionHe(f.kind, f.amount, f.client_name || ''));

// ── the real database ────────────────────────────────────────────────────────

const isNum = (v: unknown) => Number(v);
const fee = (r: Record<string, unknown>): FeeItem => ({ ...(r as unknown as FeeItem), amount: isNum(r.amount) });
const consentOf = (r: Record<string, unknown>): ConsentRow => r as unknown as ConsentRow;
const fail = (e: { message?: string } | null, what: string): never => { throw new Error(`${what}: ${e?.message || 'failed'}`); };

/** Of a booking's deposit rows (newest first): the earliest PAID one (the deposit the booking keeps), else the newest. Exported for tests. */
export function pickDeposit(rowsNewestFirst: PaymentRow[]): PaymentRow | null {
  const paid = rowsNewestFirst.filter((r) => r.status === 'paid');
  if (paid.length) {
    const at = (r: PaymentRow) => { const t = Date.parse(String(r.paid_at || r.created_at || '')); return Number.isFinite(t) ? t : Infinity; };
    return [...paid].sort((a, b) => at(a) - at(b) || String(a.id).localeCompare(String(b.id)))[0];
  }
  return rowsNewestFirst[0] || null;
}

export function supabaseCancelRepo(db: SupabaseClient, sanitize: (raw: unknown) => CancelPolicy): CancelRepo {
  return {
    async getAccount(tenantId) {
      const { data, error } = await db.from('grow_accounts').select('user_id, enabled').eq('tenant_id', tenantId).maybeSingle();
      if (error) fail(error, 'getAccount');
      return (data || null) as Account | null;
    },
    async getPolicy(tenantId) {
      const { data, error } = await db.from('grow_cancel_policies').select('policy').eq('tenant_id', tenantId).maybeSingle();
      if (error) fail(error, 'getPolicy');
      return data ? sanitize(data.policy) : null;
    },
    async savePolicy(tenantId, policy) {
      const { error } = await db.from('grow_cancel_policies').upsert({ tenant_id: tenantId, policy, updated_at: new Date().toISOString() }, { onConflict: 'tenant_id' });
      if (error) fail(error, 'savePolicy');
    },
    async getAppointment(tenantId, appointmentId) {
      const { data, error } = await db.from('appointments').select('id, tenant_id, client_id, client_phone, name, service, date, start_minute, hour, price, confirmation_status').eq('id', appointmentId).eq('tenant_id', tenantId).maybeSingle();
      if (error) fail(error, 'getAppointment');
      return (data || null) as ApptRow | null;
    },
    async getConsent(tenantId, appointmentId) {
      const { data, error } = await db.from('appointment_policy_consents').select('*').eq('tenant_id', tenantId).eq('appointment_id', appointmentId).maybeSingle();
      if (error) fail(error, 'getConsent');
      return data ? consentOf(data) : null;
    },
    async insertConsent(row) {
      const { data, error } = await db.from('appointment_policy_consents').insert(row).select('*').single();
      if (error || !data) fail(error, 'insertConsent');
      return consentOf(data as Record<string, unknown>);
    },
    async updateConsent(id, patch) {
      const { error } = await db.from('appointment_policy_consents').update(patch).eq('id', id);
      if (error) fail(error, 'updateConsent');
    },
    async updateConsentIf(id, from, patch) {
      const { data, error } = await db.from('appointment_policy_consents').update(patch).eq('id', id).eq('status', from).select('id');
      if (error) fail(error, 'updateConsentIf');
      return !!(data && data.length);
    },
    async listExpiredHolds(nowIso, tenantId) {
      let q = db.from('appointment_policy_consents').select('*').eq('status', 'awaiting_deposit').lt('hold_expires_at', nowIso).limit(200);
      if (tenantId) q = q.eq('tenant_id', tenantId);
      const { data, error } = await q;
      if (error) fail(error, 'listExpiredHolds');
      return (data || []).map(consentOf);
    },
    async releaseAppointment(tenantId, appointmentId) {
      const patch = { confirmation_status: 'cancelled', cancelled_at: new Date().toISOString(), cancelled_by: 'system_hold' };
      let res = await db.from('appointments').update(patch).eq('id', appointmentId).eq('tenant_id', tenantId).eq('confirmation_status', 'pending').select('id');
      if (res.error && /cancelled_at|cancelled_by|schema cache|does not exist/i.test(res.error.message || '')) {
        // NOT dead code (checked live 2026-12-26): the columns exist, but appointments_cancelled_by_check allows only 'business' and
        // 'client', so 'system_hold' is refused (23514, the message names cancelled_by) and EVERY hold release lands here, without the
        // audit pair. Release without them rather than keep the slot blocked; widening the check is a separate migration.
        res = await db.from('appointments').update({ confirmation_status: 'cancelled' }).eq('id', appointmentId).eq('tenant_id', tenantId).eq('confirmation_status', 'pending').select('id');
      }
      if (res.error) fail(res.error, 'releaseAppointment');
      return !!(res.data && res.data.length);
    },
    async holdAppointment(tenantId, appointmentId) {
      const { data, error } = await db.from('appointments').update({ confirmation_status: 'pending' }).eq('id', appointmentId).eq('tenant_id', tenantId).neq('confirmation_status', 'cancelled').select('id');
      if (error) fail(error, 'holdAppointment');
      return !!(data && data.length);
    },
    async confirmAppointment(tenantId, appointmentId) {
      const { data, error } = await db.from('appointments').update({ confirmation_status: 'confirmed' }).eq('id', appointmentId).eq('tenant_id', tenantId).in('confirmation_status', ['pending', 'confirmed']).select('id');
      if (error) fail(error, 'confirmAppointment');
      return !!(data && data.length);
    },
    async restoreAppointment(tenantId, appointmentId) {
      const { data: a, error } = await db.from('appointments').select('id, date, start_minute, hour, duration, confirmation_status').eq('id', appointmentId).eq('tenant_id', tenantId).maybeSingle();
      if (error) fail(error, 'restoreAppointment');
      if (!a) return 'missing';
      if (a.confirmation_status !== 'cancelled') return 'restored';
      const start = a.start_minute != null ? Number(a.start_minute) : Number(a.hour) * 60;
      const end = start + (Number(a.duration) || 60);
      const { data: others, error: e2 } = await db.from('appointments').select('id, start_minute, hour, duration').eq('tenant_id', tenantId).eq('date', a.date).neq('confirmation_status', 'cancelled').neq('id', appointmentId);
      if (e2) fail(e2, 'restoreAppointment');
      const clash = (others || []).some((o) => { const s = o.start_minute != null ? Number(o.start_minute) : Number(o.hour) * 60; return s < end && start < s + (Number(o.duration) || 60); });
      if (clash) return 'slot-taken';
      const { error: e3 } = await db.from('appointments').update({ confirmation_status: 'confirmed' }).eq('id', appointmentId).eq('tenant_id', tenantId).eq('confirmation_status', 'cancelled');
      if (e3) fail(e3, 'restoreAppointment');
      return 'restored';
    },
    async insertCardConsent(row) {
      const { data, error } = await db.from('grow_card_consents').upsert(row, { onConflict: 'tenant_id,appointment_id' }).select('*').single();
      if (error || !data) fail(error, 'insertCardConsent');
      return data as unknown as CardConsentRow;
    },
    async findCardConsentByProcess(processId) {
      const { data, error } = await db.from('grow_card_consents').select('*').eq('process_id', processId).limit(2);
      if (error) fail(error, 'findCardConsentByProcess');
      return data && data.length === 1 ? (data[0] as unknown as CardConsentRow) : null;
    },
    async getCardConsent(tenantId, appointmentId) {
      const { data, error } = await db.from('grow_card_consents').select('*').eq('tenant_id', tenantId).eq('appointment_id', appointmentId).maybeSingle();
      if (error) fail(error, 'getCardConsent');
      return (data || null) as unknown as CardConsentRow | null;
    },
    async updateCardConsent(id, patch) {
      const { error } = await db.from('grow_card_consents').update(patch).eq('id', id);
      if (error) fail(error, 'updateCardConsent');
    },
    async insertCharge(row) {
      const { data, error } = await db.from('grow_token_charges').insert(row).select('*').single();
      if (error) { if (error.code === '23505') return null; fail(error, 'insertCharge'); }
      return data ? ({ ...(data as Record<string, unknown>), amount: Number((data as { amount: unknown }).amount), unique_identifier: Number((data as { unique_identifier: unknown }).unique_identifier) } as unknown as LedgerRow) : null;
    },
    async updateCharge(id, patch) {
      const { error } = await db.from('grow_token_charges').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id);
      if (error) fail(error, 'updateCharge');
    },
    async insertToken(row) {
      const { data, error } = await db.from('grow_card_tokens').insert(row).select('*').single();
      if (error || !data) fail(error, 'insertToken');
      return data as unknown as TokenRow;
    },
    async getToken(id) {
      const { data, error } = await db.from('grow_card_tokens').select('*').eq('id', id).maybeSingle();
      if (error) fail(error, 'getToken');
      return (data || null) as TokenRow | null;
    },
    async insertFeeIfAbsent(row) {
      const { data, error } = await db.from('cancellation_fee_items').insert(row).select('*').single();
      if (error) { if (error.code === '23505') return null; fail(error, 'insertFee'); }
      return data ? fee(data as Record<string, unknown>) : null;
    },
    async getFee(tenantId, feeId) {
      const { data, error } = await db.from('cancellation_fee_items').select('*').eq('id', feeId).eq('tenant_id', tenantId).maybeSingle();
      if (error) fail(error, 'getFee');
      return data ? fee(data as Record<string, unknown>) : null;
    },
    async transitionFee(tenantId, feeId, from, patch) {
      const { data, error } = await db.from('cancellation_fee_items').update({ ...patch, decided_at: new Date().toISOString() }).eq('id', feeId).eq('tenant_id', tenantId).in('status', from).select('*');
      if (error) fail(error, 'transitionFee');
      return data && data[0] ? fee(data[0] as Record<string, unknown>) : null;
    },
    async listFees(tenantId, f) {
      let q = db.from('cancellation_fee_items').select('*').eq('tenant_id', tenantId).order('created_at', { ascending: false }).limit(100);
      if (f.status) q = q.in('status', f.status);
      if (f.appointmentId) q = q.eq('appointment_id', f.appointmentId);
      if (f.clientId) q = q.eq('client_id', f.clientId);
      const { data, error } = await q;
      if (error) fail(error, 'listFees');
      return (data || []).map((r) => fee(r as Record<string, unknown>));
    },
    async getDepositPayment(tenantId, appointmentId) {
      const { data, error } = await db.from('grow_payments').select('id, tenant_id, status, amount, transaction_id, receipt_id, appointment_id, notify_token, created_at, paid_at').eq('tenant_id', tenantId).eq('appointment_id', appointmentId).eq('kind', 'deposit').order('created_at', { ascending: false }).limit(20);
      if (error) fail(error, 'getDepositPayment');
      const rows = (data || []).map((r) => ({ ...r, amount: isNum(r.amount) } as PaymentRow));
      return pickDeposit(rows);
    },
    async claimDepositApplied(tenantId, consentId, receiptId) {
      const { data, error } = await db.from('appointment_policy_consents').update({ deposit_applied_receipt_id: receiptId }).eq('id', consentId).eq('tenant_id', tenantId).is('deposit_applied_receipt_id', null).select('id');
      if (error) fail(error, 'claimDepositApplied');
      return !!(data && data.length);
    },
    async getPayment(tenantId, paymentId) {
      const { data, error } = await db.from('grow_payments').select('id, tenant_id, status, amount, transaction_id, receipt_id, appointment_id').eq('id', paymentId).eq('tenant_id', tenantId).maybeSingle();
      if (error) fail(error, 'getPayment');
      return data ? ({ ...data, amount: isNum(data.amount) } as PaymentRow) : null;
    },
    async markRefunded(paymentId, refundRef) {
      const { error } = await db.from('grow_payments').update({ status: 'refunded', refund_ref: refundRef, refunded_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq('id', paymentId);
      if (error) fail(error, 'markRefunded');
    },
    async voidReceipt(tenantId, receiptId, reason) {
      const { error } = await db.from('receipt_voids').insert({ receipt_id: receiptId, tenant_id: tenantId, reason });
      if (error) fail(error, 'voidReceipt');
    },
    async addCredit(row) {
      const { error } = await db.from('client_credits').insert(row);
      if (error) fail(error, 'addCredit');
    },
    async creditBalance(tenantId, clientId) {
      const { data, error } = await db.from('client_credits').select('amount').eq('tenant_id', tenantId).eq('client_id', clientId).is('used_at', null);
      if (error) fail(error, 'creditBalance');
      return round2((data || []).reduce((s, r) => s + Number(r.amount), 0));
    },
    async useCredit(tenantId, clientId, amount, receiptId) {
      // Once per receipt: a retried request for the same receipt reports what was already used and uses nothing more.
      const prior = await db.from('client_credits').select('amount').eq('tenant_id', tenantId).eq('client_id', clientId).eq('used_receipt_id', receiptId).not('used_at', 'is', null);
      if (prior.error) fail(prior.error, 'useCredit');
      if (prior.data && prior.data.length) return round2(prior.data.reduce((s, r) => s + Number(r.amount), 0));
      const { data, error } = await db.from('client_credits').select('id, amount').eq('tenant_id', tenantId).eq('client_id', clientId).is('used_at', null).order('created_at', { ascending: true });
      if (error) fail(error, 'useCredit');
      let left = amount, used = 0;
      for (const c of data || []) {
        if (left <= 0) break;
        const a = Number(c.amount);
        const now = new Date().toISOString();
        // Every write is compare-and-set (still unused AND still this amount) and checks that it changed a row: another device
        // that used this credit a moment earlier makes the write change nothing, and that credit is skipped instead of used twice
        // (2026-10-20 audit).
        if (a > left) {
          // Only part of this credit is needed: the rest stays available as a smaller credit, the used part is recorded on its own.
          const { data: u1, error: e1 } = await db.from('client_credits').update({ amount: round2(a - left) }).eq('id', c.id).is('used_at', null).eq('amount', c.amount).select('id');
          if (e1) fail(e1, 'useCredit');
          if (!u1 || !u1.length) continue;
          const { error: e2 } = await db.from('client_credits').insert({ tenant_id: tenantId, client_id: clientId, amount: round2(left), source: 'split_used', used_at: now, used_receipt_id: receiptId });
          if (e2) fail(e2, 'useCredit');
          used += left; left = 0;
        } else {
          const { data: u3, error: e3 } = await db.from('client_credits').update({ used_at: now, used_receipt_id: receiptId }).eq('id', c.id).is('used_at', null).select('id');
          if (e3) fail(e3, 'useCredit');
          if (!u3 || !u3.length) continue;
          used += a; left -= a;
        }
      }
      return round2(used);
    },
  };
}
