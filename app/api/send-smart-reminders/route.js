// app/api/send-smart-reminders/route.js
//
// Sends FIVE kinds of automated WhatsApp reminders, for ALL tenants:
//   1. winback      - clients whose last visit was 90+ days ago
//   2. package_done - clients who finished a treatment package
//   3. review       - clients who had a treatment ~2 days ago
//   4. birthday     - clients whose birthday is today
//   5. rebook       - no future booking and her usual interval has passed (opt-in, lib/reminders/rebook.js)
//
// Anti-spam: every send is logged to auto_reminders_log so the same client
// never gets the same reminder twice.
//
// Runs via Vercel Cron once a day. Multi-tenant aware.
// Supports ?dryRun=1 to PREVIEW without sending (used for manual testing).
//
// ── The logic lives in lib/reminders/smartReminders.js ─────────────────────
// This route is a thin wrapper that supplies the real database and the real
// WhatsApp sender. The engine is separate so it can be run against a synthetic
// 50-tenant dataset with a fake db and a fake sender - production data is far
// too small to exercise the scaling behaviour (9 clients, 0 lapsed), so that
// harness is the only honest proof the caps and the query-count fix work.
// See test-smart-reminders.js.

import { createClient } from "@supabase/supabase-js";
import { sendWhatsApp } from "../../../lib/whatsapp";
import { raiseOpsAlert } from "../../../lib/opsAlert.js";
import { reminderCronSlot, slotMessageHe } from "../../../lib/shabbat.js";
import { isYomTov } from "../../../lib/greetings/calendar.ts";
import { isAuthorizedCron, cronUnauthorized } from "../../../lib/cronAuth";
import { markCronRun, withCronFinish } from '../../../lib/cronHeartbeat.js';
import { APP_URL } from "@/lib/appUrl";
import { reviewLink } from "@/lib/reviewToken";
import { runSmartReminders, DEFAULT_CAPS, DEFAULT_CONCURRENCY } from "../../../lib/reminders/smartReminders";

// Vercel's default function timeout is short (10-15s depending on plan) and was
// never declared here. This job makes several round trips before it sends
// anything, so state the ceiling rather than inherit whatever the plan gives.
// The caps in the engine keep the actual work well inside this.
export const maxDuration = 300;

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function cronPost(request) {
  // Guard: only Vercel Cron (or a caller holding CRON_SECRET) may trigger this
  // all-tenant WhatsApp blast.
  if (!isAuthorizedCron(request)) return cronUnauthorized();
  await markCronRun('send-smart-reminders');

  try {
    const { searchParams } = new URL(request.url);
    const dryRun = searchParams.get("dryRun") === "1";

    // Shabbat: nothing to clients on Saturday; the run goes out at 20:00 Saturday night instead (lib/shabbat.js).
    // A dry run sends nothing, so it may run any time.
    // Yom tov and the eves too, since 2026-11-02 (lib/shabbat.js reminderCronSlot): early on Friday / an eve, held on a rest day.
    const slot = reminderCronSlot(new Date(), { isYomTov });
    if (!slot.run && !dryRun) return Response.json({ success: true, sent: 0, held: slot.reason, message: slotMessageHe(slot.reason) });

    const { results, stats } = await runSmartReminders({
      db: supabase,
      send: sendWhatsApp,
      dryRun,
      caps: DEFAULT_CAPS,
      concurrency: DEFAULT_CONCURRENCY,
      // The engine has no imports on purpose - it is built to run against a
      // synthetic dataset - so the signed link is built HERE, where the secret
      // and the base URL already live, and passed in.
      reviewLinkFor: (appointmentId) => reviewLink(APP_URL, appointmentId),
    });

    console.log(
      `[send-smart-reminders] ${dryRun ? "DRY RUN" : "live"} — ` +
      `queries=${stats.queries} considered=${stats.considered} ` +
      `selected=${stats.selected} deferred=${stats.deferredByCap} ` +
      `sent=${stats.sent} failed=${stats.failed} ms=${stats.ms}`
    );

    // A run that skipped a read, or left people unsent, says so out loud.
    const gaps = [
      stats.incomplete?.length ? `קריאות שלא הושלמו (הכללים שתלויים בהן לא רצו): ${stats.incomplete.join(", ")}` : "",
      stats.unsent?.length ? `לא נשלחו (נגמר הזמן): ${stats.unsent.length}` : "",
      stats.errored?.length ? `נכשלו/נתקעו: ${stats.errored.length}` : "",
      stats.logFailed ? `נשלחו ולא נרשמו ביומן (יישלחו שוב מחר): ${stats.logFailed}` : "",
      // Birthdays and review requests match one exact date: deferred by the run's cap, they are not sent tomorrow either.
      stats.deferredByType?.birthday ? `ימי הולדת שנדחו בגלל המכסה היומית (לא יישלחו): ${stats.deferredByType.birthday}` : "",
      stats.deferredByType?.review ? `בקשות ביקורת שנדחו בגלל המכסה היומית (לא יישלחו): ${stats.deferredByType.review}` : "",
    ].filter(Boolean);
    if (gaps.length && !dryRun) {
      console.error(`[send-smart-reminders] INCOMPLETE ${JSON.stringify({ incomplete: stats.incomplete, unsent: stats.unsent?.length, errored: stats.errored, logFailed: stats.logFailed })}`);
      await raiseOpsAlert({
        db: supabase, send: sendWhatsApp, to: String(process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "").trim(),
        source: "send-smart-reminders", severity: "error",
        message: ["תזכורות חכמות - ההרצה לא הושלמה", ...gaps].join(String.fromCharCode(10)),
        details: { incomplete: stats.incomplete, unsent: stats.unsent?.length || 0, errored: stats.errored, logFailed: stats.logFailed, deferredByType: stats.deferredByType },
      });
    }

    return Response.json({ success: true, dryRun, results, stats });
  } catch (err) {
    // An aborted run reminded NOBODY: raised the same way as a partial one.
    await raiseOpsAlert({
      db: supabase, send: sendWhatsApp, to: String(process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "").trim(),
      source: "send-smart-reminders", severity: "error",
      message: `תזכורות חכמות - ההרצה נעצרה: ${err?.message || String(err)}`,
    });
    return Response.json({ success: false, error: err.message }, { status: 500 });
  }
}

// Allow Vercel Cron (GET) to trigger the same logic
async function cronGet(request) {
  return POST(request);
}

// Each run's outcome (finished, ok, counts) goes to cron_runs for the hourly watchdog (lib/cronHeartbeat.js withCronFinish).
export const GET = withCronFinish('send-smart-reminders', cronGet);
export const POST = withCronFinish('send-smart-reminders', cronPost);
