// lib/ai/demoHelp.ts
//
// The help chat in the PUBLIC DEMO (owner decision 2026-12-28): no AI call and no cost. The visitor's question is matched by
// keywords to the tutorial videos that show it, and a fixed, warm answer points to them. Only videos the help chat may show for
// this tenant (tutorialIdsFor) are offered. Nothing here calls a model, reads data or writes anything.

/** Keywords (Hebrew and a few English) -> tutorial ids, in priority order. */
export const DEMO_HELP_TOPICS: ReadonlyArray<[RegExp, string[]]> = [
  [/תזכור|reminder/i, ['reminders']],
  [/המתנה|התפנה|תור הבא|waitlist/i, ['waitlist-rebook']],
  [/מקדמ|deposit/i, ['deposits']],
  [/grow|גרואו|אשראי|סליק|ביט|קישור תשלום/i, ['grow-connect', 'grow-till']],
  [/החזר|ביטול תשלום|refund/i, ['grow-refunds']],
  [/קבל|מורנינג|morning|חשבונית/i, ['morning']],
  [/שובר|מתנה|voucher|gift/i, ['gift-vouchers']],
  [/מוצר|מלאי|product|stock/i, ['products']],
  [/קופה|תשלום|שילמה|טיפ|הנחה|pay/i, ['till']],
  [/טופס|אנמנזה|חתימ|הצהרת בריאות|form/i, ['forms']],
  [/סריק|עור|scan/i, ['skin-scan']],
  [/נאמנות|loyalty|כרטיסי/i, ['loyalty']],
  [/ייבוא|לקוח|import|client/i, ['clients', 'client-page']],
  [/ביקור|גוגל|review/i, ['reviews']],
  [/אינסטגרם|ביו|כפתור|לינק|קישור/i, ['booking-button', 'my-page']],
  [/פוסט|רילס|תוכן|יועצ|ai|בינה/i, ['ai']],
  [/דוח|הכנס|סיכום|report/i, ['monthly']],
  [/שירות|טיפולים|מחיר|שעות|ימים|service|hours/i, ['services-hours']],
  [/ביטול|לבטל|cancel|לשנות תור|להזיז/i, ['appointment-actions']],
  [/תור|יומן|לקבוע|booking|calendar/i, ['booking', 'appointment-actions']],
  [/מסך הבית|אפליקציה|להתקין|home screen/i, ['home']],
  [/חבר|המלצ|referral|מנוי/i, ['referral']],
];

export const DEMO_HELP_FALLBACK = ['tour', 'welcome'];

/** The videos for a question: the first two matching topics, only ids in `allowed`, at most `max`; the tour when nothing matches. */
export function demoHelpVideos(question: string, allowed: readonly string[], max = 2): string[] {
  const q = String(question || '');
  const out: string[] = [];
  for (const [re, ids] of DEMO_HELP_TOPICS) {
    if (!re.test(q)) continue;
    for (const id of ids) if (allowed.includes(id) && !out.includes(id)) out.push(id);
    if (out.length >= max) break;
  }
  if (!out.length) for (const id of DEMO_HELP_FALLBACK) if (allowed.includes(id) && !out.includes(id)) out.push(id);
  return out.slice(0, max);
}

/** The fixed answer. Honest: says this is the demo, and that in her own Kalmea the assistant answers in her words. */
export function demoHelpAnswer(videos: readonly string[]): string {
  return videos.length
    ? 'זו תצוגת הדמו, אז כאן העוזרת לא עונה בעצמה. הסרטון הזה מראה בדיוק איך עושים את זה. בקלמיה שלך העוזרת עונה על כל שאלה במילים שלך.'
    : 'זו תצוגת הדמו, אז כאן העוזרת לא עונה בעצמה. בקלמיה שלך היא עונה על כל שאלה במילים שלך, ויש גם סרטוני הדרכה לכל מסך.';
}
