// app/PublicFooterLinks.tsx
//
// The small footer row every public page carries: the accessibility statement (required for public sites by Israeli accessibility
// regulations), plus terms and privacy. Server- and client-safe: plain links, no hooks.
//
// Colours: --pub-foot-ink is deep enough to pass AA (4.5:1) on the cream paper; the tenant-accent tokens are never used here, because a
// business's pale accent could fail contrast on its own page.

import type { CSSProperties } from 'react';
import { trFor } from "@/lib/i18n/publicTr";
import { dirOf, normalizeLang, sitePath, type Lang } from "@/lib/i18n/core";

// Spacing (2026-12-28 polish): each link is a 44px-high tap target (WCAG 2.5.5 / Apple HIG), with a quiet dot between them that is
// hidden from screen readers. The row wraps as whole links, never mid-word, and stays centred on a 360px phone.
const rowStyle: CSSProperties = {
  display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: 2, rowGap: 0,
  padding: '6px 16px 28px', fontSize: 14, lineHeight: 1.4,
};
const linkStyle: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 8px', whiteSpace: 'nowrap',
  color: '#3F4F47', textDecoration: 'underline', textUnderlineOffset: 3,
};
// #5E6B64 on the cream paper is over 5:1; decorative, but kept readable anyway. The links (#3F4F47) are 8.4:1.
const dotStyle: CSSProperties = { color: '#5E6B64', userSelect: 'none' };

// lang: the business's language on her own pages; Kalmea's pages pass nothing and stay Hebrew.
export default function PublicFooterLinks({ style, lang: langIn }: { style?: CSSProperties; lang?: Lang | null }) {
  const lang = normalizeLang(langIn);
  const tr = trFor(lang);
  const dot = <span aria-hidden="true" style={dotStyle}>·</span>;
  return (
    <nav aria-label={tr("קישורים משפטיים ונגישות")} style={{ ...rowStyle, direction: dirOf(lang), ...style }}>
      <a href={sitePath("/accessibility", lang)} style={linkStyle}>{tr("הצהרת נגישות")}</a>
      {dot}
      <a href={sitePath("/terms", lang)} style={linkStyle}>{tr("תנאי שימוש")}</a>
      {dot}
      <a href={sitePath("/privacy", lang)} style={linkStyle}>{tr("מדיניות פרטיות")}</a>
    </nav>
  );
}
