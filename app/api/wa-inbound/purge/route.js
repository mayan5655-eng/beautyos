// app/api/wa-inbound/purge/route.js
//
// Daily. What clients wrote to a business on WhatsApp (whatsapp_inbound) is kept for six months, then deleted (owner's decision,
// 2026-12-28). Those messages can hold health details ("I'm pregnant", an allergy), and the privacy law asks not to keep sensitive
// data longer than needed; six months still covers a late deposit or cancellation dispute. Only this table: appointments, payments
// and client cards are untouched. Erasing one client removes her messages at once (lib/clientData.ts).

import { createClient } from "@supabase/supabase-js";
import { isAuthorizedCron, cronUnauthorized } from "../../../../lib/cronAuth";
import { markCronRun, withCronFinish } from "../../../../lib/cronHeartbeat.js";
import { INBOUND_RETENTION_DAYS, inboundCutoff } from "../../../../lib/waRetention.js";

export const maxDuration = 60;

async function run() {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
  const cutoff = inboundCutoff(new Date());
  const { data, error } = await db.from("whatsapp_inbound").delete().lt("created_at", cutoff).select("id");
  if (error) {
    console.error("[wa-inbound/purge] delete failed:", error.message);
    return Response.json({ success: false, error: "delete failed" }, { status: 500 });
  }
  return Response.json({ success: true, deleted: (data || []).length, retentionDays: INBOUND_RETENTION_DAYS });
}

async function cronGet(request) {
  if (!isAuthorizedCron(request)) return cronUnauthorized();
  await markCronRun('wa-inbound-purge');
  return run();
}

async function cronPost(request) {
  if (!isAuthorizedCron(request)) return cronUnauthorized();
  await markCronRun('wa-inbound-purge');
  return run();
}

export const GET = withCronFinish('wa-inbound-purge', cronGet);
export const POST = withCronFinish('wa-inbound-purge', cronPost);
