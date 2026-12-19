'use client';

// app/MetaPixel.tsx
//
// Kalmea's own Meta Pixel, for the landing page and the signup page ONLY (lib/metaPixel.ts says why and where).
// Renders nothing at all while NEXT_PUBLIC_META_PIXEL_ID is empty.
//
// Consent first (2026-11-16): the pixel sets Meta's _fbp cookie, so it loaded only after the visitor tapped "אישור" on the
// small bar below. Since 2026-12-19 the bar is off (the owner's choice, NEXT_PUBLIC_AD_CONSENT_BAR=true brings it back): the
// pixel loads for everyone who has not opted out on /privacy, and the privacy policy says so.

import { useEffect, useState } from 'react';
import Script from 'next/script';
import Link from 'next/link';
import { metaPixelId, ensureFbq, trackPageView, META_PIXEL_SCRIPT_SRC, readAdConsent, saveAdConsent, adConsentBarEnabled, adMeasurementAllowed, type AdConsent } from '@/lib/metaPixel';
import { NO_TRACK_KEY } from './PublicAnalytics';
import { siteTrFor, sitePath } from '@/lib/i18n/siteTr';
import { dirOf, type Lang } from '@/lib/i18n/core';

// The owner's own browser, marked once with ?no-track=1 (app/PublicAnalytics.tsx), is not counted here either.
// The query is handled here too, so ?no-track=1 works on whichever page she opens first (the landing or /signup).
const ownBrowser = () => {
  try {
    const q = window.location.search;
    if (/[?&]no-track=1(&|$)/.test(q)) localStorage.setItem(NO_TRACK_KEY, '1');
    if (/[?&]track=1(&|$)/.test(q)) localStorage.removeItem(NO_TRACK_KEY);
    return localStorage.getItem(NO_TRACK_KEY) === '1';
  } catch { return false; }
};

// lang: the page's language (/ar, /en and their sign-up pages); the consent bar speaks it. Hebrew by default.
// pageView false: load the pixel without a PageView (the book's welcome page, which reports only its Purchase).
// onReady: called once the visitor has consented and the pixel may be used (not in the owner's own marked browser).
export default function MetaPixel({ lang = 'he', pageView = true, onReady }: { lang?: Lang; pageView?: boolean; onReady?: () => void } = {}) {
  const tr = siteTrFor(lang);
  const id = metaPixelId();
  const [load, setLoad] = useState(false);
  // undefined = not read yet (server render / first paint), so the bar never flashes for someone who already chose.
  const [consent, setConsent] = useState<AdConsent | undefined>(undefined);
  const [own, setOwn] = useState(false);
  // The consent bar is off by default (lib/metaPixel.ts adConsentBarEnabled): the pixel runs unless she opted out on /privacy.
  const barOn = adConsentBarEnabled();

  useEffect(() => {
    if (!id) return;
    setOwn(ownBrowser());
    setConsent(readAdConsent());
  }, [id]);

  // One PageView per page she lands on, including a client-side move from the landing to /signup.
  useEffect(() => {
    if (!id || ownBrowser()) return;
    if (consent === undefined || !adMeasurementAllowed(consent, barOn)) return;
    // Without a PageView the fbq stub must still exist before fbevents.js loads, or the script throws "fbq is not defined"
    // (the book's welcome page, live check 2026-12-19).
    if (pageView) trackPageView(id); else ensureFbq(id);
    setLoad(true);
    onReady?.();
    // onReady is read once per consent change on purpose: a new function each render must not fire it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, consent, pageView, barOn]);

  if (!id) return null;
  const choose = (v: 'yes' | 'no') => { saveAdConsent(v); setConsent(v); };
  const showBar = barOn && consent === null && !own;
  if (!showBar && !load) return null;
  if (!showBar) return <Script id="kl-meta-pixel" src={META_PIXEL_SCRIPT_SRC} strategy="afterInteractive" />;

  return (
    <div
      role="region"
      aria-label={tr("הסכמה למדידת מודעות")}
      dir={dirOf(lang)}
      style={{
        position: 'fixed', insetInline: 12, bottom: 'calc(12px + env(safe-area-inset-bottom))', zIndex: 60,
        maxWidth: 520, marginInline: 'auto', background: 'var(--k-cream)', color: 'var(--k-green)',
        border: '1px solid var(--k-sage)', borderRadius: 16, boxShadow: '0 8px 28px rgba(20,38,31,0.14)',
        padding: '12px 14px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10,
        fontSize: 'var(--t-sm, 14px)', lineHeight: 1.5,
      }}
    >
      <p style={{ margin: 0, flex: '1 1 220px' }}>
        {tr("נשמח למדוד אילו מודעות מביאות אלינו נרשמות (Meta Pixel, עוגייה אחת). לא נשלחים שם, טלפון או אימייל.")}{' '}
        <Link href={sitePath("/privacy", lang)} style={{ color: 'var(--k-green)', textDecoration: 'underline' }}>{tr("פרטים")}</Link>
      </p>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" onClick={() => choose('no')}
          style={{ minHeight: 40, padding: '0 14px', borderRadius: 999, border: '1px solid var(--k-green)', background: 'transparent', color: 'var(--k-green)', font: 'inherit', fontWeight: 600, cursor: 'pointer' }}>
          {tr("לא תודה")}
        </button>
        <button type="button" onClick={() => choose('yes')}
          style={{ minHeight: 40, padding: '0 18px', borderRadius: 999, border: 'none', background: 'var(--k-green)', color: 'var(--k-cream)', font: 'inherit', fontWeight: 600, cursor: 'pointer' }}>
          {tr("אישור")}
        </button>
      </div>
    </div>
  );
}
