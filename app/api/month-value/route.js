// app/api/month-value/route.js
//
// GET ?month=YYYY-MM: how many freed slots clients took again through an offer link this month, for the "מה קלמיה עשתה בשבילך
// החודש" card (lib/monthValue.ts filledSlots). READ ONLY. The tenant comes from her session (get_user_tenant_id), never from the
// request; the service-role read is always filtered by that tenant. A failed read answers an error and the card simply leaves
// the line out, so it never shows a wrong number.

import { createClient } from "@supabase/supabase-js";
import { createClient as createServerClient } from "../../../lib/supabase/server";
import { filledSlots } from "../../../lib/monthValue";
import { checkTenantLimit } from "../../../lib/rateLimit";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

export async function GET(request) {
  try {
    const month = new URL(request.url).searchParams.get("month") || "";
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return Response.json({ success: false, error: "חודש לא תקין" }, { status: 400 });
    const supabase = await createServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return Response.json({ success: false, error: "לא מחובר" }, { status: 401 });
    const { data: tenantId } = await supabase.rpc("get_user_tenant_id");
    if (!tenantId) return Response.json({ success: false, error: "לא זוהה עסק" }, { status: 400 });
    const limited = checkTenantLimit(tenantId, "owner-lists");
    if (limited) return limited;

    const { data: rows, error } = await admin.from("slot_offers")
      .select("slot_date, slot_start_minute, slot_hour, status, claimed_at")
      .eq("tenant_id", tenantId).eq("status", "claimed")
      .gte("slot_date", `${month}-01`).lte("slot_date", `${month}-31`)
      .limit(1000);
    if (error) return Response.json({ success: false, error: "לא הצלחנו לקרוא כרגע" }, { status: 500 });
    return Response.json({ success: true, filled: filledSlots(rows || [], month) });
  } catch (err) {
    console.error("[month-value] failed:", err?.message || String(err));
    return Response.json({ success: false, error: "משהו נתקע אצלנו, אפשר לנסות שוב בעוד רגע" }, { status: 500 });
  }
}
