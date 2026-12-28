# "המודעות שלי": stage 1 (read only)

Built 2026-12-20 on branch `feat/my-ads-phase1`. Behind the existing flag `NEXT_PUBLIC_FB_CONNECT_ENABLED=1`
(off = nothing of it is shown).

## What already existed (not rebuilt)

- Facebook Login (OAuth) with state check: `app/api/facebook/oauth/start`, `.../callback`. Asks `ads_read` among others.
- Tokens stored encrypted (`lib/facebook/encryption`), the user token in `facebook_pages.user_access_token_encrypted`
  (`supabase/migrations/add_facebook_user_token.sql`).
- Content > "קמפיינים בפייסבוק": spend, enquiries, cost per enquiry per campaign (`app/api/marketing/campaigns`).
- Settings > clients group > "פייסבוק ואינסטגרם": connect / reconnect, pause leads per Page.
- Deauthorize and data-deletion callbacks, `/data-deletion` status page, privacy policy and terms in he/ar/en.

## What this stage added

| | Where |
|---|---|
| WhatsApp/Messenger conversations counted as enquiries (a click-to-WhatsApp campaign showed 0 before) | `lib/facebook/insights.js` `readInsightsRow` |
| Seven days by default; only campaigns that are on or spent in the period | `app/api/marketing/campaigns/route.js` |
| Ad account picker (only her own accounts; the choice is remembered on the device) | route + `app/beautyos.jsx` |
| Blocked / unpaid / in review / closed ad account: a plain note and the Meta link that fixes it | `accountProblem` |
| Expired token, missing permission, rate limit: a plain sentence and a reconnect button where it helps | `graphErrorKind`, `code` in every non-ok answer |
| Up to three cautious tips from her own numbers (no enquiries, same people see it too often, budget runs out with enquiries) | `lib/facebook/adAdvice.ts` |
| Disconnect: removes every connection of her business and its tokens | `app/api/facebook/disconnect`, Settings button |
| One log line per Meta call: path, status, time, Meta error code. Never the token or the URL | `metaLogLine` |
| Arabic and English for every new line | `lib/i18n/strings/owner.{ar,en}.json` |

Tests: `test-my-ads.ts`.

## Known limits

- "Audience too narrow" is read from frequency (how many times the same people saw the ad). A true audience size
  needs a reach estimate per ad set: more calls, left for later.
- The daily ad-spend job (`/api/facebook/ad-spend`) still reads the FIRST ad account, not the one picked on screen.
- The picked ad account is remembered per device (localStorage), not on her account.
