'use client';

// app/Sheet.tsx
//
// The one modal. Every dialog, drawer-card and confirm in the product renders
// through this, so there is exactly one backdrop, one radius, one shadow, one
// max height and one way to close.
//
// ── Why one ────────────────────────────────────────────────────────────────
// The designer's lens counted four treatments in the app: two backdrops (one
// blurred, one not), radii of 20, 22 and 24, shadows present or absent, and
// maximum heights of 88, 90, 92 and unset. None of it was chosen; each modal
// was written on a different day. A user reads the seams as "several people
// built this and nobody looked".
//
// ── Phone first ────────────────────────────────────────────────────────────
// On a phone the card is a bottom sheet: full width, rounded on top, pinned
// to the bottom edge where the thumb is, with the safe-area inset respected.
// On a desk it is a centred card. Same component, one media query, in
// globals.css under `.sheet`.
//
// Escape closes, tapping the backdrop closes, the card stops propagation, and
// `role="dialog"` with aria-modal so a screen reader knows where it is.
//
// `busy` blocks backdrop-close and Escape while a request is in flight - the
// bulk-send modal used this rule already; now every modal gets it for free.
//
// Back closes it too (map 2026-12-28 round 5). On a phone, Back is how people close a window; before this it left the whole
// screen under the open sheet. Opening pushes one history entry with the SAME address (so the screen links of
// lib/screenLink.ts see nothing change); Back pops it and the sheet closes. Closing any other way steps back over that entry
// when it is still on top, so no dead Back press is left behind. While `busy`, Back is refused: the entry is put back.

import { useEffect, useRef, type ReactNode } from 'react';
import { trv, uiDir } from "@/lib/i18n/tr";

export type SheetProps = {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  /** Desktop card width. Phones ignore it and go full width. */
  width?: number;
  /** Stack order. The app's layers: 1000 modals, 1100 receipt, 1300 bulk, 4000 confirm, 5100 lapsed. */
  zIndex?: number;
  /** While true, backdrop tap and Escape do nothing. */
  busy?: boolean;
  /** Extra class on the card, for a screen that needs a hook. */
  className?: string;
  /** No padding on the card - the child paints edge to edge (the receipt). */
  flush?: boolean;
  /** Test/automation hook. */
  ariaLabel?: string;
};

let sheetSeq = 0;
/** A step back a closing sheet asked for that has not landed yet (see the history effect below). */
let backPending: Promise<void> | null = null;

export default function Sheet({
  open, onClose, title, subtitle, children, width = 380, zIndex = 1000, busy = false, className = '', flush = false, ariaLabel,
}: SheetProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  // Refs, so the history entry is pushed once per opening, not on every render (onClose is usually a new arrow each time).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const busyRef = useRef(busy);
  busyRef.current = busy;
  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const id = `sheet-${++sheetSeq}`;
    let mark: Record<string, unknown> = {};
    let poppedByBack = false;
    let started = false;
    let cancelled = false;
    const onPop = () => {
      if ((window.history.state as { kalmeaSheet?: string } | null)?.kalmeaSheet === id) return; // a sheet above this one closed
      if (busyRef.current) { window.history.pushState(mark, '', window.location.href); return; }
      poppedByBack = true;
      closeRef.current();
    };
    const start = () => {
      if (cancelled) return;
      started = true;
      mark = { ...(window.history.state || {}), kalmeaSheet: id };
      window.history.pushState(mark, '', window.location.href);
      window.addEventListener('popstate', onPop);
    };
    // One sheet closing as another opens (close A, open B in one tap): A's step back must land before B pushes its entry,
    // or that step back would close B.
    if (backPending) backPending.then(start); else start();
    return () => {
      cancelled = true;
      if (!started) return;
      window.removeEventListener('popstate', onPop);
      // Closed by its button, Escape or the backdrop: take our entry off the top, if nothing has been pushed over it since.
      if (!poppedByBack && (window.history.state as { kalmeaSheet?: string } | null)?.kalmeaSheet === id) {
        backPending = new Promise<void>((done) => {
          const landed = () => { window.removeEventListener('popstate', landed); backPending = null; done(); };
          window.addEventListener('popstate', landed);
          window.history.back();
        });
      }
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="sheet-backdrop"
      style={{ zIndex }}
      onClick={() => { if (!busy) onClose(); }}
    >
      <div
        className={`sheet ${flush ? 'sheet-flush' : ''} ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel || (typeof title === 'string' ? title : undefined)}
        dir={uiDir()}
        style={{ ['--sheet-width' as string]: `${width}px` }}
        onClick={(e) => e.stopPropagation()}
      >
        {(title || subtitle) && (
          <div className="sheet-head">
            {title && <h3 className="serif sheet-title">{trv(title)}</h3>}
            {subtitle && <p className="sheet-subtitle">{trv(subtitle)}</p>}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
