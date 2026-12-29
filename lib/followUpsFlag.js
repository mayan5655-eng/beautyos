// lib/followUpsFlag.js
//
// Is "רשימת מעקב" (the client follow-up chaser, lib/followUps.ts) on for this business? Tiny and import-free so the browser
// (app/FollowUpsCard.jsx, the client and lead cards) and the server read the same rule.
//
// OFF BY DEFAULT, and two switches must BOTH be exactly true:
//   automations.feature_flags.followups === true   (or the settings.feature_flags column)  the PLATFORM switch, set by SQL.
//                                                   The settings save never takes feature_flags from the browser.
//   automations.followups === true                  HER switch.
// Anything else, including nothing stored, is off: no webhook work, no cron work, no card, no control, no requests.

export const FOLLOWUPS_FLAG = 'followups';

const asObj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/** The platform switched it on for this business (an explicit true; absent is off). */
export function followUpsVisible(settings) {
  const a = asObj(settings?.automations);
  const flags = { ...asObj(a.feature_flags), ...asObj(settings?.feature_flags) };
  return flags[FOLLOWUPS_FLAG] === true;
}

/** Both switches on: the platform's and hers. */
export function followUpsOn(settings) {
  return followUpsVisible(settings) && asObj(settings?.automations)[FOLLOWUPS_FLAG] === true;
}
