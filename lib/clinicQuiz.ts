// lib/clinicQuiz.ts
//
// "בדיקה קצרה לקליניקה שלך" - the public clinic check (owner, 2026-12-21), the funnel the organic reels point to: 7 short
// questions, then a result that names her problem without solving it ("don't give the how"), one line of hope picked by her
// last answer, and the free month. Pages: app/bdika (he), app/bdika/ar. Optional details: app/api/quiz-lead.
//
// The copy below is the owner's approved wording (Hebrew, 2026-12-21). The Arabic is its translation.
//
// Scoring: every answer adds points to one or more of three types. The type with the most points is the result; a total
// under CALM_BELOW means things look calm and she gets the short "ok" result. Question 7 never scores: it picks the hope
// line. The server recomputes the type from the raw answers (resultOf), so a lead row records what the page really showed.

export type QuizLang = 'he' | 'ar'
export const QUIZ_LANGS: readonly QuizLang[] = ['he', 'ar']
export const isQuizLang = (v: unknown): v is QuizLang => v === 'he' || v === 'ar'
export const QUIZ_PATH: Record<QuizLang, string> = { he: '/bdika', ar: '/bdika/ar' }
export const SIGNUP_PATH: Record<QuizLang, string> = { he: '/signup', ar: '/signup/ar' }

export type TypeKey = 'secretary' | 'quietLoss' | 'burnout'
export type ResultKey = TypeKey | 'ok'
export type WishKey = 'more' | 'family' | 'grow' | 'rest'
export const TYPE_KEYS: readonly TypeKey[] = ['secretary', 'quietLoss', 'burnout']
export const WISH_KEYS: readonly WishKey[] = ['more', 'family', 'grow', 'rest']
export const CALM_BELOW = 4
export const NAME_MAX = 40

type Pts = Partial<Record<TypeKey, number>>
/** Points per option, by question (index = option index). Question 6 is multi-select; question 7 does not score. */
export const SCORES: Pts[][] = [
  [{}, { secretary: 1 }, { secretary: 2 }, { secretary: 3 }],
  [{}, { secretary: 1 }, { secretary: 2, burnout: 1 }, { secretary: 3, burnout: 2 }],
  [{}, { quietLoss: 1 }, { quietLoss: 2 }, { quietLoss: 3 }],
  [{}, { quietLoss: 1 }, { quietLoss: 2 }, { quietLoss: 3 }],
  [{}, { burnout: 1 }, { burnout: 2 }, { burnout: 3 }],
  [{ secretary: 1 }, { secretary: 1, quietLoss: 1 }, { burnout: 1 }, { burnout: 1 }, { secretary: 1, quietLoss: 1, burnout: 2 }],
]
/** Question 6's last option ("all of it") stands for all the others: picking it clears them, and the reverse. */
export const Q6_ALL = 4
export const QUESTION_COUNT = 7
export const MULTI_Q = 5
export const WISH_Q = 6

/** answers[i] is the chosen option index for single questions, an array of indices for question 6. */
export type Answers = (number | number[] | null)[]

export function scoreOf(answers: Answers): Record<TypeKey, number> {
  const out: Record<TypeKey, number> = { secretary: 0, quietLoss: 0, burnout: 0 }
  SCORES.forEach((opts, q) => {
    const a = answers[q]
    const picks = Array.isArray(a) ? (a.includes(Q6_ALL) ? [Q6_ALL] : a) : a == null ? [] : [a]
    for (const i of picks) {
      const p = opts[i]
      if (!p) continue
      for (const k of TYPE_KEYS) out[k] += p[k] || 0
    }
  })
  return out
}

export function resultOf(answers: Answers): ResultKey {
  const sc = scoreOf(answers)
  const total = sc.secretary + sc.quietLoss + sc.burnout
  if (total < CALM_BELOW) return 'ok'
  return TYPE_KEYS.reduce((best, k) => (sc[k] > sc[best] ? k : best), TYPE_KEYS[0])
}

export function wishOf(answers: Answers): WishKey | null {
  const a = answers[WISH_Q]
  return typeof a === 'number' && WISH_KEYS[a] ? WISH_KEYS[a] : null
}

/** Answers as sent by a caller, cleaned: the right shape and only real option indices, or null. */
export function parseAnswers(raw: unknown, lang: QuizLang = 'he'): Answers | null {
  if (!Array.isArray(raw) || raw.length !== QUESTION_COUNT) return null
  const qs = COPY[lang].questions
  const out: Answers = []
  for (let q = 0; q < QUESTION_COUNT; q++) {
    const n = qs[q].options.length
    const a = raw[q]
    if (q === MULTI_Q) {
      if (!Array.isArray(a) || a.length === 0 || a.length > n) return null
      const picks = [...new Set(a)].filter((x) => Number.isInteger(x) && x >= 0 && x < n) as number[]
      if (picks.length !== a.length) return null
      out.push(picks.sort((x, y) => x - y))
    } else {
      if (!Number.isInteger(a) || a < 0 || a >= n) return null
      out.push(a as number)
    }
  }
  return out
}

/** utm_source or ?ref= of the visit, lowercased and safe, for the signup link and the lead row. */
export function sourceFrom(search: string): string | null {
  const p = new URLSearchParams(search)
  const v = (p.get('utm_source') || p.get('ref') || '').toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 60)
  return v || null
}

type Q = { q: string; hint?: string; options: string[] }
type ResultCopy = { title: string; body: string[] }

export const COPY: Record<QuizLang, {
  title: string; description: string
  introTitle: string; introSub: string; start: string
  step: string; next: string; back: string; multiHint: string
  questions: Q[]
  resultTag: string
  results: Record<ResultKey, ResultCopy>
  hope: Record<WishKey, string>
  closing: string; cta: string
  leadTitle: string; name: string; phone: string; consent: string; send: string; sending: string; sent: string
  errName: string; errPhone: string; errGeneric: string
  privacy: string; privacyLink: string; restart: string; footer: string
}> = {
  he: {
    title: 'בדיקה קצרה לקליניקה שלך | Kalmea',
    description: '7 שאלות, 2 דקות. בסוף תביני מה באמת שוחק אותך בעבודה, ולמה זה לא באשמתך.',
    introTitle: 'בדיקה קצרה לקליניקה שלך',
    introSub: '7 שאלות, 2 דקות. בסוף תביני מה באמת שוחק אותך בעבודה, ולמה זה לא באשמתך.',
    start: 'להתחיל',
    step: 'שאלה {n} מתוך 7',
    next: 'הבא',
    back: 'חזרה',
    multiHint: 'אפשר לסמן כמה',
    questions: [
      { q: 'כמה פעמים ביום הטלפון קוטע אותך באמצע טיפול?', options: ['כמעט אף פעם', 'פעם־פעמיים', '3 עד 10 פעמים', 'הפסקתי לספור'] },
      { q: 'מתי את עונה להודעות של לקוחות?', options: ['רק בשעות העבודה', 'גם בערב', 'גם בלילה ובשבת', 'כל הזמן, אין לי באמת הפסקה'] },
      { q: 'כמה לקוחות קבועות לא חזרו אלייך בחצי השנה האחרונה?', options: ['אף אחת', '1 עד 5', 'יותר מ-5', 'אין לי מושג, ובדיוק זה מה שמטריד אותי'] },
      { q: 'כשלקוחה מבריזה או מבטלת ברגע האחרון, מה את מרגישה?', options: ['זה כמעט לא קורה לי', 'מתאכזבת וממשיכה הלאה', 'כועסת, אבל לא נעים לי להגיד לה', 'זה קורה כל הזמן, ואני כבר מרגישה חסרת אונים'] },
      { q: 'מתי בפעם האחרונה לקחת יום חופש בלי לבדוק את הטלפון?', options: ['בחודש האחרון', 'לפני כמה חודשים', 'לפני יותר משנה', 'אני לא זוכרת'] },
      { q: 'מה מכל אלה את עושה לבד?', hint: 'אפשר לסמן כמה', options: ['תיאום תורים והודעות', 'תזכורות ללקוחות', 'גבייה וקבלות', 'שיווק ורשתות', 'את כל זה'] },
      { q: 'אם היו לך עוד 5 שעות פנויות בשבוע, מה היית עושה איתן?', options: ['עוד טיפולים והכנסה', 'זמן עם המשפחה', 'ללמוד ולהתפתח מקצועית', 'לנוח, סוף סוף'] },
    ],
    resultTag: 'התוצאה שלך',
    results: {
      secretary: { title: 'המזכירה של עצמך', body: [
        'את קוסמטיקאית מעולה, אבל חלק גדול מהיום שלך הולך על הודעות, תיאומים ושיחות. כל הודעה נראית קטנה, אבל ביחד הן גוזלות לך את הריכוז, את הערבים ואת ההנאה מהעבודה.',
        'זה לא בגלל שאת לא מאורגנת. זה בגלל שהקליניקה בנויה כך שהכול עובר דרכך.',
      ] },
      quietLoss: { title: 'הקליניקה שמאבדת לקוחות בשקט', body: [
        'לקוחות לא עוזבות בטריקת דלת. הן פשוט לא חוזרות, ואת לא תמיד יודעת מי ולמה. כל לקוחה כזו היא הכנסה שהלכה, ולפעמים גם תחושה שעשית משהו לא בסדר.',
        'ברוב המקרים זה לא בגלל הטיפול. זה בגלל שאין מי שזוכר אותן בשבילך.',
      ] },
      burnout: { title: 'עובדת עד שנשרפת', body: [
        'את מחזיקה את כל העסק על הכתפיים: טיפולים, תורים, גבייה, שיווק. מבחוץ זה נראה כאילו הכול עובד, אבל בפנים את עייפה ולא זוכרת מתי נחת באמת.',
        'זה לא בגלל שאת לא חזקה מספיק. זה בגלל שאף אחת לא יכולה להחזיק הכול לבד לאורך זמן.',
      ] },
      ok: { title: 'הקליניקה שלך במצב טוב', body: [
        'מהתשובות שלך נראה שהעבודה מתנהלת בשקט יחסי, ושהעסק לא גוזל ממך יותר מדי. זה לא מובן מאליו.',
        'כדאי לשמור על זה גם כשהקליניקה תגדל.',
      ] },
    },
    hope: {
      more: 'הזמן שהולך היום על הודעות יכול להפוך לעוד טיפולים ביומן.',
      family: 'יש קוסמטיקאיות שסוגרות את הטלפון בערב ולא מפסידות אף תור. גם את יכולה.',
      grow: 'כשהעסק מחזיק את עצמו, נשאר לך מקום לגדול.',
      rest: 'מגיעה לך קליניקה שעובדת גם כשאת נחה.',
    },
    closing: 'Kalmea נבנתה בדיוק בשביל זה, על ידי קוסמטיקאית שהייתה שם. החודש הראשון עלינו, בלי כרטיס אשראי.',
    cta: 'להתחיל בחינם',
    leadTitle: 'רוצה שאחזור אלייך?',
    name: 'שם',
    phone: 'מספר וואטסאפ',
    consent: 'אפשר לשלוח לי בוואטסאפ טיפים ועדכונים מ-Kalmea (אפשר להסיר בכל רגע)',
    send: 'כן, תחזרי אליי',
    sending: 'שולחת...',
    sent: 'קיבלתי, אחזור אלייך בקרוב.',
    errName: 'מה השם שלך?',
    errPhone: 'צריך מספר נייד ישראלי, למשל 050-1234567',
    errGeneric: 'משהו השתבש. אפשר לנסות שוב.',
    privacy: 'הפרטים נשמרים רק כדי לחזור אלייך.',
    privacyLink: 'מדיניות הפרטיות',
    restart: 'לעשות את הבדיקה מחדש',
    footer: 'Kalmea · נבנתה על ידי קוסמטיקאית, בשביל קוסמטיקאיות',
  },
  ar: {
    title: 'فحص قصير لعيادتك | Kalmea',
    description: '7 أسئلة، دقيقتين. بالآخر رح تفهمي شو اللي بيتعبك فعلاً بالشغل، وليش هاد مش ذنبك.',
    introTitle: 'فحص قصير لعيادتك',
    introSub: '7 أسئلة، دقيقتين. بالآخر رح تفهمي شو اللي بيتعبك فعلاً بالشغل، وليش هاد مش ذنبك.',
    start: 'يلا نبلّش',
    step: 'سؤال {n} من 7',
    next: 'التالي',
    back: 'رجوع',
    multiHint: 'ممكن تختاري أكثر من جواب',
    questions: [
      { q: 'كم مرة باليوم التلفون بيقاطعك بنص العلاج؟', options: ['تقريباً ولا مرة', 'مرة أو مرتين', 'من 3 لـ 10 مرات', 'بطّلت أعدّ'] },
      { q: 'إمتى بتردّي على رسائل الزبونات؟', options: ['بس بساعات الشغل', 'كمان بالمسا', 'كمان بالليل وبالعطلة', 'طول الوقت، ما عندي استراحة فعلاً'] },
      { q: 'كم زبونة دايمة ما رجعتلك بآخر نص سنة؟', options: ['ولا وحدة', 'من 1 لـ 5', 'أكثر من 5', 'ما عندي فكرة، وهاد بالزبط اللي مضايقني'] },
      { q: 'لما زبونة ما بتيجي أو بتلغي بآخر لحظة، شو بتحسّي؟', options: ['هاد تقريباً ما بيصير معي', 'بنزعج وبكمّل', 'بعصّب، بس بستحي أحكيلها', 'هاد بيصير كل الوقت، وصرت حاسّة إنه ما بإيدي إشي'] },
      { q: 'إمتى آخر مرة أخدتي يوم عطلة بدون ما تفحصي التلفون؟', options: ['بآخر شهر', 'من كم شهر', 'من أكثر من سنة', 'مش متذكّرة'] },
      { q: 'شو من هدول بتعمليه لحالك؟', hint: 'ممكن تختاري أكثر من جواب', options: ['تنسيق المواعيد والرسائل', 'تذكيرات للزبونات', 'الجباية والإيصالات', 'التسويق والسوشال', 'كل هاد'] },
      { q: 'لو كان عندك 5 ساعات فاضية زيادة بالأسبوع، شو كنتِ بتعملي فيهن؟', options: ['علاجات أكثر ودخل أكثر', 'وقت مع العيلة', 'أتعلّم وأتطوّر بمهنتي', 'أرتاح، أخيراً'] },
    ],
    resultTag: 'النتيجة تبعك',
    results: {
      secretary: { title: 'السكرتيرة لحالك', body: [
        'إنتِ خبيرة تجميل ممتازة، بس جزء كبير من يومك بيروح على رسائل وتنسيق ومكالمات. كل رسالة بتبيّن صغيرة، بس مع بعض بياخدوا منك التركيز والمسا ومتعة الشغل.',
        'هاد مش لأنك مش مرتّبة. هاد لأنه العيادة مبنية بطريقة إنه كل إشي بيمرق من عندك.',
      ] },
      quietLoss: { title: 'العيادة اللي بتخسر زبونات بهدوء', body: [
        'الزبونات ما بيروحوا وهنّي بيسكّروا الباب بقوة. ببساطة ما بيرجعوا، وإنتِ مش دايماً بتعرفي مين وليش. كل زبونة هيك هي دخل راح، وأحياناً كمان إحساس إنك عملتي إشي غلط.',
        'بأغلب الحالات هاد مش بسبب العلاج. هاد لأنه ما في حدا بيتذكّرهن عنك.',
      ] },
      burnout: { title: 'بتشتغلي لحد ما تنحرقي', body: [
        'إنتِ شايلة كل الشغل على كتافك: علاجات، مواعيد، جباية، تسويق. من برّا بيبيّن إنه كل إشي ماشي، بس من جوّا إنتِ تعبانة ومش متذكّرة إمتى ارتحتي فعلاً.',
        'هاد مش لأنك مش قوية كفاية. هاد لأنه ولا وحدة بتقدر تشيل كل إشي لحالها لوقت طويل.',
      ] },
      ok: { title: 'عيادتك بوضع منيح', body: [
        'من إجاباتك بيبيّن إنه الشغل ماشي بهدوء نسبي، والعيادة مش آخدة منك أكثر من اللازم. هاد مش إشي مفروغ منه.',
        'منيح تحافظي على هاد كمان لما العيادة تكبر.',
      ] },
    },
    hope: {
      more: 'الوقت اللي بيروح اليوم على الرسائل ممكن يصير علاجات زيادة بالدفتر.',
      family: 'في خبيرات تجميل بيسكّروا التلفون بالمسا وما بيخسروا ولا موعد. إنتِ كمان بتقدري.',
      grow: 'لما العيادة بتمشي لحالها، بيضلّلك مكان تكبري.',
      rest: 'بتستاهلي عيادة بتشتغل حتى وإنتِ مرتاحة.',
    },
    closing: 'Kalmea انبنت بالزبط لهاد الإشي، من خبيرة تجميل كانت بنفس المكان. الشهر الأول علينا، بدون بطاقة ائتمان.',
    cta: 'بلّشي مجاناً',
    leadTitle: 'بدك أرجعلك؟',
    name: 'الاسم',
    phone: 'رقم واتساب',
    consent: 'ممكن تبعتولي بالواتساب نصائح وتحديثات من Kalmea (بقدر ألغي بأي وقت)',
    send: 'أيوا، ارجعيلي',
    sending: 'عم ببعت...',
    sent: 'وصلني، رح أرجعلك قريباً.',
    errName: 'شو اسمك؟',
    errPhone: 'لازم رقم موبايل إسرائيلي، مثلاً 050-1234567',
    errGeneric: 'صار في خلل. جرّبي كمان مرة.',
    privacy: 'التفاصيل بتنحفظ بس عشان نرجعلك.',
    privacyLink: 'سياسة الخصوصية',
    restart: 'إعادة الفحص من جديد',
    footer: 'Kalmea · انبنت من خبيرة تجميل، لخبيرات التجميل',
  },
}

/** The owner's alert for a lead who asked to be called back. Her phone is in it: the owner needs it to answer. */
export function ownerAlertText(o: { name: string; phoneE164: string; lang: QuizLang; result: ResultKey; wish: WishKey | null; source: string | null; consent: boolean }): string {
  const he = COPY.he
  const lines = [
    'ליד מהבדיקה לקליניקה (kalmea.app/bdika)',
    `שם: ${o.name}`,
    `וואטסאפ: 0${o.phoneE164.slice(3)}`,
    `תוצאה: ${he.results[o.result].title}`,
    o.wish ? `הייתה רוצה: ${he.questions[WISH_Q].options[WISH_KEYS.indexOf(o.wish)]}` : '',
    `שפה: ${o.lang === 'ar' ? 'ערבית' : 'עברית'}`,
    `מקור: ${o.source || 'לא ידוע'}`,
    `הסכמה לדיוור: ${o.consent ? 'כן' : 'לא'}`,
  ]
  return lines.filter(Boolean).join('\n')
}
