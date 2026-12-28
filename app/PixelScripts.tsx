'use client'
// app/PixelScripts.tsx
//
// A cosmetician's own Meta / TikTok / Google tags (app/TenantPixels.tsx), on her public page and booking page only.
// IDs are re-checked here against the strict shapes in lib/pixels/ids.ts, so a value that is somehow wrong is skipped instead of landing in a script.
//
// Consent first, like Kalmea's own pixel (app/MetaPixel.tsx): these tags set ad cookies, so nothing loads and no event fires until her
// visitor taps "אישור" on the small bar. "לא תודה" is remembered too. The choice is per browser (localStorage), separate from Kalmea's own.
// The page's Content-Security-Policy allows the three ad hosts only on these pages (lib/securityHeaders.ts, tenantPixels).
import { useEffect, useState } from 'react'
import Script from 'next/script'
import { META_PIXEL_RE, TIKTOK_PIXEL_RE, GOOGLE_TAG_RE } from '@/lib/pixels/ids'

export const BIZ_AD_CONSENT_KEY = 'kl_biz_ad_consent'

const COPY: Record<string, { text: string; yes: string; no: string; label: string }> = {
  he: { text: 'העסק מודד אילו מודעות מביאות אליו הזמנות (עוגיות של מטא, טיקטוק או גוגל). לא נשלחים שם, טלפון או אימייל.', yes: 'אישור', no: 'לא תודה', label: 'הסכמה למדידת מודעות' },
  ar: { text: 'يقيس العمل أيّ الإعلانات تجلب إليه الحجوزات (ملفات تعريف ارتباط من ميتا أو تيك توك أو جوجل). لا يُرسَل اسم أو هاتف أو بريد إلكتروني.', yes: 'موافقة', no: 'لا، شكرًا', label: 'الموافقة على قياس الإعلانات' },
  en: { text: 'This business measures which ads bring in bookings (Meta, TikTok or Google cookies). No name, phone or email is sent.', yes: 'OK', no: 'No thanks', label: 'Consent to ad measurement' },
}

type Props = { meta?: string | null; tiktok?: string | null; google?: string | null; lang?: string }
type Consent = 'yes' | 'no' | null

const readConsent = (): Consent => {
  try { const v = localStorage.getItem(BIZ_AD_CONSENT_KEY); return v === 'yes' || v === 'no' ? v : null } catch { return null }
}

export default function PixelScripts({ meta, tiktok, google, lang = 'he' }: Props) {
  const m = meta && META_PIXEL_RE.test(meta) ? meta : null
  const t = tiktok && TIKTOK_PIXEL_RE.test(tiktok) ? tiktok : null
  const g = google && GOOGLE_TAG_RE.test(google) ? google : null
  // undefined = not read yet (server render / first paint), so the bar never flashes for someone who already chose.
  const [consent, setConsent] = useState<Consent | undefined>(undefined)
  useEffect(() => { setConsent(readConsent()) }, [])
  if (!m && !t && !g) return null
  if (consent === undefined || consent === 'no') return null
  if (consent === null) {
    const c = COPY[lang] || COPY.he
    const choose = (v: 'yes' | 'no') => { try { localStorage.setItem(BIZ_AD_CONSENT_KEY, v) } catch { /* this page only */ } setConsent(v) }
    return (
      <div role="region" aria-label={c.label} dir={lang === 'en' ? 'ltr' : 'rtl'} data-testid="biz-ad-consent"
        style={{ position: 'fixed', insetInline: 12, bottom: 'calc(12px + env(safe-area-inset-bottom))', zIndex: 60, maxWidth: 520, marginInline: 'auto', background: '#fff', color: '#1f2a24', border: '1px solid rgba(0,0,0,0.12)', borderRadius: 16, boxShadow: '0 8px 28px rgba(20,38,31,0.14)', padding: '12px 14px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, fontSize: 14, lineHeight: 1.5 }}>
        <p style={{ margin: 0, flex: '1 1 220px' }}>{c.text}</p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" onClick={() => choose('no')} style={{ minHeight: 40, padding: '0 14px', borderRadius: 999, border: '1px solid #1f2a24', background: 'transparent', color: '#1f2a24', font: 'inherit', fontWeight: 600, cursor: 'pointer' }}>{c.no}</button>
          <button type="button" onClick={() => choose('yes')} style={{ minHeight: 40, padding: '0 18px', borderRadius: 999, border: 'none', background: '#1f2a24', color: '#fff', font: 'inherit', fontWeight: 600, cursor: 'pointer' }}>{c.yes}</button>
        </div>
      </div>
    )
  }
  const scope = 'tenant'
  return (
    <>
      {m && (
        <Script id={`px-meta-${scope}`} strategy="afterInteractive">{`
!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('init',${JSON.stringify(m)});fbq('track','PageView');`}</Script>
      )}
      {t && (
        <Script id={`px-tiktok-${scope}`} strategy="afterInteractive">{`
!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=["page","track","identify","instances","debug","on","off","once","ready","alias","group","enableCookie","disableCookie"],ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};ttq.load=function(e,n){var r="https://analytics.tiktok.com/i18n/pixel/events.js";ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=r,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};var o=document.createElement("script");o.type="text/javascript",o.async=!0,o.src=r+"?sdkid="+e+"&lib="+t;var a=document.getElementsByTagName("script")[0];a.parentNode.insertBefore(o,a)};
ttq.load(${JSON.stringify(t)});ttq.page();}(window,document,'ttq');`}</Script>
      )}
      {g && (
        <>
          <Script id={`px-gtag-src-${scope}`} src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(g)}`} strategy="afterInteractive" />
          <Script id={`px-gtag-${scope}`} strategy="afterInteractive">{`
window.dataLayer=window.dataLayer||[];window.gtag=function(){window.dataLayer.push(arguments)};gtag('js',new Date());gtag('config',${JSON.stringify(g)});`}</Script>
        </>
      )}
    </>
  )
}
