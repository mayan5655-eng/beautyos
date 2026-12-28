// lib/bookQuestions.ts
//
// Public question pages for Google (owner approval 2026-12-23: "כן, תבנה את דפי השאלות לגוגל"). Each page asks one question a
// beautician types into Google ("מותר פילינג בהריון?") and answers it in 2-3 sentences TAKEN FROM THE BOOK ITSELF: the protocol's
// own subtitle, and one line of its "when not to treat" list. Nothing is written for the page, so nothing on it can disagree
// with the book. The rest of the protocol stays locked in the book (app/protocols/q/QuestionPage.tsx).
//
// `contra` is the index of the line in the protocol's contra.items; the Hebrew and Arabic editions keep the same order
// (test-book-questions.ts checks it). Hebrew and Arabic only: the book's buyers and the sale page are he/ar first.

export type QLang = 'he' | 'ar';
export type BookQuestion = { slug: string; id: string; contra: number | null; q: Record<QLang, string> };

export const BOOK_QUESTIONS: readonly BookQuestion[] = [
  { slug: "peeling-pregnancy", id: "13-17-pregnancy-nursing-exfoliation", contra: 0, q: { he: "מותר לעשות פילינג בהריון?", ar: "هل مسموح تقشير بالحمل؟" } },
  { slug: "waxing-diabetes", id: "15-27-waxing-diabetes", contra: 5, q: { he: "מותר לעשות שעווה ללקוחה עם סוכרת?", ar: "هل مسموح واكس لزبونة عندها سكري؟" } },
  { slug: "waxing-roaccutane", id: "15-25-isotretinoin-hair-removal", contra: 1, q: { he: "מותר לעשות שעווה בזמן רואקוטן ואחריו?", ar: "هل مسموح واكس وقت الروأكيوتان وبعده؟" } },
  { slug: "facial-roaccutane", id: "04-05-isotretinoin-comfort", contra: null, q: { he: "איזה טיפול פנים אפשר לעשות בזמן רואקוטן?", ar: "أي علاج وجه بنقدر نعمل وقت الروأكيوتان؟" } },
  { slug: "peel-after-roaccutane", id: "04-06-post-isotretinoin-return", contra: 0, q: { he: "מתי אפשר לחזור לפילינג אחרי רואקוטן?", ar: "إمتى بنقدر نرجع للتقشير بعد الروأكيوتان؟" } },
  { slug: "herpes-facial", id: "05-11-cold-sore-history", contra: 0, q: { he: "מטפלים בלקוחה עם הרפס בשפה?", ar: "بنعالج زبونة عندها هربس بالشفة؟" } },
  { slug: "after-microneedling", id: "11-08-microneedling-72h-aftercare", contra: null, q: { he: "מה עושים ומה לא עושים אחרי מיקרונידלינג?", ar: "شو بنعمل وشو ما بنعمل بعد المايكرونيدلينغ؟" } },
  { slug: "rosacea-facial", id: "04-23-rosacea-comfort", contra: 3, q: { he: "איזה טיפול פנים מתאים לרוזציאה?", ar: "أي علاج وجه بيناسب الوردية؟" } },
  { slug: "acne-pregnancy", id: "13-15-pregnancy-acne", contra: 0, q: { he: "איך מטפלים באקנה בהריון?", ar: "كيف بنعالج حب الشباب بالحمل؟" } },
  { slug: "waxing-pregnancy", id: "15-26-waxing-pregnancy", contra: 5, q: { he: "מותר לעשות שעווה בהריון?", ar: "هل مسموح واكس بالحمل؟" } },
  { slug: "pedicure-diabetes", id: "20-08-diabetic-client-pedicure", contra: 0, q: { he: "איך עושים פדיקור ללקוחה עם סוכרת?", ar: "كيف بنعمل باديكير لزبونة عندها سكري؟" } },
  { slug: "dark-skin-before-peel", id: "02-07-pigment-prone-priming", contra: null, q: { he: "איך מכינים עור כהה או עור שנוטה לכתמים לפני פילינג?", ar: "كيف بنحضّر بشرة داكنة أو بشرة بتطلع فيها بقع قبل التقشير؟" } },
  { slug: "melasma", id: "04-38-melasma-cool-brightening", contra: 0, q: { he: "איך מטפלים במלזמה בלי להחמיר אותה?", ar: "كيف بنعالج الكلف بدون ما نزيده؟" } },
  { slug: "lash-lift-allergy", id: "17-03-lash-lift", contra: 0, q: { he: "מתי לא עושים הרמת ריסים?", ar: "إمتى ما بنعمل رفع رموش؟" } },
  { slug: "facial-pregnancy", id: "13-13-pregnancy-safe-facial", contra: 1, q: { he: "איזה טיפול פנים בטוח בהריון?", ar: "أي علاج وجه آمن بالحمل؟" } },
  { slug: "homecare-after-peel", id: "24-07-homecare-after-peel", contra: null, q: { he: "מה הלקוחה עושה בבית אחרי פילינג?", ar: "شو بتعمل الزبونة بالبيت بعد التقشير؟" } },
  { slug: "allergy-questions", id: "02-09-extended-allergy-screen", contra: 1, q: { he: "על אילו אלרגיות שואלים לפני טיפול?", ar: "عن أي حساسيات بنسأل قبل العلاج؟" } },
  { slug: "teen-acne", id: "13-02-teen-acne-series", contra: 0, q: { he: "איך מטפלים באקנה של נערה?", ar: "كيف بنعالج حب الشباب عند صبية؟" } },
  { slug: "deep-cleansing-steps", id: "03-01-classic-deep-cleansing", contra: null, q: { he: "מה השלבים של טיפול פנים לניקוי עמוק?", ar: "شو هي مراحل علاج الوجه للتنظيف العميق؟" } },
  { slug: "brows-after-pmu", id: "16-13-brows-around-pmu", contra: 0, q: { he: "מתי מותר לסדר גבות אחרי איפור קבוע?", ar: "إمتى مسموح نرتب الحواجب بعد التاتو التجميلي؟" } },
  { slug: "retinol-start", id: "02-08-retinol-start-visit", contra: 0, q: { he: "איך מתחילים רטינול בלי לגרות את העור?", ar: "كيف بنبلش ريتينول بدون ما نهيّج البشرة؟" } },
  { slug: "gel-allergy", id: "19-01-gel-polish-natural-nail", contra: 0, q: { he: "מה עושים עם לקוחה שאלרגית לג׳ל?", ar: "شو بنعمل مع زبونة عندها حساسية من الجل؟" } },
];

export function questionBySlug(slug: string): BookQuestion | undefined {
  return BOOK_QUESTIONS.find((q) => q.slug === slug);
}

/** The book's plain text: [[glossary]] marks as words, {{form:id}} as the form's name, no HTML. */
export function bookPlain(s: unknown, formName: (id: string) => string = () => ''): string {
  return String(s ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\{\{form:([a-z0-9-]+)\}\}/g, (_, id: string) => formName(id))
    .replace(/\s+([.,:;])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The path of a question page, and of the list. */
export const questionPath = (lang: QLang, slug?: string) => `/protocols${lang === 'ar' ? '/ar' : ''}/q${slug ? `/${slug}` : ''}`;
