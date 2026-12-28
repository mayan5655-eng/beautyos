// lib/publicMeta.ts
//
// Titles and descriptions of the links a business sends her client (tab title + WhatsApp/Instagram link preview), in the business's
// language (settings.branding.language) wherever the page knows the business on the server: the client page (/c/<token>), the gift
// voucher (/v/<token>), the gift shop (/<slug>/gift), the membership page. Where it does not (confirm, form, review, skin scan and the
// payment page are client pages reading their id from the query string, which a layout cannot see), the Hebrew stays, as before.
// Hebrew is the key; ar/en come from the public tables (lib/i18n/strings/public.*.json, this file is an extractor lookup).
import type { Metadata } from 'next';
import type { Lang } from './i18n/core.ts';
import { ogLocaleOf } from './i18n/core.ts';
import { trFor } from './i18n/publicTr.ts';

export const LINK_META = {
  confirm: { title: 'התור שלך', description: 'אישור או ביטול התור' },
  form: { title: 'טופס לחתימה', description: 'טופס קצר לפני הטיפול' },
  review: { title: 'איך היה הטיפול?', description: 'כמה מילים על הביקור שלך' },
  skinScan: { title: 'ניתוח עור אישי', description: 'תמונה אחת, וניתוח אישי והמלצת טיפול' },
  clientPage: { title: 'הדף האישי שלך', description: 'התוצאות שלך, מה עשינו, ואיך לשמור על זה' },
  voucher: { title: 'שובר מתנה', description: 'יש לך מתנה' },
  pay: { title: 'תשלום מאובטח', description: '' },
  membership: { title: 'המנוי שלך', description: '' },
} as const;
export type LinkKind = keyof typeof LINK_META;

/** { title, description } of one kind of link in one language. */
export function linkMeta(kind: LinkKind, lang: Lang | null | undefined): { title: string; description: string } {
  const tr = trFor(lang || 'he');
  const m = LINK_META[kind];
  return { title: tr(m.title), description: m.description ? tr(m.description) : '' };
}

/** The Metadata fields a page overrides once it knows the business's language (robots/referrer stay in the layout). */
export function linkMetadata(kind: LinkKind, lang: Lang | null | undefined): Metadata {
  const { title, description } = linkMeta(kind, lang);
  return {
    title,
    ...(description ? { description } : {}),
    openGraph: { title, ...(description ? { description } : {}), type: 'website', locale: ogLocaleOf(lang || 'he') },
  };
}
