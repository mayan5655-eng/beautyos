'use client';
// app/protocols/welcome/WelcomePage.tsx
//
// Where Grow sends the buyer back after paying (?p=<purchase>&k=<one-time token>). It asks /api/book-sale/status what to show:
//   waiting          Grow's callback has not arrived yet: asks again every 2 seconds for a minute
//   choose-password  a new account: she chooses her password once (/api/book-sale/claim), is signed in, and the book opens
//   login            an account that already existed (or the password was chosen): sign in with it
//   review / failed / invalid   honest lines, with WhatsApp for help
import { useEffect, useRef, useState } from 'react';
import { BOOK_COPY } from '@/lib/bookSaleCopy';
import { useT, DocumentLang } from '@/lib/i18n/react';
import { sitePath, type Lang } from '@/lib/i18n/core';
import { KALMEA_SUPPORT_WHATSAPP } from '@/lib/support';
import { BookFrame, btn, card, field, label, small, ink } from '../bookUi';
import MetaPixel from '../../MetaPixel';
import { trackPurchase, metaPixelId } from '@/lib/metaPixel';

const WELCOME_KEY = 'kl_book_welcome';

type State = { state: 'loading' | 'waiting' | 'failed' | 'review' | 'invalid' | 'choose-password' | 'login'; email?: string; paid?: number };

export default function WelcomePage({ lang }: { lang: Lang }) {
  const t = useT(BOOK_COPY, lang);
  const [s, setS] = useState<State>({ state: 'loading' });
  const [slow, setSlow] = useState(false);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const q = useRef<{ p: string; k: string }>({ p: '', k: '' });
  // The Meta Pixel mounts only after the one-time token left the address bar (Meta reads the page address with every event).
  const [clean, setClean] = useState(false);
  const [pixelReady, setPixelReady] = useState(false);
  const readPath = sitePath('/protocols/read', lang);
  const loginHref = `${sitePath('/login', lang)}?next=${encodeURIComponent(readPath)}`;
  const wa = `https://wa.me/${KALMEA_SUPPORT_WHATSAPP}?text=${encodeURIComponent(t('waText'))}`;

  useEffect(() => {
    const u = new URLSearchParams(window.location.search);
    q.current = { p: u.get('p') || '', k: u.get('k') || '' };
    // With Kalmea's pixel on, the token leaves the address bar before the pixel mounts. This tab keeps it (sessionStorage), so a
    // refresh still opens the same purchase.
    if (metaPixelId()) {
      try {
        if (q.current.p && q.current.k) sessionStorage.setItem(WELCOME_KEY, JSON.stringify(q.current));
        else { const v = JSON.parse(sessionStorage.getItem(WELCOME_KEY) || 'null'); if (v && typeof v.p === 'string' && typeof v.k === 'string') q.current = { p: v.p, k: v.k }; }
        if (window.location.search) window.history.replaceState(window.history.state, '', window.location.pathname);
      } catch { /* blocked storage or history: the pixel then stays off on this page */ }
      setClean(!window.location.search);
    }
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let alive = true;
    const ask = async () => {
      tries += 1;
      try {
        const r = await fetch(`/api/book-sale/status?p=${encodeURIComponent(q.current.p)}&k=${encodeURIComponent(q.current.k)}`, { cache: 'no-store' });
        const j = (await r.json()) as State;
        if (!alive) return;
        setS(j);
        if (j.state === 'waiting') {
          if (tries >= 30) setSlow(true);
          else timer = setTimeout(ask, 2000);
        }
      } catch {
        if (alive) setS({ state: 'invalid' });
      }
    };
    ask();
    return () => { alive = false; if (timer) clearTimeout(timer); };
  }, []);

  // Purchase: only when the server says THIS link's Grow payment went through, once per purchase (lib/metaPixel.ts).
  useEffect(() => {
    if (pixelReady && s.paid && q.current.p) trackPurchase(q.current.p, s.paid, 'ILS');
  }, [pixelReady, s.paid]);

  async function choose(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (pw.length < 8) return setErr(t('wErrPassword'));
    setBusy(true);
    try {
      const r = await fetch('/api/book-sale/claim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...q.current, password: pw }) });
      const j = await r.json().catch(() => ({}));
      if (!j.ok) {
        setErr(j.reason === 'password' ? t('wErrPassword') : j.reason === 'used' ? t('wErrUsed') : t('wErr'));
        setBusy(false);
        return;
      }
      const { supabase } = await import('../../supabase');
      const { error } = await supabase.auth.signInWithPassword({ email: j.email, password: pw });
      window.location.assign(error ? loginHref : readPath);
    } catch {
      setErr(t('wErr'));
      setBusy(false);
    }
  }

  const waLine = <p style={{ textAlign: 'center', margin: '14px 0 0' }}><a href={wa} target="_blank" rel="noopener" style={{ color: ink, fontWeight: 700 }}>WhatsApp</a></p>;

  return (
    <BookFrame lang={lang}>
      <DocumentLang lang={lang} />
      <h1 className="serif" style={{ textAlign: 'center', fontSize: 34, fontWeight: 900, margin: '12px 0 4px' }}>{t('title')}</h1>
      <div style={card} data-testid={`book-welcome-${s.state}`}>
        {(s.state === 'loading' || s.state === 'waiting') && (
          <>
            <p role="status" style={{ margin: 0, fontSize: 17, textAlign: 'center' }}>{t('wWaiting')}</p>
            {slow && <><p style={{ ...small, textAlign: 'center' }}>{t('wSlow')}</p>{waLine}</>}
          </>
        )}
        {s.state === 'choose-password' && (
          <form onSubmit={choose} noValidate>
            <p style={{ margin: 0, fontSize: 20, fontWeight: 800, textAlign: 'center' }}>{t('wThanks')}</p>
            <p style={{ margin: '6px 0 0', fontSize: 16, textAlign: 'center' }}>{t('wChoose')}</p>
            <label style={label}>{t('wEmail')}</label>
            <p dir="ltr" style={{ ...field, display: 'flex', alignItems: 'center', margin: 0, background: '#F6F2EA' }}>{s.email}</p>
            <label style={label} htmlFor="bk-pw">{t('wPassword')}</label>
            <input id="bk-pw" style={field} type="password" dir="ltr" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" minLength={8} data-testid="book-welcome-password" />
            {err && <p role="alert" style={{ ...small, color: '#8A3B2E', fontSize: 14 }}>{err}</p>}
            <button type="submit" style={{ ...btn, marginTop: 14, opacity: busy ? 0.7 : 1 }} disabled={busy} data-testid="book-welcome-open">{t('wOpen')}</button>
          </form>
        )}
        {s.state === 'login' && (
          <>
            <p style={{ margin: 0, fontSize: 20, fontWeight: 800, textAlign: 'center' }}>{t('wLoginTitle')}</p>
            <p style={{ margin: '6px 0 14px', fontSize: 16, textAlign: 'center' }}>{t('wLoginBody')} <bdi dir="ltr">{s.email}</bdi></p>
            <a href={loginHref} style={{ ...btn, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>{t('login')}</a>
          </>
        )}
        {s.state === 'review' && <><p style={{ margin: 0, fontSize: 17, textAlign: 'center' }}>{t('wReview')}</p>{waLine}</>}
        {s.state === 'failed' && (
          <>
            <p style={{ margin: '0 0 14px', fontSize: 17, textAlign: 'center' }}>{t('wFailed')}</p>
            <a href={sitePath('/protocols', lang)} style={{ ...btn, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>{t('wTryAgain')}</a>
          </>
        )}
        {s.state === 'invalid' && <><p style={{ margin: 0, fontSize: 17, textAlign: 'center' }}>{t('wInvalid')}</p>{waLine}</>}
      </div>
      {clean && <MetaPixel lang={lang} pageView={false} onReady={() => setPixelReady(true)} />}
    </BookFrame>
  );
}
