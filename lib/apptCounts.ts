// lib/apptCounts.ts
//
// ONE rule for "how many appointments" across Today, Insights, the goals card and the monthly chart (stage 1, 2026-12-28).
//
// Before this the same day could read three ways on three screens: the Today header counted cancelled rows, the
// Insights "תורים השבוע" card counted cancelled rows, the goals card left them out, and the six-month chart also counted
// her personal entries (an accountant meeting is not a client). Money already had one source (lib/till.ts monthSummary
// over the live receipts); counts now have one too.
//
// The rule: a BOOKED VISIT is a client appointment (not a personal entry, lib/calendarKind.ts) that was not cancelled.
// A no-show stays counted: the slot was booked and held, and the reliability report reads no-shows from the same rows.
// The lists themselves are untouched - a cancelled row is still shown, greyed, where it was - only the NUMBERS use this.

import { isClientAppointment } from './calendarKind.ts';

type ApptLike = { kind?: string | null; confirmation_status?: string | null; date?: string | null };

/** Counts as a booked visit: a client's appointment that was not cancelled. */
export function isBookedVisit(a: ApptLike | null | undefined): boolean {
  if (!a || !isClientAppointment(a)) return false;
  return a.confirmation_status !== 'cancelled';
}

/** How many booked visits are in the list. */
export function countBooked(list: readonly (ApptLike | null | undefined)[] | null | undefined): number {
  let n = 0;
  for (const a of list || []) if (isBookedVisit(a)) n++;
  return n;
}

/**
 * Month and year of a "YYYY-MM-DD" date, read from the string. `new Date("2026-12-01")` is UTC midnight, which in any
 * zone west of UTC is still November: reading the digits is right everywhere. Null for anything else.
 */
export function ymOf(date: string | null | undefined): { month: number; year: number } | null {
  const m = /^(\d{4})-(\d{2})-\d{2}/.exec(String(date || ''));
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]) - 1 };
}

/** Booked visits in a local calendar month (month 0-based, as Date.getMonth() gives it). */
export function bookedInMonth<T extends ApptLike>(list: readonly T[] | null | undefined, month: number, year: number): T[] {
  return (list || []).filter((a) => {
    if (!isBookedVisit(a)) return false;
    const ym = ymOf(a.date);
    return !!ym && ym.month === month && ym.year === year;
  });
}
