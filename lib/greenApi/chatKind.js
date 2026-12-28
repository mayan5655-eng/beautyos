// lib/greenApi/chatKind.js
//
// What kind of chat a GreenAPI webhook is about, from its senderData. Only a private 1:1 chat with a person is ever answered by
// the bot, opted out by "הסר" or sent to the AI (audit 2026-12-15, bugs-booking #2).
//
// GreenAPI's shapes (docs: webhook "incomingMessageReceived" / "outgoingMessageReceived"):
//   private chat   senderData.chatId "9725...@c.us", sender the same
//   group          chatId "...@g.us", sender "<participant>@c.us"   <- the participant is NOT writing to her
//   status update  chatId "status@broadcast"; broadcast lists "...@broadcast"; channels "...@newsletter"
// Anything that is not clearly a private chat is "other", which the webhook ignores: a fail-closed default.

/**
 * @param {{ chatId?: string, sender?: string } | null | undefined} senderData
 * @param {{ outgoing?: boolean }} [opts] outgoing: a message SHE sent from her phone; then `sender` is her own number and only
 *   the chat says who it went to.
 * @returns {"private" | "group" | "broadcast" | "channel" | "other"}
 */
export function chatKind(senderData, opts = {}) {
  const chatId = String(senderData?.chatId || "").trim().toLowerCase();
  const sender = String(senderData?.sender || "").trim().toLowerCase();
  if (chatId.endsWith("@g.us")) return "group";
  if (chatId.endsWith("@broadcast")) return "broadcast";
  if (chatId.endsWith("@newsletter")) return "channel";
  if (!chatId) return sender.endsWith("@c.us") ? "private" : "other";
  if (!chatId.endsWith("@c.us")) return "other";
  // In a private chat the chat is the person; a different sender means someone else's message inside it.
  if (!opts.outgoing && sender && sender !== chatId) return "other";
  return "private";
}
