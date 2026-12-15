'use client';

// app/privacy/AdConsentReset.tsx
// Withdraws (or re-opens) the Meta Pixel consent given on the landing / signup bar (app/MetaPixel.tsx). Clears this
// browser's choice and Meta's own first-party cookie, so the bar asks again on the next visit.
import { useState } from 'react';
import { saveAdConsent } from '@/lib/metaPixel';
import type { Lang } from '@/lib/i18n/core';

// The two lines in the privacy page's language (/privacy/ar, /privacy/en pass theirs; Hebrew stays the default).
const COPY: Record<Lang, [string, string]> = {
  he: ['ההסכמה בוטלה. בביקור הבא נשאל שוב.', 'לביטול ההסכמה למדידת מודעות בדפדפן הזה'],
  ar: ['أُلغيت الموافقة. سنسأل مرة أخرى في الزيارة القادمة.', 'لإلغاء الموافقة على قياس الإعلانات في هذا المتصفّح'],
  en: ['Consent withdrawn. We will ask again on your next visit.', 'Withdraw consent to ad measurement in this browser'],
};

export default function AdConsentReset({ lang = 'he' }: { lang?: Lang }) {
  const [done, setDone] = useState(false);
  const reset = () => {
    saveAdConsent(null);
    try { document.cookie = '_fbp=; Max-Age=0; path=/; domain=.' + location.hostname.replace(/^www\./, ''); document.cookie = '_fbp=; Max-Age=0; path=/'; } catch { /* nothing to clear */ }
    setDone(true);
  };
  return done
    ? <span role="status">{COPY[lang][0]}</span>
    : <button type="button" onClick={reset} style={{ font: 'inherit', fontWeight: 600, color: 'inherit', background: 'none', border: 'none', padding: 0, textDecoration: 'underline', cursor: 'pointer' }}>{COPY[lang][1]}</button>;
}
