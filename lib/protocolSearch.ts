// lib/protocolSearch.ts
//
// "Write the question, and the book leads you to the answer" (owner, 2026-12-20): a search over the WHOLE content of the 512
// protocols, not only their titles. "פילינג בהריון", "עור כהה רטינול", "מתי לא לעשות שעווה" find the protocols, rank them, and
// say which part of the protocol answered (when not to treat, pregnancy, steps, after the treatment...).
//
// No AI and no paid API: word matching that knows Hebrew and Arabic prefixes (ו/ה/ב/ל/מ/ש/כ, ال/و/ب/ل), the two spellings of
// a word (הריון / היריון), and a small list of synonyms a beautician uses for the same thing (פילינג / קילוף).
//
// PURE: no files, no database. app/api/protocol-book/search/route.ts reads the protocols on the server and calls buildDocs /
// searchDocs, and it alone decides whether a snippet of a locked protocol may be shown (it may not).

export type Ed = 'he' | 'ar' | 'en';

/** One searchable part of a protocol: its section, the weight a match there is worth, and its texts (each item kept apart, so a
 *  snippet is one whole item). */
type Part = { sec: Section; w: number; items: string[]; keys: Set<string>[] };
export type Doc = { id: string; parts: Part[] };
export type Hit = { id: string; score: number; sec: Section; snippet: string };

/** The sections a match can come from, in the reader's order. The screen labels them (app/ProtocolBook512.jsx SECTION_LABEL). */
export type Section = 'title' | 'glance' | 'suits' | 'contra' | 'adjust' | 'prep' | 'steps' | 'after' | 'doctor' | 'mistakes' | 'say' | 'what' | 'more';

// ── Normalizing ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const FINALS: Record<string, string> = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };

/** Plain text of a book string: no HTML, no [[glossary]] marks, and {{form:id}} as the form's name (or nothing). */
let FORM_NAME: (id: string) => string = () => '';
export function plainText(s: unknown): string {
  return String(s ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\{\{form:([a-z0-9-]+)\}\}/g, (_, id: string) => FORM_NAME(id))
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,:;])/g, '$1')
    .trim();
}

function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[\u0591-\u05C7]/g, '') // Hebrew points
    .replace(/[\u064B-\u065F\u0670]/g, '') // Arabic marks
    .replace(/[ךםןףץ]/g, (c) => FINALS[c])
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ـ/g, '');
}

const HE_PREFIX = /^[והבלמשכ]/;
/** The forms one word is found under: itself, without one or two Hebrew prefixes, without the Arabic article, a light English
 *  stem, and a Hebrew "skeleton" without the inner vowel letters ו/י, so הריון and היריון meet. */
function variants(word: string, prefixes = true): string[] {
  const out = new Set<string>([word]);
  if (/[\u05D0-\u05EA]/.test(word)) {
    let w = word;
    if (!prefixes) w = '';
    // A prefix comes off only when at least 3 letters stay, so הבהרה never becomes הרה.
    for (let i = 0; i < 2 && w.length > 3 && HE_PREFIX.test(w); i++) { w = w.slice(1); out.add(w); }
    for (const v of [...out]) if (v.length > 3) out.add(v[0] + v.slice(1).replace(/[וי]/g, ''));
  } else if (prefixes && /[\u0600-\u06FF]/.test(word)) {
    let w = word;
    if (w.length > 4 && /^[وفبلك]/.test(w)) { w = w.slice(1); out.add(w); }
    if (w.length > 4 && w.startsWith('ال')) { w = w.slice(2); out.add(w); }
    if (w.length > 4 && w.startsWith('لل')) out.add(w.slice(2));
  } else if (prefixes && /^[a-z]+$/.test(word) && word.length > 4) {
    out.add(word.replace(/(ies|es|s|ing|ed)$/, ''));
  }
  return [...out].filter((v) => v.length >= 2);
}

function words(s: string): string[] {
  return norm(s).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2);
}

function keysOf(s: string): Set<string> {
  const k = new Set<string>();
  for (const w of words(s)) for (const v of variants(w)) k.add(v);
  return k;
}

// ── What a question means ───────────────────────────────────────────────────────────────────────────────────────────────────
// Words that carry no subject in a question ("מה עושים עם...", "can I...").
const STOP = new Set([
  'מה', 'איך', 'מתי', 'למה', 'האם', 'של', 'עם', 'את', 'על', 'אל', 'או', 'גם', 'כן', 'לא', 'יש', 'אין', 'זה', 'זו', 'הזה', 'הזאת',
  'אפשר', 'מותר', 'צריך', 'כדאי', 'לעשות', 'עושים', 'עושה', 'לטפל', 'מטפלים', 'טיפול', 'בטיפול', 'לקוחה', 'ללקוחה', 'שלי', 'שלה', 'אני', 'היא',
  'شو', 'كيف', 'ايمتى', 'إمتى', 'امتى', 'ليش', 'هل', 'مع', 'على', 'في', 'من', 'او', 'أو', 'لا', 'في', 'بقدر', 'مسموح', 'لازم', 'علاج', 'زبونة', 'للزبونة',
  'the', 'a', 'an', 'of', 'with', 'for', 'to', 'in', 'on', 'and', 'or', 'can', 'i', 'is', 'it', 'what', 'when', 'how', 'do', 'does', 'my', 'treatment', 'client',
]);

// Groups of words a beautician uses for the same thing. A word in a group also finds the others.
const SYNONYMS: string[][] = [
  ['הריון', 'היריון', 'בהריון', 'הנקה', 'حمل', 'الحمل', 'حامل', 'رضاعه', 'pregnancy', 'pregnant', 'breastfeeding'],
  ['פילינג', 'קילוף', 'חומצה', 'חומצות', 'تقشير', 'حمض', 'peel', 'peeling', 'acid'],
  ['אקנה', 'פצעונים', 'פצעון', 'חטטים', 'حب', 'الشباب', 'acne', 'pimples', 'breakouts'],
  ['כהה', 'פיצפטריק', 'שזוף', 'داكنه', 'غامقه', 'فيتزباتريك', 'dark', 'fitzpatrick'],
  ['רטינול', 'רטינואידים', 'ريتينول', 'retinol', 'retinoid'],
  ['איזוטרטינואין', 'רואקוטן', 'ايزوتريتينوين', 'روأكيوتان', 'isotretinoin', 'roaccutane', 'accutane'],
  ['שעווה', 'שעוות', 'שעווה', 'واكس', 'شمع', 'wax', 'waxing'],
  ['גבות', 'גבה', 'حواجب', 'brows', 'eyebrows'],
  ['ריסים', 'رموش', 'lashes'],
  ['רגיש', 'רגישה', 'רגישות', 'حساسه', 'حساسيه', 'sensitive', 'sensitivity'],
  ['אלרגיה', 'אלרגיות', 'אלרגית', 'حساسيه', 'allergy', 'allergic'],
  ['פיגמנטציה', 'כתמים', 'כתם', 'מלזמה', 'تصبغ', 'بقع', 'كلف', 'pigmentation', 'spots', 'melasma'],
  ['רוזציאה', 'אדמומיות', 'ורדית', 'وردية', 'احمرار', 'rosacea', 'redness'],
  ['מיקרונידלינג', 'דרמפן', 'مايكرونيدلينغ', 'microneedling', 'dermapen'],
  ['הרפס', 'هربس', 'herpes', 'cold sore'],
  ['סוכרת', 'סכרת', 'سكري', 'diabetes', 'diabetic'],
  ['רופא', 'רופאה', 'רופאת', 'דרמטולוג', 'طبيب', 'دكتور', 'doctor', 'dermatologist'],
  ['פדיקור', 'רגליים', 'בדיקור', 'باديكير', 'pedicure', 'feet'],
  ['מניקור', 'ציפורניים', 'مانيكير', 'اظافر', 'manicure', 'nails'],
  ['עיסוי', 'מסאז', 'מסאג', 'مساج', 'تدليك', 'massage'],
  ['אייג', 'קמטים', 'הזדקנות', 'تجاعيد', 'wrinkles', 'aging'],
];
// Compared after norm() (final letters become regular: איך → איכ).
const STOP_N = new Set([...STOP].map(norm));
const SYN = new Map<string, Set<string>>();
for (const g of SYNONYMS) {
  // Each synonym as written (and its ו/י skeleton), never with a letter taken off: a synonym is a whole word.
  const keys = g.flatMap((w) => variants(norm(w), false));
  for (const k of keys) {
    const s = SYN.get(k) || new Set<string>();
    for (const o of keys) s.add(o);
    SYN.set(k, s);
  }
}

/** Each meaningful word of the question, with every form it may appear under in the book. */
export function queryTerms(q: string): Set<string>[] {
  const out: Set<string>[] = [];
  const seen = new Set<string>();
  for (const w of words(String(q || '').slice(0, 120))) {
    if (STOP_N.has(w) || seen.has(w)) continue;
    seen.add(w);
    const forms = new Set<string>(variants(w));
    for (const v of [...forms]) for (const s of SYN.get(v) || []) forms.add(s);
    out.push(forms);
    if (out.length >= 6) break;
  }
  return out;
}

// ── The documents ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const list = (x: unknown): string[] => (Array.isArray(x) ? x.flatMap((v) => (Array.isArray(v) ? [v.map(plainText).join(': ')] : [plainText(v)])) : x == null ? [] : [plainText(x)]);
const obj = (x: any, ...keys: string[]): string[] => (x && typeof x === 'object' ? keys.flatMap((k) => list(x[k])) : list(x));

/** The searchable parts of one protocol (its JSON in data/protocol-book/<ed>/). `formName` names a {{form:id}} mark in the
 *  protocol's language (data/protocol-book/forms.json). */
export function buildDoc(p: any, formName: (id: string) => string = () => ''): Doc {
  FORM_NAME = formName;
  const parts: Array<[Section, number, string[]]> = [
    ['title', 12, [plainText(p.number) + ' ' + plainText(p.title)]],
    ['glance', 6, [plainText(p.subtitle), ...list(p.tags), ...list(p.glance)]],
    ['contra', 5, [...obj(p.contra, 'items', 'adapt')]],
    ['suits', 4, list(p.suits)],
    ['doctor', 4, list(p.doctor)],
    ['adjust', 3, [...obj(p.adjust, 'intro'), ...(p.adjust?.who ? Object.values(p.adjust.who).map(plainText) : []), ...list(p.adjust?.rows)]],
    ['steps', 3, Array.isArray(p.steps) ? p.steps.map((s: any) => [s.title, s.text, s.check, s.stop].map(plainText).filter(Boolean).join('. ')) : []],
    ['after', 3, obj(p.after, 'items', 'why')],
    ['mistakes', 3, list(p.mistakes)],
    ['prep', 2, [...list(p.prep?.cards), ...list(p.equipment)]],
    ['say', 2, list(p.say)],
    ['what', 2, [plainText(p.purpose), ...obj(p.what, 'text', 'why')]],
    ['more', 1, [...list(p.series?.cards), plainText(p.tip), ...list(p.glossary)]],
  ];
  return {
    id: String(p.id),
    parts: parts.map(([sec, w, items]) => {
      const kept = items.filter(Boolean);
      return { sec, w, items: kept, keys: kept.map(keysOf) };
    }).filter((x) => x.items.length > 0),
  };
}

function snippetOf(text: string, terms: Set<string>[], max = 160): string {
  if (text.length <= max) return text;
  // Start a little before the first word that matched, on a word boundary.
  const ws = text.split(/(\s+)/);
  let pos = 0;
  let at = -1;
  for (const w of ws) {
    const n = norm(w).replace(/[^\p{L}\p{N}]+/gu, '');
    if (n && terms.some((t) => variants(n).some((v) => t.has(v)))) { at = pos; break; }
    pos += w.length;
  }
  let start = at < 0 ? 0 : Math.max(0, at - 50);
  if (start > 0) { const sp = text.indexOf(' ', start); start = sp > 0 && sp < at ? sp + 1 : start; }
  let out = text.slice(start, start + max);
  const cut = out.lastIndexOf(' ');
  if (start + max < text.length && cut > max * 0.6) out = out.slice(0, cut);
  return (start > 0 ? '…' : '') + out.trim() + (start + out.length < text.length ? '…' : '');
}

const CONTRA_Q = /(מתי לא|אסור|מותר|אפשר|התווי|לא לטפל|לא לעשות|ممنوع|مسموح|بقدر|امتى لا|ايمتى لا|when not|can i|safe|contraindic)/;

/**
 * Rank the protocols for a question. Every word of the question must be found somewhere in the protocol; when no protocol has
 * all of them, protocols missing one word are shown after, scored lower. The snippet is the one item (a step, a line of "when
 * not to treat"...) that matched the most words in the best-weighted section.
 */
export function searchDocs(docs: Doc[], q: string, limit = 20): Hit[] {
  const terms = queryTerms(q);
  if (!terms.length) return [];
  // "מתי לא", "מותר", "אפשר"...: she is asking whether she may treat, so "when not to treat" answers before the title.
  const contraIntent = CONTRA_Q.test(norm(String(q)));
  const weight = (part: Part) => (contraIntent && part.sec === 'contra' ? 14 : part.w);
  const scored: Array<Hit & { found: number }> = [];
  for (const d of docs) {
    let score = 0;
    let found = 0;
    let best: { sec: Section; w: number; item: string; n: number } | null = null;
    for (const t of terms) {
      let tBest = 0;
      for (const part of d.parts) {
        for (let i = 0; i < part.items.length; i++) {
          if (![...t].some((k) => part.keys[i].has(k))) continue;
          const w = weight(part);
          if (w > tBest) tBest = w;
          const n = terms.reduce((acc, tt) => acc + ([...tt].some((k) => part.keys[i].has(k)) ? 1 : 0), 0);
          if (!best || n > best.n || (n === best.n && w > best.w)) best = { sec: part.sec, w, item: part.items[i], n };
          break;
        }
      }
      if (tBest > 0) { found++; score += tBest; }
    }
    if (!best || found < Math.max(1, terms.length - 1)) continue;
    if (found < terms.length) score *= 0.4;
    if (best.n === terms.length) score += 4; // the whole question answered in one place
    scored.push({ id: d.id, score, found, sec: best.sec, snippet: best.sec === 'title' ? '' : snippetOf(best.item, terms) });
  }
  const anyFull = scored.some((h) => h.found === terms.length);
  return scored
    .filter((h) => !anyFull || h.found === terms.length || terms.length > 1)
    .sort((a, b) => b.found - a.found || b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, limit)
    .map(({ id, score, sec, snippet }) => ({ id, score: Math.round(score * 10) / 10, sec, snippet }));
}
