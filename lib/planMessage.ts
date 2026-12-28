// lib/planMessage.ts
//
// The WhatsApp message the chips on her public page build (app/PublicLandingPage.tsx), sent by her client to the business.
// In the business's language through the page's tr() (useTr); Hebrew without it. Re-exported by lib/publicLanding.ts.
// A public extractor lookup (scripts/i18n-extract.mjs), deliberately not an owner one.
import { trWith, type Args } from './i18n/tr.ts';

/** tr() for a page in her business's language (useTr / trFor); without one, the Hebrew with its placeholders filled. */
export type TrFn = (he: string, args?: Args) => string;
const heOnly: TrFn = (he, args) => trWith(null, he, args);

/**
 * The message the chips build. With nothing picked it is a plain "I'd like to book". `tr`: the page's useTr(), so an Arabic or
 * English business gets the message in its language (the client sends it to the business); Hebrew without it, exactly as before.
 */
export function planMessage(businessName: string, treatments: string[], polishColor?: string | null, tr: TrFn = heOnly): string {
  const lines: string[] = [];
  lines.push(businessName ? tr('היי {0}!', [businessName]) : tr('היי!'));
  if (!treatments.length) {
    lines.push(tr('אשמח לקבוע תור.'));
  } else if (treatments.length === 1) {
    lines.push(tr('אשמח לקבוע תור ל{0}.', [treatments[0]]));
  } else {
    lines.push(tr('אשמח לקבוע תור ל:'));
    for (const t of treatments) lines.push(`• ${t}`);
  }
  if (polishColor) lines.push(tr('צבע לק שאהבתי: {0}', [tr(polishColor)]));
  lines.push(tr('מתי יש לך מקום?'));
  return lines.join('\n');
}
