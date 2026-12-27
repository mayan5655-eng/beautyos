// lib/publicServices.js
//
// The services a visitor to HER public page is shown: her active ones, and nobody else's.
//
// Reads through the get_public_services RPC (supabase/migrations/
// service-prices-tenant-isolation.sql). The RPC exists so the table itself can stop being
// readable by anonymous callers - until then anyone could list every business's menu AND every
// tenant id, which is what the public booking and skin-scan endpoints take as input.
//
// The RPC is live (verified 2026-12-26). There is no table fallback any more: the table has no SELECT
// policy for anonymous callers, so a direct read would return an empty menu, not hers.
//   * any error -> returned as an error. A failed read is not an empty menu (the page
//     degrades to loading it in the browser, never to "no treatments").

export async function fetchPublicServices(client, tenantId) {
  if (!client || !tenantId) return { data: null, error: new Error('no tenant') };
  try {
    const viaRpc = await client.rpc('get_public_services', { p_tenant_id: tenantId });
    if (viaRpc.error) return { data: null, error: viaRpc.error };
    return { data: Array.isArray(viaRpc.data) ? viaRpc.data : [], error: null };
  } catch (e) {
    return { data: null, error: e };
  }
}
