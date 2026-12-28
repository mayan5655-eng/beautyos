// lib/membershipClientText.ts
//
// The lines the client's membership page (app/api/memberships/link -> /pay/membership/<link id>) shows that are built from numbers:
// the plan line and what is left this month, in her business's language (settings.branding.language). Hebrew is exactly what
// lib/memberships.ts says (planLineHe, creditsOf(...).labelHe); Arabic addresses her in the feminine like the rest of the public pages.
// Fixed texts (errors, notes) go through the public tables (trFor) in the route instead.
import type { Lang } from './i18n/core.ts';
import { planLineHe, type Credits } from './memberships.ts';

const round2 = (n: number) => Math.round(n * 100) / 100;
const treatmentsAr = (n: number) => (n === 1 ? 'علاج واحد' : n === 2 ? 'علاجان' : n <= 10 ? `${n} علاجات` : `${n} علاجًا`);
const treatmentsEn = (n: number) => (n === 1 ? '1 treatment' : `${n} treatments`);

/** "2 טיפולים בחודש ב-₪260" / "علاجان في الشهر بـ ₪260" / "2 treatments a month for ₪260". */
export function planLineFor(p: { price: number; credits: number }, lang: Lang): string {
  const n = Number(p.credits);
  const price = round2(Number(p.price));
  if (lang === 'ar') return `${treatmentsAr(n)} في الشهر بـ ₪${price}`;
  if (lang === 'en') return `${treatmentsEn(n)} a month for ₪${price}`;
  return planLineHe(p);
}

/** What is left, from creditsOf(): the Hebrew label as is, or the same numbers in ar/en. */
export function creditsLabelFor(c: Pick<Credits, 'available' | 'currentCredits' | 'currentLeft' | 'carried' | 'rows' | 'labelHe'>, lang: Lang): string {
  if (lang === 'he') return c.labelHe;
  if (!c.rows.length) return lang === 'ar' ? 'لا توجد علاجات متاحة في الاشتراك حاليًا' : 'No treatments available in the membership right now';
  if (c.carried > 0) {
    return lang === 'ar'
      ? `تبقّى لكِ ${c.available}: ${c.currentLeft} من ${c.currentCredits} هذا الشهر و${c.carried} إضافية من الشهر السابق`
      : `${c.available} left: ${c.currentLeft} of ${c.currentCredits} this month and ${c.carried} more from last month`;
  }
  return lang === 'ar' ? `تبقّى لكِ ${c.currentLeft} من ${c.currentCredits}` : `${c.currentLeft} of ${c.currentCredits} left`;
}

/** Whether a credits label says "nothing left" (the cancelled line skips it), in any language. */
export const creditsEmpty = (c: Pick<Credits, 'rows'>) => !c.rows.length;
