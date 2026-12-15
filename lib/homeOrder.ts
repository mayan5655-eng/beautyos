// lib/homeOrder.ts
//
// The home screen ("היום") in one fixed order (owner decision 2, 2026-12-15). Every card on the full home screen takes
// its place from here (CSS order inside .today-stack), so the order is written once and not spread across 17 cards.
// The account banners (billing, trial, feedback) sit above the stack and show one at a time (lib/accountBanner.ts).
//
// What she needs first: the start steps on a new account, the one question, the next client, her day and what needs her,
// then one money card (today's income, the monthly report, goals and what Kalmea did this month together), then the rest.
export const HOME_ORDER = {
  greeting: 1,
  start: 2,       // the 3 first steps, the welcome states of an empty account
  question: 3,    // the one question (a freed slot, back from a break)
  nextClient: 4,
  day: 5,         // My Day / today's appointments with "needs attention", and "before you go home"
  money: 6,       // the one money card
  setup: 7,       // the setup checklist while incomplete
  suggest: 8,     // the opt-in automation suggestions
  shortcuts: 9,   // leads and booking page shortcuts, photo after a treatment, the bot's month
  marketing: 10,
  rest: 20,       // everything without a place of its own (.today-stack>*)
} as const;

export type HomeSlot = keyof typeof HOME_ORDER;
