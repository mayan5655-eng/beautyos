// lib/waInbound.js
//
// The pieces of the GreenAPI inbound webhook (app/api/whatsapp-webhook) that decide things, kept apart so a plain-node test can
// drive them with a fake database:
//
//   seenWebhook        - MD-08 (2026-12-27 audit): GreenAPI retries a delivery it did not see answered, so one client message
//                        could become two drafts, two AI calls, two notifications. One row per (instance, message id) in
//                        whatsapp_webhook_seen (wa_inbound_central_2026-12-27.sql); a second insert is refused by the primary key.
//   routeCentralReply  - which business a message to the CENTRAL number belongs to (every business sends from that one number).
//                        BL-01 / LO-08 (2026-12-27 audit).

import { clientReplyNotice, CLIENT_REPLY_KIND, CLIENT_REPLY_BODY_MAX } from './clientReplyNotice.ts';

export const CENTRAL_LOOKBACK_MS = 60 * 24 * 3600 * 1000;
export const CENTRAL_RECENT_MS = 48 * 3600 * 1000;

/**
 * Has this inbound delivery been handled already?
 * 'new' = first time (now remembered); 'duplicate' = GreenAPI sent it again; 'unchecked' = no id, or the table is not there yet
 * (the migration has not run) or the database refused for another reason - the message is then handled, as before this existed.
 * Never throws.
 * @returns {Promise<'new' | 'duplicate' | 'unchecked'>}
 */
export async function seenWebhook(db, idInstance, idMessage) {
  const inst = String(idInstance ?? '').trim();
  const msg = String(idMessage ?? '').trim();
  if (!inst || !msg) return 'unchecked';
  try {
    const { error } = await db.from('whatsapp_webhook_seen').insert({ id_instance: inst.slice(0, 64), id_message: msg.slice(0, 200) });
    if (!error) return 'new';
    if (error.code === '23505') return 'duplicate';
    if (!/whatsapp_webhook_seen|does not exist|schema cache|PGRST205|42P01/i.test(`${error.code || ''} ${error.message || ''}`)) {
      console.error('[whatsapp-webhook] dedupe insert failed:', error.message);
    }
    return 'unchecked';
  } catch (e) {
    console.error('[whatsapp-webhook] dedupe threw:', e?.message || String(e));
    return 'unchecked';
  }
}

/**
 * The business a reply on the central number goes to, from our own outbound log to this phone (newest first).
 *   exactly one business wrote to her (last 60 days)    -> that one;
 *   several, and one of them wrote within the last 48 h -> the one that wrote LAST: she is answering it (a reminder, a confirmation);
 *   several, none within 48 h, and she wrote "הסר"      -> the one that wrote last (LO-08: a removal is for the business whose
 *                                                          message she is answering, never for all of them at once);
 *   anything else                                       -> null: we cannot tell whose conversation it is.
 * @param {{ tenant_id: string, created_at: string }[]} sent newest first
 * @param {{ optOut?: boolean, now?: number }} [o]
 * @returns {{ tenantId: string | null, tenants: string[], latest: string | null }}
 */
export function routeCentralReply(sent, { optOut = false, now = Date.now() } = {}) {
  const rows = (sent || []).filter((r) => r && r.tenant_id);
  const tenants = [...new Set(rows.map((r) => String(r.tenant_id)))];
  const newest = rows[0];
  const latest = newest && now - new Date(newest.created_at).getTime() <= CENTRAL_RECENT_MS ? String(newest.tenant_id) : null;
  let tenantId = null;
  if (tenants.length === 1) tenantId = tenants[0];
  else if (tenants.length > 1 && latest) tenantId = latest;
  else if (tenants.length > 1 && optOut) tenantId = String(newest.tenant_id);
  return { tenantId, tenants, latest };
}

/** "05*****678": enough for the operator to recognise a thread, not a client's full number in an alert. */
export function maskPhone(phone) {
  const d = String(phone ?? '').replace(/\D/g, '');
  if (d.length <= 5) return d ? '*'.repeat(d.length) : '';
  return d.slice(0, 2) + '*'.repeat(d.length - 5) + d.slice(-3);
}

/**
 * A client answered a message from the central number, and the business is known: keep her words (whatsapp_inbound) and tell the
 * owner ("לקוחה ענתה: ..." in her notifications, and push). No bot, no reply to the client, no WhatsApp to the owner (an answer to
 * the shared number must not become more traffic on it). Never throws.
 * @param {object} o
 * @param {any} o.db service-role client
 * @param {string} o.tenantId
 * @param {string} o.phone the client's phone (0XXXXXXXXX)
 * @param {string} [o.senderName] her WhatsApp profile name, used when no client card matches
 * @param {string} o.text
 * @param {(p: object) => Promise<unknown>} o.notify lib/ownerNotify.js notifyOwner
 * @param {(db: any, row: object) => Promise<boolean>} o.record lib/waConversation.js recordInbound
 * @param {string[]} [o.variants] the stored spellings of her phone (lib/clientData phoneVariants), for the client-card lookup
 * @param {() => boolean} [o.allowNotify] a burst guard: false = kept, but no new notification (a client writing ten lines)
 * @returns {Promise<{ kept: boolean, notified: boolean, limited?: boolean }>}
 */
export async function forwardCentralReply({ db, tenantId, phone, senderName = '', text, notify, record, variants = [], allowNotify }) {
  let kept = false;
  try { kept = (await record(db, { tenantId, phone, body: text, source: 'greenapi' })) === true; } catch { kept = false; }
  if (typeof allowNotify === 'function' && !allowNotify()) return { kept, notified: false, limited: true };
  // Her name as SHE saved it on the client card, when there is one; else the WhatsApp profile name.
  let name = '';
  if (variants.length) {
    try {
      const { data } = await db.from('clients').select('name').eq('tenant_id', tenantId).in('phone', variants).limit(1);
      name = String(data?.[0]?.name || '').trim();
    } catch { /* the profile name */ }
  }
  try {
    await notify({
      tenantId, kind: CLIENT_REPLY_KIND, whatsapp: false,
      title: 'לקוחה ענתה', body: String(text || '').slice(0, CLIENT_REPLY_BODY_MAX),
      build: (t) => clientReplyNotice(t, { name: name || String(senderName || '').trim(), phone, text }),
    });
    return { kept, notified: true };
  } catch (e) {
    console.error('[whatsapp-webhook] owner notification for a client reply failed:', e?.message || String(e));
    return { kept, notified: false };
  }
}

/**
 * A message to the central number whose business cannot be determined: kept without a business (tenant_id null) and reported to
 * the operator (lib/opsAlert.js: the admin panel and the log; no WhatsApp, a stranger's message must not page anyone at night).
 * Never throws.
 * @param {{ db: any, phone: string, text: string, record: Function, alert: Function, allowAlert?: () => boolean }} o
 * @returns {Promise<{ kept: boolean, alerted: boolean }>}
 */
export async function keepUnroutedReply({ db, phone, text, record, alert, allowAlert }) {
  let kept = false;
  try { kept = (await record(db, { tenantId: null, unrouted: true, phone, body: text, source: 'greenapi' })) === true; } catch { kept = false; }
  if (typeof allowAlert === 'function' && !allowAlert()) return { kept, alerted: false };
  try {
    await alert({
      db, source: 'whatsapp-inbound', severity: 'warning',
      message: `הודעה נכנסה למספר הוואטסאפ המרכזי ולא ברור לאיזה עסק היא שייכת (מטלפון ${maskPhone(phone)}). ${kept ? 'נשמרה ב-whatsapp_inbound בלי עסק.' : 'לא נשמרה: ייתכן שהמיגרציה wa_inbound_central_2026-12-27.sql עוד לא רצה.'}`,
      details: { phone_masked: maskPhone(phone), kept },
    });
    return { kept, alerted: true };
  } catch (e) {
    console.error('[whatsapp-webhook] unrouted alert failed:', e?.message || String(e));
    return { kept, alerted: false };
  }
}
