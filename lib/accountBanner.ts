// lib/accountBanner.ts
//
// At most one account banner at a time (owner decision 3, 2026-12-15). The banners above every screen (billing, the trial
// nudges, the protocol-book countdown, the feedback question, the quiet trial line) each decide on their own whether they
// have something to say; each reports that here through the dashboard, and only the most urgent one is shown. The others
// wait: when the shown one is closed or done, the next one appears. Nothing is dropped, only queued.
//
// Order, most urgent first:
//   feedbackActive - she is in the middle of answering the feedback form: never pulled away from under her
//   billing        - a failed charge, the trial's last days, the paused account
//   trialNudge     - the day 1 / 10 / 23 trial card
//   bookCountdown  - the protocol book opens in 3 / 2 days
//   feedback       - the feedback question, not yet started
//   trialLine      - the quiet "X days left in your free month" line
export const BANNER_PRIORITY = ['feedbackActive', 'billing', 'trialNudge', 'bookCountdown', 'feedback', 'trialLine'] as const;
export type BannerKey = (typeof BANNER_PRIORITY)[number];
export type BannerWants = Partial<Record<BannerKey, boolean>>;

/** The one banner to show, or null when none wants to. */
export function pickBanner(wants: BannerWants | null | undefined): BannerKey | null {
  if (!wants) return null;
  for (const k of BANNER_PRIORITY) if (wants[k]) return k;
  return null;
}

/** Is this banner kept back because a more urgent one is showing? (A banner that is itself shown is never blocked.) */
export function bannerBlocked(wants: BannerWants | null | undefined, ...mine: BannerKey[]): boolean {
  const shown = pickBanner(wants);
  return shown !== null && !mine.includes(shown);
}

/** A new wants object with one key set, or the same object when nothing changed (so React skips the re-render). */
export function withWant(prev: BannerWants, key: BannerKey, on: boolean): BannerWants {
  return !!prev[key] === !!on ? prev : { ...prev, [key]: !!on };
}
