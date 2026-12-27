// lib/pricing.ts
//
// THE ONE PLACE Kalmea's own prices live. Everything that shows or charges a price reads from here: the billing service
// (lib/billing/service.ts REGULAR_PRICE), the trial copy (lib/planCopy.ts), the day-23 nudge (lib/trialNudges.ts), the landing
// page and the terms page. Change a number here and nowhere else; test-pricing.ts fails if a hard-coded copy creeps back in.
//
// Decided 2026-10-21 with Shaked: one plan (option A of the cost table), a launch price and a regular price. A business's own
// agreed price (tenants.plan_price, set from the admin panel) still wins over these for that business.
//
// UPGRADE BUTTONS are a separate switch, OFF until the owner confirms the prices: NEXT_PUBLIC_UPGRADE_BUTTONS=1 in Vercel
// (build-time, so a redeploy is needed). While off, the app looks exactly as before. Even when on, a button only appears where the
// billing screen can really take a card (billing switched on for the deployment), so it never leads to an empty screen.

export const PLAN_PRICES = {
  /** The regular monthly price, in shekels. */
  regular: 499,
  /** The launch price, in shekels. Shown on the landing page next to the regular one until the owner removes it. */
  launch: 349,
} as const

/**
 * The monthly price a business pays when no price of her own was agreed (tenants.plan_price): the launch price while the launch
 * offer is open for her, else the regular one. Owner 2026-10-25: "if it says a launch price of 349, the charge must match it".
 * `cutoffIso` is lib/ownerControl.ts LAUNCH_PRICE_CUTOFF_ISO (null = open for everyone); with a cutoff, a business that signed up
 * on or before it keeps 349, and one with no known signup date pays the regular price.
 */
export function defaultPlanPrice(signedUpAt: string | null | undefined, cutoffIso: string | null): number {
  if (cutoffIso == null) return PLAN_PRICES.launch
  const at = signedUpAt ? Date.parse(signedUpAt) : NaN
  const cut = Date.parse(cutoffIso)
  return Number.isFinite(at) && Number.isFinite(cut) && at <= cut ? PLAN_PRICES.launch : PLAN_PRICES.regular
}

// ── The annual plan (2026-11-08) ─────────────────────────────────────────────────────────────────────────────────────────────────
// CONFIRMED by the owner 2026-11-09 (monthly 349 launch / 499 regular too): annual = 10 times the monthly price, i.e. two months free (regular 4,990, launch 3,490). Nothing
// is offered or charged yearly until NEXT_PUBLIC_ANNUAL_PLAN=1 is set in Vercel (read by the server for billing and by the app for the
// choice; a redeploy is needed). A business's own agreed monthly price (tenants.plan_price) still wins: her yearly price is 10 times it.

/** How many monthly prices one year costs. Confirmed by the owner 2026-11-09. */
export const ANNUAL_MONTHS_PAID = 10

/** The yearly prices that follow from the monthly ones (shekels). Confirmed by the owner 2026-11-09. */
export const ANNUAL_PLAN_PRICES = {
  regular: PLAN_PRICES.regular * ANNUAL_MONTHS_PAID,
  launch: PLAN_PRICES.launch * ANNUAL_MONTHS_PAID,
} as const

/** Her yearly price from her monthly one (her agreed price, or the default). Rounded to the agora. */
export function annualPriceOf(monthly: number): number {
  return Math.round(Number(monthly) * ANNUAL_MONTHS_PAID * 100) / 100
}

export function annualPlanEnabled(env: Record<string, string | undefined> = { NEXT_PUBLIC_ANNUAL_PLAN: process.env.NEXT_PUBLIC_ANNUAL_PLAN }): boolean {
  return String(env.NEXT_PUBLIC_ANNUAL_PLAN || '').trim() === '1'
}

export function upgradeButtonsEnabled(env: Record<string, string | undefined> = { NEXT_PUBLIC_UPGRADE_BUTTONS: process.env.NEXT_PUBLIC_UPGRADE_BUTTONS }): boolean {
  return String(env.NEXT_PUBLIC_UPGRADE_BUTTONS || '').trim() === '1'
}

/**
 * A price the way the app's copy already writes it: "499 ₪". DOM text only; video and canvas captions have their own rules.
 * The space is a no-break space (U+00A0, audit 2026-12-27 MD-18): with a plain space the ₪ wrapped to the next line, away from
 * its digits, on /ar at phone width. Inside right-to-left text also isolate it (<bdi>, or U+2068/U+2069 inside a tr() string).
 */
export const NBSP = '\u00a0'
export function priceHe(n: number): string {
  return `${Math.round(Number(n) * 100) / 100}${NBSP}₪`
}

// ── Paid add-on packs (decided 2026-10-24 with Shaked) ────────────────────────────────────────────────────────────────────────────
// Revised the same day: posts pack 39 (image posts cost the most), 10 reels included, 100 advisor questions included, advisor pack 49.
// The subscription includes a monthly amount of each metered AI feature; when it runs out she can buy a pack of more, for this month
// only. `callSite` is the ai_usage call site the quota counts. `included` is the monthly amount while packs are ON (with packs OFF the
// old anti-abuse ceilings in lib/ai/callCaps.ts and lib/skinScanQuota.ts apply unchanged). `usdPerPack` raises the per-tenant AI dollar
// ceiling by what the pack can really cost us (per-unit costs from the 2026-10 model audit, with headroom), so a paid pack is never
// stopped by that ceiling.
//
// OFF until the owner switches it on: NEXT_PUBLIC_ADDON_PACKS=1 in Vercel (read by the server for enforcement and by the app for the
// buttons; a redeploy is needed). Purchases also need billing on (BILLING_UI_ENABLED) and a saved card.

export type AddonPackKey = 'posts' | 'reels' | 'advisor' | 'skinscan'

export type AddonPack = {
  key: AddonPackKey
  callSite: string
  included: number
  units: number
  price: number
  usdPerPack: number
  /** The plural noun as she reads it on the button: "עוד 10 רילסים". */
  unitHe: string
}

export const ADDON_PACKS: Record<AddonPackKey, AddonPack> = {
  posts:    { key: 'posts',    callSite: 'designs/generate', included: 9,   units: 10,  price: 39, usdPerPack: 4,   unitHe: 'פוסטים עם AI' },
  reels:    { key: 'reels',    callSite: 'marketing/reel',   included: 10,  units: 10,  price: 29, usdPerPack: 1.5, unitHe: 'רילסים עם AI' },
  advisor:  { key: 'advisor',  callSite: 'advisor',          included: 100, units: 100, price: 49, usdPerPack: 7,   unitHe: 'שאלות ליועצת' },
  skinscan: { key: 'skinscan', callSite: 'skin-scan',        included: 50,  units: 100, price: 19, usdPerPack: 3,   unitHe: 'סריקות עור' },
}

export const ADDON_PACK_KEYS = Object.keys(ADDON_PACKS) as AddonPackKey[]

export function addonPacksEnabled(env: Record<string, string | undefined> = { NEXT_PUBLIC_ADDON_PACKS: process.env.NEXT_PUBLIC_ADDON_PACKS }): boolean {
  return String(env.NEXT_PUBLIC_ADDON_PACKS || '').trim() === '1'
}

export function addonPackForCallSite(callSite: string): AddonPack | null {
  return ADDON_PACK_KEYS.map((k) => ADDON_PACKS[k]).find((p) => p.callSite === callSite) || null
}

/**
 * The button: "עוד 10 רילסים עם AI ב-29 ₪". It starts with a Hebrew word on purpose: a label that starts with "+10" begins with
 * characters that have no direction of their own, and in an RTL button the "+" and the number can land at the wrong end.
 */
export function addonButtonHe(p: AddonPack): string {
  return `עוד ${p.units} ${p.unitHe} ב-${priceHe(p.price)}`
}

// ── The WhatsApp bot, a monthly add-on (owner 2026-12-13: "כן תבנה את מסך הרכישה ב-149") ───────────────────────────────────────────
// Not a pack: a subscription of its own on top of the plan, charged to the same saved card when she turns it on and again every month
// until she cancels (lib/billing/service.ts buyBotAddon / renewBotAddons, table billing_recurring_addons). Our cost per business is
// about 45 ₪ a month (GreenAPI partner instance $0.40/day, Claude about $0.001 a message).
// OFF until the owner switches it on: NEXT_PUBLIC_BOT_ADDON=1 in Vercel (read by the server and the app; a redeploy is needed). Buying
// also needs billing on (BILLING_UI_ENABLED), the connect screen's own switches (BOT_CONNECT_ENABLED, GREENAPI_WEBHOOK_SECRET) and
// add_bot_addon_2026-12-13.sql.
export const BOT_ADDON = { key: 'bot', price: 149, titleHe: 'בוט ווטסאפ חכם' } as const

export function botAddonEnabled(env: Record<string, string | undefined> = { NEXT_PUBLIC_BOT_ADDON: process.env.NEXT_PUBLIC_BOT_ADDON }): boolean {
  return String(env.NEXT_PUBLIC_BOT_ADDON || '').trim() === '1'
}
