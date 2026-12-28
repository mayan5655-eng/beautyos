// lib/waRetention.js
// How long what clients write on WhatsApp is kept (app/api/wa-inbound/purge). Owner's decision, 2026-12-28: six months.
export const INBOUND_RETENTION_DAYS = 183;

/** ISO time before which an inbound message is deleted. */
export function inboundCutoff(now = new Date()) {
  return new Date(now.getTime() - INBOUND_RETENTION_DAYS * 24 * 3600 * 1000).toISOString();
}
