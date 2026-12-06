'use client';
// components/protocol-book/ProtocolBook.tsx
//
// "ספר הפרוטוקולים": the book itself. Mobile first (checked at 375px), one page at a time, with a page-flip that turns the
// way the language reads (RTL for he/ar, LTR for en), swipe + arrow keys, a progress bar, a language switch and a "back to
// contents" button. prefers-reduced-motion: pages change instantly, no flip.
//
// What reaches this component is already filtered on the server (app/dashboard/protocols/page.tsx): the protocols of a
// locked chapter are never sent to the browser, only the chapter's name for the locked page.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { LANGS, LANG_DIR, LANG_LABEL, LANG_STATUS, type Book, type Lang, type L } from '@/lib/protocol-book/content';
import { buildPages, pageIndexOf, unlockWhatsappUrl, type Page } from '@/lib/protocol-book/access';
import { SkinLayers, TreatmentDepth, FaceMap, NailMap, StepIcon } from './drawings';

const LANG_KEY = 'kalmea.protocolBook.lang';
const FLIP_MS = 520;

const REDUCED_Q = '(prefers-reduced-motion: reduce)';
function subscribeReduced(cb: () => void) {
  const mq = window.matchMedia(REDUCED_Q);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}
const readReduced = () => window.matchMedia(REDUCED_Q).matches;

type Props = { book: Book; unlocked: boolean };
type Turn = { from: number; to: number; forward: boolean } | null;

export default function ProtocolBook({ book, unlocked }: Props) {
  const [lang, setLang] = useState<Lang>('he');
  const [index, setIndex] = useState(0);
  const [turn, setTurn] = useState<Turn>(null);
  const reduced = useSyncExternalStore(subscribeReduced, readReduced, () => false);
  const touch = useRef<{ x: number; y: number } | null>(null);

  const pages = useMemo(() => buildPages(book, unlocked), [book, unlocked]);
  const dir = LANG_DIR[lang];
  const t = useCallback((s: L) => s[lang] || s.he, [lang]);

  // Her last language, read after hydration (the server always renders Hebrew), in a frame callback so it is not a
  // synchronous setState inside the effect.
  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      try {
        const v = localStorage.getItem(LANG_KEY);
        if (v === 'he' || v === 'ar' || v === 'en') setLang(v);
      } catch { /* private mode: Hebrew */ }
    });
    return () => window.cancelAnimationFrame(id);
  }, []);

  const chooseLang = (l: Lang) => {
    setLang(l);
    try { localStorage.setItem(LANG_KEY, l); } catch { /* ignore */ }
  };

  const go = useCallback((to: number) => {
    if (to < 0 || to >= pages.length || to === index || turn) return;
    if (reduced) { setIndex(to); return; }
    setTurn({ from: index, to, forward: to > index });
    setIndex(to);
  }, [pages.length, index, turn, reduced]);

  useEffect(() => {
    if (!turn) return;
    const id = window.setTimeout(() => setTurn(null), FLIP_MS);
    return () => window.clearTimeout(id);
  }, [turn]);

  const next = useCallback(() => go(index + 1), [go, index]);
  const prev = useCallback(() => go(index - 1), [go, index]);
  const toContents = useCallback(() => go(pageIndexOf(pages, (p) => p.kind === 'contents')), [go, pages]);

  // Arrow keys follow the reading direction: in RTL the next page is to the LEFT.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); if (dir === 'rtl') next(); else prev(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); if (dir === 'rtl') prev(); else next(); }
      else if (e.key === 'Home') { e.preventDefault(); toContents(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dir, next, prev, toContents]);

  const onTouchStart = (e: React.TouchEvent) => { const p = e.touches[0]; touch.current = { x: p.clientX, y: p.clientY }; };
  const onTouchEnd = (e: React.TouchEvent) => {
    const s = touch.current; touch.current = null;
    if (!s) return;
    const p = e.changedTouches[0];
    const dx = p.clientX - s.x, dy = p.clientY - s.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    // RTL: drag the page to the right to turn forward (the next page lies to the left). LTR: the mirror.
    const forward = dir === 'rtl' ? dx > 0 : dx < 0;
    if (forward) next(); else prev();
  };

  const progress = pages.length > 1 ? (index / (pages.length - 1)) * 100 : 100;
  // The spine is on the reading side: right for RTL, left for LTR. A forward turn lifts the page off the spine.
  const origin = dir === 'rtl' ? 'right center' : 'left center';
  const sign = dir === 'rtl' ? 1 : -1;

  const renderPage = (p: Page) => (
    <PageBody page={p} book={book} t={t} lang={lang} go={go} pages={pages} unlocked={unlocked} />
  );

  return (
    <div dir={dir} lang={lang} className="pb-root">
      <style>{CSS}</style>
      <header className="pb-top">
        <button type="button" className="pb-chip" onClick={toContents} aria-label={t(book.ui.backToContents)}>
          ☰ <span>{t(book.ui.contents)}</span>
        </button>
        <div className="pb-langs" role="group" aria-label="Language">
          {LANGS.map((l) => (
            <button key={l} type="button" className={'pb-lang' + (l === lang ? ' on' : '')} aria-pressed={l === lang}
              onClick={() => chooseLang(l)} lang={l}>{LANG_LABEL[l]}</button>
          ))}
        </div>
      </header>
      <div className="pb-progress" role="progressbar" aria-valuemin={1} aria-valuemax={pages.length} aria-valuenow={index + 1}
        aria-label={t(book.ui.pageOf).replace('{n}', String(index + 1)).replace('{total}', String(pages.length))}>
        <div className="pb-progress-fill" style={{ width: `${progress}%`, [dir === 'rtl' ? 'right' : 'left']: 0 }} />
      </div>
      {LANG_STATUS[lang] === 'draft' && t(book.ui.draftNote) && <p className="pb-draft">{t(book.ui.draftNote)}</p>}

      <div className="pb-stage" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <article className="pb-page" aria-live="polite" key={`cur-${index}-${lang}`}>{renderPage(pages[index])}</article>
        {turn && (
          turn.forward ? (
            <article className="pb-page pb-turning" aria-hidden="true"
              style={{ transformOrigin: origin, animation: `pbTurnOut ${FLIP_MS}ms cubic-bezier(.45,.05,.3,1) forwards`, ['--pb-sign' as string]: sign }}>
              {renderPage(pages[turn.from])}
            </article>
          ) : (
            <article className="pb-page pb-turning" aria-hidden="true"
              style={{ transformOrigin: origin, animation: `pbTurnIn ${FLIP_MS}ms cubic-bezier(.45,.05,.3,1) forwards`, ['--pb-sign' as string]: sign }}>
              {renderPage(pages[turn.to])}
            </article>
          )
        )}
      </div>

      <nav className="pb-nav">
        <button type="button" className="pb-btn" onClick={prev} disabled={index === 0}>{t(book.ui.prev)}</button>
        <span className="pb-count">{t(book.ui.pageOf).replace('{n}', String(index + 1)).replace('{total}', String(pages.length))}</span>
        <button type="button" className="pb-btn primary" onClick={next} disabled={index === pages.length - 1}>{t(book.ui.next)}</button>
      </nav>
    </div>
  );
}

function PageBody({ page, book, t, go, pages, unlocked }: {
  page: Page; book: Book; t: (s: L) => string; lang: Lang; go: (i: number) => void; pages: Page[]; unlocked: boolean;
}) {
  if (page.kind === 'cover') {
    return (
      <div className="pb-cover">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/protocol-book/kalmea-logo.jpg" alt="Kalmea" className="pb-logo" />
        <h1 className="pb-h1">{t(book.title)}</h1>
        <p className="pb-sub">{t(book.subtitle)}</p>
      </div>
    );
  }
  if (page.kind === 'contents') {
    return (
      <div>
        <h2 className="pb-h2">{t(book.ui.contents)}</h2>
        <ol className="pb-toc">
          {book.foundations.length > 0 && (
            <li><button type="button" onClick={() => go(pageIndexOf(pages, (p) => p.kind === 'foundation'))}>
              <span className="pb-toc-n">·</span><span>{t(book.ui.foundationsTitle)}</span>
            </button></li>
          )}
          {book.chapters.map((c) => {
            const first = book.protocols.find((p) => p.chapter === c.number);
            const target = first
              ? pageIndexOf(pages, (p) => p.kind === 'protocol' && p.number === first.number)
              : pageIndexOf(pages, (p) => p.kind === 'locked' && p.chapter === c.number);
            const locked = !first && pages.some((p) => p.kind === 'locked' && p.chapter === c.number);
            return (
              <li key={c.number}><button type="button" onClick={() => go(target)} className={locked ? 'locked' : ''}>
                <span className="pb-toc-n">{c.number}</span><span>{t(c.title)}</span>{locked && <span aria-hidden="true">🔒</span>}
              </button></li>
            );
          })}
        </ol>
      </div>
    );
  }
  if (page.kind === 'foundation') {
    const f = book.foundations[page.index];
    const labels = f.labels.map(t);
    return (
      <div>
        <p className="pb-kicker">{t(book.ui.foundationsTitle)}</p>
        <h2 className="pb-h2">{t(f.title)}</h2>
        <div className="pb-card pb-art">
          {f.drawing === 'skin-layers' ? <SkinLayers labels={labels} title={t(f.title)} /> : <TreatmentDepth labels={labels} title={t(f.title)} />}
        </div>
        {f.paragraphs.map((p, i) => <p key={i} className="pb-p">{t(p)}</p>)}
      </div>
    );
  }
  if (page.kind === 'protocol') {
    const p = book.protocols.find((x) => x.number === page.number);
    if (!p) return null;
    return (
      <div>
        <p className="pb-kicker">#{p.number}</p>
        <h2 className="pb-h2">{t(p.title)}</h2>
        <p className="pb-p">{t(p.intro)}</p>
        <div className="pb-card pb-art">
          {p.map.kind === 'face' ? <FaceMap zones={p.map.zones} title={t(p.title)} /> : <NailMap zones={p.map.zones} title={t(p.title)} />}
        </div>
        <h3 className="pb-h3">{t(book.ui.steps)}</h3>
        <ol className="pb-steps">
          {p.steps.map((s, i) => (
            <li key={i} className="pb-card pb-step">
              <span className="pb-step-ico"><StepIcon id={s.icon} /></span>
              <div><strong>{i + 1}. {t(s.title)}</strong><p>{t(s.text)}</p></div>
            </li>
          ))}
        </ol>
        <h3 className="pb-h3">{t(book.ui.contraindications)}</h3>
        <ul className="pb-card pb-list warn">{p.contraindications.map((c, i) => <li key={i}>{t(c)}</li>)}</ul>
        <h3 className="pb-h3">{t(book.ui.aftercare)}</h3>
        <ul className="pb-card pb-list">{p.aftercare.map((c, i) => <li key={i}>{t(c)}</li>)}</ul>
      </div>
    );
  }
  // Locked chapter.
  const chapter = book.chapters.find((c) => c.number === page.chapter);
  return (
    <div className="pb-locked">
      <div className="pb-lock-ico" aria-hidden="true">🔒</div>
      {chapter && <p className="pb-kicker">{chapter.number}. {t(chapter.title)}</p>}
      <h2 className="pb-h2">{t(book.ui.lockedTitle)}</h2>
      <p className="pb-p">{t(book.ui.lockedBody)}</p>
      {!unlocked && (
        // TODO(grow): a Grow payment page replaces this link once the full book has an approved price (lib/protocol-book/access.ts).
        <a className="pb-btn primary pb-cta" href={unlockWhatsappUrl()} target="_blank" rel="noopener noreferrer">{t(book.ui.lockedCta)}</a>
      )}
    </div>
  );
}

const CSS = `
.pb-root{--pb-ink:var(--k-green,#1F3A30);--pb-pink:var(--k-pink,#E9A9A1);--pb-cream:var(--k-cream,#FBF8F1);--pb-petal:var(--k-petal,#FBEDE9);--pb-sage:var(--k-sage,#DCE4D5);
  background:var(--pb-cream);color:var(--pb-ink);min-height:100dvh;max-width:560px;margin:0 auto;padding:12px 16px calc(16px + env(safe-area-inset-bottom,0px));
  display:flex;flex-direction:column;gap:10px;font-family:var(--font-body,Assistant),system-ui,sans-serif;box-sizing:border-box;overflow-x:hidden}
.pb-root *{box-sizing:border-box}
.pb-top{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
.pb-chip,.pb-lang{font:inherit;border:1px solid var(--pb-sage);background:#fff;color:var(--pb-ink);border-radius:999px;padding:8px 12px;min-height:40px;cursor:pointer;font-size:14px;font-weight:600}
.pb-langs{display:flex;gap:4px}
.pb-lang{padding:6px 10px;font-size:13px}
.pb-lang.on{background:var(--pb-ink);color:var(--pb-cream);border-color:var(--pb-ink)}
.pb-progress{position:relative;height:4px;border-radius:4px;background:var(--pb-sage);overflow:hidden}
.pb-progress-fill{position:absolute;top:0;bottom:0;background:var(--pb-pink);transition:width .3s ease}
.pb-draft{margin:0;font-size:12.5px;color:#5a6b62;background:var(--pb-petal);border-radius:10px;padding:6px 10px}
.pb-stage{position:relative;flex:1;perspective:1800px;min-height:60dvh}
.pb-page{background:#fff;border:1px solid var(--pb-sage);border-radius:22px;padding:22px 18px;box-shadow:0 8px 28px rgba(31,58,48,.08);min-height:100%;backface-visibility:hidden;-webkit-backface-visibility:hidden}
.pb-turning{position:absolute;inset:0;overflow:hidden;z-index:2;will-change:transform}
@keyframes pbTurnOut{from{transform:rotateY(0)}to{transform:rotateY(calc(var(--pb-sign) * 170deg));opacity:.6}}
@keyframes pbTurnIn{from{transform:rotateY(calc(var(--pb-sign) * 170deg));opacity:.6}to{transform:rotateY(0);opacity:1}}
@media (prefers-reduced-motion: reduce){.pb-turning{display:none}.pb-progress-fill{transition:none}}
.pb-cover{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;min-height:55dvh;gap:12px;background:radial-gradient(120% 90% at 50% 0%,var(--pb-petal),#fff 70%);margin:-22px -18px;padding:28px 18px;border-radius:22px}
.pb-logo{width:120px;height:120px;object-fit:contain;border-radius:24px}
.pb-h1{font-family:var(--font-heading,'Frank Ruhl Libre'),serif;font-size:30px;line-height:1.2;margin:0}
.pb-h2{font-family:var(--font-heading,'Frank Ruhl Libre'),serif;font-size:24px;line-height:1.25;margin:0 0 12px}
.pb-h3{font-size:16px;margin:18px 0 8px}
.pb-sub,.pb-p{font-size:15.5px;line-height:1.65;margin:0 0 10px;color:#2b4a3e}
.pb-kicker{font-size:13px;font-weight:700;color:#7a5a55;margin:0 0 4px;letter-spacing:.02em}
.pb-card{background:var(--pb-cream);border:1px solid var(--pb-sage);border-radius:16px;padding:12px 14px}
.pb-art{margin:6px 0 14px;background:var(--pb-petal)}
.pb-toc{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.pb-toc button{width:100%;display:flex;align-items:center;gap:10px;font:inherit;font-size:15px;text-align:start;background:var(--pb-cream);border:1px solid var(--pb-sage);border-radius:14px;padding:11px 12px;min-height:44px;color:var(--pb-ink);cursor:pointer}
.pb-toc button.locked{color:#5a6b62}
.pb-toc-n{display:inline-flex;align-items:center;justify-content:center;min-width:28px;height:28px;border-radius:50%;background:var(--pb-petal);font-weight:700;font-size:13px}
.pb-toc button span:nth-child(2){flex:1}
.pb-steps{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
.pb-step{display:flex;gap:12px;align-items:flex-start}
.pb-step-ico{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:12px;background:var(--pb-petal);flex:none}
.pb-step p{margin:4px 0 0;font-size:14.5px;line-height:1.6;color:#2b4a3e}
.pb-list{margin:0;padding-inline-start:30px;font-size:14.5px;line-height:1.65}
.pb-list.warn{background:var(--pb-petal);border-color:var(--pb-pink)}
.pb-locked{text-align:center;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:50dvh;gap:6px}
.pb-lock-ico{font-size:40px}
.pb-nav{display:flex;align-items:center;justify-content:space-between;gap:8px}
.pb-count{font-size:13px;color:#5a6b62;font-variant-numeric:tabular-nums}
.pb-btn{font:inherit;font-weight:700;font-size:15px;min-height:44px;padding:10px 18px;border-radius:999px;border:1px solid var(--pb-ink);background:#fff;color:var(--pb-ink);cursor:pointer;text-decoration:none;display:inline-flex;align-items:center;justify-content:center}
.pb-btn.primary{background:var(--pb-ink);color:var(--pb-cream)}
.pb-btn:disabled{opacity:.35;cursor:default}
.pb-cta{margin-top:10px}
.pb-chip:focus-visible,.pb-lang:focus-visible,.pb-btn:focus-visible,.pb-toc button:focus-visible{outline:3px solid var(--pb-pink);outline-offset:2px}
`;
