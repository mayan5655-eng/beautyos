// app/api/send-reminders/route.js
// Sends WhatsApp reminders for tomorrow's appointments, for ALL tenants.
// Runs via Vercel Cron once a day. Multi-tenant aware: each reminder uses
// the correct business name for the tenant that owns that appointment.
//
// The work lives in lib/reminders/dailyReminders.js: one job per tenant, run in
// parallel with a cap and in isolation, paged reads, and a report of every
// tenant it did not finish. This file supplies the real database, the real
// sender, and the alert that tells the operator who was missed.
//
// Retry: POST/GET /api/send-reminders?only=<tenantId>[,<tenantId>...] with the
// same cron secret re-runs just those tenants (the alert lists them) and skips
// any phone already reminded in the last 20 hours.

import { createClient } from "@supabase/supabase-js";
import { sendWhatsApp } from "../../../lib/whatsapp";
import { isAuthorizedCron, cronUnauthorized } from "../../../lib/cronAuth";
import { markCronRun, withCronFinish } from '../../../lib/cronHeartbeat.js';
import { checkInstanceState } from "../../../lib/greenApi/health.ts";
import { opsPush } from "../../../lib/opsPush.js";
import { confirmLinks } from "../../../lib/confirmToken";
import { startMinute } from "../../../lib/apptTime";
import { isPersonal } from "../../../lib/calendarKind";
import { isMissingColumnError } from "../../../lib/pgError";
import { isDemoTenantId } from "../../../lib/demoTenants.ts";
import { runDailyReminders, queuedByTenant, FRESH_BOOKING_MS, CATCHUP_DELAY_MS } from "../../../lib/reminders/dailyReminders.js";
import { notifyOwner } from "../../../lib/ownerNotify.js";
import { describeMissed, fanOut } from "../../../lib/cronFanout.js";
import { raiseOpsAlert } from "../../../lib/opsAlert.js";
import { reminderCronSlot, slotMessageHe } from "../../../lib/shabbat.js";
import { isYomTov } from "../../../lib/greetings/calendar.ts";
import { autoConfig, tenantOptedIn } from "../../../lib/waCloud/autoConfig.ts";
import { autoMigrationReady } from "../../../lib/waCloud/auto.ts";
import { APP_URL } from "../../../lib/appUrl";

// 300 s is the platform ceiling. The run stops STARTING tenants at 200 s and no
// tenant may take longer than 60 s, so it always ends by 260 s on its own terms
// and reports who it did not reach - rather than being killed mid-list.
export const maxDuration = 300;

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

// Returns tomorrow's date as "YYYY-MM-DD" (Israel timezone)
function getTomorrowDate() {
  const now = new Date();
  const israelNow = new Date(
    now.toLocaleString("en-US", { timeZone: "Asia/Jerusalem" })
  );
  israelNow.setDate(israelNow.getDate() + 1);

  const year = israelNow.getFullYear();
  const month = String(israelNow.getMonth() + 1).padStart(2, "0");
  const day = String(israelNow.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

async function cronPost(request) {
  // Guard: only Vercel Cron (or a caller holding CRON_SECRET) may trigger this
  // all-tenant WhatsApp blast.
  if (!isAuthorizedCron(request)) return cronUnauthorized();
  const startedAt = Date.now();
  await markCronRun('send-reminders');

  try {
    const tomorrow = getTomorrowDate();
    const onlyParam = new URL(request.url).searchParams.get("only");
    const only = onlyParam ? onlyParam.split(",").map((s) => s.trim()).filter(Boolean) : null;
    // The catch-up entry (vercel.json "40 10,14,17,18 * * *", 2026-12-26 scale audit) picks up the businesses the run at :00 did
    // not reach (it stops starting new ones at 200 s). Every :00 entry fires on the hour, so a scheduled call past :30 is the
    // catch-up. reminder_claims (one row per appointment and day, taken before the send) makes everything already sent a
    // no-op; requireClaim stops a send that cannot take a claim, and the fresh-booking window is measured from the first run.
    const catchup = !only && new Date().getUTCMinutes() >= 30;

    // Shabbat: Saturday's run is held and goes out at 20:00 (lib/shabbat.js). "Tomorrow" is still Sunday then.
    // Yom tov and the eves too, since 2026-11-02 (lib/shabbat.js reminderCronSlot): early on Friday / an eve, held on a rest day.
    const slot = reminderCronSlot(new Date(), { retry: !!only, isYomTov });
    if (!slot.run) return Response.json({ success: true, sent: 0, held: slot.reason, message: slotMessageHe(slot.reason) });

    // Is the central WhatsApp session actually logged in? GreenAPI answers 200 to a send either way, so without this a logged-out
    // session turned every reminder into "sent" that reached nobody (2026-10-21 audit). Down -> every reminder waits in her
    // manual queue (she can tap it out from her own WhatsApp) and the operator is told, by push too.
    const state = await checkInstanceState();
    // Only a definite answer counts: GreenAPI said the session is not authorized. A failed CHECK (network) is not proof, and the
    // send path already falls back to the queue on network errors.
    // A check that TIMED OUT also counts (2026-12-27 audit HI-03): GreenAPI is hanging, and sending would wait 15 s per client.
    const checkTimedOut = !state.ok && /abort|timeout|timed out/i.test(String(state.error || ""));
    const sessionDown = (state.ok && !state.authorized) || checkTimedOut;
    const send = sessionDown ? (phone, text, opts) => sendWhatsApp(phone, text, { ...(opts || {}), forceManual: true }) : sendWhatsApp;
    if (sessionDown) {
      await raiseOpsAlert({
        db: supabase, send: sendWhatsApp, to: String(process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "").trim(),
        source: "send-reminders", severity: "error", push: opsPush(supabase),
        message: `וואטסאפ המרכזי לא מחובר (${state.ok ? state.stateInstance : "לא עונה"}). התזכורות למחר הועברו לתור השליחה הידנית של כל עסק במקום להישלח. כדאי לחבר מחדש ב-GreenAPI.`,
        details: { date: tomorrow, greenApi: state },
      });
    }

    // Businesses on the automatic WhatsApp reminders (lib/waCloud/autoRun.ts) are left to that run, but only while it really
    // sends: WA_AUTO_ENABLED, live, credentials, and its tables exist. Otherwise (the default) nothing changes here.
    const autoReady = autoConfig().active && (await autoMigrationReady(supabase));
    const run = await runDailyReminders({
      db: supabase,
      send,
      tomorrow,
      // One resolver (lib/appUrl.ts) for every link a client is sent; set NEXT_PUBLIC_APP_URL=https://kalmea.app in production.
      baseUrl: APP_URL,
      deps: { startMinute, isPersonal, confirmLinks, isDemoTenantId, isMissingColumnError, autoHandles: autoReady ? (_t, s) => tenantOptedIn(s) : null },
      only,
      ...(catchup ? { freshBookingMs: FRESH_BOOKING_MS + CATCHUP_DELAY_MS, requireClaim: true } : {}),
    });

    if (run.empty) {
      return Response.json({ success: true, sent: 0, message: "אין תורים מחר" });
    }

    // Each business with reminders waiting for her: one notice (and push), so she sends them today instead of finding them tomorrow.
    // Ten at a time, inside what is left of the 300 s (2026-12-26 scale audit: this was serial and unbounded after a run that can
    // itself take 260 s). Whoever is not reached is named in the alert below.
    const notices = await fanOut([...queuedByTenant(run.results)], async ([tenantId, n]) => {
      await notifyOwner({
        tenantId, kind: "reminders_ready",
        title: n === 1 ? "תזכורת אחת למחר מחכה לך" : `${n} תזכורות למחר מחכות לך`,
        body: "הן מוכנות ב'הודעות מוכנות לשליחה'. לחיצה אחת לכל אחת, מהוואטסאפ שלך.",
      });
    }, { keyOf: ([tenantId]) => tenantId, concurrency: 10, budgetMs: Math.max(5_000, 270_000 - (Date.now() - startedAt)), itemTimeoutMs: 10_000 });
    if (!notices.summary.complete) console.warn(`[send-reminders] owner notices incomplete ${JSON.stringify(notices.summary)}`);
    const noticesMissed = describeMissed("הודעות לבעלות העסק על תזכורות שממתינות", notices.summary);

    // Anything the run did not finish is said out loud, never left to be
    // noticed by a client who was not reminded.
    const runMissed = describeMissed(`תזכורות ל-${tomorrow}`, run.fanout);
    if (runMissed || noticesMissed) {
      console.error(`[send-reminders] INCOMPLETE ${JSON.stringify(run.fanout)}`);
      await raiseOpsAlert({
        db: supabase, send: sendWhatsApp, to: String(process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "").trim(),
        source: "send-reminders", severity: "error",
        message: [runMissed ? `${runMissed}\n\nלהרצה חוזרת רק לאלה: /api/send-reminders?only=<מזהה מלא>` : "", noticesMissed].filter(Boolean).join("\n\n"),
        details: { date: tomorrow, fanout: run.fanout, notices: notices.summary },
      });
    }

    return Response.json({
      success: run.fanout.complete,
      date: tomorrow,
      results: run.results,
      fanout: run.fanout,
      report: null,
    }, { status: run.fanout.complete ? 200 : 207 });
  } catch (err) {
    console.error("[send-reminders] aborted:", err?.message || String(err));
    // An aborted run reminded NOBODY. That is the case most worth a message.
    await raiseOpsAlert({
      db: supabase, send: sendWhatsApp, to: String(process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "").trim(),
      source: "send-reminders", severity: "error",
      message: `תזכורות מחר - ההרצה נעצרה ולא נשלחה אף תזכורת: ${err?.message || String(err)}`,
    });
    return Response.json({ success: false, error: err.message }, { status: 500 });
  }
}

// Allow Vercel Cron (which uses GET) to trigger the same logic. The request is
// passed through so the same authorization guard runs on GET too.
async function cronGet(request) {
  return POST(request);
}

// Each run's outcome (finished, ok, counts) goes to cron_runs for the hourly watchdog (lib/cronHeartbeat.js withCronFinish).
export const GET = withCronFinish('send-reminders', cronGet);
export const POST = withCronFinish('send-reminders', cronPost);
