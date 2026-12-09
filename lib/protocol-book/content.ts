// lib/protocol-book/content.ts
//
// "ספר הפרוטוקולים" — every word of the Protocol Book, typed. PURE DATA: no React, no network.
// components/protocol-book/ProtocolBook.tsx renders it; lib/protocol-book/access.ts decides what is open.
//
// ── Source of truth ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// The approved prototype (protocol-book.html, 37 pages). Every string here must be copied from it WORD FOR WORD.
// Nothing in this file may be written from general knowledge: this is professional treatment content.
//
// ── STATUS ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// PENDING CONTENT. The prototype file lives on the owner's computer and was not available to the session that built the
// book engine (2026-12-03), so BOOK below is empty. While it is empty, bookReady() is false and the book does not exist in
// the product: no "עוד" entry, and /dashboard/protocols answers 404 (standing rule: never show what is not active).
// Filling BOOK is the only step needed to turn it on.
//
// ── Rules the content must keep ─────────────────────────────────────────────────────────────────────────────────────────────
//   * Hebrew is approved. Arabic and English are DRAFTS pending professional review (LANG_STATUS).
//   * Equipment protocols never state power / energy / depth numbers: always "לפי הוראות היצרן וההסמכה".
//     test-protocol-book.ts fails the build if a number with a power/energy/depth unit appears anywhere in BOOK.
//   * Protocols are numbered 1..N across the whole book; numbers 1..FREE_PROTOCOLS are free (lib/protocol-book/access.ts).

export type Lang = 'he' | 'ar' | 'en';
export const LANGS: readonly Lang[] = ['he', 'ar', 'en'] as const;
export const LANG_DIR: Record<Lang, 'rtl' | 'ltr'> = { he: 'rtl', ar: 'rtl', en: 'ltr' };
export const LANG_LABEL: Record<Lang, string> = { he: 'עברית', ar: 'العربية', en: 'English' };
/** Hebrew is approved; the others are drafts until a professional reviews them. */
export const LANG_STATUS: Record<Lang, 'approved' | 'draft'> = { he: 'approved', ar: 'draft', en: 'draft' };

/** One string in the three languages. */
export type L = Record<Lang, string>;

/** Face zones drawn on the face map (FaceMap.tsx). */
export type FaceZone =
  | 'forehead' | 'brows' | 'eyes' | 'nose' | 'cheeks' | 'upper-lip' | 'chin' | 'jaw' | 'neck' | 'decollete' | 'full-face';
/** Nail zones drawn on the nail map (NailMap.tsx). */
export type NailZone = 'cuticle' | 'nail-plate' | 'free-edge' | 'side-walls' | 'hands';

export type ZoneMap =
  | { kind: 'face'; zones: FaceZone[] }
  | { kind: 'nails'; zones: NailZone[] };

/** The step icons drawn by StepIcon.tsx. */
export type StepIconId =
  | 'cleanse' | 'tone' | 'exfoliate' | 'steam' | 'extract' | 'serum' | 'mask' | 'massage' | 'device' | 'peel'
  | 'neutralize' | 'moisturize' | 'spf' | 'file' | 'cuticle' | 'polish' | 'check';

export type Step = { icon: StepIconId; title: L; text: L };

export type Protocol = {
  /** 1..N across the whole book. 1..FREE_PROTOCOLS are free. */
  number: number;
  id: string;
  chapter: number;
  title: L;
  /** Who / what it is for. */
  intro: L;
  map: ZoneMap;
  steps: Step[];
  contraindications: L[];
  aftercare: L[];
};

/** The two "skin foundations" pages, each with its SVG drawing. */
export type Foundation = {
  id: string;
  drawing: 'skin-layers' | 'treatment-depth';
  title: L;
  paragraphs: L[];
  /** Labels drawn inside the SVG, in order. */
  labels: L[];
};

export type Chapter = { number: number; title: L };

export type Book = {
  title: L;
  subtitle: L;
  /** Chapter list as the contents page shows it (all 21, including the locked ones). */
  chapters: Chapter[];
  foundations: Foundation[];
  protocols: Protocol[];
  /** Fixed interface strings (buttons, headings, the locked page). */
  ui: {
    contents: L;
    backToContents: L;
    foundationsTitle: L;
    steps: L;
    contraindications: L;
    aftercare: L;
    lockedTitle: L;
    lockedBody: L;
    lockedCta: L;
    draftNote: L;
    next: L;
    prev: L;
    pageOf: L; // "{n} / {total}"
  };
};

export const BOOK: Book = {
  title: { he: '', ar: '', en: '' },
  subtitle: { he: '', ar: '', en: '' },
  chapters: [],
  foundations: [],
  protocols: [],
  ui: {
    contents: { he: '', ar: '', en: '' },
    backToContents: { he: '', ar: '', en: '' },
    foundationsTitle: { he: '', ar: '', en: '' },
    steps: { he: '', ar: '', en: '' },
    contraindications: { he: '', ar: '', en: '' },
    aftercare: { he: '', ar: '', en: '' },
    lockedTitle: { he: '', ar: '', en: '' },
    lockedBody: { he: '', ar: '', en: '' },
    lockedCta: { he: '', ar: '', en: '' },
    draftNote: { he: '', ar: '', en: '' },
    next: { he: '', ar: '', en: '' },
    prev: { he: '', ar: '', en: '' },
    pageOf: { he: '', ar: '', en: '' },
  },
};

/** True once the prototype's content has been moved in. Until then the book does not exist in the product. */
export function bookReady(book: Book = BOOK): boolean {
  return book.protocols.length > 0 && book.chapters.length > 0 && !!book.title.he;
}
