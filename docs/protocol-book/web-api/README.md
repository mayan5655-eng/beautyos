# Personal access codes for the protocol book web edition

Status: built, tested locally with mocks, **OFF by default**. Nothing changes on the live site until the
flags below are set in Vercel and `gen_web.mjs` is wired (see "Wiring"). The real Grow and Gumroad calls are
**UNVERIFIED**: no credentials existed when this was written, so every call was run against mocks only.

## What it does

- **Israel, Grow.** The buyer opens `/api/buy`, types her name and phone (Grow requires both), pays on Grow's
  secure page and lands on `/api/thanks`, which asks Grow whether that exact payment was paid and only then
  shows her personal code (`XXXX-XXXX-XXXX`), a copy button and a one-tap link that opens the book on her phone.
- **Abroad, Gumroad.** The buyer receives a Gumroad license key with her receipt and types it into the same lock
  screen. The server checks it with Gumroad.
- **No database.** A Grow code is the transaction id plus an HMAC tag made with `PB_CODE_SECRET`, so the server
  can check any code by itself. A device that opens the book keeps a signed token and re-checks it about once a
  week, so a revoked or refunded code stops working. Phones that already opened pages stay readable offline.

## Files

| File | Role |
|---|---|
| `api/buy.mjs` | GET form, POST creates the Grow payment process, stores its id and token in an encrypted HttpOnly cookie, redirects to Grow |
| `api/thanks.mjs` | Grow's success URL. Reads the cookie, calls `getPaymentProcessInfo`, shows the code only for a paid transaction |
| `api/notify.mjs` | Grow's server update (notifyUrl). Re-verifies with Grow, calls `approveTransaction`, logs the transaction id only |
| `api/check.mjs` | `POST {code}` or `POST {token}` from the page. Returns `{ok:true, token}`, `403 {ok:false}` or `503 {ok:false, retry:true}` |
| `api/_lib/core.mjs` | Codes, tokens, revocation list, cookie sealing, flags (pure, no I/O) |
| `api/_lib/grow.mjs` | Grow calls (UNVERIFIED live) |
| `api/_lib/gumroad.mjs` | Gumroad license check (UNVERIFIED live) |
| `api/_lib/page.mjs` | Small Hebrew RTL page in the Kalmea palette |
| `unlock.js` | Client gate that replaces the shared-code check when `window.PB_PERSONAL` is true |
| `code_for.mjs` | CLI: transaction id to code (lost code), or code to transaction id |
| `fx.js` | Book feel, copied into the site by `gen_web.mjs` (not part of the code flow): cover opening on the home page, page turn between pages and steps, Web Audio page sound (off until she turns it on), nothing under reduced motion |
| `test.mjs` | `node docs/protocol-book/web-api/test.mjs` (27 tests, mocks only) |

Underscore folders under `api/` are not turned into Vercel functions; they are bundled into the functions that import them.
Files are `.mjs` because the site has no `package.json` with `"type": "module"` (Vercel requires one or the other).

## Environment variables (names only, set in the Vercel project of the web edition)

| Name | Needed for | Notes |
|---|---|---|
| `PB_PERSONAL_CODES` | Grow flow | `1` turns it on. Anything else: `/api/buy`, `/api/thanks`, `/api/notify` answer 404 |
| `PB_CODE_SECRET` | everything | Random, at least 32 characters. Never change it after launch: every code depends on it |
| `PB_PRICE` | Grow flow | Price in shekels. Approved: `179` at launch (regular price `249`, kept in `price.json` for the landing page). Also the minimum paid sum accepted |
| `GROW_API_BASE` | Grow flow | Grow server base URL, with or without `/api/light/server/1.0`. Use the same value as the Kalmea Vercel project |
| `GROW_API_KEY` | Grow flow, optional | The Kalmea platform key (same value as in the Kalmea project). Sent as a body field `apiKey`, as Kalmea does |
| `GROW_USER_ID` | Grow flow | From Grow support |
| `GROW_PAGE_CODE` | Grow flow | From Grow support, the payment page or method used for the book |
| `PB_PRODUCT_DESC` | optional | Description on the Grow transaction. Default `התנ״ך של הקוסמטיקאית, מהדורת הטלפון` |
| `PB_SITE_URL` | optional | Public address of the web edition, for example `https://book.example`. Default: the request's own origin |
| `PB_CONTACT_URL` | optional | https link shown as "לפנייה אלינו" when a payment cannot be confirmed (a contact page, not a personal number in code) |
| `PB_REVOKED` | optional | Comma separated transaction ids, codes or Gumroad license keys that must stop working |
| `PB_GUMROAD_PRODUCT_ID` | Gumroad flow | Set = Gumroad keys accepted in `/api/check`. Empty = off |

Build time (for `gen_web.mjs`, once wired): `PB_PERSONAL_CODES=1` includes `unlock.js` and the functions in the
site. Unset: the build is byte for byte what it is today.

## הגדרה חד פעמית (לבעלת העסק)

### מכירה בישראל דרך Grow

עדכון דצמבר 2026: Grow אישרו שאין צורך לפתוח משהו חדש, החיבור של Kalmea משמש גם לספר. מעתיקים מהפרויקט של Kalmea ב Vercel את הערכים של `GROW_API_KEY`, `GROW_API_BASE` ו `GROW_PAGE_CODE`, ומוסיפים `GROW_USER_ID` של העסק שלך ב Grow.

1. לפנות לתמיכה של Grow ולבקש חיבור API לדף תשלום (Light API, יצירת תהליך תשלום מהשרת). לבקש מהם:
   מזהה משתמש (userId), קוד דף (pageCode) לדף שישמש למכירת הספר, וכתובת השרת לסביבת הייצור.
   אם הם מציעים קודם סביבת בדיקות (sandbox), כדאי להתחיל בה.
2. לבקש מ Grow שכתובות החזרה מהאתר של מהדורת הטלפון יהיו מאושרות (כתובת התודה היא `/api/thanks` באתר שלך).
3. ב Vercel, בפרויקט של מהדורת הטלפון, תחת Settings ואז Environment Variables, להוסיף את המשתנים מהטבלה למעלה:
   `PB_PERSONAL_CODES` עם הערך 1, `PB_CODE_SECRET` (מחרוזת אקראית ארוכה, לשמור עותק במקום בטוח ולא לשנות אף פעם),
   `PB_PRICE`, `GROW_API_BASE`, `GROW_USER_ID`, `GROW_PAGE_CODE`, ואם יש דף יצירת קשר אז גם `PB_CONTACT_URL`.
4. לבנות מחדש ולפרסם (Redeploy).
5. בעמוד המכירה של הספר, כפתור הקנייה מוביל אל `/api/buy` באתר של מהדורת הטלפון.
6. לבצע קנייה אחת לבדיקה בסכום הקטן ביותר שמותר, לראות שהקוד מופיע ופותח את הספר, ואז לבטל אותה ב Grow
   ולהוסיף את מספר העסקה ל `PB_REVOKED`.

### מכירה בחו"ל דרך Gumroad

1. ב Gumroad ליצור מוצר דיגיטלי לספר (למשל המהדורה האנגלית).
2. בעריכת המוצר, בעמוד התוכן, להפעיל מפתחות רישיון (License key).
3. להעתיק את מזהה המוצר (product ID) שמופיע בתיבת ה License key באותו עמוד.
4. בתוכן המוצר ב Gumroad לכתוב לקונה את הקישור למהדורת הטלפון, ושהמפתח שמופיע בקבלה הוא קוד הכניסה.
5. ב Vercel להוסיף `PB_GUMROAD_PRODUCT_ID` עם המזהה שהעתקת, ואת `PB_CODE_SECRET` אם עוד לא קיים, ולפרסם מחדש.

### ביום יום

אין מה לעשות. כל קונה מקבלת קוד משלה מיד אחרי התשלום.
- **קונה איבדה את הקוד:** היא שולחת את מספר העסקה (מופיע בעמוד התודה ובאישור של Grow). המפתחת מריצה
  `PB_CODE_SECRET=... node docs/protocol-book/web-api/code_for.mjs <מספר העסקה>` ושולחת לה את הקוד.
  בלוגים של Vercel מופיעה שורה `pb-notify paid tx=...` לכל תשלום, כך שאפשר למצוא את המספר גם משם.
- **לבטל קוד** (החזר כספי, שיתוף ברשת): להוסיף את מספר העסקה, או את הקוד, או את מפתח ה Gumroad, למשתנה
  `PB_REVOKED` ב Vercel, מופרדים בפסיקים, ולפרסם מחדש. הקוד מפסיק לעבוד בכל טלפון תוך שבוע לכל היותר.
  ב Gumroad החזר כספי מבטל את המפתח לבד.

## Developer notes

### Code format and security
- Alphabet `23456789ABCDEFGHJKLMNPQRSTUVWXYZ` (no 0, O, 1, I). Code = base32(transactionId, at least 6 chars) +
  6-char tag (first 30 bits of HMAC-SHA256 over a subkey of `PB_CODE_SECRET`), grouped by 4. Ids below 2^30
  give 12 characters; bigger ids give longer codes and still work.
- Input is forgiving: case, spaces, dashes, RTL marks, and letters typed on the Hebrew layout (ש for A and so on)
  are mapped to the Latin key at the same position. Non-canonical spellings are rejected.
- A guess has a 1 in 2^30 chance. There is no per-IP rate limit (stateless). If abuse ever shows up in the logs,
  add a Vercel Firewall rate-limit rule on `/api/check` (check plan cost with the owner first).
- Tag and token comparisons use `crypto.timingSafeEqual`. Error bodies are always `{ok:false}`; no detail leaks.
- Device token `v1.<base64url {k,id,iat}>.<HMAC>`. `k` is `w` (Grow transaction id) or `g` (Gumroad key).
  Re-check: Grow tokens are checked against `PB_REVOKED`; Gumroad tokens are re-verified with Gumroad
  (refund, chargeback, open dispute) and `PB_REVOKED`. Only an explicit 403 makes the page drop the token;
  a 503, a network error or a 404 (flag switched off) never locks a buyer out.
- The Grow process id and token are never shown to the buyer (Grow's rule): they travel in an AES-256-GCM
  sealed, `HttpOnly; Secure; SameSite=Lax` cookie named `__Host-pb_proc`, valid 48 hours.

### Known limitation
Grow's success redirect carries no transaction details, only `response=success` and custom fields. The code is
therefore shown in the browser that started the payment (cookie). If a buyer pays in one browser and is returned
to another (for example a Bit app switch that reopens a different browser), the thank-you page shows the calm
"contact us with the transaction number" message, and the code is recovered with `code_for.mjs`. Sending the code
by SMS or email from `/api/notify` would close this gap but sends real messages and may cost money: owner decision.

### Grow facts: verified in the official docs vs not
Verified on developers.grow.business (grow-il.readme.io redirects there), read 2026-12-06:
- All calls are server side only, POST `multipart/form-data`, under `/api/light/server/1.0/`; no special characters in parameters.
  https://developers.grow.business/reference/get-transaction-info
- Auth model: `userId` (the business) and `pageCode` (the payment page or method); `APIKey` only for platforms that
  process for several businesses. https://developers.grow.business/reference/authentication
- `createPaymentProcess` required fields: pageCode, userId, sum, successUrl, cancelUrl, description,
  pageField[fullName] (two names), pageField[phone] (Israeli mobile); optional notifyUrl, pageField[email], cField1..
  successUrl must be external https. https://developers.grow.business/reference/create-payment-process ,
  https://developers.grow.business/reference/create-payment-process-1
- Success redirect: Grow appends `&response=success` (one page spells it `reponse`) plus the cFields, and
  "no actual details regarding the transaction will be sent". That is why successUrl is `/api/thanks?r=1`
  (so the appended `&` lands in a query string). https://developers.grow.business/reference/success-url ,
  https://developers.grow.business/reference/the-process
- Server update to notifyUrl: form POST (not JSON) with `status`, `err`, `data[...]` including transactionId,
  transactionToken, processId, processToken, sum, statusCode, status, customFields. Example values
  `statusCode "2"`, `status "שולם"`. Retries if no response. No signature is documented, so the update is re-verified.
  https://developers.grow.business/reference/server-to-server-callback ,
  https://developers.grow.business/reference/payment-request-callback
- `getPaymentProcessInfo` (pageCode, processId, processToken), response `{status:1, err:'', data:{processId,
  processToken, transactions:[{statusCode, status, sum, transactionId, transactionToken, ...}]}}`, all values strings.
  https://developers.grow.business/reference/get-payment-process-info ,
  https://developers.grow.business/reference/response-get-payment-info
- `getTransactionInfo` (pageCode, transactionToken, transactionId) exists, but its response is not documented, so it is not used.
  https://developers.grow.business/reference/get-transaction-info
- `approveTransaction` (pageCode plus the update's fields, 24 listed) should follow each update; the payment goes
  through even if it fails. https://developers.grow.business/reference/approve-transaction-4 ,
  https://developers.grow.business/reference/regular-payment-overview
- Sandbox host `https://sandbox.meshulam.co.il` (also `sandboxapi.grow.link`).
- Webhooks (JSON, enabled by Grow support, no documented signature) exist as an alternative.
  https://developers.grow.business/docs/webhooks

Not verified (could not find it in the docs, or needs a live account):
- The **response of createPaymentProcess**: the reference shows no body. The code expects
  `{status:1, data:{url, processId, processToken}}`. If the names differ, `/api/buy` shows a calm error and no
  payment starts; adjust `createProcess` in `api/_lib/grow.mjs`.
- The **production host** (not on any page read). Ask Grow; commonly reported as `https://secure.meshulam.co.il`, unconfirmed.
- Whether `getPaymentProcessInfo` already reports the transaction as paid at the moment of the redirect
  (the thank-you page polls for about 30 seconds to cover a delay).
- Whether a Bit payment returns to the same browser.
- Whether `approveTransaction` returns `status: 1` on success (only logged, never blocks anything).
- `statusCode "2"` meaning paid is taken from the docs' examples, not from a status table.

### Gumroad facts
Verified on https://gumroad.com/help/article/76-license-keys (2026-12-06):
`POST https://api.gumroad.com/v2/licenses/verify` with `product_id`, `license_key`, `increment_uses_count`
("true"/"false", default "true"; we send "false"). No access token. Products created since Jan 9 2023 need
`product_id` (not `product_permalink`). Success body `{success:true, uses, purchase:{product_id, refunded, disputed,
dispute_won, chargebacked, subscription_*...}}`; "You will receive a 404 response code with an error message if
verification fails". The product id is shown in the License key block of the product's content page.
Calls are allowed from the browser, but we call from the server so the refund state cannot be faked.
Not verified: the live call itself, and the exact key format (taken from the docs' example `85DB562A-C11D4B06-A2335A6B-8C079166`).
Revoked when refunded, chargebacked, disputed and not won, or listed in `PB_REVOKED`.

## Wiring (done 13 Dec 2026)

Build the selling site with `PB_PERSONAL_CODES=1 PB_PRICE=179 WEB_CODE=<code> node gen_web.mjs && node gen_docs.mjs`.
That copies `api/` and `unlock.js`, swaps the gate for the personal-code gate (no legacy shared code), adds a
"לרכישה" link to sales.html on the lock screen, and makes `sw.js` skip `/api/`. `vercel.json` has `no-store` on `/api/`.
Publish keeps `/en/`: `find sites/protocol-book-web -mindepth 1 -maxdepth 1 ! -name vercel.json ! -name en -exec rm -rf {} +`,
then the copy, then `git checkout -- sites/protocol-book-web/docs` (gen_docs PDFs differ only by timestamp).
The Grow variables are set for Preview only: book.kalmea.app (production) must not get this build until they are
set for Production too, or nobody can unlock.

Original plan, kept for reference:

See the report of this change for the exact snippet. In short:
1. Behind `PB_PERSONAL_CODES === '1'` at build time: copy `web-api/api/` to `out/web/api/` and `web-api/unlock.js` to
   `out/web/unlock.js`; replace the inline `GATE` script with
   `<script>window.PB_PERSONAL=true;window.PB_LEGACY_HASH=<old HASH or omit></script><script src="unlock.js"></script>`;
   replace the index page's shared-code `LOCK` script with one that only keeps the "scroll to results" wiring;
   change the lock text to ask for the personal code.
2. `sw.js`: never cache `/api/` (add `||/\/api\//.test(e.request.url)` to the skip test).
3. `vercel.json`: add a header rule for `/api/(.*)` with `Cache-Control: no-store`.
4. The copy step in NEXT.md (`cp -a out/web/. sites/protocol-book-web/`) then carries `api/` and `unlock.js` along.
