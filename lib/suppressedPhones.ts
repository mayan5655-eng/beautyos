// lib/suppressedPhones.ts
//
// Which of these phone numbers wrote "הסר" to this business, by the hashed record that outlives an erased client card
// (marketing_suppressions, lib/clientData.ts suppressionHash). The booking route already honoured it; a waiting-list offer
// and a "free slot" offer did not (map 2026-12-28 round 2). Returns the phoneKey (last 9 digits) of each suppressed number.
// null = the table could not be read, so the caller sends nothing rather than guess. A table that does not exist yet
// (migration not run) is an empty set, the same rule every opt-out read here follows.

import { suppressionHash } from './clientData.ts';
import { normalizeIsraeliMobile } from './phone.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = { from: (table: string) => any };

const key = (raw: unknown): string => {
  const d = String(raw ?? '').replace(/\D/g, '');
  return d.length >= 9 ? d.slice(-9) : d;
};

export async function suppressedPhoneKeys(db: Db, tenantId: string, phones: Array<string | null | undefined>): Promise<Set<string> | null> {
  const byHash = new Map<string, string>();
  for (const p of phones) {
    const e = normalizeIsraeliMobile(p ?? '');
    if (e.ok) byHash.set(suppressionHash(tenantId, e.e164), key(p));
  }
  const out = new Set<string>();
  if (!byHash.size) return out;
  try {
    // A long list (every client of a business) would not fit in one URL: read her whole list instead, which is short.
    const q = db.from('marketing_suppressions').select('phone_hash').eq('tenant_id', tenantId);
    const { data, error } = byHash.size > 150 ? await q.limit(20000) : await q.in('phone_hash', [...byHash.keys()]);
    if (error) return /marketing_suppressions|schema cache|does not exist|42P01/i.test(`${error.code || ''} ${error.message || ''}`) ? out : null;
    for (const r of (data || []) as Array<{ phone_hash: string }>) { const k = byHash.get(r.phone_hash); if (k) out.add(k); }
    return out;
  } catch {
    return null;
  }
}
