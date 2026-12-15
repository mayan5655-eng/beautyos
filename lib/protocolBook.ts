// lib/protocolBook.ts
//
// "512 פרוטוקולים": the protocol book inside the app (2026-12-15, owner decision "אפשרות א").
//   * A paying business (plan status 'active') opens every protocol.
//   * Anyone else (the free month, or a closed account) opens SAMPLE_IDS: 12 protocols picked to show the range of the book
//     (consultation, facial, acne, peels, devices, LED, waxing, brows, lashes, nails, body). Every other protocol shows its
//     title with a lock, and the screen offers continuing with Kalmea.
//   * FAILS CLOSED for the book only: a tenants row that cannot be read means "sample". This is a perk, not her work, so a
//     read error costs her nothing she needs today (unlike lib/planState, which fails open on purpose).
//
// PURE: no database, no React. The content itself lives in data/protocol-book/ and is served only by
// app/api/protocol-book/[id]/route.ts after bookAccess() says yes, so a locked protocol never reaches a trial account's browser.
// The titles (lib/protocolBook/index.json) are open to everyone: they are what shows her what she gets.
import { planState, type TenantPlanRow } from './planState.ts';

export const BOOK_COUNT = 512;

/** The free sample, in reading order. Each id must exist in lib/protocolBook/index.json (test-protocol-book-trial.ts). */
export const SAMPLE_IDS: readonly string[] = [
  '02-01-first-consultation',
  '03-01-classic-deep-cleansing',
  '04-01-comedonal-acne-grade1',
  '06-01-lactic-first-peel',
  '07-01-papain-gentle-enzyme',
  '08-01-hydro-basic-three-step',
  '10-03-led-calming',
  '15-03-upper-lip',
  '16-02-brow-shaping-combined',
  '17-03-lash-lift',
  '18-01-classic-wet-manicure',
  '21-01-salt-body-scrub',
];
const SAMPLE = new Set(SAMPLE_IDS);

export type BookAccess = 'full' | 'sample';

/** What this business may read. `row` is the tenants row, or null when it could not be read (then: sample). */
export function bookAccess(row: TenantPlanRow | null | undefined, now: Date = new Date()): BookAccess {
  if (!row) return 'sample';
  return planState(row, now).status === 'active' ? 'full' : 'sample';
}

export function isSample(id: string): boolean {
  return SAMPLE.has(id);
}

export function protocolOpen(id: string, access: BookAccess): boolean {
  return access === 'full' || SAMPLE.has(id);
}

/** Protocol ids are file names: lowercase letters, digits and dashes only, "NN-NN-words". Anything else is refused. */
export function validProtocolId(id: unknown): id is string {
  return typeof id === 'string' && /^\d{2}-\d{2}-[a-z0-9-]{1,80}$/.test(id);
}

/** The edition to read: English for an English app, Hebrew otherwise (there is no Arabic edition yet). */
export function editionFor(lang: string | null | undefined): 'he' | 'en' {
  return lang === 'en' ? 'en' : 'he';
}

// ── The reminder before the free month ends ─────────────────────────────────────────────────────────────────────────────────
// One in-app card (app/BookCountdownCard.jsx) on the last days of the trial: "עוד 3 ימים נפתחים לך 512 פרוטוקולים". In the
// app only, like every trial card (owner decision 2026-10-18: no WhatsApp and no email from trial nudges).
// Shown while 2 or 3 days are left (rounded up, as the trial banner counts them), so a busy day does not skip it.
const MS_PER_DAY = 86_400_000;

export function bookCountdownDays(input: { status: string | null | undefined; trialEndsAt: Date | string | null | undefined; now?: Date }): 2 | 3 | null {
  if (input.status !== 'trial' || !input.trialEndsAt) return null;
  const end = input.trialEndsAt instanceof Date ? input.trialEndsAt : new Date(input.trialEndsAt);
  if (Number.isNaN(end.getTime())) return null;
  const left = Math.ceil((end.getTime() - (input.now || new Date()).getTime()) / MS_PER_DAY);
  return left === 3 ? 3 : left === 2 ? 2 : null;
}

/** localStorage key for "she closed the countdown card". Per business, so two accounts on one phone do not hide each other's. */
export const bookCountdownStorageKey = (tenantId: string | null | undefined): string => `kalmea_book512_${tenantId || 'x'}`;

// ── Text in the book ────────────────────────────────────────────────────────────────────────────────────────────────────────
// The book's strings carry three kinds of markup: <b>…</b>, [[term]] (a glossary term) and {{form:id}} (a form). The screen
// renders them as HTML, so everything else is escaped first: only these three ever become markup.
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function bookHtml(raw: unknown, formName: (id: string) => string = (id) => id): string {
  return esc(String(raw ?? ''))
    .replace(/&lt;b&gt;/g, '<b>').replace(/&lt;\/b&gt;/g, '</b>')
    .replace(/\[\[(.+?)\]\]/g, '<span class="pb-term">$1</span>')
    .replace(/\{\{form:([a-z0-9-]+)\}\}/g, (_, id: string) => `<span class="pb-form">${esc(formName(id))}</span>`);
}
