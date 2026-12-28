// lib/eraseConfirm.ts
//
// The word she types to erase a client card that has no name (app/ClientPrivacyPanel.jsx, checked again by
// app/api/clients/erase). It was the Hebrew "מחיקה" only, which an Arabic or English owner without a Hebrew keyboard could
// not type (i18n audit 2026-12-15). Now the screen asks for the word in her language, and the server accepts it in any of
// the three: the check is there against a slip of the finger, not against her language.
import type { Lang } from './i18n/core.ts';

export const ERASE_WORDS: Record<Lang, string> = { he: 'מחיקה', ar: 'حذف', en: 'delete' };

const norm = (t: unknown) => String(t ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/** The word the screen asks for, in her language. */
export const eraseWordFor = (lang: Lang): string => ERASE_WORDS[lang] || ERASE_WORDS.he;

/** Did she type the erase word, in any of the three languages? */
export const isEraseWord = (typed: unknown): boolean => {
  const t = norm(typed);
  return t !== '' && Object.values(ERASE_WORDS).some((w) => norm(w) === t);
};
