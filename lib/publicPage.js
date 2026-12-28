// lib/publicPage.js
//
// Everything a stranger's first view of her page needs, in ONE database call.
//
// Found 2026-10-06 (the function's own timings, [slug-timing] in the logs): each database call from the
// function costs ~0.3 s on a warm connection and ~0.85 s on a fresh one, and the page made them in two serial
// stages - tenant by slug, THEN settings and services in parallel - so a view took 1.5-2.1 s of server time
// before a byte was sent. get_public_page(slug) returns the tenant, her public settings and her active services
// together (supabase/migrations/public-page-one-call.sql).
//
// The function is live (verified 2026-12-26), so there is one path:
//   * { kind: 'found', tenant, settings, services }  or  { kind: 'none' } (no such business)
//   * any error -> thrown. A failed read is never "no such business".

import { publicSettingsRow } from './branding.js';

export async function fetchPublicPage(client, slug) {
  if (!client || !slug) return { kind: 'none' };
  const { data, error } = await client.rpc('get_public_page', { p_slug: slug });
  if (error) throw new Error(`public page lookup failed: ${error.message || error.code || 'unknown'}`);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== 'object' || !row.tenant || !row.tenant.id) return { kind: 'none' }; // the call WORKED: no such business
  return {
    kind: 'found',
    tenant: { id: row.tenant.id, name: row.tenant.name ?? '' },
    // Private owner preferences still in the branding bag never reach the page (lib/eveningSummarySetting.ts).
    settings: row.settings && typeof row.settings === 'object' ? publicSettingsRow(row.settings) : null,
    services: Array.isArray(row.services) ? row.services : [],
  };
}
