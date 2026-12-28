// lib/advisor/protocolContext.ts
//
// "512 פרוטוקולים" as context for the business advisor (app/api/advisor/route.ts). When her question is about a treatment, a
// technique, a contraindication or aftercare, the most relevant protocols are found with the book's own search
// (lib/protocolSearch.ts searchDocs, the same one /api/protocol-book/search runs) and a short excerpt of each, under its title, is
// added to the advisor's system context. The model is told to name the protocol it relied on and not to invent clinical facts.
//
// GATED like the book itself (app/api/protocol-book/access.ts): no session = nothing; a business with full access reads every
// protocol; anyone else (trial, lapsed) only the open sample protocols (lib/protocolBook.ts protocolOpen). The paid text never
// reaches the model for a business that may not read it.
//
// COST: no AI call. The search is word matching over documents built once per server instance; the excerpt is capped
// (MAX_CONTEXT_CHARS, about 1,000-1,500 tokens) and added only when there is a real match. A business question ("איך אעלה
// הכנסות") never reaches the search, and when nothing matches the advisor's prompt is exactly what it was.
//
// PURE apart from the injected loaders, so test-advisor-protocol-context.ts runs it with fakes.

import { protocolOpen, type BookAccess } from '../protocolBook.ts';
import { queryTerms, searchDocs, type Doc, type Ed, type Section } from '../protocolSearch.ts';

/** Excerpts all together, in characters; with the titles and the instructions the block stays near 3,000 characters (Hebrew runs
 *  at roughly 2-3 characters a token: about 1,000-1,500 tokens). */
export const MAX_CONTEXT_CHARS = 2600;
/** At most this many protocols per question. */
export const MAX_PROTOCOLS = 3;

// Words that make a question clinical. Deliberately WITHOUT the bare word "טיפול": "כמה לגבות על טיפול" is a pricing question,
// and searching the book for it would add tokens and nothing of use. "טיפול" counts only next to a clinical frame (TREATMENT_FRAME).
const CLINICAL = new RegExp([
  'פרוטוקול', 'התווי', 'קונטרה', 'פילינג', 'קילוף', 'חומצ', 'אקנה', 'פצעונ', 'פיגמנט', 'כתמ', 'מלזמה', 'רוזציא', 'אדמומי',
  'הריון', 'היריון', 'הנקה', 'רטינו', 'רואקוטן', 'איזוטרטינואין', 'שעוו', '(?<!ל)גבות', // "לגבות" is to charge money 'ריסים', 'מיקרונידל', 'דרמפן', 'פדיקור',
  'מניקור', 'ציפורנ', 'עיסוי', 'ניקוי פנים', 'סוכרת', 'אלרגי', 'רגישות', 'עור רגיש', 'עור יבש', 'עור שמן', 'עור כהה', 'סוג עור',
  'הרפס', 'הסרת שיער', 'סרום', 'מסכה', 'טכניק', 'קמטים', 'הבהרה', 'צלקות', 'נקודות שחורות', 'פוסט טיפול',
  'تقشير', 'بشرة', 'حب الشباب', 'حمل', 'رضاعة', 'واكس', 'شمع', 'حواجب', 'رموش', 'بروتوكول', 'تصبغ', 'كلف', 'ريتينول',
  'contraindicat', 'aftercare', 'after care', 'protocol', 'peel', 'acne', 'wax', 'skin', 'pregnan', 'retinol', 'pigment',
  'rosacea', 'microneedl', 'pedicure', 'manicure', 'brows', 'lashes', 'technique',
].join('|'), 'i');
// "טיפול" with a clinical frame: what to do after / before it, its steps, whether it is allowed, how it is done.
const TREATMENT_FRAME = /(אחרי|לפני|שלבי|שלבים|מותר|אסור|מתי לא|איך עושים|איך לבצע|הוראות)\s*(ה|ב|ל)?(טיפול|treatment)|aftercare|علاج\s*(البشرة|الوجه)|بعد العلاج/i;

/** Is this a question the protocol book can answer (a treatment, technique, contraindication, aftercare)? */
export function isTreatmentQuestion(q: string): boolean {
  const s = String(q || '');
  return CLINICAL.test(s) || TREATMENT_FRAME.test(s);
}

// Section names as the book shows them (app/ProtocolBook512.jsx SECTION_LABEL), for the model: Hebrew, like the rest of its prompt.
const SECTION_NAME: Record<Section, string> = {
  title: 'שם הפרוטוקול', glance: 'במבט מהיר', contra: 'מתי לא לטפל', suits: 'למי מתאים', doctor: 'מתי לפנות לרופא',
  adjust: 'התאמה לפי סוג עור', steps: 'שלבי הטיפול', after: 'אחרי הטיפול', mistakes: 'טעויות נפוצות', prep: 'הכנה וציוד',
  say: 'מה אומרים ללקוחה', what: 'מה הטיפול עושה', more: 'עוד בפרוטוקול',
};

type Part = Doc['parts'][number];
const partOf = (d: Doc, sec: Section): Part | undefined => d.parts.find((p) => p.sec === sec);

/** Every meaningful word of the question appears somewhere in the protocol (a partial match is not an answer). */
function coversAll(d: Doc, terms: Set<string>[]): boolean {
  return terms.every((t) => d.parts.some((p) => p.keys.some((k) => [...t].some((x) => k.has(x)))));
}

function clip(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut).trim() + '…';
}

export type ProtocolExcerpt = { id: string; title: string; text: string };

/**
 * The excerpts for one question, from documents she may read. [] when the question is not clinical, nothing matches, or every
 * match is a protocol her access does not open.
 */
export function pickProtocolExcerpts(docs: Doc[], question: string, access: BookAccess, opts: { maxChars?: number; max?: number } = {}): ProtocolExcerpt[] {
  const maxChars = opts.maxChars ?? MAX_CONTEXT_CHARS;
  const max = opts.max ?? MAX_PROTOCOLS;
  if (!isTreatmentQuestion(question)) return [];
  const terms = queryTerms(question);
  if (!terms.length) return [];
  const byId = new Map(docs.map((d) => [d.id, d]));
  // The search breaks a tie by id, so among protocols that answer equally the one whose TITLE is the subject ("פילינג בהריון" ->
  // 13.17) can sit far behind early chapters that only mention it. Every match, then the title matches first (stable otherwise).
  const inTitle = (d: Doc | undefined) => {
    const keys = d ? partOf(d, 'title')?.keys[0] : undefined;
    return keys ? terms.filter((t) => [...t].some((x) => keys.has(x))).length : 0;
  };
  const hits = searchDocs(docs, question, docs.length) // every match: the search scores them all anyway
    .map((h, i) => ({ h, i, t: inTitle(byId.get(h.id)) }))
    .sort((a, b) => b.t - a.t || a.i - b.i)
    .map((x) => x.h);
  const picked: Array<{ doc: Doc; sec: Section }> = [];
  for (const h of hits) {
    if (!protocolOpen(h.id, access)) continue; // the book's own rule: a locked protocol's text never leaves the server
    const doc = byId.get(h.id);
    if (!doc || !coversAll(doc, terms)) continue;
    picked.push({ doc, sec: h.sec });
    if (picked.length >= max) break;
  }
  if (!picked.length) return [];
  const per = Math.floor(maxChars / picked.length);
  return picked.map(({ doc, sec }) => {
    const title = partOf(doc, 'title')?.items[0]?.trim() || doc.id;
    // The section that answered first, then "when not to treat" (safety), then the overview, while the budget lasts.
    const order: Section[] = [...new Set<Section>([sec === 'title' ? 'glance' : sec, 'contra', 'glance'])];
    let left = per - title.length - 4;
    const lines: string[] = [];
    for (const s of order) {
      const p = partOf(doc, s);
      if (!p || left < 80) continue;
      const body = clip(p.items.join(' | '), left - SECTION_NAME[s].length - 3);
      lines.push(`${SECTION_NAME[s]}: ${body}`);
      left -= body.length + SECTION_NAME[s].length + 3;
    }
    return { id: doc.id, title, text: lines.join('\n') };
  }).filter((e) => e.text);
}

/** The block added to the advisor's system context, or '' (then the prompt is exactly as before). */
export function renderProtocolContext(excerpts: ProtocolExcerpt[]): string {
  if (!excerpts.length) return '';
  const body = excerpts.map((e) => `[${e.title}]\n${e.text}`).join('\n\n');
  return `קטעים רלוונטיים מספר הפרוטוקולים "512 פרוטוקולים" (מקור מקצועי שהיא רשאית לקרוא):
${body}

איך להשתמש בקטעים:
- כשאת נשענת על קטע, כתבי את שם הפרוטוקול כפי שהוא מופיע בסוגריים המרובעים (למשל: לפי הפרוטוקול "${excerpts[0].title}").
- עובדה קלינית (התוויות נגד, ריכוזים, זמנים, מרווחים בין טיפולים) רק מתוך הקטעים האלה. אם התשובה לא נמצאת בהם, אמרי זאת והפני לפרוטוקול המלא בספר או לרופאה, ואל תשלימי מהזיכרון.
- זה לא תחליף לשיקול דעת רפואי: במצב רפואי, תרופות או ספק, להפנות לרופאה.`;
}

export type ProtocolContextDeps = {
  /** What the signed-in person may read (app/api/protocol-book/access.ts bookAccessForSession); null = not signed in. */
  getAccess: () => Promise<BookAccess | null>;
  /** The book's documents in one edition (lib/protocolBookDocs.ts protocolDocsFor). */
  getDocs: (ed: Ed) => Promise<Doc[]>;
};

/**
 * The protocol block for the advisor, or '' on anything else: not a treatment question (no access read, no search), not signed
 * in, no match, or any failure (the advisor answers as it did before the book was connected).
 */
export async function protocolContextForQuestion(question: string, ed: Ed, deps: ProtocolContextDeps): Promise<string> {
  if (!isTreatmentQuestion(question)) return '';
  try {
    const access = await deps.getAccess();
    if (access === null) return '';
    return renderProtocolContext(pickProtocolExcerpts(await deps.getDocs(ed), question, access));
  } catch (e: any) {
    console.error('[advisor] protocol context skipped:', e?.message || String(e));
    return '';
  }
}
