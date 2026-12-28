// lib/webhookAuth.js
//
// The gate on the inbound WhatsApp webhook.
//
// ── What it closes ─────────────────────────────────────────────────────────
// app/api/whatsapp-webhook used to authenticate nothing. It trusted the
// instance id, the sender's phone and the message text from the JSON body.
// Anyone who posted a payload naming a tenant's instance id got a Claude-
// written reply sent from the platform's WhatsApp number to any phone they
// named, billed to that tenant. An open relay on the product's most exposed
// asset - the one number every automated message leaves from, and the one
// the product cannot afford to lose to a ban.
//
// ── How GreenAPI presents the token ────────────────────────────────────────
// GreenAPI lets an instance carry a "webhook URL token", which it sends on every delivery as `Authorization: Bearer <token>`.
//
// ── One token per instance (audit 2026-12-15) ──────────────────────────────
// Every delivery names its instance in its own body (instanceData.idInstance), and the token must be the one made for THAT
// instance: HMAC-SHA256(GREENAPI_WEBHOOK_SECRET, idInstance), hex (lib/greenApi/connect.ts instanceWebhookToken, which is what
// connecting a business's number writes into her instance). Before, every business's instance carried the platform-wide secret
// itself; a business that connected her own number could read it back from her instance and forge deliveries naming any other
// business's instance (a "הסר" for their clients, their Claude quota, their bot's automatic replies) or delivery statuses.
//
// The CENTRAL instance (GREENAPI_ID_INSTANCE, the number every reminder leaves from) was configured by hand with the raw secret,
// and its replies carry the "הסר" handling. So the raw secret is still accepted, but ONLY for a delivery whose body names the
// central instance. It may also arrive as ?token=<secret> on the URL, in case the central console was set up that way; the query
// form is not accepted for any other instance. Status callbacks (outgoingMessageStatus) go through the same check.
//
//   Authorization: Bearer <token>       the GreenAPI webhookUrlToken setting
//   Authorization: <token>              the same, if a console strips "Bearer"
//   ?token=<secret>                     central instance only
//
// ── Fail closed ────────────────────────────────────────────────────────────
// No GREENAPI_WEBHOOK_SECRET in the environment means NOTHING is accepted, and
// the log says why once per process. This is the opposite of the spend
// controls, which fail open, because this is a security boundary: a missing
// secret must never silently reopen the relay. The cost of that choice is that
// the bot is silent until the variable is set in Vercel and the token is set
// on the GreenAPI instance. That is one deliberate outage, announced in the
// log, against an open door nobody would notice.
//
// Comparison is constant-time on equal-length inputs; a length mismatch is
// refused without comparing, which leaks only the length of a 43-character
// random string.

import { timingSafeEqual, createHmac } from "node:crypto";

export const WEBHOOK_SECRET_ENV = "GREENAPI_WEBHOOK_SECRET";

let warnedMissing = false;

function safeEqual(a, b) {
  const ba = Buffer.from(String(a), "utf8");
  const bb = Buffer.from(String(b), "utf8");
  if (ba.length !== bb.length || ba.length === 0) return false;
  return timingSafeEqual(ba, bb);
}

/** The token in the Authorization header ("Bearer x" or bare), or "". */
function headerToken(request) {
  const auth = request.headers?.get?.("authorization") || "";
  if (!auth) return "";
  const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return m ? m[1].trim() : auth.trim();
}

/** ?token= on the URL, or "". */
function queryToken(request) {
  try {
    return new URL(request.url).searchParams.get("token") || "";
  } catch {
    return "";
  }
}

/** HMAC-SHA256(secret, idInstance), hex: the one token instance `idInstance` may present. Same as lib/greenApi/connect.ts. */
export function instanceToken(secret, idInstance) {
  const s = String(secret || "").trim();
  const id = String(idInstance ?? "").trim();
  if (!s || !/^\d{1,20}$/.test(id)) return "";
  return createHmac("sha256", s).update(id).digest("hex");
}

/**
 * True only when the request carries the token of the instance its body names.
 * @param {Request} request
 * @param {{ body?: any, env?: Record<string, string | undefined>, log?: { error: Function } }} [opts]
 *   body: the parsed delivery (its instanceData.idInstance); env / log injected for tests.
 * @returns {boolean}
 */
export function isAuthorizedWebhook(request, opts = {}) {
  const env = opts.env || process.env;
  const log = opts.log || console;
  const secret = String(env[WEBHOOK_SECRET_ENV] || "").trim();
  if (!secret) {
    if (!warnedMissing) {
      warnedMissing = true;
      log.error(
        `[whatsapp-webhook] ${WEBHOOK_SECRET_ENV} is not set: every inbound webhook is REFUSED ` +
          `until it is. Set it in Vercel and as the webhook URL token on the GreenAPI instance.`
      );
    }
    return false;
  }
  const idInstance = String(opts.body?.instanceData?.idInstance ?? "").trim();
  if (!idInstance) return false;
  const header = headerToken(request);
  // Her instance (or any instance): its own token, in the header.
  if (header && safeEqual(header, instanceToken(secret, idInstance))) return true;
  // The central instance only: the raw secret, header or query.
  const centralId = String(env.GREENAPI_ID_INSTANCE || "").trim();
  if (centralId && idInstance === centralId) {
    if (header && safeEqual(header, secret)) return true;
    const q = queryToken(request);
    if (q && safeEqual(q, secret)) return true;
  }
  return false;
}

/** For tests: forget that the missing-secret warning was already printed. */
export function _resetWarning() {
  warnedMissing = false;
}

/** The 401 every unauthorised delivery gets. Same body for every reason. */
export function webhookUnauthorized() {
  return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
}
