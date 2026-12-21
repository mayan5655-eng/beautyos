# Campaign templates ("קמפיין חדש מתבנית") — stage 3 of "המודעות שלי"

Status: built behind a switch that is OFF. Nobody sees it, and nobody is asked for the create permission, until the
owner turns it on (after Meta approves `ads_management` and `pages_manage_ads`).

## What she does
1. Picks a template and the ad's language (he / ar / en).
2. Uploads a picture (JPG/PNG) or a video (MP4/MOV) to `client-images/<tenant>/ads/`.
3. Picks her city (Meta's city search, Israel only), a radius (17 / 25 / 40 km; Meta's city radius starts at 17 km) and a
   daily budget (20 / 30 / 50 ₪, default 30, cap 50, no free typing).
4. Sees a summary of exactly what will be created (the ad text, page, ad account, audience, ₪ a day and a month).
5. "צרי את הקמפיין (מושהה)": everything is created PAUSED. Nothing spends.
6. Only then, a separate approval: a checkbox "אני מאשרת הוצאה של עד X ₪ ביום" + "הפעילי". The server compares the amount
   she saw with the ad set's budget on Meta again before switching anything on.
7. In "המודעות שלי" every running campaign has a red "עצרי" button (pauses it on Meta at once).

## The templates (lib/campaignTemplates.ts)
new_facial, month_offer, we_miss_you (women in the area, a come-back message; no upload of client phones), gel_nails.
The copy follows her best ad (clinic account, "טיפול פנים", 90 days: ₪17.7 a lead, CTR 4.1%): city first ("תושבות X
והסביבה"), professional treatment at an intro price, 🌿 bullets, limited places, 📍 address line, "השאירי פרטים למטה >>",
button LEARN_MORE to a lead form, women only, home + recent in the city, Meta may not widen the audience.
Left out on purpose: a price number (she does not type one) and every claim her older ads made (results, "cell
renewal", "no scars", "no pain", "new skin in 5 days"). FORBIDDEN_COPY + test-campaign-templates.ts keep them out.

## Safety rules, where they live
| Rule | Where |
|---|---|
| Created PAUSED, every object | `campaignSpecs` (lib/facebook/campaignBuilder.ts), tested |
| Budget from fixed choices, cap 50 | `parseChoice`, `campaignSpecs`, `activateHandler`, tested |
| Activate only with confirm + same amount + made here + her account | `activateHandler` (lib/facebook/templateRoutes.ts), tested |
| Her page and her ad account only; payment method; ILS | `adsContext`, `herAdAccounts`, `accountBlocker` |
| Every create/fail/activate/stop recorded, never a token | `recordAdAction` → `ad_actions` (+ server log line) |
| Media only from her folder | `parseChoice` path regex |
| Hidden when off | `campaignTemplatesVisible` → routes 404, no button, no wizard, no stop button, no create scope |

## The switch
`campaignTemplatesVisible(settings)` = Facebook connect on (`NEXT_PUBLIC_FB_CONNECT_ENABLED=1`) AND
(`NEXT_PUBLIC_CAMPAIGN_TEMPLATES=1` for everyone, OR `settings.automations.feature_flags.campaign_templates = true` for one business).

## Testing on her own account without spending
1. Run `supabase/migrations/add_ad_actions.sql` in the Supabase SQL editor (verify queries at the bottom).
2. Turn the switch on for her test business only (NOT the env var), e.g. in the SQL editor:
   `update settings set automations = jsonb_set(coalesce(automations,'{}'), '{feature_flags,campaign_templates}', 'true') where tenant_id = '<test tenant>';`
3. She is an admin of the Meta app, so before review Meta grants her the permissions. Open
   `/api/facebook/oauth/start?create=1` (or the wizard's button) and approve "manage ads".
4. Create a campaign from a template with budget 20 ₪. It is created PAUSED.
5. Check it in Ads Manager: campaign, ad set, ad all "Off", audience, text, lead form. Do NOT press "הפעילי".
6. Delete it in Ads Manager. Nothing was spent: a paused campaign never delivers.

## Meta App Review
Permissions: `ads_management` (create/pause campaigns in her own ad account) and `pages_manage_ads` (create the lead form
on her Page). Advanced access, business verification already needed for leads_retrieval.
Screencast (one take, about 3 minutes, on the test business):
1. Log in to Kalmea → "המודעות שלי" → "+ קמפיין חדש מתבנית".
2. The wizard asks to connect → Facebook dialog shows the two permissions → approve.
3. Pick "לקוחות חדשות לטיפול פנים", upload a picture, choose a city, 17 km, 20 ₪.
4. The summary screen: read out that everything is created paused and nothing is charged.
5. "צרי את הקמפיין (מושהה)" → switch to Ads Manager and show the campaign "Off", with the Kalmea name.
6. Back in Kalmea: tick the approval, press "הפעילי"; show the campaign turn on in Ads Manager.
7. In "המודעות שלי" press "עצרי" → show it paused in Ads Manager.
8. Settings → disconnect Facebook.
Notes for the reviewer: the user picks only from fixed options; no free budget; nothing runs without an explicit second
approval; every action is logged; no health claims are possible in the templates (fixed text, checked by tests).

## Not built (and why)
- Uploading client phone lists (Custom Audiences): agreed to drop it (privacy, and a review risk).
- Click-to-WhatsApp in the wizard: the server supports it (`objective: 'whatsapp'`, only when the Page has WhatsApp
  linked), the wizard always sends lead forms for now. `whatsapp_number` as the Page field is UNVERIFIED.
- Targeting by language (locales): her winning ad set used locales; templates target by city only.
- Instagram account on the ad (her best ad had one): the creative is Page-only; Meta shows it on Instagram as the Page.
- The lead form's privacy link points to Kalmea's /privacy, not her own policy.
- (Built 2026-12-20) Optional intro price: facial, monthly offer and gel nails take her price (₪20-3000, whole shekels) and the ad reads like her best one ("טיפול פנים עכשיו ב־₪249 בלבד >>"). Empty = "מחיר היכרות" without a number. "Come back" has no price.
- Marketing API field shapes (thank_you_page, the WhatsApp ad set, the search locale) were not run against Meta from
  here: UNVERIFIED until the paused test above.

## Testing on ONE business (added 2026-12-21)
`fbConnectVisible(settings)`: Facebook features are on for everyone with `NEXT_PUBLIC_FB_CONNECT_ENABLED=1`, or for a single
business with `automations.feature_flags.facebook_connect = true`. `campaignTemplatesVisible` follows the same per-business
switch. `supabase/migrations/manual_facebook_test_business.sql` turns both on for a test business (refuses the real one),
with verify and undo.
