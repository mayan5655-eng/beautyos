// lib/metaPixel.ts
//
// Meta Pixel for KALMEA'S OWN marketing: did an ad (Instagram, Facebook) bring a signup?
//
// Where it may run, and nowhere else: the Kalmea landing page (kalmea.app root, app/page.tsx -> app/LandingPage.jsx),
// the signup page (app/signup), the public money calculator (app/calculator, owner 2026-12-17: conversion campaigns) and the
// protocol book's sale and welcome pages (app/protocols, same day: book ads optimized for purchases). Never inside the app, and never on a business's public pages (her booking page,
// /pay, /confirm, intake, gift vouchers, reviews, /[slug]): those visitors are the cosmeticians' clients, not ours,
// and they are not tracked. test-meta-pixel.ts holds that line.
//
// Off unless NEXT_PUBLIC_META_PIXEL_ID is set to a numeric id: with it empty no script loads, no fbq exists, and the
// CSP never names Meta. Events: PageView on those pages, CompleteRegistration once after the server accepted a
// signup, Lead once after the calculator saved a lead, InitiateCheckout once when the book's sale page sends the buyer to Grow,
// Purchase once per purchase when the server says it was paid. No personal data: no advanced matching (init takes the id only),
// automatic event detection is off (autoConfig false, so Meta does not read buttons or forms), and no event carries parameters
// except Purchase, which carries only the price and the currency (Meta needs them to optimize for purchases).
// The welcome page's link holds a one-time token: app/protocols/welcome removes it from the address before the pixel mounts,
// because Meta reads the page address with every event.

export const META_PIXEL_SCRIPT_ORIGIN = 'https://connect.facebook.net';
export const META_PIXEL_SCRIPT_SRC = `${META_PIXEL_SCRIPT_ORIGIN}/en_US/fbevents.js`;
export const META_PIXEL_BEACON_ORIGIN = 'https://www.facebook.com';

/** The only paths whose response may allow the pixel in its CSP (next.config.ts). */
export const META_PIXEL_PATHS = [
  '/', '/signup', '/ar', '/en', '/signup/ar', '/signup/en', '/calculator', '/calculator/ar', '/calculator/en',
  // The clinic check, where the organic reels send people (owner 2026-12-21).
  '/bdika', '/bdika/ar',
  // The protocol book's sale page and the page Grow returns the buyer to (owner 2026-12-17: optimize the book ads for purchases).
  '/protocols', '/protocols/ar', '/protocols/en', '/protocols/welcome', '/protocols/welcome/ar', '/protocols/welcome/en',
] as const;

/** The pixel id, or null when it is not set (or not a plain numeric id, so a typo cannot inject anything). */
export function metaPixelId(env?: Record<string, string | undefined>): string | null {
  // The literal process.env.NEXT_PUBLIC_META_PIXEL_ID is what Next inlines into the browser bundle; process.env[...] is not.
  const v = String((env ? env.NEXT_PUBLIC_META_PIXEL_ID : process.env.NEXT_PUBLIC_META_PIXEL_ID) ?? '').trim();
  return /^\d{6,20}$/.test(v) ? v : null;
}

type Fbq = ((...args: unknown[]) => void) & { callMethod?: (...a: unknown[]) => void; queue?: unknown[]; push?: unknown; loaded?: boolean; version?: string };
type PixelWindow = Window & { fbq?: Fbq; _fbq?: Fbq };

/**
 * The standard fbq stub (it queues calls until fbevents.js loads), created once, with automatic event detection off
 * and init by id only (no advanced matching). Returns the fbq function, or null outside a browser / without an id.
 */
export function ensureFbq(id: string | null, w: PixelWindow | undefined = typeof window === 'undefined' ? undefined : (window as PixelWindow)): Fbq | null {
  if (!id || !w) return null;
  if (!w.fbq) {
    const n: Fbq = function (...args: unknown[]) {
      if (n.callMethod) n.callMethod(...args);
      else n.queue!.push(args);
    } as Fbq;
    if (!w._fbq) w._fbq = n;
    n.push = n;
    n.loaded = true;
    n.version = '2.0';
    n.queue = [];
    w.fbq = n;
    n('set', 'autoConfig', false, id);
    n('init', id);
  }
  return w.fbq;
}

// Consent (2026-11-16, bar off since 2026-12-19, see adConsentBarEnabled): with the bar on, nothing from Meta loads, and no
// event is queued, until the visitor taps "אישור" on the bar app/MetaPixel.tsx shows; with it off, until she opts out. The choice lives in this browser only (localStorage); "no" is
// remembered too, so the bar does not nag. /privacy has a button that clears it (app/privacy/AdConsentReset.tsx).
export const AD_CONSENT_KEY = 'kl_ad_consent';
export type AdConsent = 'yes' | 'no' | null;

export function readAdConsent(): AdConsent {
  try {
    const v = localStorage.getItem(AD_CONSENT_KEY);
    return v === 'yes' || v === 'no' ? v : null;
  } catch { return null; }
}

/**
 * The old "may we measure?" bar (2026-11-16), now off by the owner's choice (2026-12-19: "לבטל לגמרי"): the pixel runs on
 * these pages for everyone who has not opted out, and /privacy says so and offers the opt-out (app/privacy/AdConsentReset.tsx).
 * NEXT_PUBLIC_AD_CONSENT_BAR=true brings the bar back exactly as it was (consent first, nothing before "yes"). Kept, not deleted.
 * The literal process.env.NEXT_PUBLIC_AD_CONSENT_BAR is what Next inlines into the browser bundle.
 */
export function adConsentBarEnabled(env?: Record<string, string | undefined>): boolean {
  return String((env ? env.NEXT_PUBLIC_AD_CONSENT_BAR : process.env.NEXT_PUBLIC_AD_CONSENT_BAR) ?? '').trim().toLowerCase() === 'true';
}

/** May this browser be measured? With the bar: only after "yes". Without it: unless she opted out ("no"). */
export function adMeasurementAllowed(consent: AdConsent = readAdConsent(), barOn: boolean = adConsentBarEnabled()): boolean {
  return barOn ? consent === 'yes' : consent !== 'no';
}

export function saveAdConsent(v: AdConsent): void {
  try {
    if (v) localStorage.setItem(AD_CONSENT_KEY, v);
    else localStorage.removeItem(AD_CONSENT_KEY);
  } catch { /* blocked storage: the choice lasts for this page only */ }
}

/** PageView, for the landing and signup pages only (app/MetaPixel.tsx), and only after consent. */
export function trackPageView(id: string | null = metaPixelId(), w?: PixelWindow): boolean {
  try {
    const fbq = ensureFbq(id, w);
    if (!fbq) return false;
    fbq('track', 'PageView');
    return true;
  } catch { return false; }
}

/** CompleteRegistration, once per page life, with no parameters: called by app/signup only after signUp succeeded. */
let registered = false;
export function trackCompleteRegistration(id: string | null = metaPixelId(), w?: PixelWindow): boolean {
  if (registered) return false;
  if (!adMeasurementAllowed()) return false;
  try {
    const fbq = ensureFbq(id, w);
    if (!fbq) return false;
    fbq('track', 'CompleteRegistration');
    registered = true;
    return true;
  } catch { return false; }
}

/** Lead, once per page life, with no parameters: called by app/calculator only after the server took the lead. */
let leadSent = false;
export function trackLead(id: string | null = metaPixelId(), w?: PixelWindow): boolean {
  if (leadSent) return false;
  if (!adMeasurementAllowed()) return false;
  try {
    const fbq = ensureFbq(id, w);
    if (!fbq) return false;
    fbq('track', 'Lead');
    leadSent = true;
    return true;
  } catch { return false; }
}

/** InitiateCheckout, once per page life, with no parameters: app/protocols/SalePage, right before the browser goes to Grow. */
let checkoutSent = false;
export function trackInitiateCheckout(id: string | null = metaPixelId(), w?: PixelWindow): boolean {
  if (checkoutSent) return false;
  if (!adMeasurementAllowed()) return false;
  try {
    const fbq = ensureFbq(id, w);
    if (!fbq) return false;
    fbq('track', 'InitiateCheckout');
    checkoutSent = true;
    return true;
  } catch { return false; }
}

// Purchases already reported from this browser, by purchase id, so reopening the welcome link never counts a sale twice.
// The ids stay in this browser; Meta gets only the event, the price and the currency.
export const PURCHASES_SENT_KEY = 'kl_px_purchases';

/**
 * Purchase, once per purchase id: app/protocols/welcome, only after /api/book-sale/status said the payment went through
 * ('choose-password' or 'login'). Parameters: value and currency only.
 */
export function trackPurchase(purchaseId: string, value: number, currency: string, id: string | null = metaPixelId(), w?: PixelWindow): boolean {
  if (!purchaseId || !(value > 0) || !/^[A-Z]{3}$/.test(currency)) return false;
  if (!adMeasurementAllowed()) return false;
  let sent: string[] = [];
  try { const v = JSON.parse(localStorage.getItem(PURCHASES_SENT_KEY) || '[]'); if (Array.isArray(v)) sent = v.filter((x) => typeof x === 'string'); } catch { /* none */ }
  if (sent.includes(purchaseId)) return false;
  try {
    const fbq = ensureFbq(id, w);
    if (!fbq) return false;
    fbq('track', 'Purchase', { value, currency });
    try { localStorage.setItem(PURCHASES_SENT_KEY, JSON.stringify([...sent, purchaseId].slice(-20))); } catch { /* blocked storage */ }
    return true;
  } catch { return false; }
}

/** Test hook only. */
export function _resetMetaPixelForTests() { registered = false; leadSent = false; checkoutSent = false; }
