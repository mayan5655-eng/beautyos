// lib/leads/statuses.ts
// Single source of truth for lead status keys and their Hebrew labels.
//
// These keys previously lived in three places kept in sync by hand:
//   app/dashboard/leads/LeadsClient.tsx
//   app/beautyos.jsx
//   app/api/leads/send-bulk/route.js
// When the UI offered a status the API did not allow, bulk sending for that
// status failed with "סטטוס לא תקין". Importing from here removes that risk.
//
// leads.status is a free-text column, so these keys are simply the canonical
// set the app writes and reads - there is no DB enum to keep in step.
//
// Colors are deliberately NOT here: the two screens use different palettes and
// each keeps its own. Only keys and labels are shared.

// ── Five statuses (owner decision 8, 2026-12-15) ─────────────────────────────
// There were ten, several of them the same step under another name. The five below are all the app offers and writes from
// now on. leads.status is free text with no DB constraint (see above), so NOTHING stored is rewritten: an old value is mapped
// to its new status when it is read (normalizeLeadStatus), and the row keeps its old value until she changes that lead.
// A server query that filters by status asks for every stored value of the group (storedStatusesFor).

export type LeadStatusKey = 'new' | 'in_progress' | 'follow_up_later' | 'closed' | 'irrelevant';

// Canonical statuses, in the order the UI shows them - the path a lead moves through, from first contact to outcome.
export const LEAD_STATUS_KEYS: LeadStatusKey[] = ['new', 'in_progress', 'follow_up_later', 'closed', 'irrelevant'];

// Feminine, about her (the lead), like the rest of the app.
export const LEAD_STATUS_LABELS: Record<string, string> = {
  new: 'חדשה',
  in_progress: 'בטיפול',
  follow_up_later: 'למעקב בהמשך',
  closed: 'הפכה ללקוחה',
  irrelevant: 'לא רלוונטית',
};

// Every value that may be stored on an older row, and the status it now shows as.
//   no_answer      "אין מענה"        -> new          (not reached yet: still counted as a new lead, as before)
//   awaiting_reply "ממתינה לתשובה"   -> in_progress
//   quote_sent     "נשלח מחיר"       -> in_progress
//   scheduled      "נקבע תור"        -> closed       (she booked: became a client)
//   no_show        "לא הגיעה"        -> follow_up_later
//   contacted / converted / lost: the model before the ten (2026)
export const OLD_LEAD_STATUS_MAP: Record<string, LeadStatusKey> = {
  no_answer: 'new',
  awaiting_reply: 'in_progress',
  quote_sent: 'in_progress',
  scheduled: 'closed',
  no_show: 'follow_up_later',
  contacted: 'in_progress',
  converted: 'closed',
  lost: 'irrelevant',
};

/** The status a stored value shows as. Empty -> new; an unknown value is kept as it is (shown, never lost). */
export function normalizeLeadStatus(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim() : '';
  if (!s) return 'new';
  if ((LEAD_STATUS_KEYS as string[]).includes(s)) return s;
  return OLD_LEAD_STATUS_MAP[s] || s;
}

/** Every stored value that shows as this status (the status itself first), for a server query on rows not yet rewritten. */
export function storedStatusesFor(status: unknown): string[] {
  const key = normalizeLeadStatus(status);
  return [key, ...Object.keys(OLD_LEAD_STATUS_MAP).filter((k) => OLD_LEAD_STATUS_MAP[k] === key)];
}

/** A lead row as the app shows it: the same row with its status mapped. Never changes what is stored. */
export function normalizeLeadRow<T extends { status?: unknown } | null | undefined>(row: T): T {
  if (!row || typeof row !== 'object') return row;
  const status = normalizeLeadStatus((row as { status?: unknown }).status);
  return status === (row as { status?: unknown }).status ? row : ({ ...(row as object), status } as T);
}

// Kept for importers: the label an old stored value shows under (its new status's label). Read-only, never offered.
export const LEGACY_LEAD_STATUS_LABELS: Record<string, string> = Object.fromEntries(
  Object.entries(OLD_LEAD_STATUS_MAP).map(([k, v]) => [k, LEAD_STATUS_LABELS[v]]),
);
