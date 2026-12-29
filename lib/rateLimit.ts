// lib/rateLimit.ts
//
// Abuse caps for the unauthenticated endpoints.
//
// Three routes accept a `tenantId` straight out of the request body and run on
// the service-role key, which bypasses RLS:
//
//   /api/book-appointment  - writes appointments into any tenant
//   /api/skin-scan/send    - writes a lead AND sends WhatsApp on that tenant's
//                            paid Green API quota
//   /api/skin-scan/lead    - writes a lead into any tenant
//
// None of them can be authenticated: real clients use them anonymously, from a
// link in an Instagram bio. So the exposure is not "who is calling" but "how
// often", and that is what this file bounds. Without it, one script can fill a
// beta user's calendar with junk appointments and burn her WhatsApp credit
// before she notices.
//
// TWO KEYS, BOTH NEEDED:
//   per-IP     stops one caller hammering one salon.
//   per-tenant stops a distributed caller, and is also the cap that actually
//              protects her WhatsApp balance - that bill is per tenant, not per
//              attacker.
//
// ── Shared across instances (audit 2026-12-27, MD-03) ─────────────────────────
// On Vercel each serverless instance has its own memory, so an in-memory Map alone caps at `limit x warm instances`.
// Every hit is now ALSO counted in Postgres (public.rate_limit_counters, atomic increment in rate_limit_hit(),
// supabase/migrations/rate_limit_counters_2026-12-27.sql, service role only), and the total every instance has counted
// is folded back into this instance's bucket.
//
// The API stays synchronous (dozens of routes call it before reading a body, and none of them await it), so the shared
// count is write-behind: the request that hits is decided on the local bucket at once, the RPC runs after it (kept
// alive past the response with next/server after()), and its answer raises the local count for the NEXT request on this
// instance. So a distributed flood is refused one request later than a local one, never missed for a whole window.
//
// Fails toward the old behaviour, never toward an outage: no service key / a test environment -> memory only; an RPC
// that errors (the migration not run yet, the database busy) switches the shared counter off for a few minutes and the
// Map keeps counting alone. Keys are hashed before they leave the process, so no IP or phone is stored.

import { createHash } from 'node:crypto';
// next/server.js, not next/server: the test runner loads this file in plain Node, which needs the file name (no exports map).
import { after } from 'next/server.js';
import { createClient } from '@supabase/supabase-js';

export type RateRule = { limit: number; windowMs: number };

type Bucket = { count: number; resetAt: number; blocked?: boolean };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/**
 * Every limit and every user-facing sentence, in one reviewable place.
 *
 * The numbers are set against what a REAL client does, not against a round
 * number. A woman booking an appointment submits once; she submits again only
 * if her slot was taken while she was choosing. A woman using the skin scanner
 * sends her report once - the page already blocks a second send. Anything well
 * past that is not a customer.
 */
export const RATE_POLICIES = {
  'book-appointment': {
    // 8 in 10 minutes from one device AT ONE BUSINESS (the key carries the business id, checkIpLimit's scopeId): room to lose the
    // slot race several times over and still succeed, nowhere near enough to fill a day. Unrelated clients behind one carrier
    // address (CGNAT) booking at different businesses no longer share this bucket; 'book-appointment-ip-global' is the looser
    // cap on the address itself.
    perIp: { limit: 8, windowMs: 10 * MINUTE },
    // SUCCESSFUL public bookings into one business in ten minutes (checkTenantBudget before, recordTenantHit after the insert):
    // a slot-taken retry never spends it, so a promo that sends many clients at once is not refused for their lost races. An
    // attacker making real bookings is still stopped here. 40 is a very busy promo launch; 12 refused real clients.
    perTenant: { limit: 40, windowMs: 10 * MINUTE },
    ipMessage: (m: string) =>
      `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}, או להתקשר לעסק ולקבוע טלפונית.`,
    tenantMessage: (m: string) =>
      `יומן ההזמנות של העסק עמוס כרגע בבקשות. אפשר לנסות שוב ${m}, או ליצור קשר עם העסק ישירות.`,
  },

  // The address itself, across every business (checked before the body is read, so a flood is refused unparsed). Loose on
  // purpose: Israeli carriers put many unrelated clients behind one address; the tight cap is per address AND business above.
  'book-appointment-ip-global': {
    perIp: { limit: 40, windowMs: 10 * MINUTE },
    perTenant: { limit: 40, windowMs: 10 * MINUTE },
    ipMessage: (m: string) =>
      `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}, או להתקשר לעסק ולקבוע טלפונית.`,
    tenantMessage: (m: string) =>
      `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}, או להתקשר לעסק ולקבוע טלפונית.`,
  },

  // Paying for a visit just booked (app/api/grow/booking-pay): each press opens a Grow page. A client retrying a few times is fine;
  // a stream of presses is not.
  'booking-pay': {
    perIp: { limit: 6, windowMs: 10 * MINUTE },
    perTenant: { limit: 30, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות תשלום מהמכשיר הזה. אפשר לנסות שוב ${m}, או לשלם בעסק.`,
    tenantMessage: (m: string) => `יש כרגע עומס בבקשות תשלום לעסק. אפשר לנסות שוב ${m}, או לשלם בעסק.`,
  },

  // Her personal PDF copy of "512 פרוטוקולים" (app/api/protocol-book/pdf): each request builds a stamped copy of a large file.
  'book-pdf': {
    perIp: { limit: 12, windowMs: 60 * MINUTE },
    perTenant: { limit: 1000, windowMs: 60 * MINUTE },
    ipMessage: (m: string) => `הורדת יותר מדי פעמים מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `הורדת יותר מדי פעמים. אפשר לנסות שוב ${m}.`,
  },

  // "512 פרוטוקולים" sold on its own (app/api/book-sale/start, /claim): each press opens a Grow page or tries a password link.
  'book-sale': {
    perIp: { limit: 8, windowMs: 10 * MINUTE },
    perTenant: { limit: 1000, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `יש כרגע עומס. אפשר לנסות שוב ${m}.`,
  },

  // Buying a gift voucher on her public page (app/api/vouchers/buy): each press opens a Grow payment page. A buyer retrying is fine.
  'voucher-buy': {
    perIp: { limit: 6, windowMs: 10 * MINUTE },
    perTenant: { limit: 30, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}, או לפנות לעסק ישירות.`,
    tenantMessage: (m: string) => `יש כרגע עומס בבקשות לעסק. אפשר לנסות שוב ${m}, או לפנות לעסק ישירות.`,
  },

  // The public voucher page and its polling (app/api/vouchers/public). Read only, by a 192-bit token: this only stops a scanner.
  'voucher-view': {
    perIp: { limit: 120, windowMs: 10 * MINUTE },
    perTenant: { limit: 600, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `יש כרגע עומס. אפשר לנסות שוב ${m}.`,
  },

  // Her own catalog saves (app/api/products create/update, signed in). Generous: this only stops a runaway loop from her browser.
  'product-write': {
    perIp: { limit: 120, windowMs: 10 * MINUTE },
    perTenant: { limit: 120, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשמרו הרבה שינויים ברצף. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשמרו הרבה שינויים ברצף. אפשר לנסות שוב ${m}.`,
  },

  // The products she recommends, on the public skin-scan result (app/api/products/public). Read only, display fields only.
  'products-view': {
    perIp: { limit: 60, windowMs: 10 * MINUTE },
    perTenant: { limit: 300, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `יש כרגע עומס. אפשר לנסות שוב ${m}.`,
  },

  // Looking a voucher up by its code at HER till (app/api/vouchers, signed in). A code is 8 characters (~40 bits) and only ever
  // searched inside her own business; this caps guessing even from her own account: a real till types a handful of codes a day.
  'voucher-lookup': {
    perIp: { limit: 30, windowMs: 10 * MINUTE },
    perTenant: { limit: 40, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נבדקו הרבה קודים ברצף. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נבדקו הרבה קודים ברצף. אפשר לנסות שוב ${m}.`,
  },

  // Voice in the PUBLIC DEMO (lib/ai/demoPolicy.ts): every visitor is the same signed-in demo user, so the caller's address is the only way to
  // tell one visitor from another, and the tenant cap bounds them all. The daily dollar cap is the real wall; this keeps one visitor from
  // using the whole day's allowance in a minute.
  'voice-intent-demo': {
    perIp: { limit: 6, windowMs: 10 * MINUTE },
    perTenant: { limit: 40, windowMs: 10 * MINUTE },
    ipMessage: (m: string) =>
      `נשלחו כבר כמה פקודות קוליות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) =>
      `הדמו עמוס כרגע בפקודות קוליות. אפשר לנסות שוב ${m}.`,
  },

  // Public "join the waiting list" on her booking page (app/api/waitlist/join). One entry per phone and
  // treatment is enforced in the route; these stop a script filling her list. perTenant is also the per-phone cap.
  'waitlist-join': {
    perIp: { limit: 5, windowMs: HOUR },
    perTenant: { limit: 20, windowMs: HOUR },
    ipMessage: (m: string) =>
      `נשלחו כבר כמה בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}, או לשלוח הודעה לעסק.`,
    tenantMessage: (m: string) =>
      `רשימת ההמתנה של העסק מקבלת הרבה בקשות כרגע. אפשר לנסות שוב ${m}, או לשלוח הודעה לעסק.`,
  },

  // The same public booking route, over an HOUR. The ten-minute caps above stop a burst; these stop a slow script that stays just
  // under them all day. perIp: one device. perTenant is reused as the PER-PHONE cap (checkPhoneLimit): one woman is not booking
  // more than a handful of times an hour, and a script filling a calendar with one number is exactly what this refuses.
  'book-appointment-hourly': {
    perIp: { limit: 12, windowMs: HOUR },
    perTenant: { limit: 5, windowMs: HOUR },
    ipMessage: (m: string) =>
      `נשלחו יותר מדי בקשות לקביעת תור מהמכשיר הזה בשעה האחרונה. אפשר לנסות שוב ${m}, או להתקשר לעסק ולקבוע טלפונית.`,
    tenantMessage: (m: string) =>
      `כבר נשלחו כמה בקשות לקביעת תור למספר הטלפון הזה. אפשר לנסות שוב ${m}, או להתקשר לעסק ולקבוע טלפונית.`,
  },

  // The expensive one: every accepted call sends two WhatsApp messages on the
  // tenant's paid quota. Tightest limits of the three.
  // The ANALYSIS call itself - the expensive one. It was the only skin-scan
  // route with no limit at all, while its two cheaper siblings below both had
  // one: a public, unauthenticated endpoint that calls Claude with an image and
  // max_tokens 3000, at roughly $0.0135 a go.
  //
  // 8 per 10 minutes, NOT the 3 its siblings use, and the difference is
  // deliberate. A client who dislikes her first selfie retakes it two or three
  // times, which is normal use and must not be refused. More importantly
  // Israeli mobile carriers sit behind CGNAT, so unrelated clients share a
  // public IP - as do several clients on the salon's own WiFi at an event. A
  // tight per-IP number would block real clients long before it inconvenienced
  // a script.
  //
  // This is a speed bump, not the cap: `buckets` is an in-memory Map, so on
  // serverless each instance has its own and the effective limit is 8 x
  // instances. The hard ceiling is the monthly quota in lib/skinScanQuota.ts.
  'skin-scan': {
    perIp: { limit: 8, windowMs: 10 * MINUTE },
    perTenant: { limit: 60, windowMs: 10 * MINUTE },
    ipMessage: (m: string) =>
      `נשלחו יותר מדי סריקות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) =>
      `סורק העור עמוס כרגע. אפשר לנסות שוב ${m}.`,
  },

  'skin-scan-send': {
    perIp: { limit: 3, windowMs: 10 * MINUTE },
    perTenant: { limit: 10, windowMs: 10 * MINUTE },
    ipMessage: (m: string) =>
      `נשלחו יותר מדי דוחות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) =>
      `סורק העור עמוס כרגע. אפשר לנסות שוב ${m}.`,
  },

  // Analysing an uploaded CSV of leads. Each call costs one Claude request,
  // so this is capped tighter than the read-only endpoints - but it is an
  // authenticated action a cosmetician takes deliberately, a handful of times
  // while she gets the column mapping right, so it must not fight her.
  'leads-import': {
    perIp: { limit: 20, windowMs: 10 * MINUTE },
    perTenant: { limit: 30, windowMs: 10 * MINUTE },
    ipMessage: (m: string) =>
      `נותחו יותר מדי קבצים מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) =>
      `נותחו יותר מדי קבצים כרגע. אפשר לנסות שוב ${m}.`,
  },

  // Moving her clients, price list and diary over from another system (app/api/import-file, lib/importFile.ts). No model call,
  // but each request parses a file of up to 5 MB and reads her whole client list, so a loop is stopped. Read, check the
  // summary, fix a column, check again, import: a real session is a dozen calls, far under the cap.
  'file-import': {
    perIp: { limit: 40, windowMs: 10 * MINUTE },
    perTenant: { limit: 60, windowMs: 10 * MINUTE },
    ipMessage: (m: string) =>
      `נקראו הרבה קבצים מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) =>
      `נקראו הרבה קבצים כרגע. אפשר לנסות שוב ${m}.`,
  },

  // The public "money waiting in your calendar" calculator (app/api/calculator-lead): no session, one lead per person. A beautician
  // fixing a typo in her number sends two or three; a script filling the leads table is what this refuses.
  'calculator-lead': {
    perIp: { limit: 8, windowMs: 10 * MINUTE },
    perTenant: { limit: 8, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו כבר כמה פעמים מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשלחו כבר כמה פעמים. אפשר לנסות שוב ${m}.`,
  },

  // The public clinic check's "call me back" (app/api/quiz-lead): same shape as the calculator's lead.
  'quiz-lead': {
    perIp: { limit: 8, windowMs: 10 * MINUTE },
    perTenant: { limit: 8, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו כבר כמה פעמים מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשלחו כבר כמה פעמים. אפשר לנסות שוב ${m}.`,
  },

  // Asking for help. She is already stuck, so the cap is only here to stop a
  // stuck-and-hammering loop, never to be the thing that blocks her.
  support: {
    perIp: { limit: 10, windowMs: 10 * MINUTE },
    perTenant: { limit: 20, windowMs: 10 * MINUTE },
    ipMessage: (m: string) =>
      `נשלחו כבר כמה הודעות. אפשר לשלוח שוב ${m}, או לכתוב לנו ישירות בוואטסאפ.`,
    tenantMessage: (m: string) =>
      `נשלחו כבר כמה הודעות. אפשר לשלוח שוב ${m}, או לכתוב לנו ישירות בוואטסאפ.`,
  },

  // The help chat at the top of the "תקועה?" sheet (app/api/help-chat). One question at a time, a few seconds each; the
  // monthly cap (callCaps.ts 'help_chat') is the budget, this only stops a loop.
  'help-chat': {
    perIp: { limit: 30, windowMs: 10 * MINUTE },
    perTenant: { limit: 30, windowMs: 10 * MINUTE },
    ipMessage: (m: string) =>
      `נשאלו הרבה שאלות ברצף. אפשר לשאול שוב ${m}, או לשלוח לנו הודעה למטה.`,
    tenantMessage: (m: string) =>
      `נשאלו הרבה שאלות ברצף. אפשר לשאול שוב ${m}, או לשלוח לנו הודעה למטה.`,
  },

  // The Google growth kit's writer (app/api/marketing/google-kit). One press writes one set of texts; the monthly cap
  // (callCaps.ts 'marketing/google-kit') is the budget, this only stops a loop.
  'google-kit': {
    perIp: { limit: 20, windowMs: 10 * MINUTE },
    perTenant: { limit: 15, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נכתבו כבר כמה גרסאות ברצף. אפשר לבקש שוב ${m}.`,
    tenantMessage: (m: string) => `נכתבו כבר כמה גרסאות ברצף. אפשר לבקש שוב ${m}.`,
  },

  // The feedback banner. One answer per business, so this only stops a retry loop.
  feedback: {
    perIp: { limit: 20, windowMs: 10 * MINUTE },
    perTenant: { limit: 20, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלח כבר כמה פעמים. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשלח כבר כמה פעמים. אפשר לנסות שוב ${m}.`,
  },

  // Opening a consent form. A read, and the client is standing in the clinic
  // waiting to sign, so it must not be the limit anyone trips. Loose, like
  // 'availability', for the same reason: making this fail is worse than not
  // capping it.
  'form-fetch': {
    perIp: { limit: 40, windowMs: 10 * MINUTE },
    perTenant: { limit: 200, windowMs: 10 * MINUTE },
    ipMessage: (m: string) =>
      `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) =>
      `המערכת עמוסה כרגע. אפשר לנסות שוב ${m}.`,
  },

  // Signing one. A write, and a legal record, so tighter than the read - but
  // still well above what one person filling in one form could ever need.
  'form-sign': {
    perIp: { limit: 10, windowMs: 10 * MINUTE },
    perTenant: { limit: 60, windowMs: 10 * MINUTE },
    ipMessage: (m: string) =>
      `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) =>
      `המערכת עמוסה כרגע. אפשר לנסות שוב ${m}.`,
  },

  // A read, and one the booking page cannot work without: /book calls it on
  // every load to find out which slots are already taken. So this is the
  // LOOSEST policy of all, on purpose.
  //
  // Getting this wrong is worse than not having it. If a real visitor trips
  // this limit she loses the availability data, and the page then has to admit
  // it cannot tell her what is free - which is the exact failure this endpoint
  // was added to remove. The cap is here to stop somebody scraping a
  // cosmetician's whole diary in a loop, not to police browsing.
  //
  // 60 per IP per BUSINESS per 10 minutes (the key carries the business id) is roughly a page load every ten seconds, sustained.
  // 2000 per business covers a popular business's promo (a story with a booking link sends hundreds of visitors at once, each
  // loading the page and changing days a few times); 400 would have turned real clients away exactly then.
  availability: {
    perIp: { limit: 60, windowMs: 10 * MINUTE },
    perTenant: { limit: 2000, windowMs: 10 * MINUTE },
    ipMessage: (m: string) =>
      `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) =>
      `יומן העסק עמוס כרגע בבקשות. אפשר לנסות שוב ${m}.`,
  },

  // The address itself across every business, before the business is known. Loose: carriers share addresses (CGNAT).
  'availability-ip-global': {
    perIp: { limit: 600, windowMs: 10 * MINUTE },
    perTenant: { limit: 600, windowMs: 10 * MINUTE },
    ipMessage: (m: string) =>
      `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) =>
      `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
  },

  // The review form. GET on page load, POST once - a real client generates two
  // requests in her life, so this can be tight without ever touching her. It is
  // deliberately not as loose as availability: unlike a booking page, nothing
  // here degrades usefully under a cap, and the signature already makes bulk
  // guessing pointless.
  //
  // Per-IP only. There is no tenant cap because the tenant is not known until
  // the token has been verified, and a caller who cannot produce a signature
  // never gets that far.
  reviews: {
    perIp: { limit: 20, windowMs: 10 * MINUTE },
    perTenant: { limit: 200, windowMs: 10 * MINUTE },
    ipMessage: (m: string) =>
      `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) =>
      `יותר מדי בקשות כרגע. אפשר לנסות שוב ${m}.`,
  },

  // The cheap one: a single upsert, and it is fired automatically (keepalive) as
  // the scanner page navigates to /book. It must not be the limit a real visitor
  // trips, so it is the loosest.
  'skin-scan-lead': {
    perIp: { limit: 10, windowMs: 10 * MINUTE },
    perTenant: { limit: 40, windowMs: 10 * MINUTE },
    ipMessage: (m: string) =>
      `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) =>
      `הסורק עמוס כרגע בבקשות. אפשר לנסות שוב ${m}.`,
  },

  // External lead intake (/api/leads/intake): key-authenticated but public-
  // facing - the key lives in a landing page's backend, and a leaked key must
  // not be able to flood a tenant's lead list. Messages are English: the
  // caller is a developer's HTTP client, not a person on a Hebrew page.
  'lead-intake': {
    perIp: { limit: 10, windowMs: MINUTE },
    perTenant: { limit: 30, windowMs: MINUTE },
    ipMessage: (m: string) => `Too many requests from this address. Try again ${m}.`,
    tenantMessage: (m: string) => `Rate limit reached for this account. Try again ${m}.`,
  },

  // ── The two that were missing ──────────────────────────────────────────────
  // app/api/clients/comeback and app/api/questions called checkTenantLimit with
  // these names from the day the limiter shipped, and neither name existed
  // here. The lookup returned undefined, the next line read `.perTenant` off
  // it, and both routes threw on EVERY call - a 500 swallowed by their own
  // try/catch. Both callers are .js files, so the PolicyName type that would
  // have refused the string at compile time never ran on them. The guard in
  // checkIpLimit/checkTenantLimit below is the second half of the fix: an
  // unknown name now fails open and logs, instead of taking the route down.

  // The comeback blast: session-authenticated, up to 30 WhatsApps per call,
  // fired only by a YES on an owner question. Once is the whole use; three in
  // ten minutes is a double-tap plus a retry, and anything past that is a loop.
  comeback: {
    perIp: { limit: 5, windowMs: 10 * MINUTE },
    perTenant: { limit: 3, windowMs: 10 * MINUTE },
    ipMessage: (m: string) =>
      `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) =>
      `הודעת החזרנו כבר יצאה לפני רגע. אפשר לנסות שוב ${m}.`,
  },

  // A client's data copy and erasure (app/api/clients/export, /erase): signed-in, one client at a time. A person asks for her copy once or
  // twice; erasing is rarer still. The limits only stop a loop, never a real use.
  // The payment page's failure report (app/api/grow/wallet/diag): token-bound, writes one ops_events row. A client whose wallet fails
  // reports a handful of times; perTenant is used as the PER-PAYMENT cap (keyed by the payment's id), so one link cannot flood the log.
  // The till's refund on void (app/api/grow/void-refund): signed-in, one voided sale at a time, plus the history's refund states.
  // An owner voids a handful of sales a day; the limits only stop a loop or a script, never a real use.
  'void-refund': {
    perIp: { limit: 60, windowMs: 10 * MINUTE },
    perTenant: { limit: 60, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשלחו יותר מדי בקשות. אפשר לנסות שוב ${m}.`,
  },
  'wallet-diag': {
    perIp: { limit: 20, windowMs: 10 * MINUTE },
    perTenant: { limit: 8, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשלחו יותר מדי בקשות. אפשר לנסות שוב ${m}.`,
  },
  'client-export': {
    perIp: { limit: 20, windowMs: 10 * MINUTE },
    perTenant: { limit: 20, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `ביקשת הרבה קבצים בזמן קצר. אפשר לנסות שוב ${m}.`,
  },
  // Before/after photos (app/api/results/photo): a signed preview per draft photo, a move when consent is complete, a removal when
  // one is replaced. A busy evening of adding results is a few dozen calls; the limits only stop a loop.
  'results-photo': {
    perIp: { limit: 150, windowMs: 10 * MINUTE },
    perTenant: { limit: 150, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשלחו יותר מדי בקשות. אפשר לנסות שוב ${m}.`,
  },
  // The client's personal results page. The owner's side is a session-bound API; the open beacon is public (a client's phone,
  // often behind a carrier's shared address), so its per-IP cap is generous - it only bumps a counter.
  'client-page': {
    perIp: { limit: 60, windowMs: 10 * MINUTE },
    perTenant: { limit: 120, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `בוצעו הרבה פעולות בזמן קצר. אפשר לנסות שוב ${m}.`,
  },
  'client-page-open': {
    perIp: { limit: 120, windowMs: 10 * MINUTE },
    perTenant: { limit: 120, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `אפשר לנסות שוב ${m}.`,
  },
  // Client memberships (lib/memberships.ts). The owner's side is session-bound; the client's link (/pay/membership/<id>) is public and
  // its 192-bit id is the authorisation, so its per-IP cap only stops a script, never a woman reading her terms and saving a card.
  'memberships': {
    perIp: { limit: 120, windowMs: 10 * MINUTE },
    perTenant: { limit: 200, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `בוצעו הרבה פעולות בזמן קצר. אפשר לנסות שוב ${m}.`,
  },
  'membership-link': {
    perIp: { limit: 40, windowMs: 10 * MINUTE },
    perTenant: { limit: 120, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `אפשר לנסות שוב ${m}.`,
  },
  // The team calendar (lib/team.ts): her own staff screen, session-bound. Loose: it only stops a script.
  'team': {
    perIp: { limit: 120, windowMs: 10 * MINUTE },
    perTenant: { limit: 120, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `בוצעו הרבה פעולות בזמן קצר. אפשר לנסות שוב ${m}.`,
  },
  'client-erase': {
    perIp: { limit: 10, windowMs: 10 * MINUTE },
    perTenant: { limit: 10, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `בוצעו הרבה מחיקות בזמן קצר. אפשר לנסות שוב ${m}.`,
  },

  // The public community feed: an unauthenticated read that returns the
  // business name, colour and phone for any tenant id, with no limit at all
  // until now. Reads only, so the concern is scraping, not spend. A visitor
  // opens the page once and maybe refreshes; 30 in ten minutes from one
  // address is a script.
  community: {
    perIp: { limit: 30, windowMs: 10 * MINUTE },
    perTenant: { limit: 300, windowMs: 10 * MINUTE },
    ipMessage: (m: string) =>
      `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) =>
      `העמוד עמוס כרגע. אפשר לנסות שוב ${m}.`,
  },

  // "חברה מביאה חברה" (lib/referral.ts). The code lookup is PUBLIC (the signup page asks whether a link's code is real): it answers
  // yes or no and nothing else, and a visitor opens a link once. 20 in ten minutes from one address is someone trying codes. The
  // signed-in card asks once per Settings visit.
  'referral-lookup': {
    perIp: { limit: 20, windowMs: 10 * MINUTE },
    perTenant: { limit: 20, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשלחו יותר מדי בקשות. אפשר לנסות שוב ${m}.`,
  },
  // Settings asks once per open whether the automatic WhatsApp row exists (app/api/wa-auto/status).
  'wa-auto-status': {
    perIp: { limit: 60, windowMs: 10 * MINUTE },
    perTenant: { limit: 60, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשלחו יותר מדי בקשות. אפשר לנסות שוב ${m}.`,
  },
  'referral-card': {
    perIp: { limit: 60, windowMs: 10 * MINUTE },
    perTenant: { limit: 60, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשלחו יותר מדי בקשות. אפשר לנסות שוב ${m}.`,
  },

  // Her cancel in the app offers the freed slot to the waiting list (app/api/waitlist/offer): each call can send WhatsApp messages.
  // A busy day of cancellations is a handful; 30 in ten minutes is a loop. The feature's own daily cap still applies on top.
  'waitlist-offer': {
    perIp: { limit: 30, windowMs: 10 * MINUTE },
    perTenant: { limit: 30, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשלחו יותר מדי בקשות. אפשר לנסות שוב ${m}.`,
  },

  // The Smart Gap Autopilot card (app/api/gap-autopilot/send, /skip): each send can message up to 30 approved clients, and the daily cap
  // applies on top. A real morning is a few taps; 20 in ten minutes is a loop.
  'gap-autopilot': {
    perIp: { limit: 20, windowMs: 10 * MINUTE },
    perTenant: { limit: 20, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשלחו יותר מדי בקשות. אפשר לנסות שוב ${m}.`,
  },

  // The client moving her own appointment from her link (app/api/confirm/reschedule). Looking at the free times is a few reads; a move is
  // one write. A woman looks at two or three days and moves once; the per-appointment move cap (lib/reschedule.ts) is the hard limit.
  'reschedule': {
    perIp: { limit: 30, windowMs: 10 * MINUTE },
    perTenant: { limit: 60, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}, או לכתוב לעסק ישירות.`,
    tenantMessage: (m: string) => `היומן של העסק מקבל הרבה בקשות כרגע. אפשר לנסות שוב ${m}, או לכתוב לעסק ישירות.`,
  },

  // Her intake forms on the calendar (app/api/intake): one status read per screen, one "send the form" per tap.
  'intake': {
    perIp: { limit: 120, windowMs: 10 * MINUTE },
    perTenant: { limit: 120, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשלחו יותר מדי בקשות. אפשר לנסות שוב ${m}.`,
  },

  // Her read-only lists that walk her whole client and appointment tables (app/api/rebook/today, app/api/waitlist/activity).
  // "רשימת מעקב" (app/api/followups/*): her taps on the card and the client/lead control (שלחי, קבעה, לוותר, תזכירי לי). Each send is
  // one prepared message to one client, into her manual queue. A busy morning is a few dozen taps; 60 in ten minutes is a loop.
  'followups': {
    perIp: { limit: 60, windowMs: 10 * MINUTE },
    perTenant: { limit: 60, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשלחו יותר מדי בקשות. אפשר לנסות שוב ${m}.`,
  },

  'owner-lists': {
    perIp: { limit: 60, windowMs: 10 * MINUTE },
    perTenant: { limit: 60, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשלחו יותר מדי בקשות. אפשר לנסות שוב ${m}.`,
  },

  // Buying an add-on pack (app/api/billing/addon): a real charge. She buys one or two packs in a month; ten in ten minutes is a loop or a
  // stuck button, never a person. The double tap itself is handled by the route and buyAddon, not by this cap.
  'billing-addon': {
    perIp: { limit: 10, windowMs: 10 * MINUTE },
    perTenant: { limit: 10, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `היו כמה ניסיונות חיוב ברצף. אפשר לנסות שוב ${m}.`,
  },

  // The upgrades store and the chips on each screen (app/api/billing/upgrades): read-only counts, read once per screen open.
  'billing-upgrades': {
    perIp: { limit: 120, windowMs: 10 * MINUTE },
    perTenant: { limit: 120, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשלחו יותר מדי בקשות. אפשר לנסות שוב ${m}.`,
  },

  // Monthly / yearly choice (app/api/billing/period): she taps it once; this only stops a loop.
  'billing-period': {
    perIp: { limit: 20, windowMs: 10 * MINUTE },
    perTenant: { limit: 20, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשלחו יותר מדי בקשות. אפשר לנסות שוב ${m}.`,
  },

  // Owner questions: one cheap row per event (a cancellation opens a gap-fill
  // question). Session-authenticated and written by the server only, so the
  // cap is against a runaway client loop, not a person.
  'owner-questions': {
    perIp: { limit: 30, windowMs: 10 * MINUTE },
    perTenant: { limit: 30, windowMs: 10 * MINUTE },
    ipMessage: (m: string) =>
      `נשלחו יותר מדי בקשות מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) =>
      `יותר מדי בקשות כרגע. אפשר לנסות שוב ${m}.`,
  },

  // AI image generation (creatives). Each accepted call spends real money on
  // OpenAI, and one image takes tens of seconds: nobody legitimately asks for
  // more than a handful in ten minutes. The monthly cap in callCaps.ts is the
  // budget; this is the brake on a stuck retry loop.
  'creatives': {
    perIp: { limit: 10, windowMs: 10 * MINUTE },
    perTenant: { limit: 20, windowMs: 10 * MINUTE },
    ipMessage: (m: string) =>
      `נוצרו יותר מדי תמונות ברצף. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) =>
      `העסק הגיע למכסת התמונות לעשר הדקות האלה. אפשר לנסות שוב ${m}.`,
  },
  // Legal receipts (app/api/legal-receipts/*): connect, issue, credit. Each issue is a call to the
  // provider's API in HER account; a till never issues more than a few a minute.
  'legal-receipts': {
    perIp: { limit: 60, windowMs: 10 * MINUTE },
    perTenant: { limit: 60, windowMs: 10 * MINUTE },
    ipMessage: (m: string) =>
      `נשלחו יותר מדי בקשות ברצף. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) =>
      `נשלחו יותר מדי בקשות ברצף. אפשר לנסות שוב ${m}.`,
  },

  // The platform admin attaching an unmatched Grow onboarding update to a business (app/api/admin/grow-onboarding). A handful a
  // day at most; perTenant is keyed by the ADMIN's user id. This stops a stuck loop from rewriting Grow connections.
  'admin-grow-attach': {
    perIp: { limit: 20, windowMs: 10 * MINUTE },
    perTenant: { limit: 20, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות שיוך ברצף. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשלחו יותר מדי בקשות שיוך ברצף. אפשר לנסות שוב ${m}.`,
  },

  // The homepage's "leave your number and I'll get back to you on WhatsApp" (app/api/site-lead): same shape as the quiz lead.
  // Sending a phone code (app/api/phone/send): the "number taken" answer came before any limit, so a script could test which numbers
  // belong to a business owner for free (2026-12-26 audit). A person signing up needs a few tries at most.
  'phone-send': {
    perIp: { limit: 8, windowMs: 10 * MINUTE },
    perTenant: { limit: 8, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי בקשות קוד מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשלחו יותר מדי בקשות קוד. אפשר לנסות שוב ${m}.`,
  },

  'site-lead': {
    perIp: { limit: 6, windowMs: 10 * MINUTE },
    perTenant: { limit: 6, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו כבר כמה פעמים מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשלחו כבר כמה פעמים. אפשר לנסות שוב ${m}.`,
  },

  // The shareable demo link (app/demo/[field]/route.ts, audit 2026-12-27 MD-15): each press mints a real auth session for the
  // shared demo user. A prospect opens it a few times; a campaign sends many prospects, each from her own address. A script
  // minting sessions from one address is what this stops. The route redirects to /demo?error=busy instead of showing this text.
  'demo-session': {
    perIp: { limit: 12, windowMs: 10 * MINUTE },
    perTenant: { limit: 1000, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נפתחו הרבה דמואים מהמכשיר הזה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `הדמו עמוס כרגע. אפשר לנסות שוב ${m}.`,
  },

  // Converting a reel the browser recorded as webm into an Instagram mp4 (app/api/marketing/reel/convert): each call runs
  // ffmpeg for up to a few minutes of function time. She makes one reel and maybe re-renders it a few times; this stops a loop.
  // The panel words its own refusal (app/design/ReelMp4Convert.jsx), so these sentences are only a fallback.
  'reel-convert': {
    perIp: { limit: 10, windowMs: 10 * MINUTE },
    perTenant: { limit: 10, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `נשלחו יותר מדי סרטונים להמרה. אפשר לנסות שוב ${m}.`,
    tenantMessage: (m: string) => `נשלחו יותר מדי סרטונים להמרה. אפשר לנסות שוב ${m}.`,
  },

  // The public pages' step counter (app/api/funnel): a visit is a handful of steps; this only stops a script flooding the table.
  'funnel': {
    perIp: { limit: 60, windowMs: 10 * MINUTE },
    perTenant: { limit: 60, windowMs: 10 * MINUTE },
    ipMessage: (m: string) => `too many events, retry ${m}`,
    tenantMessage: (m: string) => `too many events, retry ${m}`,
  },

} as const;

export type PolicyName = keyof typeof RATE_POLICIES;

/** What a block looks like to a caller that wants to log it. `first` is true once per key per window. */
export type BlockEvent = { scope: 'ip' | 'phone' | 'tenant'; policy: string; key: string; first: boolean; retryAfterSec: number };
export type BlockListener = (e: BlockEvent) => void;

// A policy name that is not in the table. This is a COST control, not a
// security boundary (see the fails-open note in lib/ai/callCaps.ts), so the
// right answer to "the limiter is misconfigured" is to let the request through
// and say so loudly, never to 500 a route that was working before the limiter
// existed. Typed callers cannot reach this; .js callers can, and did.
function policyOrNull(policy: string): (typeof RATE_POLICIES)[PolicyName] | null {
  const p = (RATE_POLICIES as Record<string, (typeof RATE_POLICIES)[PolicyName]>)[policy];
  if (p) return p;
  console.error(`[rateLimit] unknown policy "${policy}" - failing open. Add it to RATE_POLICIES.`);
  return null;
}

// ── The counter ──────────────────────────────────────────────────────────────
//
// Fixed window rather than a sliding log: one integer and one timestamp per
// key instead of an array of timestamps. A fixed window lets through up to 2x
// the limit across a window boundary, which at these numbers is irrelevant -
// 16 booking attempts instead of 8 is still not an attack that achieves
// anything.

const buckets = new Map<string, Bucket>();

// Bounded so that a caller rotating IPs cannot grow the map until the instance
// runs out of memory. 20k keys is a few MB and far more than a beta can
// legitimately produce.
const MAX_KEYS = 20_000;

function sweep(now: number) {
  for (const [k, b] of buckets) {
    if (b.resetAt <= now) buckets.delete(k);
  }
  if (buckets.size <= MAX_KEYS) return;
  // Still over after dropping everything expired: evict the entries closest to
  // expiring. Map preserves insertion order, so this is approximate - and
  // approximate is fine, because evicting a live bucket only ever grants
  // someone a fresh allowance, it never blocks a legitimate caller.
  const excess = buckets.size - MAX_KEYS;
  let i = 0;
  for (const k of buckets.keys()) {
    if (i++ >= excess) break;
    buckets.delete(k);
  }
}

let checksSinceSweep = 0;

/**
 * Count one hit against `key` and say whether it is allowed.
 *
 * Exported for the rare caller that needs a bespoke key; the routes use
 * checkIpLimit / checkTenantLimit below instead.
 */
export function hit(key: string, rule: RateRule): { ok: boolean; retryAfterSec: number; first?: boolean } {
  const now = Date.now();

  // Sweeping is O(n), so it does not run on every request. Every 500 checks, or
  // whenever the map has grown past its ceiling, is often enough to keep memory
  // flat without putting a scan in front of a normal booking.
  if (++checksSinceSweep >= 500 || buckets.size > MAX_KEYS) {
    checksSinceSweep = 0;
    sweep(now);
  }

  // Counted in the shared store too (write-behind, see the header): its answer raises this bucket for the next request.
  countShared(key, rule);

  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + rule.windowMs });
    return { ok: true, retryAfterSec: 0 };
  }

  existing.count += 1;
  if (existing.count > rule.limit) {
    // `first`: this is the request that tipped the key over, so a caller that logs blocks writes ONE row per window instead of one
    // per refused request (a flood must not become a flood of database writes). A flag rather than count === limit + 1: the
    // shared count can lift the bucket past that number in one step.
    const first = !existing.blocked;
    existing.blocked = true;
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)), first };
  }
  return { ok: true, retryAfterSec: 0 };
}

// ── The shared counter (MD-03) ───────────────────────────────────────────────

/** One atomic increment in the shared store: the total for this key's current window, or null when there is none. */
export type SharedCounter = (key: string, windowMs: number) => Promise<{ count: number; resetAt: number } | null>;

let sharedCounter: SharedCounter | null | undefined; // undefined: not built yet
let sharedOffUntil = 0;
const SHARED_OFF_MS = 5 * MINUTE;

function defaultSharedCounter(): SharedCounter | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  // No real database (tests run with placeholder values) or switched off by hand: memory only, exactly as before.
  if (!url || !serviceKey || /placeholder/i.test(url) || process.env.RATE_LIMIT_SHARED === 'off') return null;
  let client: ReturnType<typeof createClient> | null = null;
  return async (key, windowMs) => {
    client ??= createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string; code?: string } | null }>;
    const rpc = client.rpc.bind(client) as unknown as Rpc;
    const { data, error } = await rpc('rate_limit_hit', { p_key: key, p_window_ms: windowMs });
    if (error) throw new Error(error.message || String(error.code || 'rpc failed'));
    const row = (Array.isArray(data) ? data[0] : data) as { hits?: unknown; reset_at?: unknown } | null;
    if (!row) return null;
    const resetAt = Date.parse(String(row.reset_at));
    return { count: Number(row.hits) || 0, resetAt: Number.isFinite(resetAt) ? resetAt : Date.now() + windowMs };
  };
}

/** Tests only: put a fake shared store in (or null for memory only, or undefined to go back to the real one). */
export function __setSharedCounterForTests(counter: SharedCounter | null | undefined): void {
  sharedCounter = counter;
  sharedOffUntil = 0;
}

/** The key as stored: the policy name readable, the rest (an IP, a phone, an id) hashed. */
export function sharedKeyOf(key: string): string {
  const i = key.indexOf(':');
  const policy = i > 0 ? key.slice(0, Math.min(i, 60)) : 'k';
  return `${policy}:${createHash('sha256').update(key).digest('base64url').slice(0, 32)}`;
}

/** Fold another instance's hits into this one's bucket: never lowers a count, never extends a window. */
function mergeShared(key: string, shared: { count: number; resetAt: number }): void {
  const now = Date.now();
  if (shared.resetAt <= now) return;
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: shared.count, resetAt: shared.resetAt });
    return;
  }
  if (shared.count > b.count) b.count = shared.count;
}

function countShared(key: string, rule: RateRule): void {
  if (sharedCounter === undefined) sharedCounter = defaultSharedCounter();
  const counter = sharedCounter;
  if (!counter || Date.now() < sharedOffUntil) return;
  const work = counter(sharedKeyOf(key), rule.windowMs)
    .then((r) => { if (r) mergeShared(key, r); })
    .catch((e) => {
      sharedOffUntil = Date.now() + SHARED_OFF_MS;
      console.error('[rateLimit] shared counter unavailable, counting in memory for a few minutes:', e instanceof Error ? e.message : e);
    });
  // Keep the serverless function alive until the increment is written. Outside a request (a script, a test) after() throws:
  // the promise then simply runs on its own.
  try { after(() => work); } catch { /* not in a request scope */ }
}

/** Tests only: wait for the write-behind increments started so far. */
export async function __flushSharedForTests(): Promise<void> {
  await new Promise((r) => setTimeout(r, 0));
}

/**
 * Caller IP, as far as it can be known behind Vercel's proxy.
 *
 * `request.ip` was removed in Next 15, so this reads the forwarding headers.
 * Vercel's own headers come first: x-real-ip and x-vercel-forwarded-for are set by the platform
 * and a caller cannot supply them. x-forwarded-for is only a fallback, because a client can send its
 * own and (depending on the proxy) have it appear first in the chain, which would let a script rotate
 * its bucket on every request and walk around the per-IP cap.
 */
export function clientIp(request: Request): string {
  const h = request.headers;
  const platform = h.get('x-real-ip')?.trim() || h.get('x-vercel-forwarded-for')?.trim();
  if (platform) return platform;
  const fwd = h.get('x-forwarded-for');
  if (fwd) {
    const first = fwd.split(',')[0]?.trim();
    if (first) return first;
  }
  return h.get('x-real-ip')?.trim() || h.get('x-vercel-forwarded-for')?.trim() || 'unknown';
}

/** "בעוד 4 דקות" / "בעוד דקה" / "בעוד כמה שניות" - for the Hebrew messages. */
function retryPhrase(retryAfterSec: number): string {
  if (retryAfterSec <= 45) return 'בעוד כמה שניות';
  const mins = Math.ceil(retryAfterSec / 60);
  if (mins === 1) return 'בעוד דקה';
  if (mins === 2) return 'בעוד שתי דקות';
  return `בעוד ${mins} דקות`;
}

/**
 * The 429 itself.
 *
 * Shape matters: both public pages render `result.error` verbatim
 * (app/book/page.jsx, app/skin-scan/page.jsx), so keeping the existing
 * { success:false, error } envelope is what turns this from a bare status code
 * into a sentence a client can act on. A 429 with no body would show her the
 * generic "אירעה שגיאה. נסי שוב." and she would retry immediately, forever.
 */
function limited(message: string, retryAfterSec: number): Response {
  return Response.json(
    { success: false, error: message, rateLimited: true },
    {
      status: 429,
      headers: {
        'Retry-After': String(retryAfterSec),
        'Cache-Control': 'no-store',
      },
    },
  );
}

/**
 * Per-IP gate. Call this FIRST in a route, before reading the body, so a flood
 * is refused without parsing anything.
 *
 * Returns a ready-to-return Response when the caller is over the limit, or
 * null when the request may proceed.
 */
/**
 * `scopeId` (optional): a business id. With it the bucket is per address AND business, so unrelated clients behind one carrier
 * address (CGNAT) booking at different businesses do not share a bucket. Pair it with a looser unscoped policy on the address.
 */
export function checkIpLimit(request: Request, policy: PolicyName, onBlock?: BlockListener, scopeId?: string | null): Response | null {
  const p = policyOrNull(policy);
  if (!p) return null;
  const ip = clientIp(request);
  const verdict = hit(scopeId ? `${policy}:ip:${scopeId}:${ip}` : `${policy}:ip:${ip}`, p.perIp);
  if (verdict.ok) return null;
  onBlock?.({ scope: 'ip', policy, key: ip, first: !!verdict.first, retryAfterSec: verdict.retryAfterSec });
  return limited(p.ipMessage(retryPhrase(verdict.retryAfterSec)), verdict.retryAfterSec);
}

/**
 * Per-PHONE gate (public booking only): the caller's phone number, normalised, is the key. One woman books a few times an hour at
 * the very most; a script filling a calendar with one number is what this refuses. Reuses the policy's `perTenant` rule and message.
 */
export function checkPhoneLimit(phoneE164: string | null | undefined, policy: PolicyName, onBlock?: BlockListener): Response | null {
  if (!phoneE164) return null;
  const p = policyOrNull(policy);
  if (!p) return null;
  const verdict = hit(`${policy}:phone:${phoneE164}`, p.perTenant);
  if (verdict.ok) return null;
  onBlock?.({ scope: 'phone', policy, key: phoneE164, first: !!verdict.first, retryAfterSec: verdict.retryAfterSec });
  return limited(p.tenantMessage(retryPhrase(verdict.retryAfterSec)), verdict.retryAfterSec);
}

/**
 * Per-LINK gate for the client's move flow (app/api/confirm/reschedule): the appointment id a valid signed link names is the key.
 * Called after the signature check, so only a real link spends it, and before the per-business gate, so one link (a forwarded
 * message, a script holding one token) cannot use up the business's budget for every other client. A woman opens the times,
 * looks at a few days and moves once: 20 calls in 10 minutes is far above that.
 */
export const RESCHEDULE_PER_LINK: RateRule = { limit: 20, windowMs: 10 * MINUTE };
export function checkRescheduleLinkLimit(appointmentId: string, onBlock?: BlockListener): Response | null {
  if (!appointmentId) return null;
  const verdict = hit(`reschedule:link:${appointmentId}`, RESCHEDULE_PER_LINK);
  if (verdict.ok) return null;
  onBlock?.({ scope: 'tenant', policy: 'reschedule', key: appointmentId, first: !!verdict.first, retryAfterSec: verdict.retryAfterSec });
  return limited(RATE_POLICIES.reschedule.ipMessage(retryPhrase(verdict.retryAfterSec)), verdict.retryAfterSec);
}

/** Phone numbers are personal data: ops logs keep the shape and the last three digits only. */
export function maskPhone(p: string): string {
  const d = String(p || '').replace(/\D/g, '');
  return d.length > 3 ? `${'*'.repeat(d.length - 3)}${d.slice(-3)}` : '***';
}

/**
 * Per-tenant gate. Call this once tenantId has been read from the body and
 * validated - it is the cap that protects the tenant's WhatsApp balance and
 * her calendar from a caller who is rotating IPs.
 *
 * A missing tenantId is not rate limited here: every one of these routes
 * already refuses that request with a 400, and inventing a shared "no tenant"
 * bucket would only let one bad caller exhaust it for everybody.
 */
export function checkTenantLimit(tenantId: string | null | undefined, policy: PolicyName, onBlock?: BlockListener): Response | null {
  if (!tenantId) return null;
  const p = policyOrNull(policy);
  if (!p) return null;
  const verdict = hit(`${policy}:tenant:${tenantId}`, p.perTenant);
  if (verdict.ok) return null;
  onBlock?.({ scope: 'tenant', policy, key: tenantId, first: !!verdict.first, retryAfterSec: verdict.retryAfterSec });
  return limited(p.tenantMessage(retryPhrase(verdict.retryAfterSec)), verdict.retryAfterSec);
}

/** How many hits `key` already has in its live window, without counting one. */
function peek(key: string, rule: RateRule): { ok: boolean; retryAfterSec: number } {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.resetAt <= now || b.count < rule.limit) return { ok: true, retryAfterSec: 0 };
  return { ok: false, retryAfterSec: Math.max(1, Math.ceil((b.resetAt - now) / 1000)) };
}

/**
 * Per-tenant gate in two halves, for a cap that should count only what SUCCEEDED (public booking): checkTenantBudget refuses
 * once the business's bucket is full but spends nothing; recordTenantHit spends one after the action really happened. A slot-taken
 * retry therefore never uses up the business's allowance, while a caller making real bookings still fills it. Two requests racing
 * past a nearly full bucket can overshoot by the handful in flight; the per-address caps bound that.
 */
export function checkTenantBudget(tenantId: string | null | undefined, policy: PolicyName, onBlock?: BlockListener): Response | null {
  if (!tenantId) return null;
  const p = policyOrNull(policy);
  if (!p) return null;
  const key = `${policy}:tenant:${tenantId}`;
  const verdict = peek(key, p.perTenant);
  if (verdict.ok) return null;
  // One block event per window: the first refusal after the bucket filled (the counter itself is not touched by a refusal).
  const flagKey = `${key}:blocked`;
  const flag = buckets.get(flagKey);
  const first = !flag || flag.resetAt <= Date.now();
  if (first) buckets.set(flagKey, { count: 1, resetAt: Date.now() + verdict.retryAfterSec * 1000 });
  onBlock?.({ scope: 'tenant', policy, key: tenantId, first, retryAfterSec: verdict.retryAfterSec });
  return limited(p.tenantMessage(retryPhrase(verdict.retryAfterSec)), verdict.retryAfterSec);
}

export function recordTenantHit(tenantId: string | null | undefined, policy: PolicyName): void {
  if (!tenantId) return;
  const p = policyOrNull(policy);
  if (!p) return;
  hit(`${policy}:tenant:${tenantId}`, p.perTenant);
}
