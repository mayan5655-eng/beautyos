// lib/waBooking/gate.js
//
// When may the WhatsApp bot book in the conversation (lib/waBooking/agent.js)? Two switches, both off by default:
//
//   WA_CHAT_BOOKING=1                                   the platform's: unset, the code path does not exist for anyone
//   settings.automations.feature_flags.wa_chat_booking  the business's, strictly `true`. feature_flags is a protected key
//                                                       (lib/settingsColumns.ts): a business cannot set it from the app,
//                                                       only supabase/migrations/grant_wa_chat_booking_TEMPLATE.sql can.
//
// There is no screen, button or sentence about this anywhere in the product while it is being proven on single businesses
// (the owner's rule: nothing is shown that is not active). With either switch off the bot answers exactly as before and
// sends the booking link.
export const CHAT_BOOKING_FLAG = 'wa_chat_booking';
export const CHAT_BOOKING_ENV = 'WA_CHAT_BOOKING';

/** @param {object|null|undefined} settings  @param {Record<string, string|undefined>} [env] */
export function chatBookingOn(settings, env = process.env) {
  if (String(env?.[CHAT_BOOKING_ENV] || '') !== '1') return false;
  const autos = settings && typeof settings.automations === 'object' && settings.automations ? settings.automations : null;
  const flags = autos && typeof autos.feature_flags === 'object' && autos.feature_flags ? autos.feature_flags : null;
  return !!flags && flags[CHAT_BOOKING_FLAG] === true;
}
