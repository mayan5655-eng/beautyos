// lib/clientReplyNotice.ts
//
// The owner's notification when a client answers a message that went out from the central WhatsApp number ("לא אגיע",
// "אפשר להזיז?"). Every automatic message comes from that one shared number, and it has no bot (owner's decision 2026-10-23), so
// until 2026-12-27 such an answer was dropped and nobody saw it (audit BL-01). Now app/api/whatsapp-webhook keeps it and tells her
// through lib/ownerNotify.js (the notifications in her app, and push). Built with her owner tr(), so it reaches her in her language.

export const CLIENT_REPLY_KIND = 'client_reply';
export const CLIENT_REPLY_BODY_MAX = 400;

type Tr = (he: string, args?: Array<string | number>) => string;

/** Title "לקוחה ענתה: רונית" and the client's own words (shortened), then her number so she can answer from her own WhatsApp. */
export function clientReplyNotice(t: Tr, o: { name?: string | null; phone?: string | null; text: string }): { title: string; body: string } {
  // Named tr so scripts/i18n-extract.mjs collects the keys below; it is her owner tr() in her language (lib/i18n/ownerServerTr.ts).
  const tr = t;
  const name = String(o.name || '').trim();
  const phone = String(o.phone || '').trim();
  const who = name || phone || tr('לקוחה');
  let text = String(o.text || '').replace(/\s+\n/g, '\n').trim();
  if (text.length > CLIENT_REPLY_BODY_MAX) text = text.slice(0, CLIENT_REPLY_BODY_MAX - 1) + '…';
  const lines = [`"${text}"`];
  if (phone && name) lines.push(tr('הטלפון שלה: {0}', [phone]));
  lines.push(tr('כדאי לענות לה מהוואטסאפ שלך.'));
  return { title: tr('לקוחה ענתה: {0}', [who]), body: lines.join('\n') };
}
