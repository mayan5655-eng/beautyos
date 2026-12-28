// lib/advisor/actionCards.ts
//
// Action cards of the business advisor (app/api/advisor/route.ts, app/AdvisorActionCards.jsx): after an answer the model may
// suggest 0 to 3 next steps ("להחזיר 14 לקוחות רדומות", "לפתוח את היומן"). They are SUGGESTIONS she approves: a card only opens an
// existing screen, where she sees the list and decides. Nothing is ever sent from a card.
//
// The model writes them at the very end of its answer, after a marker line, as a JSON array. This module:
//   * keeps the marker and everything after it out of the text she watches stream in (CardStreamFilter);
//   * parses the block, and validates it STRICTLY against an allowlist: four kinds, a fixed set of screens, plain short texts.
//     The model never chooses where a card leads: the target is built here from the kind (and, for open_screen, an allowed tab).
//     Anything else is dropped, silently: a bad card costs her nothing, the answer stands on its own.
//
// PURE: no database, no network. test-advisor-action-cards.ts covers it.

export const CARDS_MARKER = '[[KALMEA_ACTIONS]]';
export const MAX_CARDS = 3;
export const MAX_TITLE = 60;
export const MAX_REASON = 180;

export type CardKind = 'winback' | 'rebook' | 'gap_fill' | 'open_screen';
export const CARD_KINDS: readonly CardKind[] = ['winback', 'rebook', 'gap_fill', 'open_screen'];

/** Dashboard tabs a card may open (app/beautyos.jsx NAV_ITEMS). Not the stub tabs (community, protocols), not help or the advisor. */
export const OPEN_SCREEN_TABS = ['dashboard', 'insights', 'calendar', 'clients', 'leads', 'cashier', 'tax', 'whatsapp', 'campaigns', 'packages'] as const;
export type CardTab = (typeof OPEN_SCREEN_TABS)[number] | 'settings';

/** Where a card leads. Built here, never taken from the model. */
export type CardTarget = {
  tab: CardTab;
  /** winback: the existing lapsed-clients list (app/LapsedClientsModal.jsx), where she picks who to contact. */
  modal?: 'lapsed';
  /** rebook: Settings > הודעות, where "מי תקבל תזכורת היום" lists the due clients (app/RebookSetting.jsx). */
  settingsGroup?: 'messages';
  /** gap_fill: the gap queue's endpoint, when that screen exists; the calendar otherwise (the card's tab). */
  queue?: string;
};

export type ActionCard = {
  kind: CardKind;
  title: string;
  reason: string;
  target: CardTarget;
  /** How many clients the card is about, from the same logic as the screen it opens (filled by the route, never by the model). */
  count?: number;
};

export const GAP_QUEUE_PATH = '/api/gap-autopilot/queue';

function targetFor(kind: CardKind, tab: unknown, gapQueueAvailable: boolean): CardTarget | null {
  switch (kind) {
    case 'winback': return { tab: 'clients', modal: 'lapsed' };
    case 'rebook': return { tab: 'settings', settingsGroup: 'messages' };
    // Until the gap queue exists in this deployment, the card opens the calendar, where the open slots are.
    case 'gap_fill': return gapQueueAvailable ? { tab: 'calendar', queue: GAP_QUEUE_PATH } : { tab: 'calendar' };
    case 'open_screen':
      return typeof tab === 'string' && (OPEN_SCREEN_TABS as readonly string[]).includes(tab) ? { tab: tab as CardTab } : null;
  }
}

/** One line of plain text: no markup, no links, no control characters, bounded. '' when nothing usable is left. */
function cleanText(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  const s = v
    .replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[<>{}[\]`*#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s || /https?:\/\/|www\.|javascript:/i.test(s)) return '';
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
}

/**
 * The cards the model suggested, validated. Accepts the parsed JSON (an array, or { cards: [...] }). Drops: unknown kinds, an
 * open_screen to a tab outside the allowlist, a card without a title, duplicates (same kind and screen), and everything past
 * MAX_CARDS. Extra properties the model adds (a url, a message to send, a phone) are ignored: they never reach the output.
 */
export function validateCards(raw: unknown, opts: { gapQueueAvailable?: boolean } = {}): ActionCard[] {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' && Array.isArray((raw as any).cards) ? (raw as any).cards : [];
  const out: ActionCard[] = [];
  const seen = new Set<string>();
  for (const c of list.slice(0, 10)) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) continue;
    const kind = (c as any).kind;
    if (typeof kind !== 'string' || !(CARD_KINDS as readonly string[]).includes(kind)) continue;
    const target = targetFor(kind as CardKind, (c as any).tab, !!opts.gapQueueAvailable);
    if (!target) continue;
    const title = cleanText((c as any).title, MAX_TITLE);
    if (title.length < 2) continue;
    const reason = cleanText((c as any).reason, MAX_REASON);
    const key = `${kind}|${target.tab}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind: kind as CardKind, title, reason, target });
    if (out.length >= MAX_CARDS) break;
  }
  return out;
}

/** The JSON array in a block (it may come in a code fence, or with words around it); null when there is none to parse. */
export function parseCardsBlock(block: string): unknown {
  const s = String(block || '').replace(/```(?:json)?/gi, '');
  const a = s.indexOf('[');
  const b = s.lastIndexOf(']');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch { return null; }
}

/** A whole answer split into the text she reads (marker and block removed) and the validated cards. */
export function splitAnswer(full: string, opts: { gapQueueAvailable?: boolean } = {}): { text: string; cards: ActionCard[] } {
  const s = String(full || '');
  const at = s.indexOf(CARDS_MARKER);
  if (at < 0) return { text: s.trim(), cards: [] };
  return { text: s.slice(0, at).trim(), cards: validateCards(parseCardsBlock(s.slice(at + CARDS_MARKER.length)), opts) };
}

/**
 * Streams the answer without the cards block. push() returns the text that is safe to show now: everything before the marker,
 * holding back a tail that could still turn out to be the start of the marker. Once the marker is seen, nothing more is shown.
 */
export class CardStreamFilter {
  private pending = '';
  private stopped = false;

  push(chunk: string): string {
    if (this.stopped) return '';
    this.pending += chunk;
    const at = this.pending.indexOf(CARDS_MARKER);
    if (at >= 0) {
      const out = this.pending.slice(0, at);
      this.pending = '';
      this.stopped = true;
      return out;
    }
    // Hold back the longest tail that is a prefix of the marker ("[[KAL" may be the start of it).
    let keep = 0;
    for (let n = Math.min(CARDS_MARKER.length - 1, this.pending.length); n > 0; n--) {
      if (CARDS_MARKER.startsWith(this.pending.slice(-n))) { keep = n; break; }
    }
    const out = this.pending.slice(0, this.pending.length - keep);
    this.pending = this.pending.slice(this.pending.length - keep);
    return out;
  }

  /** What is still held back at the end of the stream (it was not the marker after all). */
  flush(): string {
    if (this.stopped) return '';
    const out = this.pending;
    this.pending = '';
    return out;
  }
}

/**
 * Fill each card's count from the same logic as the screen it opens, and drop a winback / rebook card whose list is empty (a
 * card to open an empty list is noise). A count that cannot be read leaves the card without a number: she still sees the list
 * when she opens it. Each counter is called at most once, and only when a card of its kind is there.
 */
export async function withCounts(
  cards: ActionCard[],
  counters: Partial<Record<'winback' | 'rebook', () => Promise<number | null>>>,
): Promise<ActionCard[]> {
  const cache: Partial<Record<'winback' | 'rebook', number | null>> = {};
  const out: ActionCard[] = [];
  for (const c of cards) {
    if (c.kind !== 'winback' && c.kind !== 'rebook') { out.push(c); continue; }
    const fn = counters[c.kind];
    if (!(c.kind in cache)) {
      try { cache[c.kind] = fn ? await fn() : null; } catch { cache[c.kind] = null; }
    }
    const n = cache[c.kind];
    if (n === 0) continue;
    out.push(typeof n === 'number' && Number.isFinite(n) ? { ...c, count: n } : c);
  }
  return out;
}

/** The advisor's instruction for the cards (part of its cached system prompt: the same text for every question). */
export const CARDS_INSTRUCTION = `כרטיסי פעולה (אופציונלי):
- בסוף התשובה, רק אם יש צעד ברור שהיא יכולה לעשות עכשיו במערכת, הוסיפי שורה ${CARDS_MARKER} ואחריה מערך JSON של עד 3 כרטיסים. אם אין, אל תוסיפי את השורה בכלל.
- כל כרטיס: {"kind": "...", "title": "...", "reason": "...", "tab": "..."}. title: עד 6 מילים, פעולה. reason: משפט אחד קצר שנשען על מספר אמיתי מהנתונים שלה למעלה (לא להמציא מספר).
- kind מותר רק אחד מאלה: "winback" (להחזיר לקוחות רדומות), "rebook" (לקוחות שהגיע הזמן לתור הבא), "gap_fill" (למלא חורים ביומן), "open_screen" (לפתוח מסך; אז tab אחד מאלה: ${OPEN_SCREEN_TABS.join(', ')}).
- הכרטיס רק פותח מסך שבו היא מאשרת בעצמה. לעולם אל תכתבי בכרטיס טקסט הודעה, קישור או מספר טלפון, ואל תכתבי בתשובה שמשהו נשלח.`;
