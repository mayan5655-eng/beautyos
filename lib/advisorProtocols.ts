// lib/advisorProtocols.ts
//
// The protocol book as context for the advisor (stage 5, 2026-12-28). PURE: the route reads the book and her rows, this
// decides what the model may see.
//
//   * The book ("512 פרוטוקולים"): the protocols the book's own search finds for her question (lib/protocolSearch.ts), at
//     most three. An OPEN protocol (lib/protocolBook.ts protocolOpen: a paying business, or one of the samples) gives its
//     number, title, summary, "at a glance" lines and the matching passage. A LOCKED one gives only its number and title -
//     the same thing the book shows her - so the advisor never hands a trial account the paid text the book itself withholds.
//   * Her own saved protocols (treatment_protocols): brand and name only, at most twenty. That table belongs to a stub
//     screen that is hidden (lib/featureFlags.ts STUB_TABS), so the rules below tell the model never to send her to a
//     "protocols" tab: the knowledge is used, the hidden screen is not advertised.
//
// The context rides with the QUESTION, not in the cached system block, so the cache keeps working across a conversation.

export type ProtocolHit = { id: string; number: string; title: string; open: boolean; subtitle?: string; glance?: Array<[string, string]>; snippet?: string };
export type OwnProtocol = { brand?: string | null; name?: string | null };

export const MAX_BOOK_HITS = 3;
export const MAX_OWN = 20;
const clip = (s: unknown, n: number) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

/** Glance pairs from a protocol JSON ([["זמן","30–45 דקות"], ...]), defensively. */
export function glanceOf(doc: Record<string, unknown> | null | undefined): Array<[string, string]> {
  const g = doc && Array.isArray(doc.glance) ? doc.glance : [];
  const out: Array<[string, string]> = [];
  for (const row of g) if (Array.isArray(row) && row.length >= 2) out.push([clip(row[0], 30), clip(row[1], 90)]);
  return out.slice(0, 6);
}

/** The block added to her question, or '' when there is nothing to add. */
export function protocolContextHe(hits: readonly ProtocolHit[], own: readonly OwnProtocol[]): string {
  const lines: string[] = [];
  const book = (hits || []).slice(0, MAX_BOOK_HITS);
  if (book.length) {
    lines.push('מתוך ספר הפרוטוקולים של המערכת ("512 פרוטוקולים"), מה שנמצא לשאלה:');
    for (const h of book) {
      if (!h.open) { lines.push(`- פרוטוקול ${h.number} "${clip(h.title, 90)}": נעול בחשבון הזה. מותר להזכיר רק את השם והמספר, לא את התוכן.`); continue; }
      const parts = [`- פרוטוקול ${h.number} "${clip(h.title, 90)}"`];
      if (h.subtitle) parts.push(`תקציר: ${clip(h.subtitle, 240)}`);
      if (h.glance && h.glance.length) parts.push(`במבט: ${h.glance.map(([k, v]) => `${k}: ${v}`).join('; ')}`);
      if (h.snippet) parts.push(`הקטע הרלוונטי: ${clip(h.snippet, 240)}`);
      lines.push(parts.join(' | '));
    }
  }
  const mine = (own || []).filter((p) => p && (p.name || p.brand)).slice(0, MAX_OWN);
  if (mine.length) {
    lines.push('פרוטוקולים שהיא שמרה בעצמה (מותג - שם):');
    for (const p of mine) lines.push(`- ${clip(p.brand, 40) || 'ללא מותג'} - ${clip(p.name, 80)}`);
  }
  return lines.length ? `[הקשר מקצועי, לא חלק מהשאלה]\n${lines.join('\n')}\n[סוף ההקשר]` : '';
}

/** Rules for the (cached) system prompt. Static text, so it never breaks the cache. */
export const PROTOCOL_RULES_HE = `- כשמצורף לשאלה "הקשר מקצועי" מספר הפרוטוקולים: השתמשי בו כשהוא רלוונטי וציטי את מספר הפרוטוקול ("לפי פרוטוקול 4.2"). פרוטוקול שמסומן "נעול" - אל תתארי את תוכנו; אפשר לומר שהוא בספר המלא.
- בטיחות: בשאלה על התוויות נגד, הריון, תרופות או מצב רפואי - הסתמכי רק על מה שכתוב בפרוטוקול, והמליצי על התייעצות עם רופאה כשיש ספק. לעולם אל תמציאי ריכוזים, זמני השהייה או חומרים.
- אל תפני אותה ללשונית "פרוטוקולים" במערכת: אין לשונית כזו בחשבון שלה. אפשר לפנות ל"512 פרוטוקולים".`;
