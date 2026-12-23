'use client';
// app/protocols/SalePage.tsx
//
// "512 פרוטוקולים" on its own: what is in it, the price (149 ₪ instead of 179 ₪, one payment), and a short form that opens Grow's
// payment page on her own account (/api/book-sale/start, lib/bookSale.ts). Shown only while BOOK_SALE_ENABLED is on (app/protocols/page.tsx).
// After paying, Grow sends the buyer to /protocols/welcome. When the payment page cannot open, the WhatsApp line is the way to buy.
import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import type React from 'react';
import { BOOK_COPY } from '@/lib/bookSaleCopy';
import { useT, DocumentLang } from '@/lib/i18n/react';
import { sitePath, type Lang } from '@/lib/i18n/core';
import { KALMEA_SUPPORT_WHATSAPP } from '@/lib/support';
import { BookFrame, btn, card, field, label, small, ink } from './bookUi';
import MetaPixel from '../MetaPixel';
import FaceMap, { FACE_GOLD } from './FaceMap';
const FACE_PHOTO = true;
// The face illustration shows the massage of 3.1; the preview is now the 6.1 peel (owner, 2026-12-21: "פרוטוקול יותר מתוחכם"), so it is hidden, not deleted.
const SHOW_FACE_MAP = false;
import { trackInitiateCheckout } from '@/lib/metaPixel';
import p61he from '@/data/protocol-book/he/06-01-lactic-first-peel.json';
import p61ar from '@/data/protocol-book/ar/06-01-lactic-first-peel.json';
import p61en from '@/data/protocol-book/en/06-01-lactic-first-peel.json';
import BOOK_INDEX from '@/lib/protocolBook/index.json';
import { questionPath } from '@/lib/bookQuestions';

// The real protocol 6.1 (first lactic peel), one of the five free samples (lib/protocolBook.ts SAMPLE_IDS), so showing it here gives nothing paid away. Its [[glossary]] marks are shown as plain words.
type Preview = { number: string; title: string; subtitle: string; tags: string[]; glance: string[][]; say: string[][]; mistakes: string[][];
  contra: { items: string[] }; steps: Array<{ title: string }>; after: { items: string[] }; doctor: string;
  adjust: { rows: string[][] } };
// The rows of the adjustment table shown on the sale page (home prep, retinol stop, endpoint, interval, season).
const ADJUST_ROWS = [0, 2, 5, 7, 8];
const PREVIEW: Record<Lang, Preview> = { he: p61he as Preview, ar: p61ar as Preview, en: p61en as Preview };
const plain = (s: string) => String(s).replace(/\[\[([^\]]+)\]\]/g, '$1').replace(/\{\{form:[^}]+\}\}/g, '').replace(/<[^>]+>/g, '');
const pvHead = (color: string): React.CSSProperties => ({ margin: '14px 0 6px', fontSize: 14, fontWeight: 800, color });
const pvList: React.CSSProperties = { margin: 0, paddingInlineStart: 20, listStyle: 'disc', fontSize: 15, lineHeight: 1.6 };

// Contents in nine groups of chapters; each count is the number of protocols in those chapters in the book's index (512 in all).
const GROUP_CHAPTERS: Array<[key: string, chapters: number[]]> = [
  ['g1', [2]], ['g2', [3, 4, 5, 12, 13, 14]], ['g3', [6, 7]], ['g4', [8, 9, 10, 11]], ['g5', [15, 16]], ['g6', [17]],
  ['g7', [18, 19, 20]], ['g8', [21, 22, 23]], ['g9', [24, 25]],
];
const GROUPS: Array<[key: string, count: number]> = GROUP_CHAPTERS.map(([k, chs]) => [k, BOOK_INDEX.protocols.filter((x) => chs.includes(x.ch)).length]);
const gold = '#C2A06B';
const h2: React.CSSProperties = { fontSize: 22, fontWeight: 900, margin: '28px 0 4px', textAlign: 'center', lineHeight: 1.3 };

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
  // The sticky buy bar (owner, 2026-12-20): shown once the top button has scrolled away, hidden again while the price card or the
  // form is on screen, so it never covers the form it points to.
  const topCta = useRef<HTMLAnchorElement>(null);
  const buyZone = useRef<HTMLDivElement>(null);
  const [topSeen, setTopSeen] = useState(true);
  const [buySeen, setBuySeen] = useState(false);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.target === topCta.current) setTopSeen(e.isIntersecting || e.boundingClientRect.top > 0);
      if (e.target === buyZone.current) setBuySeen(e.isIntersecting);
    }));
    if (topCta.current) io.observe(topCta.current);
    if (buyZone.current) io.observe(buyZone.current);
    return () => io.disconnect();
  }, []);
  const sticky = !topSeen && !buySeen;

  const wa = `https://wa.me/${KALMEA_SUPPORT_WHATSAPP}?text=${encodeURIComponent(t('waText'))}`;
  const readPath = sitePath('/protocols/read', lang);
  const preview = PREVIEW[lang] ?? PREVIEW.he;
  // The pregnancy row of the glance table answers the first question on the page (pain1).
  const pregnancy = preview.glance[3];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(''); setPayFailed(false);
    if (!agree) return setErr(t('errConsent'));
    setBusy(true);
    try {
      const r = await fetch('/api/book-sale/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fullName: name, email, phone, lang }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok && j.url) {
        // A moment for Meta's beacon to leave before the page unloads, only when an event was actually sent.
        if (trackInitiateCheckout()) setTimeout(() => window.location.assign(j.url), 150);
        else window.location.assign(j.url);
        return;
      }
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
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
        <a href={sitePath('/', lang)} aria-label="Kalmea"><Image src="/kalmea-wordmark.png" alt="Kalmea" width={120} height={35} priority /></a>
        <a href="#buy" style={{ background: ink, color: 'var(--k-cream, #FBF8F1)', borderRadius: 999, padding: '8px 16px', fontSize: 14, fontWeight: 700, textDecoration: 'none' }}>{t('buy')}</a>
      </header>

      <Image src={`/book/book-cover-${lang}.webp`} alt={`${t('bookName')} · ${t('bookSub')}`} width={1400} height={1750} priority sizes="(max-width: 560px) 100vw, 520px"
        style={{ width: '100%', height: 'auto', borderRadius: 22, display: 'block' }} />
      {/* Owner, 2026-12-20: the need first ("מא' ועד ת'"), the book's name as the line above it. */}
      <p style={{ textAlign: 'center', fontSize: 15, fontWeight: 700, margin: '18px 0 0', color: gold }}>{t('bookName')} · {t('bookSub')}</p>
      <h1 className="serif" data-testid="book-sale-title" style={{ textAlign: 'center', fontSize: 32, lineHeight: 1.2, margin: '6px 0 4px', fontWeight: 900 }}>{t('heroTitle')}</h1>
      <p style={{ textAlign: 'center', fontSize: 17, lineHeight: 1.7, margin: '10px 0 16px' }}>{t('heroLine')}</p>
      <a ref={topCta} href="#buy" style={{ ...btn, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }} data-testid="book-sale-cta-top">{t('buy')} · {t('price')}</a>
      <p style={{ ...small, textAlign: 'center' }}>{t('launch')} · <s>{t('listPrice')}</s> · {t('priceNote')}</p>

      <section data-testid="book-sale-pain" style={{ ...card, marginTop: 22 }}>
        <p className="serif" style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 900 }}>{t('painTitle')}</p>
        <ul style={{ margin: 0, paddingInlineStart: 20, listStyle: 'disc', fontSize: 16, lineHeight: 1.7 }}>
          {(['pain1', 'pain2', 'pain3', 'pain4'] as const).map((k) => <li key={k} style={{ marginBottom: 4 }}>{t(k)}</li>)}
        </ul>
        <p style={{ margin: '12px 0 0', fontSize: 16, lineHeight: 1.7, fontWeight: 700 }}>{t('painFix')}</p>
      </section>

      <div data-testid="book-sale-steps" style={{ display: 'grid', gap: 10, margin: '22px 0 0' }}>
        {(['Before', 'During', 'After'] as const).map((k, i) => (
          <section key={k} style={{ ...card, margin: 0, display: 'flex', gap: 14, alignItems: 'flex-start' }}>
            <span aria-hidden="true" style={{ flex: 'none', width: 34, height: 34, borderRadius: 999, background: ink, color: 'var(--k-cream, #FBF8F1)', display: 'grid', placeItems: 'center', fontWeight: 900 }}>{i + 1}</span>
            <div>
              <p className="serif" style={{ margin: '0 0 4px', fontSize: 18, fontWeight: 900 }}>{t(`step${k}T`)}</p>
              <p style={{ margin: 0, fontSize: 15, lineHeight: 1.7 }}>{t(`step${k}`)}</p>
            </div>
          </section>
        ))}
      </div>

      <ul style={{ listStyle: 'none', margin: '22px 0', padding: '14px 10px', background: ink, color: 'var(--k-cream, #FBF8F1)', borderRadius: 18, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        {(['bar1', 'bar2', 'bar3', 'bar4'] as const).map((k) => (
          <li key={k} style={{ textAlign: 'center', fontSize: 14, fontWeight: 700, lineHeight: 1.4, padding: '4px 0' }}>{t(k)}</li>
        ))}
      </ul>

      <h2 style={h2}>{t('whoTitle')}</h2>
      <p style={{ textAlign: 'center', fontSize: 15, lineHeight: 1.7, margin: '6px 0 0', color: '#4B5A50' }}>{t('whoLevels')}</p>
      {(['Beg', 'Adv'] as const).map((k) => (
        <section key={k} style={card}>
          <p className="serif" style={{ margin: '0 0 6px', fontSize: 19, fontWeight: 900, color: k === 'Beg' ? ink : '#8A3B2E' }}>{t(`who${k}Title`)}</p>
          <p style={{ margin: 0, fontSize: 16, lineHeight: 1.7 }}>{t(`who${k}`)}</p>
        </section>
      ))}

      <h2 id="peek" style={h2}>{t('previewTitle')}</h2>
      <section style={{ ...card, padding: 0, overflow: 'hidden' }} data-testid="book-sale-preview">
        <div style={{ background: ink, color: 'var(--k-cream, #FBF8F1)', padding: '16px 18px' }}>
          <p style={{ margin: 0, fontSize: 13, opacity: 0.8 }}>{preview.number}</p>
          <p className="serif" style={{ margin: '2px 0 8px', fontSize: 21, fontWeight: 900, lineHeight: 1.3 }}>{plain(preview.title)}</p>
          <p style={{ margin: 0, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {preview.tags.map((tag) => (
              <span key={tag} style={{ fontSize: 12, padding: '3px 10px', borderRadius: 999, border: '1px solid rgba(251,248,241,.35)' }}>{plain(tag)}</span>
            ))}
          </p>
        </div>
        {pregnancy && (
          <p data-testid="book-sale-preview-pregnancy" style={{ margin: 0, padding: '12px 18px', background: '#EEF3EC', fontSize: 15, lineHeight: 1.5 }}>
            <b>{plain(pregnancy[0])}:</b> {plain(pregnancy[1])}
          </p>
        )}
        <div style={{ padding: '6px 18px 16px' }}>
          <p style={pvHead('#8A3B2E')}>{t('previewContra')}</p>
          <ul style={pvList}>{preview.contra.items.slice(0, 3).map((x) => <li key={x}>{plain(x)}</li>)}</ul>

          <p style={pvHead(ink)}>{t('previewSteps')}</p>
          <ol style={{ ...pvList, listStyle: 'decimal', columns: 2, columnGap: 18 }}>{preview.steps.map((x) => <li key={x.title}>{plain(x.title)}</li>)}</ol>

          {SHOW_FACE_MAP && (
          <div data-testid="book-sale-facemap" style={{ margin: '16px -4px 0', padding: '14px 10px', background: '#F6F1EA', borderRadius: 14 }}>
            <p style={{ ...pvHead(ink), margin: '0 0 8px', textAlign: 'center' }}>{t('previewMapTitle')}</p>
            {/* Owner's illustration (2026-12-21), cropped to the face so its own Arabic captions are gone; the legend below is per language.
                FaceMap (the line drawing) stays as the fallback, not deleted. */}
            {FACE_PHOTO
              ? <Image src="/book/face-massage-map.webp" alt={t('previewMapMove')} width={1006} height={1085} sizes="(max-width: 560px) 90vw, 480px" style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 10 }} />
              : <FaceMap />}
            <p style={{ margin: '10px 4px 0', fontSize: 14, lineHeight: 1.5, display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <span aria-hidden="true" style={{ flex: 'none', width: 18, height: 3, marginTop: 9, background: FACE_GOLD, borderRadius: 2 }} />{t('previewMapMove')}
            </p>
            {/* Owner, 2026-12-21: no line about the mask zones on the sale page. */}
          </div>
          )}

          <p style={pvHead('#7A5A1E')}>{t('previewSay')}</p>
          {preview.say.slice(0, 1).map(([when, line]) => (
            <p key={when} style={{ margin: 0, fontSize: 15, lineHeight: 1.6 }}><b>{plain(when)}:</b> {plain(line)}</p>
          ))}

          <p style={pvHead(ink)}>{t('previewAdjust')}</p>
          <div style={{ overflowX: 'auto' }} data-testid="book-sale-preview-adjust">
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, lineHeight: 1.45 }}>
              <thead><tr>{['', t('colS'), t('colM'), t('colR')].map((c, i) => <th key={i} style={{ textAlign: 'start', padding: '6px 5px', background: '#F6F1EA', fontWeight: 800 }}>{c}</th>)}</tr></thead>
              <tbody>{ADJUST_ROWS.map((r) => preview.adjust.rows[r]).filter(Boolean).map((row) => (
                <tr key={row[0]}>{row.map((c, j) => <td key={j} style={{ padding: '6px 5px', borderBottom: '1px solid #F2ECE1', verticalAlign: 'top', fontWeight: j ? 400 : 700 }}>{plain(c)}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>

          <p style={pvHead(ink)}>{t('previewAfter')}</p>
          <ul style={pvList}>{preview.after.items.slice(0, 2).map((x) => <li key={x}>{plain(x)}</li>)}</ul>

          <p style={pvHead('#8A3B2E')}>{t('previewDoctor')}</p>
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6 }}>{plain(preview.doctor)}</p>

          <p style={pvHead('#8A3B2E')}>{t('previewMistake')}</p>
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6 }}>✗ {plain(preview.mistakes[0][0])}</p>
          <p style={{ margin: '4px 0 0', fontSize: 15, lineHeight: 1.6 }}><b>{t('previewFix')}:</b> {plain(preview.mistakes[0][1])}</p>
        </div>
        <p style={{ margin: 0, padding: '12px 18px', background: '#F6F1EA', fontSize: 14, lineHeight: 1.6 }}>{t('previewRest')}</p>
      </section>
      <p style={{ textAlign: 'center', fontSize: 15, fontWeight: 600, margin: 0 }}>{t('previewMore')}</p>

      <h2 style={h2}>{t('contentsTitle')}</h2>
      <ul style={{ ...card, listStyle: 'none', padding: '8px 18px' }} data-testid="book-sale-contents">
        {GROUPS.map(([k, n]) => (
          <li key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 0', fontSize: 15, lineHeight: 1.5, borderBottom: k === 'g9' ? 'none' : '1px solid #F2ECE1' }}>
            <span>{t(k)}</span><b style={{ whiteSpace: 'nowrap' }}><bdi>{n}</bdi></b>
          </li>
        ))}
      </ul>

      <section style={{ ...card, padding: 0, overflow: 'hidden', marginTop: 28 }} data-testid="book-sale-about">
        <Image src="/landing/photo-maayan-treatment.jpg" alt={t('aboutSign')} width={1100} height={1348} sizes="(max-width: 560px) 100vw, 520px"
          style={{ width: '100%', height: 300, objectFit: 'cover', objectPosition: 'center 22%', display: 'block' }} />
        <div style={{ padding: '16px 18px 18px' }}>
          <p className="serif" style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 900 }}>{t('aboutTitle')}</p>
          <p style={{ margin: 0, fontSize: 16, lineHeight: 1.8 }}>{t('aboutText')}</p>
          <p style={{ margin: '10px 0 0', fontSize: 14, fontWeight: 700, color: gold }}>{t('aboutSign')}</p>
        </div>
      </section>

      <section data-testid="book-sale-cost" style={{ ...card, textAlign: 'center', marginTop: 28, background: ink, color: 'var(--k-cream, #FBF8F1)', borderColor: ink }}>
        <p className="serif" style={{ margin: 0, fontSize: 21, fontWeight: 900, lineHeight: 1.35 }}>{t('costTitle')}</p>
        <p style={{ margin: '6px 0 0', fontSize: 16, lineHeight: 1.6, opacity: 0.92 }}>{t('costText')}</p>
      </section>

      <div ref={buyZone}>
      <h2 style={h2}>{t('purchaseTitle')}</h2>
      <section id="buy" style={{ ...card, textAlign: 'center', background: 'var(--k-petal, #FBEDE9)', borderColor: '#F0D6CF', scrollMarginTop: 16 }} aria-label={t('price')}>
        <p style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 800, color: '#8A3B2E' }}>{t('launch')}</p>
        <p data-testid="book-sale-price" style={{ margin: 0, fontSize: 40, fontWeight: 900, lineHeight: 1.1 }}><bdi>{t('price')}</bdi></p>
        <p style={{ margin: '4px 0 0', fontSize: 16 }}><s><bdi>{t('listPrice')}</bdi></s></p>
        <p style={{ margin: '6px 0 0', fontSize: 15, fontWeight: 600 }}>{t('priceNote')}</p>
        <ul style={{ listStyle: 'none', padding: 0, margin: '12px 0 0', textAlign: 'start' }}>
          {(['b3', 'b4'] as const).map((k) => (
            <li key={k} style={{ display: 'flex', gap: 8, alignItems: 'baseline', padding: '3px 0', fontSize: 15, lineHeight: 1.6 }}>
              <span aria-hidden="true" style={{ color: gold, fontWeight: 900 }}>✓</span><span>{t(k)}</span>
            </li>
          ))}
        </ul>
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
        <p style={{ textAlign: 'center', margin: '10px 0 0', fontSize: 15, fontWeight: 700 }} data-testid="book-sale-fast">{t('fast')}</p>
        <p style={{ ...small, textAlign: 'center' }}>{t('payNote')}</p>
        {payFailed && <p style={{ textAlign: 'center', margin: '10px 0 0' }}><a href={wa} target="_blank" rel="noopener" style={{ color: ink, fontWeight: 700 }}>{t('whatsapp')}</a></p>}
      </form>
      </div>

      <h2 style={h2}>{t('faqTitle')}</h2>
      <div style={{ ...card, padding: '6px 18px' }}>
        {(['1', '2', '3', '4'] as const).map((n) => (
          <details key={n} style={{ padding: '10px 0', borderBottom: n === '4' ? 'none' : '1px solid #F2ECE1' }}>
            <summary style={{ fontSize: 16, fontWeight: 700, cursor: 'pointer' }}>{t(`q${n}`)}</summary>
            <p style={{ margin: '6px 0 0', fontSize: 15, lineHeight: 1.6 }}>{t(`a${n}`)}</p>
          </details>
        ))}
      </div>
      <a href="#buy" style={{ ...btn, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', marginTop: 8 }}>{t('buy')} · {t('price')}</a>

      <p style={{ textAlign: 'center', fontSize: 15, margin: '18px 0 6px' }}>
        {t('join')} <a href={sitePath('/signup', lang)} style={{ color: ink, fontWeight: 700 }}>{t('joinLink')}</a>
      </p>
      <p style={{ textAlign: 'center', fontSize: 15, margin: 0 }}>
        {t('bought')} <a href={`${sitePath('/login', lang)}?next=${encodeURIComponent(readPath)}`} style={{ color: ink, fontWeight: 700 }} data-testid="book-sale-login">{t('login')}</a>
      </p>
      {lang !== 'en' && (
        <p style={{ textAlign: 'center', fontSize: 15, margin: '10px 0 0' }}>
          <a href={questionPath(lang)} style={{ color: ink, fontWeight: 700 }} data-testid="book-sale-questions">{t('qLink')}</a>
        </p>
      )}
      <MetaPixel lang={lang} />
      {/* Room for the sticky bar, so it never hides the last line. */}
      <div aria-hidden="true" style={{ height: 76 }} />
      <a href="#buy" data-testid="book-sale-sticky" aria-hidden={!sticky} tabIndex={sticky ? 0 : -1}
        style={{ position: 'fixed', insetInline: 12, bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))', zIndex: 50, maxWidth: 520, margin: '0 auto',
          ...btn, width: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none', boxShadow: '0 10px 30px rgba(31,58,48,.28)',
          transform: sticky ? 'translateY(0)' : 'translateY(140%)', opacity: sticky ? 1 : 0, transition: 'transform .25s ease, opacity .25s ease' }}>
        {t('buy')} · {t('price')}
      </a>
    </BookFrame>
  );
}
