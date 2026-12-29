'use client';
// app/CardLoadState.jsx
//
// The two in-between states of a card that loads its own data (demo screens audit 2026-12-28, B13/B14): a small skeleton while it
// loads, and one short line with a retry when the read failed. Before this the settings and home cards rendered nothing until their
// answer came, then popped in, and a failed read left no trace at all.
//
// Only for a card whose feature is KNOWN to be on (the caller decides): a skeleton for something that may turn out hidden would
// show, for a moment, a feature that is not active (2026-11-09 owner rule).
//
// The skeleton uses the app's own `.skel` shimmer (defined once in app/beautyos.jsx, the same one the first load and the content
// screens use).
import { tr } from '@/lib/i18n/tr';

const box = { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--r-md)', padding: '14px 16px', marginBottom: 12 };

/** A card-shaped placeholder: a title bar and `lines` text bars. `bare` drops the card frame (for a block inside another card). */
export function CardSkeleton({ lines = 2, bare = false, testid, style }) {
  return (
    <div data-testid={testid} role="status" aria-busy="true" aria-label={tr("טוענת…")} style={{ ...(bare ? { marginTop: 10 } : box), ...style }}>
      {!bare && <div className="skel" style={{ width: 140, height: 18, marginBottom: 12 }} />}
      {Array.from({ length: lines }, (_, i) => <div key={i} className="skel" style={{ width: i === lines - 1 ? '62%' : '100%', height: 12, marginBottom: i === lines - 1 ? 0 : 8 }} />)}
    </div>
  );
}

/** One line saying the card could not load, and a retry. `title` keeps the card's heading so she knows which card it is. */
export function CardLoadError({ title, onRetry, bare = false, testid, style }) {
  return (
    <div data-testid={testid} style={{ ...(bare ? { marginTop: 10 } : box), ...style }}>
      {title && <p style={{ fontSize: 'var(--t-md)', fontWeight: 700, color: 'var(--ink)', margin: '0 0 6px' }}>{title}</p>}
      <p role="alert" style={{ fontSize: 'var(--t-sm)', color: 'var(--ink-2)', lineHeight: 1.6, margin: 0, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {tr("לא הצלחנו לטעון את זה כרגע.")}
        {onRetry && <button type="button" onClick={onRetry} style={{ background: 'var(--surface)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-sm)', padding: '6px 12px', minHeight: 36, color: 'var(--ink)', fontWeight: 700, fontSize: 'var(--t-sm)', cursor: 'pointer', fontFamily: 'inherit' }}>{tr("לנסות שוב")}</button>}
      </p>
    </div>
  );
}
