// app/protocols/bookUi.tsx
//
// The shared frame of the "512 פרוטוקולים" pages (sale, welcome): Kalmea's cream page, a centred column, the language's direction.
// Kalmea's own colours (globals.css --k-*), never a business's accent: this is Kalmea selling its own book.
import type { CSSProperties, ReactNode } from 'react';
import { dirOf, type Lang } from '@/lib/i18n/core';

export const ink = 'var(--k-green, #1F3A30)';
export const btn: CSSProperties = {
  width: '100%', minHeight: 50, border: 'none', borderRadius: 999, background: ink, color: 'var(--k-cream, #FBF8F1)',
  fontSize: 17, fontWeight: 700, fontFamily: 'inherit', cursor: 'pointer',
};
export const field: CSSProperties = {
  width: '100%', minHeight: 48, border: '1px solid #D9D2C3', borderRadius: 12, padding: '0 12px', fontSize: 16, fontFamily: 'inherit',
  background: '#fff', color: ink, boxSizing: 'border-box',
};
export const label: CSSProperties = { display: 'block', fontSize: 14, fontWeight: 600, color: ink, margin: '12px 0 6px' };
export const small: CSSProperties = { fontSize: 13, color: '#4B5A50', lineHeight: 1.6, margin: '6px 0 0' };
export const card: CSSProperties = { background: '#fff', border: '1px solid #ECE4D6', borderRadius: 18, padding: '18px 18px 20px', margin: '16px 0' };

export function BookFrame({ lang, children }: { lang: Lang; children: ReactNode }) {
  return (
    <div dir={dirOf(lang)} lang={lang}
      style={{ minHeight: '100dvh', background: 'var(--k-cream, #FBF8F1)', color: ink, fontFamily: "'Assistant','Heebo',sans-serif" }}>
      <div style={{ maxWidth: 520, margin: '0 auto', padding: '28px 18px 48px' }}>{children}</div>
    </div>
  );
}
