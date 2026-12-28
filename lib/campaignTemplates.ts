// lib/campaignTemplates.ts
//
// The ready campaign templates of "קמפיין חדש מתבנית" (stage 3 of "המודעות שלי"). Pure data and validation, no I/O, so every
// rule is tested in test-campaign-templates.ts.
//
// A cosmetician picks ONLY: the template, a picture or video, a daily budget from the fixed choices, a city and a radius,
// and the language of the ad. Everything else (objective, audience age, the ad text, the lead form questions) is fixed here.
//
// Copy rules, checked by the test on every text in every language: no promised result, no medical claim, no before/after.
// {business} and {city} are filled in from her business name and the city she picked; nothing else is interpolated.

export type AdLang = 'he' | 'ar' | 'en';
export type TemplateId = 'new_facial' | 'month_offer' | 'we_miss_you' | 'gel_nails';
export type Objective = 'leads' | 'whatsapp';

type Copy = { primary: string; headline: string };
type FormQuestion = { key: string; label: Record<AdLang, string>; options: { key: string; label: Record<AdLang, string> }[] };

export type CampaignTemplate = {
  id: TemplateId;
  title: Record<AdLang, string>;      // what she sees in the list
  ageMin: number;
  ageMax: number;
  copy: Record<AdLang, Copy>;
  // The same ad with HER intro price in it ({price} = "₪249"), like her best ad ("טיפול פנים עכשיו ב-₪249 בלבד >>").
  // Optional: a template without it has no price field (we_miss_you speaks to returning women, not to an offer).
  priced?: Record<AdLang, Copy>;
  question: FormQuestion;             // one question after name and phone
};

export const BUDGET_CHOICES = [20, 30, 50] as const;   // ₪ a day; she picks one, never types an amount
export const DEFAULT_BUDGET = 30;
export const MAX_DAILY_BUDGET = 50;
// km around the city. Meta's city radius starts at 10 miles (17 km); 17 km is also what her best ad used (Ramat Gan).
export const RADIUS_CHOICES = [17, 25, 40] as const;
export const DEFAULT_RADIUS = 17;
// Her intro price, typed by her (optional). Whole shekels; the bounds only stop a typo (₪2490) from reaching an ad.
export const MIN_PRICE = 20;
export const MAX_PRICE = 3000;
export const CAMPAIGN_NAME_PREFIX = 'Kalmea · ';      // every campaign made here is named so, and recognised by it

const timeQuestion: FormQuestion = {
  key: 'preferred_time',
  label: { he: 'מתי נוח לך להגיע?', ar: 'إمتى بيناسبك تيجي؟', en: 'When suits you best?' },
  options: [
    { key: 'morning', label: { he: 'בוקר', ar: 'الصبح', en: 'Morning' } },
    { key: 'noon', label: { he: 'צהריים', ar: 'الظهر', en: 'Midday' } },
    { key: 'evening', label: { he: 'ערב', ar: 'المسا', en: 'Evening' } },
  ],
};

// The copy follows the owner's own best ad (clinic account, "טיפול פנים", 90 days to Dec 2026: ₪17.7 a lead, CTR 4%, the
// cheapest of all her ads): it opens with the city ("תושבות … והסביבה"), names a professional treatment at an intro price,
// lists the steps as emoji bullets, says places are limited, gives the address line and ends with "השאירי פרטים למטה >>".
// What that ad had and these do NOT: a number for the price (she does not type one here), and the claims a beauty ad may not
// make (results, "renews cells", "no scars", "no pain"); FORBIDDEN_COPY below keeps them out for good.
const L = (...lines: string[]) => lines.join('\n');

export const TEMPLATES: CampaignTemplate[] = [
  {
    id: 'new_facial',
    title: { he: 'לקוחות חדשות לטיפול פנים', ar: 'زبونات جداد لعلاج الوجه', en: 'New clients for a facial' },
    ageMin: 20, ageMax: 65,
    copy: {
      he: {
        primary: L('תושבות {city} והסביבה 💆‍♀️', '✨ טיפול פנים מקצועי במחיר היכרות ✨', '', 'רוצה לפנק את העור שלך בטיפול שמותאם בדיוק לך?', 'מה כולל הטיפול:', '🌿 ניקוי עמוק', '🌿 פילינג עדין', '🌿 לחות והזנה', '🌿 התאמה לסוג העור שלך', '', '⏰ התורים במחיר ההיכרות מוגבלים', '📍 {business}, {city}', '', 'השאירי פרטים למטה >>'),
        headline: 'טיפול פנים במחיר היכרות >>',
      },
      ar: {
        primary: L('لساكنات {city} والمنطقة 💆‍♀️', '✨ علاج وجه مهني بسعر تعارف ✨', '', 'بدك تدلّلي بشرتك بعلاج مناسب إلك بالزبط؟', 'شو بيشمل العلاج:', '🌿 تنظيف عميق', '🌿 تقشير ناعم', '🌿 ترطيب وتغذية', '🌿 حسب نوع بشرتك', '', '⏰ المواعيد بسعر التعارف محدودة', '📍 {business}، {city}', '', 'اتركي تفاصيلك تحت >>'),
        headline: 'علاج وجه بسعر تعارف >>',
      },
      en: {
        primary: L('Living in {city} or nearby? 💆‍♀️', '✨ A professional facial at an intro price ✨', '', 'Want a treatment matched to your skin?', 'What it includes:', '🌿 Deep cleansing', '🌿 Gentle peel', '🌿 Hydration and nourishment', '🌿 Tailored to your skin type', '', '⏰ Intro-price appointments are limited', '📍 {business}, {city}', '', 'Leave your details below >>'),
        headline: 'A facial at an intro price >>',
      },
    },
    priced: {
      he: {
        primary: L('תושבות {city} והסביבה 💆‍♀️', '✨ טיפול פנים מקצועי במחיר היכרות מיוחד ✨', '', 'רוצה לפנק את העור שלך בטיפול שמותאם בדיוק לך?', 'עכשיו ב{business} במחיר היכרות של {price} בלבד!', '', 'מה כולל הטיפול:', '🌿 ניקוי עמוק', '🌿 פילינג עדין', '🌿 לחות והזנה', '🌿 התאמה לסוג העור שלך', '', '⏰ התורים במחיר ההיכרות מוגבלים', '📍 {business}, {city}', '', 'השאירי פרטים למטה >>'),
        headline: 'טיפול פנים עכשיו ב־{price} בלבד >>',
      },
      ar: {
        primary: L('لساكنات {city} والمنطقة 💆‍♀️', '✨ علاج وجه مهني بسعر تعارف مميز ✨', '', 'بدك تدلّلي بشرتك بعلاج مناسب إلك بالزبط؟', 'هلأ ب{business} بسعر تعارف {price} بس!', '', 'شو بيشمل العلاج:', '🌿 تنظيف عميق', '🌿 تقشير ناعم', '🌿 ترطيب وتغذية', '🌿 حسب نوع بشرتك', '', '⏰ المواعيد بسعر التعارف محدودة', '📍 {business}، {city}', '', 'اتركي تفاصيلك تحت >>'),
        headline: 'علاج وجه هلأ ب{price} بس >>',
      },
      en: {
        primary: L('Living in {city} or nearby? 💆‍♀️', '✨ A professional facial at a special intro price ✨', '', 'Want a treatment matched to your skin?', 'Now at {business} for an intro price of just {price}!', '', 'What it includes:', '🌿 Deep cleansing', '🌿 Gentle peel', '🌿 Hydration and nourishment', '🌿 Tailored to your skin type', '', '⏰ Intro-price appointments are limited', '📍 {business}, {city}', '', 'Leave your details below >>'),
        headline: 'A facial now for just {price} >>',
      },
    },
    question: timeQuestion,
  },
  {
    id: 'month_offer',
    title: { he: 'מבצע החודש', ar: 'عرض الشهر', en: "This month's offer" },
    ageMin: 20, ageMax: 65,
    copy: {
      he: {
        primary: L('תושבות {city} והסביבה ✨', 'החודש ב{business} יש מבצע ללקוחות חדשות 💖', '', 'כולן דואגות לכולם… הגיע הזמן לדאוג גם לעצמך.', '🌿 טיפול מקצועי, בשקט ובנחת', '🌿 מותאם בדיוק לך', '🌿 תור שנוח לך', '', '⏰ המבצע לזמן מוגבל', '📍 {business}, {city}', '', 'השאירי פרטים למטה ונשלח לך את כל הפרטים >>'),
        headline: 'מבצע החודש ב{business} >>',
      },
      ar: {
        primary: L('لساكنات {city} والمنطقة ✨', 'هالشهر ب{business} في عرض للزبونات الجداد 💖', '', 'كلنا منهتم بالكل… إجا الوقت تهتمي بحالك كمان.', '🌿 علاج مهني، بهدوء وراحة', '🌿 مناسب إلك بالزبط', '🌿 موعد بيناسبك', '', '⏰ العرض لوقت محدود', '📍 {business}، {city}', '', 'اتركي تفاصيلك تحت ومنبعتلك كل التفاصيل >>'),
        headline: 'عرض الشهر ب{business} >>',
      },
      en: {
        primary: L('Living in {city} or nearby? ✨', 'This month {business} has an offer for new clients 💖', '', 'You look after everyone… it is time to look after yourself too.', '🌿 A professional treatment, calm and unhurried', '🌿 Matched to you', '🌿 A time that suits you', '', '⏰ For a limited time', '📍 {business}, {city}', '', 'Leave your details below and we will send you everything >>'),
        headline: "This month's offer at {business} >>",
      },
    },
    priced: {
      he: {
        primary: L('תושבות {city} והסביבה ✨', 'החודש ב{business}: מבצע ללקוחות חדשות ב־{price} בלבד 💖', '', 'כולן דואגות לכולם… הגיע הזמן לדאוג גם לעצמך.', '🌿 טיפול מקצועי, בשקט ובנחת', '🌿 מותאם בדיוק לך', '🌿 תור שנוח לך', '', '⏰ המבצע לזמן מוגבל', '📍 {business}, {city}', '', 'השאירי פרטים למטה ונשלח לך את כל הפרטים >>'),
        headline: 'מבצע החודש: {price} בלבד >>',
      },
      ar: {
        primary: L('لساكنات {city} والمنطقة ✨', 'هالشهر ب{business}: عرض للزبونات الجداد ب{price} بس 💖', '', 'كلنا منهتم بالكل… إجا الوقت تهتمي بحالك كمان.', '🌿 علاج مهني، بهدوء وراحة', '🌿 مناسب إلك بالزبط', '🌿 موعد بيناسبك', '', '⏰ العرض لوقت محدود', '📍 {business}، {city}', '', 'اتركي تفاصيلك تحت ومنبعتلك كل التفاصيل >>'),
        headline: 'عرض الشهر: {price} بس >>',
      },
      en: {
        primary: L('Living in {city} or nearby? ✨', 'This month at {business}: an offer for new clients, just {price} 💖', '', 'You look after everyone… it is time to look after yourself too.', '🌿 A professional treatment, calm and unhurried', '🌿 Matched to you', '🌿 A time that suits you', '', '⏰ For a limited time', '📍 {business}, {city}', '', 'Leave your details below and we will send you everything >>'),
        headline: "This month's offer: just {price} >>",
      },
    },
    question: timeQuestion,
  },
  {
    id: 'we_miss_you',
    title: { he: 'מזמינות לחזור (נשים באזור)', ar: 'دعوة للرجوع (نسوان بالمنطقة)', en: 'Come back (women in your area)' },
    ageMin: 22, ageMax: 65,
    copy: {
      he: {
        primary: L('תושבות {city} והסביבה 💛', 'כולן דואגות לכולם… הגיע הזמן לדאוג גם לעצמך.', '', 'עבר זמן מאז הטיפול האחרון? ב{business} מחכה לך שעה רק בשבילך.', '🌿 טיפול מקצועי שמותאם לך', '🌿 אווירה שקטה ונעימה', '🌿 תור שנוח לך', '', '📍 {business}, {city}', '', 'השאירי פרטים למטה ונמצא לך תור >>'),
        headline: 'שעה רק בשבילך ב{city} >>',
      },
      ar: {
        primary: L('لساكنات {city} والمنطقة 💛', 'كلنا منهتم بالكل… إجا الوقت تهتمي بحالك كمان.', '', 'صار وقت من آخر علاج؟ ب{business} في ساعة إلك وبس.', '🌿 علاج مهني مناسب إلك', '🌿 جو هادي ومريح', '🌿 موعد بيناسبك', '', '📍 {business}، {city}', '', 'اتركي تفاصيلك تحت ومنلاقيلك موعد >>'),
        headline: 'ساعة إلك وبس ب{city} >>',
      },
      en: {
        primary: L('Living in {city} or nearby? 💛', 'You look after everyone… it is time to look after yourself too.', '', 'Been a while since your last treatment? At {business} there is an hour just for you.', '🌿 A professional treatment matched to you', '🌿 A calm, pleasant place', '🌿 A time that suits you', '', '📍 {business}, {city}', '', 'Leave your details below and we will find you a time >>'),
        headline: 'An hour just for you in {city} >>',
      },
    },
    question: timeQuestion,
  },
  {
    id: 'gel_nails',
    title: { he: "לק ג'ל ללקוחות חדשות", ar: 'جل أظافر لزبونات جداد', en: 'Gel nails for new clients' },
    ageMin: 18, ageMax: 55,
    copy: {
      he: {
        primary: L('תושבות {city} והסביבה 💅', "✨ לק ג'ל מקצועי במחיר היכרות ✨", '', 'רוצה ציפורניים מסודרות ויפות בלי לחשוב על זה?', '🌿 הכנה יסודית של הציפורן', '🌿 מגוון צבעים גדול', '🌿 עבודה נקייה ומדויקת', '', '⏰ התורים במחיר ההיכרות מוגבלים', '📍 {business}, {city}', '', 'השאירי פרטים למטה >>'),
        headline: "לק ג'ל במחיר היכרות >>",
      },
      ar: {
        primary: L('لساكنات {city} والمنطقة 💅', '✨ جل أظافر مهني بسعر تعارف ✨', '', 'بدك أظافر مرتبة وحلوة بدون ما تفكري فيها؟', '🌿 تحضير دقيق للظفر', '🌿 ألوان كتيرة', '🌿 شغل نظيف ودقيق', '', '⏰ المواعيد بسعر التعارف محدودة', '📍 {business}، {city}', '', 'اتركي تفاصيلك تحت >>'),
        headline: 'جل أظافر بسعر تعارف >>',
      },
      en: {
        primary: L('Living in {city} or nearby? 💅', '✨ Professional gel nails at an intro price ✨', '', 'Want neat, pretty nails without thinking about it?', '🌿 Careful nail prep', '🌿 A wide range of colours', '🌿 Clean, precise work', '', '⏰ Intro-price appointments are limited', '📍 {business}, {city}', '', 'Leave your details below >>'),
        headline: 'Gel nails at an intro price >>',
      },
    },
    priced: {
      he: {
        primary: L('תושבות {city} והסביבה 💅', "✨ לק ג'ל מקצועי במחיר היכרות מיוחד ✨", '', 'רוצה ציפורניים מסודרות ויפות בלי לחשוב על זה?', 'עכשיו ב{business} במחיר היכרות של {price} בלבד!', '', '🌿 הכנה יסודית של הציפורן', '🌿 מגוון צבעים גדול', '🌿 עבודה נקייה ומדויקת', '', '⏰ התורים במחיר ההיכרות מוגבלים', '📍 {business}, {city}', '', 'השאירי פרטים למטה >>'),
        headline: "לק ג'ל עכשיו ב־{price} בלבד >>",
      },
      ar: {
        primary: L('لساكنات {city} والمنطقة 💅', '✨ جل أظافر مهني بسعر تعارف مميز ✨', '', 'بدك أظافر مرتبة وحلوة بدون ما تفكري فيها؟', 'هلأ ب{business} بسعر تعارف {price} بس!', '', '🌿 تحضير دقيق للظفر', '🌿 ألوان كتيرة', '🌿 شغل نظيف ودقيق', '', '⏰ المواعيد بسعر التعارف محدودة', '📍 {business}، {city}', '', 'اتركي تفاصيلك تحت >>'),
        headline: 'جل أظافر هلأ ب{price} بس >>',
      },
      en: {
        primary: L('Living in {city} or nearby? 💅', '✨ Professional gel nails at a special intro price ✨', '', 'Want neat, pretty nails without thinking about it?', 'Now at {business} for an intro price of just {price}!', '', '🌿 Careful nail prep', '🌿 A wide range of colours', '🌿 Clean, precise work', '', '⏰ Intro-price appointments are limited', '📍 {business}, {city}', '', 'Leave your details below >>'),
        headline: 'Gel nails now for just {price} >>',
      },
    },
    question: timeQuestion,
  },
];

// Words a beauty ad must not carry (Meta's health and personal-attributes rules, and the owner's rule: no promises).
// The last group of each line is what the owner's own older ads said and a template must never say again.
export const FORBIDDEN_COPY = [
  /מבטיח|הבטחה|מובטח|100%|תוצאות|לפני ואחרי|לפני\/אחרי|מרפא|ריפוי|רפואי|אקנה|קמטים|העלמת|צלקות|חידוש תאים|כאב|עור חדש|כתמים|תוך \d+ ימים/,
  /مضمون|نضمن|100%|نتائج|قبل وبعد|طبي|يشفي|حب الشباب|تجاعيد|ندب|تجديد الخلايا|ألم|بشرة جديدة|بقع/,
  /guarantee|guaranteed|100%|results|before and after|before\/after|cure|medical|acne|wrinkle|you will look|scar|cell renewal|pain|new skin|dark spots/i,
];

export function templateById(id: unknown): CampaignTemplate | null {
  return TEMPLATES.find((t) => t.id === id) || null;
}

const clean = (s: unknown, max: number) => String(s ?? '').replace(/[\u0000-\u001f<>{}]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** The template's text with her business name and city in it. */
/** A valid intro price (whole ₪ within the bounds), or null. */
export function cleanPrice(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= MIN_PRICE && n <= MAX_PRICE ? n : null;
}

/** The template's text with her business name, city and (when given, and the template has a priced version) her price.
 *  The price is written "₪249": the symbol glued to the digits, so no renderer can split them. */
export function fillCopy(t: CampaignTemplate, lang: AdLang, business: string, city: string, price: number | null = null): Copy {
  const b = clean(business, 60) || (lang === 'ar' ? 'الصالون' : lang === 'en' ? 'our studio' : 'הקליניקה');
  const c = clean(city, 40);
  const p = cleanPrice(price);
  const src = p && t.priced ? t.priced[lang] : t.copy[lang];
  const fill = (s: string) => s.replace(/\{business\}/g, b).replace(/\{city\}/g, c).replace(/\{price\}/g, p ? `₪${p}` : '');
  return { primary: fill(src.primary), headline: fill(src.headline).slice(0, 40) };
}

export type CampaignChoice = {
  templateId: TemplateId;
  lang: AdLang;
  dailyBudget: number;
  radiusKm: number;
  city: { key: string; name: string };
  objective: Objective;
  media: { kind: 'image' | 'video'; path: string };
  price: number | null;          // her intro price in ₪, only for a template with a priced version
};

/** What came from the browser, reduced to an allowed choice; or the reason (a code the screen turns into a sentence). */
export function parseChoice(body: unknown, tenantId: string, whatsappAvailable: boolean): { ok: true; value: CampaignChoice } | { ok: false; error: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, any>;
  const t = templateById(b.templateId);
  if (!t) return { ok: false, error: 'template' };
  const lang: AdLang = b.lang === 'ar' || b.lang === 'en' ? b.lang : b.lang === 'he' ? 'he' : ('' as AdLang);
  if (!lang) return { ok: false, error: 'lang' };
  const budget = Number(b.dailyBudget);
  if (!(BUDGET_CHOICES as readonly number[]).includes(budget) || budget > MAX_DAILY_BUDGET) return { ok: false, error: 'budget' };
  const radius = Number(b.radiusKm);
  if (!(RADIUS_CHOICES as readonly number[]).includes(radius)) return { ok: false, error: 'radius' };
  const cityKey = typeof b.city?.key === 'string' ? b.city.key.trim() : '';
  const cityName = clean(b.city?.name, 40);
  if (!/^\d{1,12}$/.test(cityKey) || !cityName) return { ok: false, error: 'city' };
  const objective: Objective = b.objective === 'whatsapp' ? 'whatsapp' : 'leads';
  if (objective === 'whatsapp' && !whatsappAvailable) return { ok: false, error: 'whatsapp' };
  const kind = b.media?.kind === 'video' ? 'video' : b.media?.kind === 'image' ? 'image' : '';
  const path = typeof b.media?.path === 'string' ? b.media.path : '';
  // Only a file in HER folder, under ads/, with a plain name: never another business's file, never a path trick.
  const safe = new RegExp(`^${tenantId}/ads/[A-Za-z0-9_-]{1,80}\\.(jpg|jpeg|png|mp4|mov)$`);
  if (!kind || !tenantId || !safe.test(path) || path.includes('..')) return { ok: false, error: 'media' };
  if ((kind === 'video') !== /\.(mp4|mov)$/.test(path)) return { ok: false, error: 'media' };
  let price: number | null = null;
  if (b.price !== undefined && b.price !== null && b.price !== '') {
    price = cleanPrice(b.price);
    if (price === null || !t.priced) return { ok: false, error: 'price' };
  }
  return { ok: true, value: { templateId: t.id, lang, dailyBudget: budget, radiusKm: radius, city: { key: cityKey, name: cityName }, objective, media: { kind, path }, price } };
}
