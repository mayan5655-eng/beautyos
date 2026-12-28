/**
 * Facebook Campaign Insights
 *
 * Fetches ad campaign performance (spend, leads, impressions, clicks)
 * for a given access token. Multi-tenant safe: the caller passes the
 * decrypted token that belongs to a specific tenant.
 *
 * Docs: https://developers.facebook.com/docs/marketing-api/insights/
 */

const FB_API_VERSION = "v21.0";
const FB_BASE = `https://graph.facebook.com/${FB_API_VERSION}`;

// One line per Graph call, for the logs: the path (never the query string, which carries the token), the HTTP
// status, how long it took, and Meta's error code when there is one. Nothing else - no token, no response body.
export function metaLogLine(path, status, ms, fbError, method = "GET") {
  const safePath = String(path).split("?")[0].replace(/[^A-Za-z0-9_/.-]/g, "");
  const err = fbError ? ` code=${Number(fbError.code) || "?"}${fbError.error_subcode ? `/${Number(fbError.error_subcode) || "?"}` : ""}` : "";
  return `[meta] ${method === "POST" ? "POST" : method === "DELETE" ? "DELETE" : "GET"} ${safePath} ${status} ${ms}ms${err}`;
}

// Generic GET helper against the Graph API
export async function fbGet(path, accessToken, params = {}) {
  const url = new URL(`${FB_BASE}/${path}`);
  url.searchParams.set("access_token", accessToken);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, String(v));
  });

  const started = Date.now();
  let res;
  try {
    // 15 s each (2026-12-26 scale audit): a Graph call that never answers used to hold its caller - and, in the daily ad-spend
    // cron, every tenant behind it - until the platform killed the function. A timeout throws like a network error.
    res = await fetch(url.toString(), { signal: AbortSignal.timeout(15000) });
  } catch (e) {
    console.log(metaLogLine(path, "network-error", Date.now() - started, null));
    throw e;
  }
  const data = await res.json().catch(() => ({ error: { message: "Facebook answered with something that is not JSON", code: -1 } }));
  console.log(metaLogLine(path, res.status, Date.now() - started, data && data.error));
  if (data.error) {
    const err = new Error(data.error.message || "Facebook API error");
    err.fbError = data.error;
    throw err;
  }
  return data;
}

/**
 * Get the ad accounts the user/token has access to.
 * Returns [{ id, account_id, name, currency }]
 */
export async function getAdAccounts(accessToken) {
  const data = await fbGet("me/adaccounts", accessToken, {
    fields: "account_id,name,currency,account_status,disable_reason",
    limit: 50,
  });
  return data.data || [];
}

/**
 * Get campaigns for a given ad account, with last-30-day insights.
 * adAccountId should be in the form "act_XXXXXXXX" (or raw id; we normalize).
 * Returns [{ id, name, status, objective, spend, leads, impressions, clicks, cpl }]
 */
export async function getCampaignsWithInsights(accessToken, adAccountId, datePreset = "last_30d") {
  const actId = adAccountId.startsWith("act_") ? adAccountId : `act_${adAccountId}`;

  // 1) list campaigns
  const campaignsRes = await fbGet(`${actId}/campaigns`, accessToken, {
    fields: "id,name,status,effective_status,objective,daily_budget,lifetime_budget",
    limit: 100,
  });
  const campaigns = campaignsRes.data || [];

  // 2) insights (spend, leads, impressions, clicks). ONE account-level call grouped by campaign, instead of one
  //    request per campaign (up to 100 sequential calls, tens of seconds, and a serverless timeout). If the bulk
  //    call is refused, fall back to per-campaign calls - run a few at a time, not one after another.
  const byCampaign = new Map();
  const readRow = (row) => readInsightsRow(row);
  let bulkOk = false;
  try {
    const bulk = await fbGet(`${actId}/insights`, accessToken, {
      level: "campaign",
      fields: "campaign_id,spend,impressions,clicks,reach,frequency,actions",
      date_preset: datePreset,
      limit: 500,
    });
    for (const row of bulk.data || []) byCampaign.set(row.campaign_id, readRow(row));
    bulkOk = true;
  } catch (e) {
    console.error("[fb insights] bulk insights failed, falling back per campaign:", e.fbError || e.message);
  }
  if (!bulkOk) {
    const CONCURRENCY = 5;
    for (let i = 0; i < campaigns.length; i += CONCURRENCY) {
      await Promise.all(campaigns.slice(i, i + CONCURRENCY).map(async (c) => {
        try {
          const ins = await fbGet(`${c.id}/insights`, accessToken, {
            fields: "spend,impressions,clicks,reach,frequency,actions",
            date_preset: datePreset,
          });
          byCampaign.set(c.id, readRow(ins.data?.[0]));
        } catch (e) {
          // a single campaign's insights failing should not break the whole list
          console.error(`[fb insights] campaign ${c.id} failed:`, e.fbError || e.message);
        }
      }));
    }
  }

  const results = [];
  for (const c of campaigns) {
    const insights = byCampaign.get(c.id) || readInsightsRow(null);

    // A "פנייה" is a lead from a form OR a WhatsApp/Messenger conversation the ad started: a click-to-WhatsApp
    // campaign brings no form leads at all, and counting only those showed it as zero.
    const contacts = insights.leads + insights.chats;
    const cpl = contacts > 0 ? Math.round(insights.spend / contacts) : null;
    results.push({
      id: c.id,
      name: c.name,
      status: c.status,
      effectiveStatus: c.effective_status || c.status,
      objective: c.objective,
      dailyBudget: c.daily_budget ? Number(c.daily_budget) / 100 : null,
      lifetimeBudget: c.lifetime_budget ? Number(c.lifetime_budget) / 100 : null,
      spend: insights.spend,
      leads: insights.leads,
      chats: insights.chats,
      contacts,
      impressions: insights.impressions,
      clicks: insights.clicks,
      reach: insights.reach,
      frequency: insights.frequency,
      cpl, // cost per contact (lead or conversation)
    });
  }

  return results;
}

// Lead and conversation action types, as the Insights API names them. A lead counts once: Meta reports the same lead
// under several overlapping types, so the first one present wins (the order is the most specific first).
const LEAD_TYPES = ["lead", "onsite_conversion.lead_grouped", "leadgen_grouped"];
const CHAT_TYPES = ["onsite_conversion.messaging_conversation_started_7d"];

/** One Insights row reduced to the numbers the screen shows. Missing row = all zeros. Pure, for tests. */
export function readInsightsRow(row) {
  const out = { spend: 0, leads: 0, chats: 0, impressions: 0, clicks: 0, reach: 0, frequency: 0 };
  if (!row) return out;
  out.spend = Number(row.spend) || 0;
  out.impressions = Number(row.impressions) || 0;
  out.clicks = Number(row.clicks) || 0;
  out.reach = Number(row.reach) || 0;
  out.frequency = Math.round((Number(row.frequency) || 0) * 10) / 10;
  if (Array.isArray(row.actions)) {
    const first = (types) => {
      for (const t of types) {
        const a = row.actions.find((x) => x && x.action_type === t);
        if (a) return Number(a.value) || 0;
      }
      return 0;
    };
    out.leads = first(LEAD_TYPES);
    out.chats = first(CHAT_TYPES);
  }
  return out;
}

// account_status values from the Marketing API (AdAccount reference). 1 = active; everything else means ads are not
// running for a reason she has to fix in Meta, not in Kalmea.
const ACCOUNT_PROBLEMS = { 2: "disabled", 3: "unpaid", 7: "review", 8: "unpaid", 9: "unpaid", 100: "closed", 101: "closed", 201: null, 202: "closed" };

/** What is wrong with an ad account, in one word the screen turns into a sentence; null when it can run ads. */
export function accountProblem(account) {
  const s = Number(account && account.account_status);
  if (!s || s === 1) return null;
  return Object.prototype.hasOwnProperty.call(ACCOUNT_PROBLEMS, s) ? ACCOUNT_PROBLEMS[s] : "disabled";
}

/** A Graph error reduced to what the screen should say: the token expired, a permission is missing, or something else. */
export function graphErrorKind(err) {
  const fb = err && err.fbError;
  const code = fb && Number(fb.code);
  if (code === 190 || code === 102) return "token_expired";
  if (code === 10 || (code >= 200 && code <= 299)) return "no_permission";
  if (code === 4 || code === 17 || code === 32 || code === 613 || code === 80004) return "rate_limited";
  return "other";
}
