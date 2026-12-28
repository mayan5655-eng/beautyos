// lib/firstBooking.js
//
// "3 צעדים לתור הראשון": the focused card a new business sees on the Today
// screen until her first booking is possible. Pure logic only; the card is
// app/FirstBookingCard.jsx and the wiring is in app/beautyos.jsx.
//
// Why it exists (2026-11 activation pass): the one real signup added her
// treatments and then stopped before adding a single client. The Today screen
// offered her a welcome card, an 8-step "הגדרת המערכת" checklist with no
// client step at all, a day-1 trial nudge and the tour, all at once. This
// card is the one thing to do first; the 8-step checklist comes back on Today
// once these three are done (see the "not two checklists" rule in
// firstBookingView below).
//
// What "done" means, and nothing more than that:
//   services  at least one ACTIVE treatment (active !== false, the same test
//             as activeServices in app/beautyos.jsx and the booking page)
//   clients   at least one client row
//   link      she copied or shared the booking link (the same three signals
//             the 8-step checklist's "link" step already reads: this device's
//             kl_link_shared_<tenant>, automations.link_shared_at on her
//             account, or any appointment at all)
//
// Hidden for good: once all three are done and she has seen the short
// completion line, automations.first_booking_steps.done_at is written to her
// settings (and a copy to localStorage, so a write that did not land, e.g. on
// the demo tenant, still hides it on this phone).

/** The card is on unless her account switches it off: automations.feature_flags.first_booking_card === false. */
export function firstBookingCardEnabled(automations) {
  const flags = automations && typeof automations === 'object' ? automations.feature_flags : null;
  return !(flags && typeof flags === 'object' && flags.first_booking_card === false);
}

export const FIRST_BOOKING_KEY = 'first_booking_steps';
export const firstBookingStorageKey = (tenantId) => `kl_first3_${tenantId || 'x'}`;

/**
 * The three steps, in order, each with its done state.
 * @param {{ services?: any[], clients?: any[], appointments?: any[], linkShared?: boolean, linkSharedAt?: string | null }} [input]
 * @returns {{ key: string, done: boolean, count?: number }[]}
 */
export function firstBookingSteps({ services = [], clients = [], appointments = [], linkShared = false, linkSharedAt = null } = {}) {
  const activeCount = (services || []).filter((s) => s && s.active !== false).length;
  const clientCount = (clients || []).length;
  const apptCount = (appointments || []).length;
  return [
    // Order (2026-12-28, from the data): every recent signup added treatments and none added a client, so the link comes
    // second. A client who books through it is added to her list by itself (app/api/book-appointment), so moving the regulars
    // in is the third step, not a wall before the first booking.
    { key: 'services', done: activeCount > 0, count: activeCount },
    { key: 'link', done: !!linkShared || !!linkSharedAt || apptCount > 0 },
    { key: 'clients', done: clientCount > 0, count: clientCount },
  ];
}

/** Merge what her account says with what this phone remembers. Either one having done_at is enough. */
export function firstBookingRecord(automations, local) {
  const acct = automations && typeof automations === 'object' && automations[FIRST_BOOKING_KEY] && typeof automations[FIRST_BOOKING_KEY] === 'object'
    ? automations[FIRST_BOOKING_KEY] : {};
  const here = local && typeof local === 'object' ? local : {};
  return { shown_at: acct.shown_at || here.shown_at || null, done_at: acct.done_at || here.done_at || null };
}

/**
 * What the Today screen shows:
 *   'off'        the flag is off: the old welcome card and 8-step checklist, exactly as before
 *   'hidden'     nothing from this card (finished earlier, or a business that never needed it)
 *   'active'     the card, with its progress line
 *   'celebrate'  all three just became done while she was using the card: the completion line, once
 *
 * The 8-step checklist is shown on Today only when this is 'off' or 'hidden' (showSetupOnToday),
 * so the two never compete on one screen.
 * @param {{ enabled?: boolean, steps: { key: string, done: boolean }[], record?: { shown_at?: string | null, done_at?: string | null } | null, appointments?: any[] }} input
 */
export function firstBookingView({ enabled = true, steps, record, appointments = [] }) {
  if (!enabled) return 'off';
  const rec = record || {};
  if (rec.done_at) return 'hidden';
  const all = steps.every((s) => s.done);
  if (all) return rec.shown_at ? 'celebrate' : 'hidden';
  // A business that already has bookings and never saw this card is past "the first booking": do not start it now.
  if (!rec.shown_at && (appointments || []).length > 0) return 'hidden';
  return 'active';
}

/** "2 מתוך 3" */
export function firstBookingProgress(steps) {
  const done = steps.filter((s) => s.done).length;
  return { done, total: steps.length, line: `${done} מתוך ${steps.length}` };
}

/** Whether the 8-step "הגדרת המערכת" card may show on Today. Never next to the 3-step card. */
export function showSetupOnToday(view, setupDone, setupTotal) {
  if (view === 'active' || view === 'celebrate') return false;
  return setupDone < setupTotal;
}

/** The message her WhatsApp opens with, written as her to her client. The link is glued to the end of its own line. */
// lang: the business's language (her clients read it). Arabic and English below; Hebrew is the text it always was.
export function firstLinkMessage(url, businessName, lang = 'he') {
  const name = String(businessName || '').trim();
  const named = name && name !== 'העסק שלי';
  if (lang === 'ar') return `مرحبا! يمكنك حجز موعد عندي${named ? ` في ${name}` : ''} من هنا، ببضع نقرات:\n${url}`;
  if (lang === 'en') return `Hi! You can book an appointment with me${named ? ` at ${name}` : ''} here, in a few taps:\n${url}`;
  return `היי! אפשר לקבוע אצלי תור${name && name !== 'העסק שלי' ? ` ב${name}` : ''} כאן, בכמה לחיצות:\n${url}`;
}

/**
 * Whether the "דורש תשומת לב" card may show on Today. Not while the 3-step card is on screen: on a brand-new account the list
 * has nothing in it and said "הכל מטופל" next to a card telling her nothing is set up yet (2026-11 activation follow-up). It
 * follows the same flag: with the card switched off ('off'), and once it is finished ('hidden'), the list is back exactly as before.
 * 'pending' keeps it too, so a history that failed to load still shows the list's own "could not load" line.
 */
export function showAttentionOnToday(view) {
  return view !== 'active' && view !== 'celebrate';
}

/**
 * For the admin panel's "צעדים" column: how many of the three steps a business has done (0 to 3), from counts only, by the same
 * rules as firstBookingSteps (the "this phone" tick is not visible from the server, so the link step is the account stamp or any
 * appointment). null when a count is unknown, so "unknown" never reads as 0.
 * @param {{ hasActiveService?: boolean | null, clientCount?: number | null, appointmentCount?: number | null, linkSharedAt?: string | null }} input
 */
export function firstBookingScore({ hasActiveService, clientCount, appointmentCount, linkSharedAt } = {}) {
  if (hasActiveService == null || clientCount == null || appointmentCount == null) return null;
  const steps = firstBookingSteps({
    services: hasActiveService ? [{}] : [],
    clients: Number(clientCount) > 0 ? [{}] : [],
    appointments: Number(appointmentCount) > 0 ? [{}] : [],
    linkSharedAt: linkSharedAt || null,
  });
  return steps.filter((s) => s.done).length;
}
