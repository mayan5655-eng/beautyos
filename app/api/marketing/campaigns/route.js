import { NextResponse } from "next/server";
import { createClient } from "../../../../lib/supabase/server";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { decryptToken } from "../../../../lib/facebook/encryption";
import { getAdAccounts, getCampaignsWithInsights, accountProblem, graphErrorKind } from "../../../../lib/facebook/insights";
import { adviceFor, presetDays } from "../../../../lib/facebook/adAdvice";
import { ownRow, callerTenantId } from "../../../../lib/tenantScope";

/**
 * GET /api/marketing/campaigns
 * Returns the logged-in tenant's Facebook ad campaigns + performance.
 * Multi-tenant: reads the token belonging to THIS tenant only (service role, filtered by her tenant_id and re-checked with ownRow).
 *
 * Optional query: ?adAccountId=act_123  (must be one of HER ad accounts; if omitted or not hers, the first one)
 *                 ?datePreset=last_7d|last_30d|...   (default last_7d)
 *
 * Read only: nothing here changes anything in her ad account.
 * Every answer that is not ok carries `code`, which the screen turns into a sentence in her language:
 *   not_connected | needs_permission | token_expired | no_ad_account | rate_limited | error
 * An ok answer may carry `accountProblem` (disabled | unpaid | review | closed): the numbers are still shown, with a
 * plain note that ads are not running and where in Meta that is fixed.
 */
export async function GET(req) {
  try {
    const supabase = await createClient();

    // Identify the current user / tenant (RLS will scope the row for us too)
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ ok: false, error: "לא מחובר" }, { status: 401 });
    }

    // THIS tenant, named explicitly. The row below holds an encrypted Facebook page TOKEN: it must never be one a policy happened to
    // let through (the service_prices lesson, lib/tenantScope.js). No tenant, no row, no token.
    const tenantId = await callerTenantId(supabase);
    if (!tenantId) {
      return NextResponse.json({ ok: false, error: "אין גישה" }, { status: 403 });
    }

    // Get this tenant's active Facebook page row: scoped in the query AND checked on the row
    // The ad account is read with the USER token (the Page token cannot list ad accounts); the columns come from
    // add_facebook_user_token.sql, so a deployment without it falls back to the Page token as before.
    // The token columns are not readable by a session (revoke_secret_columns_from_browser_2026-12-28.sql, audit LO-10): the row is
    // read with the service role, only after the session and tenant checks above, and scoped by tenant_id in the query.
    const db = createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
    const pageQuery = (cols) => db
      .from("facebook_pages")
      .select(cols)
      .eq("tenant_id", tenantId)
      .eq("is_active", true)
      .limit(1);
    let { data: pageRows, error: pErr } = await pageQuery("tenant_id, page_access_token_encrypted, user_access_token_encrypted, granted_scopes, page_id, page_name, is_active, long_lived_token_expires_at");
    if (pErr && /user_access_token_encrypted|granted_scopes|schema cache|column/i.test(pErr.message || "")) {
      ({ data: pageRows, error: pErr } = await pageQuery("tenant_id, page_access_token_encrypted, page_id, page_name, is_active, long_lived_token_expires_at"));
    }

    if (pErr) {
      return (console.error("[marketing/campaigns] failed:", pErr?.message), NextResponse.json({ ok: false, code: "error", error: "משהו נתקע אצלנו, אפשר לנסות שוב בעוד רגע" }, { status: 500 }));
    }
    const pages = (pageRows || []).filter((r) => ownRow(r, tenantId));
    if (!pages || pages.length === 0) {
      return NextResponse.json({
        ok: false,
        notConnected: true,
        code: "not_connected",
        error: "פייסבוק עדיין לא מחובר. חברי את הדף שלך כדי לראות קמפיינים.",
      });
    }

    const page = pages[0];
    // Meta's long-lived token lasts about 60 days. Past that every call fails with code 190: say "connect again"
    // before trying, instead of a failed call and a vague error.
    if (page.long_lived_token_expires_at && new Date(page.long_lived_token_expires_at).getTime() < Date.now()) {
      return NextResponse.json({ ok: false, code: "token_expired", error: "החיבור לפייסבוק פג. צריך להתחבר מחדש." });
    }
    let token;
    try {
      token = decryptToken(page.user_access_token_encrypted || page.page_access_token_encrypted);
    } catch (e) {
      return NextResponse.json({ ok: false, code: "token_expired", error: "החיבור לפייסבוק לא תקין. צריך להתחבר מחדש." });
    }

    // She connected before ads_read was asked for, or Meta has not granted it to her yet: say so plainly instead of
    // failing inside the Graph call. (granted_scopes is only known for connections made after the migration.)
    if (typeof page.granted_scopes === "string" && page.granted_scopes && !page.granted_scopes.split(",").includes("ads_read")) {
      return NextResponse.json({
        ok: false,
        needsAdsPermission: true,
        code: "needs_permission",
        error: "כדי לראות קמפיינים צריך לחבר מחדש את פייסבוק ולאשר גם את ההרשאה לצפייה במודעות.",
      });
    }

    const url = new URL(req.url);
    // Both values end up in a Graph API path / query with HER page token: only the shapes we use are let through.
    // (The adAccountId used to be interpolated as given, so a crafted query string could address any Graph path.)
    const DATE_PRESETS = ["today", "yesterday", "last_7d", "last_14d", "last_30d", "last_90d", "this_month", "last_month"];
    let adAccountId = url.searchParams.get("adAccountId");
    if (adAccountId && !/^(act_)?\d{1,20}$/.test(adAccountId)) {
      return NextResponse.json({ ok: false, error: "חשבון מודעות לא תקין" }, { status: 400 });
    }
    const requestedPreset = url.searchParams.get("datePreset") || "last_7d";
    const datePreset = DATE_PRESETS.includes(requestedPreset) ? requestedPreset : "last_7d";

    // Her ad accounts, always: the screen lets her pick one, and a requested id is used only if it is one of hers
    // (the token could read other accounts it was given access to; the screen must not become a way to address any
    // Graph path or any account by typing an id).
    let adAccounts = [];
    try {
      adAccounts = await getAdAccounts(token);
    } catch (e) {
      const kind = graphErrorKind(e);
      if (kind === "token_expired") {
        return NextResponse.json({ ok: false, code: "token_expired", error: "החיבור לפייסבוק פג. צריך להתחבר מחדש." });
      }
      if (kind === "rate_limited") {
        return NextResponse.json({ ok: false, code: "rate_limited", error: "פייסבוק ביקשה לחכות קצת. נסי שוב בעוד כמה דקות." });
      }
      // Most common cause: token lacks ads_read permission
      return NextResponse.json({
        ok: false,
        needsAdsPermission: true,
        code: "needs_permission",
        error: "אין הרשאת גישה לחשבון המודעות. ייתכן שצריך לחבר מחדש את פייסבוק עם הרשאת מודעות.",
      });
    }
    if (adAccounts.length === 0) {
      return NextResponse.json({
        ok: false,
        code: "no_ad_account",
        error: "לא נמצא חשבון מודעות מקושר לחשבון הפייסבוק הזה.",
      });
    }
    const wanted = adAccountId ? adAccountId.replace(/^act_/, "") : "";
    const account = adAccounts.find((a) => String(a.account_id) === wanted) || adAccounts[0];
    adAccountId = String(account.account_id);

    let campaigns;
    try {
      campaigns = await getCampaignsWithInsights(token, adAccountId, datePreset);
    } catch (e) {
      const kind = graphErrorKind(e);
      if (kind === "token_expired") return NextResponse.json({ ok: false, code: "token_expired", error: "החיבור לפייסבוק פג. צריך להתחבר מחדש." });
      if (kind === "rate_limited") return NextResponse.json({ ok: false, code: "rate_limited", error: "פייסבוק ביקשה לחכות קצת. נסי שוב בעוד כמה דקות." });
      if (kind === "no_permission") return NextResponse.json({ ok: false, needsAdsPermission: true, code: "needs_permission", error: "אין הרשאת גישה לחשבון המודעות. ייתכן שצריך לחבר מחדש את פייסבוק עם הרשאת מודעות." });
      throw e;
    }
    // The screen is "what is running": a campaign that is on, or one that spent in this period. Old drafts and
    // finished campaigns with no spend would only bury the ones that matter.
    campaigns = campaigns.filter((c) => c.effectiveStatus === "ACTIVE" || c.status === "ACTIVE" || c.spend > 0);
    campaigns.sort((a, b) => b.spend - a.spend);

    // summary totals
    const totals = campaigns.reduce(
      (acc, c) => {
        acc.spend += c.spend;
        acc.leads += c.leads;
        acc.chats += c.chats;
        acc.contacts += c.contacts;
        acc.impressions += c.impressions;
        acc.clicks += c.clicks;
        return acc;
      },
      { spend: 0, leads: 0, chats: 0, contacts: 0, impressions: 0, clicks: 0 }
    );
    totals.cpl = totals.contacts > 0 ? Math.round(totals.spend / totals.contacts) : null;

    return NextResponse.json({
      ok: true,
      pageName: page.page_name,
      // Only what the picker shows: no other field of her ad accounts leaves the server.
      adAccounts: adAccounts.map((a) => ({ account_id: String(a.account_id), name: a.name || String(a.account_id), currency: a.currency || "ILS" })),
      adAccountId,
      currency: account.currency || "ILS",
      accountProblem: accountProblem(account),
      datePreset,
      campaigns,
      totals,
      advice: adviceFor(campaigns, presetDays(datePreset)),
    });
  } catch (err) {
    // The detail stays in the log: a Graph error message can carry request fragments, and it is not for her.
    console.error("[marketing/campaigns] error:", err);
    return NextResponse.json({ ok: false, code: "error", error: "לא הצלחנו לטעון את הקמפיינים מפייסבוק. נסי שוב בעוד רגע." }, { status: 500 });
  }
}
