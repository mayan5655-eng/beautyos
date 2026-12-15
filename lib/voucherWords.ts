// lib/voucherWords.ts
//
// The few words the gift voucher card (app/VoucherArt.tsx), the voucher image (lib/og/voucherImage.tsx) and the business share image
// (lib/og/tenantOg.tsx) draw themselves, per language. Kept out of the public tables on purpose: the owner's app shows VoucherArt too
// (Settings, marketing card) and should not load the tables for four words. test-public-i18n-audit1215.ts pins them to the tables.
//
// ARABIC in images: the fonts we ship (Frank Ruhl Libre, Heebo, Assistant) have no Arabic glyphs, and satori (next/og) does no Arabic
// shaping (joined letter forms), so an Arabic line would come out as missing or disconnected letters. An Arabic business's images use
// the English words, left to right (imageLangOf / ogCtaOf); the voucher page does not offer the image to an Arabic business.
import type { VoucherLang } from './giftVoucherDesign.ts';

const GERSHAYIM = String.fromCharCode(0x5f4); // the Hebrew quotation mark around her message

/** The web card's words (VoucherArt). */
export const ART_TEXT: Record<VoucherLang, { aria: string; to: string; from: string; code: string; quote: [string, string] }> = {
  he: { aria: 'שובר מתנה', to: 'ל{0}', from: 'באהבה, {0}', code: 'הקוד למימוש', quote: [GERSHAYIM, GERSHAYIM] },
  ar: { aria: 'قسيمة هدية', to: 'إلى {0}', from: 'مع الحب، {0}', code: 'رمز الاستخدام', quote: ['«', '»'] },
  en: { aria: 'Gift voucher', to: 'For {0}', from: 'With love, {0}', code: 'Redemption code', quote: ['“', '”'] },
};

export type ImageLang = 'he' | 'en';
/** The language an image is drawn in: Hebrew, or English for en and ar (see above). */
export const imageLangOf = (lang?: VoucherLang | string | null): ImageLang => (lang === 'en' || lang === 'ar' ? 'en' : 'he');

/** The voucher image's words (lib/og/voucherImage.tsx). */
export const IMAGE_TEXT: Record<ImageLang, { headline: string; to: string; from: string; code: string; tagline: string; buy: string; worth: string; quote: [string, string] }> = {
  he: { headline: 'שובר מתנה', to: 'ל{0}', from: 'באהבה, {0}', code: 'הקוד למימוש', tagline: 'המתנה המושלמת למי שאת אוהבת', buy: 'לרכישת שובר מתנה', worth: 'בשווי {0}', quote: [GERSHAYIM, GERSHAYIM] },
  en: { headline: 'Gift voucher', to: 'For {0}', from: 'With love, {0}', code: 'Redemption code', tagline: 'The perfect gift for someone you love', buy: 'Buy a gift voucher', worth: 'Worth {0}', quote: ['“', '”'] },
};

/** The call-to-action pill on her share image (lib/og/tenantOg.tsx). */
export const OG_CTA = { he: 'קביעת תור אונליין', en: 'Book online' } as const;
export const ogCtaOf = (lang: unknown): { text: string; rtl: boolean } => (imageLangOf(lang as string) === 'en' ? { text: OG_CTA.en, rtl: false } : { text: OG_CTA.he, rtl: true });

/** "{0}" filled with one value. */
export const put = (s: string, v: string) => s.replace('{0}', v);
