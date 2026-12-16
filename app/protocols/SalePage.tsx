'use client';
// app/protocols/SalePage.tsx
//
// "512 פרוטוקולים" on its own: what is in it, the price (149 ₪ instead of 179 ₪, one payment), and a short form that opens Grow's
// payment page on her own account (/api/book-sale/start, lib/bookSale.ts). Shown only while BOOK_SALE_ENABLED is on (app/protocols/page.tsx).
// After paying, Grow sends the buyer to /protocols/welcome. When the payment page cannot open, the WhatsApp line is the way to buy.
import { useEffect, useState } from 'react';
import { BOOK_COPY } from '@/lib/bookSaleCopy';
import { useT, DocumentLang } from '@/lib/i18n/react';
import { sitePath, type Lang } from '@/lib/i18n/core';
import { KALMEA_SUPPORT_WHATSAPP } from '@/lib/support';
import { BookFrame, btn, card, field, label, small, ink } from './bookUi';

export default function SalePage({ lang }: { lang: Lang }) {
  const t = useT(BOOK_COPY, lang);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [payFailed, setPayFailed] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  useEffect(() => { try { setCancelled(new URLSearchParams(window.location.search).get('cancelled') === '1'); } catch { /* none */ } }, []);

  const wa = `https://wa.me/${KALMEA_SUPPORT_WHATSAPP}?text=${encodeURIComponent(t('waText'))}`;
  const readPath = sitePath('/protocols/read', lang);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(''); setPayFailed(false);
    if (!agree) return setErr(t('errConsent'));
    setBusy(true);
    try {
      const r = await fetch('/api/book-sale/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fullName: name, email, phone, lang }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok && j.url) { window.location.assign(j.url); return; }
      if (r.status === 429) setErr(t('errBusy'));
      else if (j.reason === 'email') setErr(t('errEmail'));
      else if (j.reason === 'name') setErr(t('errName'));
      else if (j.reason === 'phone') setErr(t('errPhone'));
      else { setErr(t('errPay')); setPayFailed(true); }
    } catch {
      setErr(t('errPay')); setPayFailed(true);
    }
    setBusy(false);
  }

  return (
    <BookFrame lang={lang}>
      <DocumentLang lang={lang} />
      <div style={{ width: 64, height: 3, background: '#C2A06B', borderRadius: 2, margin: '8px auto 18px' }} aria-hidden="true" />
      <p style={{ textAlign: 'center', fontSize: 15, fontWeight: 600, margin: 0, color: '#4B5A50' }}>{t('kicker')}</p>
      <h1 className="serif" data-testid="book-sale-title" style={{ textAlign: 'center', fontSize: 40, lineHeight: 1.15, margin: '6px 0 10px', fontWeight: 900 }}>{t('title')}</h1>
      <p style={{ textAlign: 'center', fontSize: 17, lineHeight: 1.7, margin: '0 0 6px' }}>{t('lead')}</p>

      <ul style={{ ...card, listStyle: 'none', padding: '14px 18px' }}>
        {(['b1', 'b2', 'b3', 'b4'] as const).map((k) => (
          <li key={k} style={{ display: 'flex', gap: 10, alignItems: 'baseline', padding: '6px 0', fontSize: 16, lineHeight: 1.6 }}>
            <span aria-hidden="true" style={{ color: '#C2A06B', fontWeight: 900 }}>✓</span><span>{t(k)}</span>
          </li>
        ))}
      </ul>

      <section style={{ ...card, textAlign: 'center', background: 'var(--k-petal, #FBEDE9)', borderColor: '#F0D6CF' }} aria-label={t('price')}>
        <p data-testid="book-sale-price" style={{ margin: 0, fontSize: 40, fontWeight: 900, lineHeight: 1.1 }}><bdi>{t('price')}</bdi></p>
        <p style={{ margin: '4px 0 0', fontSize: 16 }}><s><bdi>{t('listPrice')}</bdi></s></p>
        <p style={{ margin: '6px 0 0', fontSize: 15, fontWeight: 600 }}>{t('priceNote')}</p>
      </section>

      {cancelled && <p role="status" style={{ ...small, fontSize: 15, color: '#8A3B2E', textAlign: 'center' }}>{t('cancelled')}</p>}

      <form onSubmit={submit} style={card} noValidate>
        <label style={label} htmlFor="bk-name">{t('name')}</label>
        <input id="bk-name" style={field} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
        <label style={label} htmlFor="bk-email">{t('email')}</label>
        <input id="bk-email" style={field} type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        <p style={small}>{t('emailNote')}</p>
        <label style={label} htmlFor="bk-phone">{t('phone')}</label>
        <input id="bk-phone" style={field} type="tel" dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" required />
        <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', margin: '16px 0 4px', fontSize: 14, lineHeight: 1.6, cursor: 'pointer' }}>
          <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ width: 20, height: 20, marginTop: 2, flex: 'none' }} data-testid="book-sale-consent" />
          <span>{t('consent')}<a href={sitePath('/terms', lang)} target="_blank" rel="noopener" style={{ color: ink, fontWeight: 600 }}>{t('terms')}</a>{t('consentAnd')}<a href={sitePath('/privacy', lang)} target="_blank" rel="noopener" style={{ color: ink, fontWeight: 600 }}>{t('privacy')}</a></span>
        </label>
        {err && <p role="alert" style={{ ...small, color: '#8A3B2E', fontSize: 14 }}>{err}</p>}
        <button type="submit" style={{ ...btn, marginTop: 14, opacity: busy ? 0.7 : 1 }} disabled={busy} data-testid="book-sale-pay">{busy ? t('paying') : `${t('pay')} · ${t('price')}`}</button>
        <p style={{ ...small, textAlign: 'center' }}>{t('payNote')}</p>
        {payFailed && <p style={{ textAlign: 'center', margin: '10px 0 0' }}><a href={wa} target="_blank" rel="noopener" style={{ color: ink, fontWeight: 700 }}>{t('whatsapp')}</a></p>}
      </form>

      <p style={{ textAlign: 'center', fontSize: 15, margin: '18px 0 6px' }}>
        {t('join')} <a href={sitePath('/signup', lang)} style={{ color: ink, fontWeight: 700 }}>{t('joinLink')}</a>
      </p>
      <p style={{ textAlign: 'center', fontSize: 15, margin: 0 }}>
        {t('bought')} <a href={`${sitePath('/login', lang)}?next=${encodeURIComponent(readPath)}`} style={{ color: ink, fontWeight: 700 }} data-testid="book-sale-login">{t('login')}</a>
      </p>
    </BookFrame>
  );
}
