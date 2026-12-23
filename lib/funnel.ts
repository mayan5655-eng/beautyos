// lib/funnel.ts
//
// The step counter on Kalmea's own public pages (owner, 2026-12-23): ~1,000 landing page views from the launch ads and not one
// signup attempt, and nothing told us where they stopped. Each step a visitor takes is one row in public.landing_funnel
// (supabase/migrations/add_landing_funnel_2026-12-23.sql), written by app/api/funnel:
//   landing_view -> cta_click -> signup_view -> signup_submit -> signup_ok / signup_error
// and the side paths (quiz_click, demo_click, wa_click, wa_lead_open, wa_lead_ok, scroll_50).
//
// No personal data: a random id kept for the tab only (sessionStorage), the language, the path, the campaign's utm_* and
// whether the visit came from an ad (fbclid / utm). No IP, no email, no phone, no cookie. The owner's own browser is skipped
// the same way as Vercel Analytics (?no-track=1 sets localStorage kl_no_track, app/PublicAnalytics.tsx).
//
// The report: the SQL at the bottom of the migration, or see docs in the same file.

export const FUNNEL_STEPS = [
  'landing_view', 'scroll_50', 'cta_click', 'quiz_click', 'demo_click', 'wa_click',
  'wa_lead_open', 'wa_lead_ok', 'signup_view', 'signup_submit', 'signup_ok', 'signup_error',
] as const;
export type FunnelStep = (typeof FUNNEL_STEPS)[number];

/** Steps counted once per tab even if the page re-renders or she goes back and forth. */
const ONCE_PER_TAB: ReadonlySet<string> = new Set(['landing_view', 'scroll_50', 'signup_view', 'wa_lead_open'])

const SESSION_KEY = 'kl_funnel_sid'
const ATTR_KEY = 'kl_funnel_attr'
const NO_TRACK_KEY = 'kl_no_track'
export const FUNNEL_ENDPOINT = '/api/funnel'

const clip = (v: unknown, n: number): string | null => {
  if (typeof v !== 'string') return null
  const t = v.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n)
  return t || null
}

export type FunnelRow = {
  session_id: string
  step: FunnelStep
  lang: 'he' | 'ar' | 'en'
  path: string | null
  detail: string | null
  utm_source: string | null
  utm_campaign: string | null
  utm_content: string | null
  from_ad: boolean
}

/** The row to insert for a posted body, or null when anything about it is wrong (the endpoint then stores nothing). */
export function parseFunnelBody(body: unknown): FunnelRow | null {
  if (!body || typeof body !== 'object') return null
  const b = body as Record<string, unknown>
  const sid = typeof b.s === 'string' ? b.s : ''
  if (!/^[a-z0-9]{8,32}$/.test(sid)) return null
  if (typeof b.step !== 'string' || !(FUNNEL_STEPS as readonly string[]).includes(b.step)) return null
  const lang = b.lang === 'ar' || b.lang === 'en' ? b.lang : 'he'
  const path = clip(b.path, 80)
  return {
    session_id: sid,
    step: b.step as FunnelStep,
    lang,
    path: path && path.startsWith('/') ? path.split('?')[0].slice(0, 80) : null,
    detail: clip(b.detail, 60),
    utm_source: clip(b.us, 60),
    utm_campaign: clip(b.uc, 120),
    utm_content: clip(b.ux, 120),
    from_ad: b.ad === true,
  }
}

// ── browser side ─────────────────────────────────────────────────────────────

type Attr = { us?: string; uc?: string; ux?: string; ad?: boolean }

function randomId(): string {
  const a = new Uint8Array(12)
  crypto.getRandomValues(a)
  return Array.from(a, (x) => (x % 36).toString(36)).join('')
}

/** The campaign that brought this tab, read from the first page's address and kept for the tab (the signup page has no utm). */
function tabAttribution(): Attr {
  try {
    const kept = sessionStorage.getItem(ATTR_KEY)
    if (kept) return JSON.parse(kept) as Attr
    const q = new URLSearchParams(window.location.search)
    const attr: Attr = {
      us: q.get('utm_source') || undefined,
      uc: q.get('utm_campaign') || undefined,
      ux: q.get('utm_content') || undefined,
      ad: !!(q.get('fbclid') || q.get('gclid') || q.get('ttclid') || q.get('utm_source')),
    }
    sessionStorage.setItem(ATTR_KEY, JSON.stringify(attr))
    return attr
  } catch { return {} }
}

/** Count one step. Never throws, never blocks the page: a lost event is fine, a broken page is not. */
export function trackFunnel(step: FunnelStep, o: { lang?: string; detail?: string } = {}): void {
  try {
    if (typeof window === 'undefined') return
    try { if (localStorage.getItem(NO_TRACK_KEY) === '1') return } catch { /* storage blocked: count it */ }
    let sid = sessionStorage.getItem(SESSION_KEY)
    if (!sid) { sid = randomId(); sessionStorage.setItem(SESSION_KEY, sid) }
    if (ONCE_PER_TAB.has(step)) {
      const k = `kl_funnel_${step}_${window.location.pathname}`
      if (sessionStorage.getItem(k)) return
      sessionStorage.setItem(k, '1')
    }
    const body = JSON.stringify({ s: sid, step, lang: o.lang || 'he', path: window.location.pathname, detail: o.detail, ...tabAttribution() })
    const blob = new Blob([body], { type: 'application/json' })
    if (navigator.sendBeacon && navigator.sendBeacon(FUNNEL_ENDPOINT, blob)) return
    void fetch(FUNNEL_ENDPOINT, { method: 'POST', body, headers: { 'content-type': 'application/json' }, keepalive: true }).catch(() => {})
  } catch { /* never let counting touch the page */ }
}

/** What kind of link a click on the homepage was, by its address; null for links we do not count. */
export function linkStep(href: string | null): { step: FunnelStep; detail?: string } | null {
  if (!href) return null
  if (/\/signup(\/|$|\?)/.test(href)) return { step: 'cta_click' }
  if (/\/bdika|\/calculator/.test(href)) return { step: 'quiz_click', detail: href.includes('calculator') ? 'calculator' : 'bdika' }
  if (/\/demo\//.test(href)) return { step: 'demo_click', detail: href.split('/demo/')[1]?.split(/[?#]/)[0] }
  if (/wa\.me\/|api\.whatsapp\.com/.test(href)) return { step: 'wa_click' }
  return null
}
