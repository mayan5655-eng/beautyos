// lib/followUpsNotice.ts
//
// Her notification (lib/ownerNotify.js: the notifications in her app, and push) when a "רשימת מעקב" row is due (lib/followUps.ts):
// a client's WhatsApp message has waited 3 hours, or the time she chose for "תזכירי לי לחזור אליה" has come. Built with her owner
// tr(), so it reaches her in her language. Only to HER: nothing here goes to a client.

type Tr = (he: string, args?: Array<string | number>) => string;
type Row = { kind: string; name?: string | null; phone: string };

/** International digits for a wa.me / tel link ("0521234567" -> "972521234567"). */
function intl(phone: string): string {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '972' + d.slice(1);
  return d;
}

export function followUpNotice(t: Tr, r: Row): { title: string; body: string } {
  // Named tr so scripts/i18n-extract.mjs collects the keys below.
  const tr = t;
  const name = String(r.name || '').trim();
  const phone = String(r.phone || '').trim();
  const who = name || phone || tr('לקוחה');
  const d = intl(phone);
  const lines: string[] = [];
  if (name && phone) lines.push(tr('הטלפון שלה: {0}', [phone]));
  if (d) lines.push(`wa.me/${d}`, `tel:+${d}`);
  if (r.kind === 'callback') return { title: tr('הגיע הזמן לחזור ל{0}', [who]), body: [tr('ביקשת שאזכיר לך לחזור אליה.'), ...lines].join('\n') };
  return { title: tr('{0} מחכה לתשובה', [who]), body: [tr('היא כתבה לך בוואטסאפ לפני יותר משלוש שעות.'), ...lines].join('\n') };
}
