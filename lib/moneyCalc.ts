// lib/moneyCalc.ts
//
// "Money waiting in your calendar" (kalmea.app/calculator, /calculator/ar), owner 2026-12-15. A lead magnet built on the
// message that worked in her captions: "20 לקוחות שלא חזרו 3 חודשים = 5,000 ₪ שמחכים לך". Pure logic and copy only (no
// database, no network), shared by the page, the route and test-money-calculator.ts.
//
// THE MATH, kept deliberately plain so a beautician can check it in her head:
//   waiting  = lapsed × price                        one visit back from each client who did not return (the caption's number)
//   monthly  = lapsed × price × (52 / 12) / rhythm   what they would bring every month at her usual rhythm, while they stay away
//   yearly   = monthly × 12
//   quarter  = monthly / 4                           if only 1 in 4 comes back: the honest, small number
// Every amount is rounded to the nearest 10 ₪: these are estimates, and a figure like 3,617 ₪ pretends to a precision it has not.

// The app's own three languages (lib/i18n/core.ts): every marketing piece ships in Hebrew, Arabic and English (owner, 2026-12-15).
import { LANGS, isLang, type Lang } from './i18n/core.ts';
export type CalcLang = Lang;
export const CALC_LANGS: readonly CalcLang[] = LANGS;
export const isCalcLang = (v: unknown): v is CalcLang => isLang(v);
/** Where each language's page lives. */
export const CALC_PATH: Record<CalcLang, string> = { he: '/calculator', ar: '/calculator/ar', en: '/calculator/en' };

export const LIMITS = {
  clients: { min: 1, max: 5000 },
  lapsed: { min: 0, max: 5000 },
  price: { min: 1, max: 20000 },
  rhythm: { min: 1, max: 52 },
} as const;

export const DEFAULTS = { clients: 100, lapsed: 20, price: 250, rhythm: 6 } as const;
export const LAPSED_PCTS = [10, 20, 30] as const;
export const RHYTHM_CHIPS = [3, 4, 6, 8] as const;

export type CalcInput = { clients: number; lapsed: number; price: number; rhythm: number };
export type CalcResult = { waiting: number; monthly: number; yearly: number; quarter: number };

const WEEKS_PER_MONTH = 52 / 12;
const round10 = (n: number) => Math.max(0, Math.round(n / 10) * 10);

const clampInt = (v: unknown, min: number, max: number): number | null => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/[^\d.]/g, ''));
  if (!Number.isFinite(n)) return null;
  const i = Math.round(n);
  if (i < min || i > max) return null;
  return i;
};

/** The four numbers from whatever the caller sent, or null when any is missing or out of range. Lapsed can never exceed clients. */
export function parseInput(raw: Partial<Record<keyof CalcInput, unknown>>): CalcInput | null {
  const clients = clampInt(raw.clients, LIMITS.clients.min, LIMITS.clients.max);
  const lapsed = clampInt(raw.lapsed, LIMITS.lapsed.min, LIMITS.lapsed.max);
  const price = clampInt(raw.price, LIMITS.price.min, LIMITS.price.max);
  const rhythm = clampInt(raw.rhythm, LIMITS.rhythm.min, LIMITS.rhythm.max);
  if (clients === null || lapsed === null || price === null || rhythm === null) return null;
  if (lapsed > clients) return null;
  return { clients, lapsed, price, rhythm };
}

export function calculate(i: CalcInput): CalcResult {
  const waiting = i.lapsed * i.price;
  const monthly = (i.lapsed * i.price * WEEKS_PER_MONTH) / i.rhythm;
  return { waiting: round10(waiting), monthly: round10(monthly), yearly: round10(monthly * 12), quarter: round10(monthly / 4) };
}

/** A percentage of her clients, as a whole number of clients (at least 1 when she has any). */
export const lapsedFromPct = (clients: number, pct: number) => (clients > 0 ? Math.max(1, Math.round((clients * pct) / 100)) : 0);

/** "5,000" with Western digits in both languages (what Arabic speakers in Israel read on prices, as lib/i18n/core.ts localeOf). */
export const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

/** Fills {name} placeholders. */
export const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));

/** The visit's source from the URL: utm_source, else ?ref=, cleaned to a short label. Null when there is none. */
export function sourceFrom(search: string): string | null {
  let p: URLSearchParams;
  try { p = new URLSearchParams(search); } catch { return null; }
  const v = (p.get('utm_source') || p.get('ref') || '').toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 60);
  return v || null;
}

export const NAME_MAX = 80;

// ── Copy ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Hebrew and Arabic side by side, feminine address like the rest of the product. The brand stays "Kalmea" in Latin letters in
// the Arabic text: the app has no Arabic spelling of its name, and inventing one here would be the only place it exists.
export type CalcCopy = {
  title: string; description: string;
  tag1: string; tag2: string; h1: string; sub: string;
  clients: string; clientsHint: string; lapsed: string; lapsedHint: string; price: string; rhythm: string; weeks: string;
  lapsedTooMany: string;
  resultLabel: string; resultExplain: string; resultMonthly: string; kalmeaLine: string;
  gateTitle: string; gateText: string; name: string; phone: string; consent: string; submit: string; sending: string;
  privacy: string; privacyLink: string; errName: string; errPhone: string; errGeneric: string;
  fullTitle: string; rowMonth: string; rowYear: string; rowQuarter: string; perMonth: string;
  msgTitle: string; msg: string; stepsTitle: string; steps: [string, string, string];
  ctaTitle: string; ctaSub: string; ctaButton: string; arabicNote: string; save: string; summary: string;
  footer: string;
};

export const COPY: Record<CalcLang, CalcCopy> = {
  he: {
    title: 'כמה כסף מחכה לך ביומן? מחשבון ללקוחות שלא חזרו | Kalmea',
    description: 'מחשבון של 30 שניות לקוסמטיקאיות ומניקוריסטיות: כמה שוות הלקוחות שלא חזרו אלייך 3 חודשים.',
    tag1: 'מחשבון הכסף שמחכה ביומן',
    tag2: '30 שניות. בלי הרשמה.',
    h1: 'כמה כסף מחכה לך אצל לקוחות שלא חזרו?',
    sub: 'הלקוחה הכי רווחית היא זו שכבר הייתה אצלך. בואי נבדוק כמה זה שווה.',
    clients: 'כמה לקוחות היו אצלך בשנה האחרונה?',
    clientsHint: 'מספר בערך מספיק',
    lapsed: 'כמה מהן לא חזרו כבר 3 חודשים ויותר?',
    lapsedHint: 'לא יודעת בדיוק? בחרי הערכה:',
    price: 'מחיר טיפול ממוצע',
    rhythm: 'כל כמה שבועות לקוחה קבועה חוזרת?',
    weeks: 'שבועות',
    lapsedTooMany: 'יותר לקוחות שלא חזרו מכל הלקוחות? כדאי לבדוק את המספרים.',
    resultLabel: 'מחכים לך ביומן',
    resultExplain: '{lapsed} לקוחות × {price} ₪, ביקור אחד מכל אחת.',
    resultMonthly: 'וכל חודש שהן לא חוזרות: בערך {monthly} ₪ שלא נכנסים.',
    kalmeaLine: 'קלמיה מראה לך מי לא חזרה, ומכינה לה הודעת וואטסאפ אישית. את רק לוחצת שלח.',
    gateTitle: 'רוצה את התוצאה המלאה?',
    gateText: 'כמה זה בשנה, כמה יחזור גם אם רק 1 מכל 4 תחזור, והודעה מוכנה לשלוח להן.',
    name: 'שם',
    phone: 'מספר וואטסאפ',
    consent: 'אפשר לשלוח לי מדי פעם טיפים ועדכונים מקלמיה בוואטסאפ',
    submit: 'הראי לי את התוצאה המלאה',
    sending: 'רגע…',
    privacy: 'נשמור רק את השם, המספר והמספרים שהזנת. בלי ספאם.',
    privacyLink: 'מדיניות פרטיות',
    errName: 'איך קוראים לך?',
    errPhone: 'נא להזין מספר נייד ישראלי, למשל 0501234567',
    errGeneric: 'משהו השתבש. אפשר לנסות שוב בעוד רגע.',
    fullTitle: 'התוצאה המלאה שלך',
    rowMonth: 'כל חודש שהן לא חוזרות',
    rowYear: 'בשנה',
    rowQuarter: 'גם אם רק 1 מכל 4 תחזור',
    perMonth: 'בחודש',
    msgTitle: 'ככה נראית ההודעה שקלמיה מכינה לך:',
    msg: 'היי דנה, מתגעגעת 🌸 עברו כמה חודשים מהטיפול האחרון. פתחתי השבוע כמה תורים, לשמור לך אחד?',
    stepsTitle: 'איך מחזירים אותן',
    steps: [
      'קלמיה מסמנת לבד מי לא חזרה 90 יום',
      'הודעה אישית מוכנה, את רק לוחצת שלח',
      'היא קובעת לבד מהלינק שלך',
    ],
    ctaTitle: 'חודש ראשון ב-0 ₪',
    ctaSub: 'בלי כרטיס אשראי · הרשמה ב-2 דקות',
    ctaButton: 'לפתוח חשבון בחינם',
    arabicNote: '',
    save: 'לשמור את הסיכום בוואטסאפ שלי',
    summary: 'הסיכום שלי ממחשבון קלמיה:\n{waiting} ₪ מחכים לי ביומן ({lapsed} לקוחות שלא חזרו × {price} ₪)\nבערך {monthly} ₪ בחודש, {yearly} ₪ בשנה\nגם אם רק 1 מכל 4 תחזור: {quarter} ₪ בחודש\nחודש ראשון בחינם: https://kalmea.app/signup',
    footer: 'קלמיה · מערכת לקוסמטיקאיות ומניקוריסטיות שעובדות לבד',
  },
  ar: {
    title: 'كم من المال ينتظرك في جدولك؟ حاسبة الزبونات اللواتي لم يعدن | Kalmea',
    description: 'حاسبة في 30 ثانية لخبيرات التجميل والمانيكير: كم تساوي الزبونات اللواتي لم يعدن إليكِ منذ 3 أشهر.',
    tag1: 'حاسبة المال الذي ينتظرك',
    tag2: '30 ثانية. بدون تسجيل.',
    h1: 'كم من المال ينتظرك عند زبونات لم يعدن؟',
    sub: 'الزبونة الأكثر ربحاً هي التي كانت عندكِ من قبل. لنحسب كم يساوي ذلك.',
    clients: 'كم زبونة كانت عندكِ في السنة الأخيرة؟',
    clientsHint: 'رقم تقريبي يكفي',
    lapsed: 'كم منهن لم يعدن منذ 3 أشهر أو أكثر؟',
    lapsedHint: 'لا تعرفين بالضبط؟ اختاري تقديراً:',
    price: 'متوسط سعر العلاج',
    rhythm: 'كل كم أسبوعاً تعود الزبونة الدائمة؟',
    weeks: 'أسابيع',
    lapsedTooMany: 'عدد اللواتي لم يعدن أكبر من كل الزبونات؟ راجعي الأرقام.',
    resultLabel: 'تنتظركِ في جدولك',
    resultExplain: '{lapsed} زبونة × {price} ₪، زيارة واحدة من كل واحدة.',
    resultMonthly: 'وكل شهر لا يعدن فيه: حوالي {monthly} ₪ لا تدخل.',
    kalmeaLine: 'Kalmea تُريكِ من لم تعد، وتجهّز لها رسالة واتساب شخصية. أنتِ فقط تضغطين إرسال.',
    gateTitle: 'تريدين النتيجة الكاملة؟',
    gateText: 'كم يعني ذلك في السنة، وكم سيعود حتى لو عادت واحدة فقط من كل 4، ورسالة جاهزة لإرسالها لهن.',
    name: 'الاسم',
    phone: 'رقم الواتساب',
    consent: 'يمكنكم أن ترسلوا لي أحياناً نصائح وتحديثات من Kalmea على واتساب',
    submit: 'أريني النتيجة الكاملة',
    sending: 'لحظة…',
    privacy: 'نحفظ فقط الاسم والرقم والأرقام التي أدخلتِها. بدون رسائل مزعجة.',
    privacyLink: 'سياسة الخصوصية',
    errName: 'ما اسمكِ؟',
    errPhone: 'أدخلي رقم هاتف محمول إسرائيلي، مثلاً 0501234567',
    errGeneric: 'حدث خطأ ما. حاولي مرة أخرى بعد لحظة.',
    fullTitle: 'نتيجتكِ الكاملة',
    rowMonth: 'كل شهر لا يعدن فيه',
    rowYear: 'في السنة',
    rowQuarter: 'حتى لو عادت 1 من كل 4',
    perMonth: 'في الشهر',
    msgTitle: 'هكذا تبدو الرسالة التي تجهّزها لكِ Kalmea:',
    msg: 'مرحباً رنا، اشتقنا لكِ 🌸 مرّت بضعة أشهر منذ العلاج الأخير. فتحتُ هذا الأسبوع بعض المواعيد، هل أحجز لكِ واحداً؟',
    stepsTitle: 'كيف تعيدينهن',
    steps: [
      'Kalmea تحدد وحدها من لم تعد منذ 90 يوماً',
      'رسالة شخصية جاهزة، أنتِ فقط تضغطين إرسال',
      'هي تحجز بنفسها من الرابط الخاص بكِ',
    ],
    ctaTitle: 'الشهر الأول بـ 0 ₪',
    ctaSub: 'بدون بطاقة ائتمان · تسجيل خلال دقيقتين',
    ctaButton: 'افتحي حساباً مجاناً',
    arabicNote: 'Kalmea تعمل بالعربية: صفحة الحجز والرسائل لزبوناتكِ بالعربية. التسجيل نفسه بالعبرية حالياً.',
    save: 'احفظي الملخص في الواتساب الخاص بي',
    summary: 'ملخصي من حاسبة Kalmea:\n{waiting} ₪ تنتظرني في جدولي ({lapsed} زبونة لم تعد × {price} ₪)\nحوالي {monthly} ₪ في الشهر، {yearly} ₪ في السنة\nحتى لو عادت 1 من كل 4: {quarter} ₪ في الشهر\nالشهر الأول مجاناً: https://kalmea.app/signup',
    footer: 'Kalmea · نظام لخبيرات التجميل والمانيكير اللواتي يعملن وحدهن',
  },
  en: {
    title: 'How much money is waiting in your calendar? A calculator for clients who never came back | Kalmea',
    description: 'A 30-second calculator for estheticians and nail techs: what the clients who have not been back in 3 months are worth to you.',
    tag1: 'The money-in-your-calendar calculator',
    tag2: '30 seconds. No sign-up.',
    h1: 'How much money is waiting with clients who never came back?',
    sub: 'Your most profitable client is the one who has already been to you. Let\u2019s see what that is worth.',
    clients: 'How many clients did you see in the last year?',
    clientsHint: 'A rough number is fine',
    lapsed: 'How many have not been back for 3 months or more?',
    lapsedHint: 'Not sure? Pick an estimate:',
    price: 'Average treatment price',
    rhythm: 'How often does a regular client come back?',
    weeks: 'weeks',
    lapsedTooMany: 'More clients who didn\u2019t come back than clients in total? Worth checking the numbers.',
    resultLabel: 'waiting in your calendar',
    resultExplain: '{lapsed} clients × {price} ₪, one visit from each.',
    resultMonthly: 'And every month they stay away: about {monthly} ₪ that doesn\u2019t come in.',
    kalmeaLine: 'Kalmea shows you who hasn\u2019t come back and prepares a personal WhatsApp message for her. You just tap send.',
    gateTitle: 'Want the full result?',
    gateText: 'What it adds up to in a year, what comes back even if only 1 in 4 returns, and a ready message to send them.',
    name: 'Name',
    phone: 'WhatsApp number',
    consent: 'You may send me tips and updates from Kalmea on WhatsApp now and then',
    submit: 'Show me the full result',
    sending: 'One moment…',
    privacy: 'We keep only your name, number and the figures you entered. No spam.',
    privacyLink: 'Privacy policy',
    errName: 'What\u2019s your name?',
    errPhone: 'Please enter an Israeli mobile number, e.g. 0501234567',
    errGeneric: 'Something went wrong. Please try again in a moment.',
    fullTitle: 'Your full result',
    rowMonth: 'Every month they stay away',
    rowYear: 'In a year',
    rowQuarter: 'Even if only 1 in 4 comes back',
    perMonth: 'a month',
    msgTitle: 'This is the message Kalmea prepares for you:',
    msg: 'Hi Dana, we miss you 🌸 It\u2019s been a few months since your last treatment. I\u2019ve opened a few slots this week, shall I save one for you?',
    stepsTitle: 'How to bring them back',
    steps: [
      'Kalmea flags who hasn\u2019t been back in 90 days, on its own',
      'A personal message is ready, you just tap send',
      'She books herself from your link',
    ],
    ctaTitle: 'First month 0 ₪',
    ctaSub: 'No credit card · Sign up in 2 minutes',
    ctaButton: 'Open a free account',
    arabicNote: 'Kalmea works in English: your booking page and client messages can be in English. Sign-up itself is in Hebrew for now.',
    save: 'Save the summary to my WhatsApp',
    summary: 'My summary from the Kalmea calculator:\n{waiting} ₪ waiting in my calendar ({lapsed} clients who didn\u2019t come back × {price} ₪)\nAbout {monthly} ₪ a month, {yearly} ₪ a year\nEven if only 1 in 4 comes back: {quarter} ₪ a month\nFirst month free: https://kalmea.app/signup',
    footer: 'Kalmea · for estheticians and nail techs who work alone',
  },
};

/** The text she can save to her own WhatsApp (wa.me to her own number): her numbers, nothing about anyone else. */
export function summaryText(lang: CalcLang, i: CalcInput, r: CalcResult): string {
  return fill(COPY[lang].summary, { waiting: fmt(r.waiting), lapsed: i.lapsed, price: fmt(i.price), monthly: fmt(r.monthly), yearly: fmt(r.yearly), quarter: fmt(r.quarter) });
}

/** The WhatsApp ping to the owner about a new lead. Her own number, her own lead: name and phone are the point of it. */
export function ownerAlertText(o: { name: string; phoneE164: string; lang: CalcLang; input: CalcInput; result: CalcResult; source: string | null; consent: boolean }): string {
  const local = '0' + o.phoneE164.slice(3);
  return [
    `🧮 ליד חדש מהמחשבון${o.lang === 'ar' ? ' (ערבית)' : o.lang === 'en' ? ' (אנגלית)' : ''}`,
    `${o.name} · ${local}`,
    `${o.input.lapsed} מתוך ${o.input.clients} לא חזרו · טיפול ${fmt(o.input.price)} ₪ · כל ${o.input.rhythm} שבועות`,
    `ראתה: ${fmt(o.result.waiting)} ₪ מחכים, ${fmt(o.result.monthly)} ₪ בחודש`,
    `מקור: ${o.source || 'ישיר'} · ${o.consent ? 'הסכימה לעדכונים' : 'לא סימנה הסכמה לעדכונים'}`,
    `https://wa.me/${o.phoneE164}`,
  ].join('\n');
}
