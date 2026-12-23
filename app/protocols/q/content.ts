// app/protocols/q/content.ts
//
// SERVER ONLY. What a public question page (lib/bookQuestions.ts) may show from the book: the protocol's number, title and
// subtitle, the one "when not to treat" line the question points at, and the NAMES of the other sections (locked). Nothing
// else of the protocol leaves the server.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import INDEX from '@/lib/protocolBook/index.json';
import { bookPlain, questionBySlug, type QLang } from '@/lib/bookQuestions';

const DIR = path.join(process.cwd(), 'data', 'protocol-book');

export type QuestionContent = {
  slug: string; question: string; number: string; title: string; answer: string; contraLine: string | null;
  steps: number; locked: string[];
};

const SECTIONS: Record<QLang, Array<[key: string, label: string]>> = {
  he: [['suits', 'למי זה מתאים'], ['contra', 'כל הרשימה של מתי לא לטפל'], ['adjust', 'התאמה לפי סוג העור: מחמיר, רגיל, פחות מחמיר'], ['steps', 'שלבי הטיפול'],
    ['after', 'הנחיות ללקוחה אחרי הטיפול'], ['doctor', 'מתי לפנות לרופא'], ['mistakes', 'טעויות נפוצות'], ['say', 'מה אומרים ללקוחה']],
  ar: [['suits', 'لمين بيناسب'], ['contra', 'كل قائمة إمتى ما نعالج'], ['adjust', 'التعديل حسب نوع البشرة: متشدد، عادي، أقل تشدداً'], ['steps', 'مراحل العلاج'],
    ['after', 'تعليمات للزبونة بعد العلاج'], ['doctor', 'إمتى نحوّل للطبيب'], ['mistakes', 'أخطاء شائعة'], ['say', 'شو بنحكي للزبونة']],
};

export function questionContent(lang: QLang, slug: string): QuestionContent | null {
  const q = questionBySlug(slug);
  if (!q) return null;
  // Literal folder names keep the build's file tracing to the book (next.config outputFileTracingIncludes).
  const sub = lang === 'ar' ? 'ar' : 'he';
  const p = JSON.parse(readFileSync(path.join(DIR, sub, `${q.id}.json`), 'utf8'));
  const forms = JSON.parse(readFileSync(path.join(DIR, 'forms.json'), 'utf8')) as Record<string, Partial<Record<QLang, string>>>;
  const fname = (id: string) => (forms[id] && (forms[id][lang] || forms[id].he)) || '';
  const entry = (INDEX as { protocols: Array<{ id: string; n: string; he: string; ar?: string | null }> }).protocols.find((x) => x.id === q.id);
  const items: unknown[] = Array.isArray(p?.contra?.items) ? p.contra.items : [];
  const has = (k: string) => (Array.isArray(p[k]) ? p[k].length > 0 : !!p[k]);
  return {
    slug: q.slug,
    question: q.q[lang],
    number: String(p.number || entry?.n || ''),
    title: (lang === 'ar' && entry?.ar) || bookPlain(p.title),
    answer: bookPlain(p.subtitle, fname),
    contraLine: q.contra !== null && items[q.contra] !== undefined ? bookPlain(items[q.contra], fname) : null,
    steps: Array.isArray(p.steps) ? p.steps.length : 0,
    locked: SECTIONS[lang].filter(([k]) => has(k)).map(([k, label]) => (k === 'steps' && Array.isArray(p.steps) ? `${label} (${p.steps.length})` : label)),
  };
}
