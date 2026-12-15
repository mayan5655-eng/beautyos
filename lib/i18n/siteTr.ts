// lib/i18n/siteTr.ts
//
// Kalmea's OWN public site in Arabic and English (owner, 2026-12-15): the homepage (/, /ar, /en), sign-up, log-in and
// password reset. Same gettext-style tr() as the rest of the product (lib/i18n/tr.ts: the Hebrew is the key, a miss is the
// Hebrew), with its own tables, so the client pages (booking, cancel...) never download the homepage's words and the
// homepage never downloads theirs. No "use client": the homepage is a server component and calls siteTrFor(lang) directly;
// the sign-up and log-in pages call it with the language of their route, so the server HTML and the browser agree.
//
// Keys: node scripts/i18n-extract.mjs site (test-i18n.ts checks that every key has Arabic and English).
import type { Lang } from './core.ts';
import { trWith, type Args, type Table } from './tr.ts';
import SITE_AR from './strings/site.ar.json' with { type: 'json' };
import SITE_EN from './strings/site.en.json' with { type: 'json' };

export const SITE_TABLES: Record<Lang, Table | null> = { he: null, ar: SITE_AR as Table, en: SITE_EN as Table };

export type SiteTr = (he: string, args?: Args) => string;

export const siteTrFor = (lang: Lang | null | undefined): SiteTr => {
  const table = SITE_TABLES[lang || 'he'] || null;
  return (he, args) => trWith(table, he, args);
};

/**
 * The same page in another language: /signup -> /signup/ar, / -> /ar. Hebrew is the bare path (the address every ad,
 * QR code and bio link already uses), Arabic and English add one segment, like /calculator/ar.
 */
export function sitePath(base: string, lang: Lang): string {
  if (lang === 'he') return base;
  return base === '/' ? `/${lang}` : `${base}/${lang}`;
}

/** hreflang alternates and the canonical for a page that exists at sitePath(base, he|ar|en). */
export function siteAlternates(base: string, lang: Lang) {
  return {
    canonical: sitePath(base, lang),
    languages: { he: sitePath(base, 'he'), ar: sitePath(base, 'ar'), en: sitePath(base, 'en'), 'x-default': sitePath(base, 'he') },
  };
}
