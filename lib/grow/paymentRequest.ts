// lib/grow/paymentRequest.ts
//
// A payment request: she sends a client a Grow payment link, for a DEPOSIT before the visit or for the FULL amount, and
// sends it herself from her own WhatsApp (a wa.me link; nothing is sent by Kalmea). The link is an ordinary Grow payment
// page on HER account (lib/grow/service.ts createCharge), so its status moves to "paid" the same way a cashier charge does,
// through Grow's callback, and the receipt is created the same way.
//
//   full     kind 'charge', description "בקשת תשלום · <note>". When paid: a receipt, nothing else.
//   deposit  kind 'deposit', description "מקדמה · בקשת תשלום · <note>". When paid: a receipt (the money came in, so it
//            is income now) AND the same amount as client credit (client_credits, source 'deposit_request'), which the
//            cashier deducts at the visit (app/GrowCashierCredit.jsx). So a ₪300 visit with a ₪100 deposit records ₪100 +
//            ₪200, never ₪400. The receipt is not tied to an appointment (the "מקדמה" prefix, see createReceiptFor).
//
// Pure helpers; the route is app/api/grow/payment-request.

import type { Lang } from '../i18n/core.ts';

export type RequestKind = 'full' | 'deposit';

export const REQUEST_FULL_PREFIX = 'בקשת תשלום';
export const REQUEST_DEPOSIT_PREFIX = 'מקדמה · בקשת תשלום';

const clean = (s: unknown, max: number) => String(s ?? '').replace(/[\u0000-\u001f<>"'`\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function isRequestKind(v: unknown): v is RequestKind {
  return v === 'full' || v === 'deposit';
}

/** What Grow's page and her payment list show. Grow refuses special characters, so the note is cleaned. */
export function requestDescription(kind: RequestKind, note?: string | null): string {
  const n = clean(note, 40);
  const head = kind === 'deposit' ? REQUEST_DEPOSIT_PREFIX : REQUEST_FULL_PREFIX;
  return n ? `${head} · ${n}` : head;
}

// The stored description went through growText (lib/grow/payload.ts), which turns every special character, the "·" included,
// into a space. Both sides are compared in that same cleaned form, or a paid deposit request is never recognised (and never
// becomes the client's credit). Found in the 2026-10-20 code audit.
const asStored = (s: unknown) => String(s ?? '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();

export function isDepositRequest(description: string | null | undefined): boolean {
  return asStored(description).startsWith(asStored(REQUEST_DEPOSIT_PREFIX));
}

export function isPaymentRequest(description: string | null | undefined): boolean {
  const d = asStored(description);
  return d.startsWith(asStored(REQUEST_FULL_PREFIX)) || d.startsWith(asStored(REQUEST_DEPOSIT_PREFIX));
}

/** The message she sends from her own WhatsApp: warm, short, the amount glued to the shekel sign. */
export function requestMessageHe(i: { clientName?: string | null; businessName?: string | null; amount: number; kind: RequestKind; url: string }): string {
  const first = clean(i.clientName, 40).split(' ')[0];
  const biz = clean(i.businessName, 60);
  const sum = `₪${Math.round(i.amount * 100) / 100}`;
  const what = i.kind === 'deposit' ? `מקדמה של ${sum} לשמירת התור` : `תשלום של ${sum}`;
  return [
    `היי${first ? ` ${first}` : ''} 🌸`,
    `${biz ? `כאן ${biz}. ` : ''}הנה קישור מאובטח ל${what}:`,
    i.url,
    'התשלום דרך Grow, ופרטי הכרטיס לא עוברים אליי.',
  ].join('\n');
}

/**
 * The same message in the business's language (settings.branding.language). Hebrew is requestMessageHe, byte for byte; Arabic
 * addresses her client in the feminine like the Hebrew, English is neutral.
 */
export function requestMessage(i: { clientName?: string | null; businessName?: string | null; amount: number; kind: RequestKind; url: string; lang?: Lang | null }): string {
  const lang = i.lang || 'he';
  if (lang === 'he') return requestMessageHe(i);
  const first = clean(i.clientName, 40).split(' ')[0];
  const biz = clean(i.businessName, 60);
  const sum = `₪${Math.round(i.amount * 100) / 100}`;
  if (lang === 'ar') {
    return [
      `مرحبا${first ? ` ${first}` : ''} 🌸`,
      `${biz ? `معك ${biz}. ` : ''}هذا رابط آمن ${i.kind === 'deposit' ? `لدفع عربون بقيمة ${sum} لتثبيت موعدك` : `لدفع ${sum}`}:`,
      i.url,
      'الدفع يتم عبر Grow، وتفاصيل بطاقتك لا تصلني.',
    ].join('\n');
  }
  return [
    `Hi${first ? ` ${first}` : ''} 🌸`,
    `${biz ? `This is ${biz}. ` : ''}Here is a secure link ${i.kind === 'deposit' ? `to pay a ${sum} deposit to hold your appointment` : `to pay ${sum}`}:`,
    i.url,
    'The payment goes through Grow, and your card details never reach me.',
  ].join('\n');
}

/** The wa.me link to her client, or null when the phone is not usable. */
export function requestWaLink(phone: string | null | undefined, message: string): string | null {
  const d = String(phone || '').replace(/\D/g, '');
  if (d.length < 9) return null;
  const intl = d.startsWith('0') ? `972${d.slice(1)}` : d;
  return `https://wa.me/${intl}?text=${encodeURIComponent(message)}`;
}

export const REQUEST_STATUS_HE: Record<string, string> = {
  created: 'ממתינה לתשלום',
  paid: 'שולמה',
  failed: 'לא הושלמה',
  cancelled: 'בוטלה',
  refunded: 'הוחזרה',
};
