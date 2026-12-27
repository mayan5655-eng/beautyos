// app/api/push/subscribe/route.js
// Stores/removes a browser's push subscription for the logged-in tenant.
// lib/ownerNotify.js reads push_subscriptions by tenant_id to send a push
// alongside every owner_notifications row it writes.
//
// SECURITY: tenant comes from the AUTHENTICATED session, never the body -
// same pattern as every other route that writes tenant-scoped data here.

import { createClient as createServerClient } from "../../../../lib/supabase/server";
import { createClient } from "@supabase/supabase-js";

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

export async function POST(request) {
  try {
    const session = await createServerClient();
    const { data: { user } } = await session.auth.getUser();
    if (!user) return Response.json({ success: false, error: "לא מחובר" }, { status: 401 });
    const { data: tenantId } = await session.rpc("get_user_tenant_id");
    if (!tenantId) return Response.json({ success: false, error: "לא זוהה עסק" }, { status: 400 });

    const { subscription } = await request.json().catch(() => ({}));
    const endpoint = subscription?.endpoint;
    const p256dh = subscription?.keys?.p256dh;
    const auth = subscription?.keys?.auth;
    if (!endpoint || !p256dh || !auth) {
      return Response.json({ success: false, error: "מנוי לא תקין" }, { status: 400 });
    }
    // web-push POSTs to this URL, so only a real https push endpoint is kept (2026-10-20 audit: any URL was accepted).
    let host = "";
    try { const u = new URL(String(endpoint)); host = u.protocol === "https:" ? u.hostname : ""; } catch { /* not a URL */ }
    // 2026-12-26 audit: a blocklist missed 172.16/12, metadata hosts and DNS names that resolve inside. Only the browsers' own push
    // services are kept (Chrome/Edge/Android: FCM; Firefox: Mozilla; Safari/iOS: Apple; old Edge: Windows).
    if (!isKnownPushHost(host)) {
      return Response.json({ success: false, error: "מנוי לא תקין" }, { status: 400 });
    }

    const { error } = await admin
      .from("push_subscriptions")
      .upsert({ tenant_id: tenantId, endpoint, p256dh, auth }, { onConflict: "endpoint" });
    if (error) {
      console.error("[push/subscribe] save failed:", error.message);
      return Response.json({ success: false, error: "השמירה נכשלה, אפשר לנסות שוב בעוד רגע" }, { status: 500 });
    }
    return Response.json({ success: true });
  } catch (err) {
    return (console.error("[push/subscribe] failed:", err?.message), Response.json({ success: false, error: "משהו נתקע אצלנו, אפשר לנסות שוב בעוד רגע" }, { status: 500 }));
  }
}

export async function DELETE(request) {
  try {
    const session = await createServerClient();
    const { data: { user } } = await session.auth.getUser();
    if (!user) return Response.json({ success: false, error: "לא מחובר" }, { status: 401 });

    const { endpoint } = await request.json().catch(() => ({}));
    if (!endpoint) return Response.json({ success: false, error: "חסר endpoint" }, { status: 400 });

    // Only this business's own subscription: the endpoint alone removed anyone's (2026-10-20 audit).
    const { data: tenantId } = await session.rpc("get_user_tenant_id");
    if (!tenantId) return Response.json({ success: false, error: "לא זוהה עסק" }, { status: 400 });
    await admin.from("push_subscriptions").delete().eq("endpoint", endpoint).eq("tenant_id", tenantId);
    return Response.json({ success: true });
  } catch (err) {
    return (console.error("[push/subscribe] failed:", err?.message), Response.json({ success: false, error: "משהו נתקע אצלנו, אפשר לנסות שוב בעוד רגע" }, { status: 500 }));
  }
}

const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^push\.services\.mozilla\.com$/,
  /^(?:[a-z0-9-]+\.)*push\.apple\.com$/, /^(?:[a-z0-9-]+\.)*notify\.windows\.com$/];
function isKnownPushHost(host) {
  const h = String(host || "").toLowerCase();
  return !!h && PUSH_HOSTS.some((re) => re.test(h));
}
