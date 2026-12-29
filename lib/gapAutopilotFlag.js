// lib/gapAutopilotFlag.js
//
// Is the Smart Gap & Drop-off Autopilot (lib/gapAutopilot.ts) on for this business? Tiny and import-free so the browser card
// (app/GapAutopilotCard.jsx) and the server read the same rule.
//
// OFF BY DEFAULT, and two switches must BOTH be exactly true:
//   automations.feature_flags.gap_autopilot === true   (or the settings.feature_flags column)  the PLATFORM switch, set by SQL.
//                                                       The settings save never takes feature_flags from the browser.
//                                                       Deliberately NOT read from automations.screens, which the browser writes.
//   automations.gap_autopilot === true                  HER switch.
// Anything else, including nothing stored, is off: no scan, no queue, no card, no send.

export const GAP_FLAG = 'gap_autopilot';

const asObj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

/** The platform switched it on for this business (an explicit true; absent is off). */
export function gapAutopilotVisible(settings) {
  const a = asObj(settings?.automations);
  const flags = { ...asObj(a.feature_flags), ...asObj(settings?.feature_flags) };
  return flags[GAP_FLAG] === true;
}

/** Both switches on: the platform's and hers. */
export function gapAutopilotOn(settings) {
  return gapAutopilotVisible(settings) && asObj(settings?.automations)[GAP_FLAG] === true;
}
