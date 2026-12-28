'use client';
// app/protocols/read/Reader.tsx
//
// The book on its own page, for someone who bought it (lib/bookSale.ts) and for any signed-in Kalmea account. The same screen as
// inside the app (app/ProtocolBook512.jsx, `standalone`): what opens is decided by the server (/api/protocol-book/access).
// A "book only" account (lib/bookOnly.ts) sees one quiet line offering a free month of Kalmea (/api/book-sale/try, then onboarding);
// any other account a link back to its app. No credit is offered for a later plan (owner decision 2026-12-16).
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { BOOK_COPY } from '@/lib/bookSaleCopy';
import { useT, DocumentLang } from '@/lib/i18n/react';
import { sitePath, type Lang } from '@/lib/i18n/core';
import { applyOwnerLang } from '@/lib/i18n/ownerLang';
import { setActiveLang } from '@/lib/i18n/tr';

const ProtocolBook512 = dynamic(() => import('../../ProtocolBook512'), { ssr: false });

const GREEN = '#1F3A30';
const TINT = '#E8EFE3';

export default function Reader({ lang, bookOnly }: { lang: Lang; bookOnly: boolean }) {
  const t = useT(BOOK_COPY, lang);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    (lang === 'he' ? Promise.resolve(setActiveLang('he', null)) : applyOwnerLang(lang)).finally(() => { if (alive) setReady(true); });
    return () => { alive = false; };
  }, [lang]);

  async function tryKalmea() {
    setBusy(true);
    try { await fetch('/api/book-sale/try', { method: 'POST' }); } catch { /* onboarding still opens */ }
    window.location.assign('/onboarding');
  }
  async function signOut() {
    try { const { supabase } = await import('../../supabase'); await supabase.auth.signOut({ scope: 'local' }); } catch { /* still leave */ }
    window.location.assign(sitePath('/login', lang));
  }

  const linkBtn = { background: 'none', border: 'none', padding: 0, color: GREEN, fontWeight: 700, fontSize: 'inherit', fontFamily: 'inherit', cursor: 'pointer', textDecoration: 'underline' } as const;
  const extra = (
    <div data-testid="book-reader-extra" style={{ fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.7, margin: '0 0 16px', display: 'flex', flexWrap: 'wrap', gap: '4px 14px', alignItems: 'baseline' }}>
      {bookOnly ? (
        <span>{t('rTry')} <button type="button" onClick={tryKalmea} disabled={busy} style={linkBtn} data-testid="book-try-kalmea">{t('rTryBtn')}</button></span>
      ) : (
        <a href="/dashboard" style={{ color: GREEN, fontWeight: 700 }}>{t('rToApp')}</a>
      )}
      <button type="button" onClick={signOut} style={{ ...linkBtn, fontWeight: 500, color: 'var(--ink-3)' }}>{t('rSignOut')}</button>
    </div>
  );

  return (
    <>
      <DocumentLang lang={lang} />
      {ready && <ProtocolBook512 full={false} standalone extra={extra} pc={GREEN} pcDeep={GREEN} pcTint={TINT} pcGrad={GREEN} onContact={undefined} onClose={undefined} />}
    </>
  );
}
