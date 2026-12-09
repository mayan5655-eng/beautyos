// lib/protocol-book/access.ts
//
// Who can open what in the Protocol Book. PURE: no database, no React. test-protocol-book.ts tests it directly.
//
//   * The foundations pages and protocols 1..FREE_PROTOCOLS are open to every business.
//   * Everything after them (chapter 11 onward) is the paid "full book": open only when tenants.protocol_book_unlocked is
//     true. That column is set by Kalmea only (service role), never from the browser
//     (supabase/migrations/add_protocol_book_unlocked.sql).
//   * Fails CLOSED: anything unreadable (no row, column not migrated yet, an error) is "not unlocked".
//
// TODO(grow): replace the WhatsApp CTA with a Grow payment page once the full book has a price. The Grow webhook then sets
// protocol_book_unlocked = true with the service role (same path as the plan payments in lib/grow*). Needs the owner's
// approval on price first (standing rule: anything that costs money).
import type { Book, Protocol, Lang } from './content';

export const FREE_PROTOCOLS = 10;
export const FREE_CHAPTERS = 10;

export const UNLOCK_WHATSAPP_NUMBER = '972507321978';
export const UNLOCK_WHATSAPP_TEXT = 'אני רוצה לפתוח את ספר הפרוטוקולים המלא';

export function unlockWhatsappUrl(): string {
  return `https://wa.me/${UNLOCK_WHATSAPP_NUMBER}?text=${encodeURIComponent(UNLOCK_WHATSAPP_TEXT)}`;
}

/** Is a chapter open for this business? */
export function chapterOpen(chapter: number, unlocked: boolean): boolean {
  return unlocked || chapter <= FREE_CHAPTERS;
}

/** Is a protocol open for this business? Free by number AND by chapter, so a mis-numbered protocol never leaks. */
export function protocolOpen(p: Pick<Protocol, 'number' | 'chapter'>, unlocked: boolean): boolean {
  if (unlocked) return true;
  return p.number >= 1 && p.number <= FREE_PROTOCOLS && p.chapter <= FREE_CHAPTERS;
}

/** The value of tenants.protocol_book_unlocked from a Supabase read; anything but a clean `true` is locked. */
export function readUnlocked(res: { data?: { protocol_book_unlocked?: unknown } | null; error?: unknown } | null | undefined): boolean {
  if (!res || res.error) return false;
  return res.data?.protocol_book_unlocked === true;
}

// ── Pages ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export type Page =
  | { kind: 'cover' }
  | { kind: 'contents' }
  | { kind: 'foundation'; index: number }
  | { kind: 'protocol'; number: number }
  | { kind: 'locked'; chapter: number };

/**
 * The book as a flat list of pages for this business. Open protocols get their page; a locked chapter gets ONE locked page
 * and none of its protocol content is ever put on a page (so it never reaches the DOM).
 */
export function buildPages(book: Book, unlocked: boolean): Page[] {
  const pages: Page[] = [{ kind: 'cover' }, { kind: 'contents' }];
  book.foundations.forEach((_, index) => pages.push({ kind: 'foundation', index }));
  const lockedChapters = new Set<number>();
  for (const p of [...book.protocols].sort((a, b) => a.number - b.number)) {
    if (protocolOpen(p, unlocked)) pages.push({ kind: 'protocol', number: p.number });
    else if (!lockedChapters.has(p.chapter)) { lockedChapters.add(p.chapter); pages.push({ kind: 'locked', chapter: p.chapter }); }
  }
  // Chapters with no protocol written yet that are locked still show the locked page from the contents.
  for (const c of book.chapters) {
    if (!chapterOpen(c.number, unlocked) && !lockedChapters.has(c.number)) {
      lockedChapters.add(c.number);
      pages.push({ kind: 'locked', chapter: c.number });
    }
  }
  return pages;
}

/** Only the protocols this business may read: what is passed to the client component. */
export function openProtocols(book: Book, unlocked: boolean): Protocol[] {
  return book.protocols.filter((p) => protocolOpen(p, unlocked));
}

export function pageIndexOf(pages: Page[], match: (p: Page) => boolean): number {
  const i = pages.findIndex(match);
  return i < 0 ? 0 : i;
}

export function isLang(v: unknown): v is Lang {
  return v === 'he' || v === 'ar' || v === 'en';
}
