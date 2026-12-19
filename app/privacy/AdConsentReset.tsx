'use client';

// app/privacy/AdConsentReset.tsx
// The Meta Pixel opt-out on /privacy. With the consent bar off (default since 2026-12-19) it stops measurement in this
// browser for good ("no"); with the bar on it withdraws the consent so the bar asks again. Either way Meta's _fbp is cleared.
import { useState } from 'react';
import { saveAdConsent, adConsentBarEnabled } from '@/lib/metaPixel';
import type { Lang } from '@/lib/i18n/core';

// The two lines in the privacy page's language (/privacy/ar, /privacy/en pass theirs; Hebrew stays the default).
// With the consent bar on (NEXT_PUBLIC_AD_CONSENT_BAR=true): withdraw, and the bar asks again next visit.
const COPY: Record<Lang, [string, string]> = {
  he: ['ההסכמה בוטלה. בביקור הבא נשאל שוב.', 'לביטול ההסכמה למדידת מודעות בדפדפן הזה'],
  ar: ['أُلغيت الموافقة. سنسأل مرة أخرى في الزيارة القادمة.', 'لإلغاء الموافقة على قياس الإعلانات في هذا المتصفّح'],
  en: ['Consent withdrawn. We will ask again on your next visit.', 'Withdraw consent to ad measurement in this browser'],
};

// With the bar off (the default since 2026-12-19): the opt-out. Remembered in this browser ("no"), so nothing from Meta loads again.
const OPT_OUT: Record<Lang, [string, string]> = {
  he: ['המדידה הופסקה בדפדפן הזה.', 'להפסקת מדידת המודעות בדפדפן הזה'],
  ar: ['توقّف القياس في هذا المتصفّح.', 'لإيقاف قياس الإعلانات في هذا المتصفّح'],
  en: ['Measurement stopped in this browser.', 'Stop ad measurement in this browser'],
};

export default function AdConsentReset({ lang = 'he' }: { lang?: Lang }) {
  const [done, setDone] = useState(false);
  const barOn = adConsentBarEnabled();
  const copy = barOn ? COPY[lang] : OPT_OUT[lang];
  const reset = () => {
    saveAdConsent(barOn ? null : 'no');
    try { document.cookie = '_fbp=; Max-Age=0; path=/; domain=.' + location.hostname.replace(/^www\./, ''); document.cookie = '_fbp=; Max-Age=0; path=/'; } catch { /* nothing to clear */ }
    setDone(true);
  };
  return done
    ? <span role="status">{copy[0]}</span>
    : <button type="button" onClick={reset} style={{ font: 'inherit', fontWeight: 600, color: 'inherit', background: 'none', border: 'none', padding: 0, textDecoration: 'underline', cursor: 'pointer' }}>{copy[1]}</button>;
}
