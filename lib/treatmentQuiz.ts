// lib/treatmentQuiz.ts
//
// "Find your treatment in 15 seconds" on her public page (app/PublicWow.tsx). Pure, and built ONLY from her own menu: the
// answers a client can pick are the kinds of treatment this business really has, and the result is always one of her
// existing services. Nothing is promised about results; it is a shortcut to the right line of her price list.

export type QuizService = { id?: string | number | null; name?: string | null; duration?: number | string | null; price?: number | string | null; field?: string | null; active?: unknown };

export type QuizArea = { key: string; label: string };
export type QuizAnswers = { area: string; time: 'short' | 'long' | 'any'; first: boolean };

/** Kinds of treatment, matched on her service names (Hebrew, Arabic and English words she might use). Order = order shown.
 *  Nails first: a manicure line often says "הסרת עור", which must not make it a facial. */
const AREAS: { key: string; label: string; words: RegExp }[] = [
  // Short words (ג'ל, לק, בנייה) only as whole words: "גל" sits inside "רגליים", "לק" inside "חלק".
  { key: 'nails', label: 'ציפורניים', words: /ציפור|מניקור|פדיקור|(^|[\s\-])(ג'ל|לק|בנייה|בניה)([\s\-]|$)|nail|mani|pedi|\bgel\b|أظافر|مانيكير|باديكير|(^|\s)جل(\s|$)/i },
  { key: 'hair', label: 'הסרת שיער ולייזר', words: /שעווה|הסרת שיער|לייזר|שפם|wax|laser|hair removal|شمع|ليزر|إزالة الشعر/i },
  // Body before face: "צלוליט ועור הבטן" is a body treatment even though it says עור.
  { key: 'body', label: 'טיפולי גוף', words: /גוף|בטן|ירכיים|ישבן|צלוליט|הרזיה|חיטוב|עיסוי|ניקוז|לימפ|body|cellulite|massage|contour|جسم|سيلوليت|مساج|تنحيف/i },
  { key: 'face', label: 'טיפולי פנים', words: /פנים|ניקוי|פילינג|אקנה|הידרה|מיקרו|דרמה|עור|facial|peel|skin|وجه|بشرة|تنظيف/i },
  { key: 'brows', label: 'גבות וריסים', words: /גב(ה|ות)|ריס|הרמת|למינציה|brow|lash|حواجب|رموش/i },
  { key: 'makeup', label: 'איפור', words: /איפור|קעקוע|פיגמנט|makeup|make-up|tattoo|مكياج|تاتو/i },
];

const live = (s: QuizService) => !!s && s.active !== false && String(s.name || '').trim() !== '';
const minutes = (s: QuizService) => { const n = Number(s.duration); return Number.isFinite(n) && n > 0 ? n : 60; };

export function areaOf(s: QuizService): string {
  const name = String(s.name || '');
  for (const a of AREAS) if (a.words.test(name)) return a.key;
  if (s.field === 'nails') return 'nails';
  return 'other';
}

/** The kinds her menu really has (at most 5, plus "other" when something is left). Empty: the quiz is not shown. */
export function quizAreas(services: QuizService[]): QuizArea[] {
  const list = (services || []).filter(live);
  const keys = new Set(list.map(areaOf));
  const out: QuizArea[] = AREAS.filter((a) => keys.has(a.key)).slice(0, 5).map(({ key, label }) => ({ key, label }));
  if (keys.has('other') && out.length) out.push({ key: 'other', label: 'משהו אחר' });
  return out;
}

/** Shown only when it can actually help: at least three treatments. With one kind only (a nails-only menu) the "what"
 *  question is skipped and the time and first-visit answers choose among them. */
export function quizAvailable(services: QuizService[]): boolean {
  return (services || []).filter(live).length >= 3;
}

/** The single kind of a one-kind menu ('' when there are several): the quiz then starts at the time question. */
export function onlyArea(services: QuizService[]): string {
  const keys = new Set((services || []).filter(live).map(areaOf));
  return keys.size === 1 ? [...keys][0] : '';
}

const FIRST_WORDS = /היכרות|ראשון|בסיס|קלאסי|basic|classic|first|أساسي|كلاسيك/i;

/** One of her services for these answers, or null. Deterministic: ties go to the earlier line of her menu. */
export function recommend(services: QuizService[], a: QuizAnswers): QuizService | null {
  const list = (services || []).filter(live);
  const inArea = list.filter((s) => areaOf(s) === a.area);
  const pool = inArea.length ? inArea : list;
  if (!pool.length) return null;
  let best: QuizService | null = null, bestScore = -Infinity;
  pool.forEach((s, i) => {
    const m = minutes(s);
    let score = -i * 0.01;
    if (a.time === 'short') score += m <= 60 ? 2 : -1;
    if (a.time === 'long') score += m > 60 ? 2 : 0;
    if (a.first && FIRST_WORDS.test(String(s.name))) score += 1.5;
    if (!a.first && FIRST_WORDS.test(String(s.name))) score -= 0.5;
    if (score > bestScore) { best = s; bestScore = score; }
  });
  return best;
}
