// lib/waitlistOffers.js
//
// Smart waitlist. When an appointment is cancelled (by the client's own link, or by her in the app), the people on the waiting list
// whom the slot FITS get one WhatsApp offer with their own claim link; the first to tap it gets the slot (app/api/claim, guarded by the
// database), and everyone else is told, kindly, that it went. She gets one line saying what happened.
//
// OFF by default (lib/waitlistFlag.js): on only when her switch (automations.waitlist_offers, Settings > הודעות, or the suggestion
// card) is exactly true, and never while the platform flag (feature_flags.waitlist_offers) is false. With it off nothing in here reads the waiting list or writes
// anything. It runs for every way a slot frees: her cancel in the app (app/api/waitlist/offer), the client's own cancel link
// (app/api/confirm) and a deposit hold that ran out unpaid (app/api/grow/release-holds and the availability / booking routes).
//
// Which entries fit: the same treatment, or a COMPATIBLE one (an active service of hers whose duration plus its buffer fits inside
// the freed time), or an entry with no treatment chosen; the day and the hours she asked for (lib/waitlistMatch.js). Exact matches
// are offered first, then compatible ones, each in the order they joined. A compatible entry is offered HER treatment, with its own
// duration, so the claim books exactly what she asked for.
//
// Every gate that already protects clients applies, and a refusal is a reason, never an exception:
//   - the master pause (automations.paused) and a break (automations.quiet);
//   - Shabbat and night (21:00 to 08:00 Israel): not sent; she is told who is waiting, and the existing "offer it?" card still works;
//   - a slot under two hours away, or one that is taken again by the time this runs;
//   - anyone who asked to be removed (clients.marketing_opted_out_at) never gets an offer, even though they are on the list;
//   - a daily cap per business (automations.waitlist_daily_cap, default 6 offers in 24 hours), counted from the message log;
//   - the per-recipient cap across businesses (lib/outboundCap.js, type waitlist_offer), a phone a stranger typed into a booking page;
//   - sendWhatsApp's own rules: a demo tenant sends nothing, a reserved test number only ever reaches the manual queue, and while the
//     platform's automatic sending is off the offer waits in "הודעות מוכנות לשליחה".
// What she is told never claims more than happened: "sent" only for a message the provider accepted, "waiting" for a queued one.
//
// All database and WhatsApp access is passed in (db, send, notify) so the plain-node test runs it against fakes.

import { randomBytes } from "node:crypto";
import { clinicName } from "./clinicName.ts";
import { startMinute as apptStart, overlaps, fmtTime } from "./apptTime.ts";
import { phoneVariants } from "./clientData.ts";
import { suppressedPhoneKeys } from "./suppressedPhones.ts";
import { minutesUntilIsrael } from "./ownerQuestions.js";
import { offerMessage, takenMessage, niceDate } from "./waitlistText.js";
import { langOfSettings } from "./i18n/core.ts";
import { serviceBufferMinutes, businessBufferDefault, bufferLookup, bufferedRange, clashesWithBuffer } from "./serviceBuffer.ts";
import { claimNeedsBookingFlow, serviceRowByName } from "./claimGuard.ts";
import { chooseRecipients, offerQuietReason, phoneKey } from "./waitlistMatch.js";
import { isYomTov } from "./greetings/calendar.ts";
import { waitlistOffersOn, DEFAULT_DAILY_CAP } from "./waitlistFlag.js";
// The team calendar: a staff member's freed slot is offered as HERS (slot_offers.staff_id) and claimed with her (lib/teamGuard.ts).
import { staffIdOfAppointment, resolveScope } from "./teamGuard.ts";
import { isMissingColumnError } from "./pgError.ts";
import { performs, belongsTo } from "./team.ts";

export const OFFER_TYPE = "waitlist_offer";
export const TAKEN_TYPE = "waitlist_taken";
export const TOKEN_PREFIX = "wl"; // hex tokens never start with "wl", so a waitlist offer is recognisable by its link alone
export { DEFAULT_DAILY_CAP };
export const MAX_PER_SLOT = 4;
export const OFFER_TTL_MINUTES = 240;
export const MIN_LEAD_MINUTES = 120;

export function waitlistSettings(automations) {
  const a = automations && typeof automations === "object" ? automations : {};
  const cap = Number(a.waitlist_daily_cap);
  return { enabled: waitlistOffersOn({ automations: a }), paused: a.paused === true, quiet: a.quiet === true, cap: Number.isFinite(cap) && cap >= 1 && cap <= 30 ? Math.floor(cap) : DEFAULT_DAILY_CAP };
}

const plural = (n, one, many) => (n === 1 ? one : many);

// The client messages live in lib/waitlistText.js so the browser can preview them exactly (app/AutomationSuggestCard.jsx).
export { offerMessage, takenMessage };

/** Honest summary of what a send returned: sent (provider accepted), queued (waiting in her list), blocked (test/demo), failed. */
export function classifySend(res) {
  if (res?.ok) return "sent";
  if (res?.queued) return "queued";
  if (res?.demoBlocked) return "blocked";
  return "failed";
}

/** First name only, for the line she reads ("דנה", not "דנה כהן"). */
const firstName = (n) => String(n || "").trim().split(/\s+/)[0] || "";

/**
 * Her active services, other than the freed one, that fit inside the freed time: duration + own buffer <= freed duration + freed buffer.
 * A service with no buffer of its own uses the business default (lib/serviceBuffer.ts serviceBufferMinutes): the same buffer the claim
 * stores on the booking (app/api/claim bufferLookup), so the database never refuses a slot this offered (PR #39 review).
 * @returns {Map<string, { duration: number }>}
 */
export function compatibleServices(menu, { service, duration, buffer = 0, businessDefault = 0 }) {
  const out = new Map();
  const room = (Number(duration) > 0 ? Number(duration) : 60) + (Number(buffer) > 0 ? Number(buffer) : 0);
  for (const r of Array.isArray(menu) ? menu : []) {
    const name = typeof r?.name === "string" ? r.name.trim() : "";
    if (!name || name === service || r.active === false) continue;
    const d = Number(r.duration);
    if (!(d > 0)) continue;
    const b = serviceBufferMinutes(r, businessDefault);
    if (d + b <= room && !out.has(name)) out.set(name, { duration: d });
  }
  return out;
}

/**
 * Is [minute, minute + duration) free on that day? Buffers count the way the booking page counts them (lib/serviceBuffer.ts): every
 * appointment's busy range includes its own buffer, and the freed slot its buffer (`ownBuffer`). A staff member's slot is judged
 * against HER calendar only (lib/team.ts belongsTo), so another practitioner's visit at the same hour no longer reports it taken
 * (audit 2026-12-15, bugs-booking #7). The owner's slot keeps the whole day, as before: the conservative answer.
 * `bufferOf` absent = no buffers (the old rule). null = the day could not be read.
 * @param {any} db
 * @param {string} tenantId
 * @param {string} date
 * @param {number} minute
 * @param {number} duration
 * @param {{ staff?: { id: string, is_owner?: boolean } | null, bufferOf?: ((a: any) => number) | null, ownBuffer?: number }} [opts]
 * @returns {Promise<boolean | null>}
 */
export async function dayIsFree(db, tenantId, date, minute, duration, { staff = null, bufferOf = null, ownBuffer = 0 } = {}) {
  const { data, error } = await db.from("appointments").select("*").eq("tenant_id", tenantId).eq("date", date);
  if (error) return null;
  const dur = Number(duration) > 0 ? Number(duration) : 60;
  const busy = [];
  for (const a of data || []) {
    if (a.confirmation_status === "cancelled") continue;
    if (staff && !belongsTo(a, staff)) continue;
    const st = apptStart(a);
    if (st === null) continue;
    const end = st + (Number(a.duration) > 0 ? Number(a.duration) : 60);
    busy.push(bufferOf ? bufferedRange(st, end, bufferOf(a)) : [st, end]);
  }
  if (!bufferOf) return !busy.some(([s, e]) => overlaps(s, e, minute, minute + dur));
  return !clashesWithBuffer(minute, dur, ownBuffer, busy);
}

/**
 * Offer a slot that just freed to the waiting list. Never throws; the result says what happened.
 * @param {object} p
 * @param {any} p.db        service-role supabase client
 * @param {Function} p.send sendWhatsApp(phone, text, opts)
 * @param {Function} p.notify notifyOwner({ tenantId, kind, title, body, settingsRow })
 * @param {string} p.tenantId
 * @param {object} p.appt   the cancelled appointment { date, start_minute|hour, duration, service, client_id, client_phone }
 * @param {string} p.baseUrl  the app's own public URL (never taken from the request: the link goes into a message in her name)
 * @param {Function} [p.policyFor] (tenantId) => Promise<{ok:true, policy}|{ok:false}>: her Grow policy read exactly as the public
 *   booking route reads it (app/api/grow/_claimPolicy.ts). The runtime always passes it; a read that fails offers nothing.
 */
export async function offerFreedSlot({ db, send, notify, tenantId, appt, baseUrl, now = new Date(), newToken = () => TOKEN_PREFIX + randomBytes(16).toString("hex"), policyFor = async () => ({ ok: true, policy: null }) }) {
  const done = (status, extra = {}) => ({ status, offered: 0, ...extra });
  try {
    if (!tenantId || !appt) return done("bad_input");
    if (appt.kind === "personal") return done("personal_block");
    // select("*"): the platform flag may live in a settings.feature_flags column that not every database has.
    const { data: settingsRow } = await db.from("settings").select("*").eq("tenant_id", tenantId).maybeSingle();
    const cfg = waitlistSettings(settingsRow?.automations);
    if (!waitlistOffersOn(settingsRow)) return done("off");
    if (cfg.paused) return done("paused");
    if (cfg.quiet) return done("break");

    const minute = apptStart(appt);
    const date = String(appt.date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || minute == null) return done("bad_slot");
    const service = typeof appt.service === "string" ? appt.service.trim() : "";
    if (!service) return done("no_service");
    if (minutesUntilIsrael(date, minute, now) < MIN_LEAD_MINUTES) return done("too_soon");
    const duration = Number(appt.duration) > 0 ? Number(appt.duration) : 60;

    // Whose slot this was (the team calendar). NULL = the owner: then nothing below changes. A staff member's slot is offered as
    // hers, only for treatments she does, and only while she is still active; an unreadable answer offers nothing (fail closed).
    const who = await staffIdOfAppointment(db, tenantId, appt);
    if (!who.ok) return done("calendar_unreadable");
    const staffId = who.staffId;
    let staffMember = null;
    if (staffId) {
      const scope = await resolveScope(db, tenantId, staffId, service);
      if (scope.kind !== "staff") return done("staff_unavailable");
      staffMember = scope.staff;
    }

    // Her menu: the buffers of the day's visits (the free check below), the compatible treatments and which ones need a deposit.
    const { data: menu, error: menuErr } = await db.from("service_prices").select("*").eq("tenant_id", tenantId);
    const bufferDefault = businessBufferDefault(settingsRow?.branding);
    const bufferOf = bufferLookup(menuErr ? [] : menu || [], bufferDefault);
    const free = await dayIsFree(db, tenantId, date, minute, duration, { staff: staffMember, bufferOf, ownBuffer: bufferOf(appt) });
    if (free === null) return done("calendar_unreadable");
    if (!free) return done("slot_taken");

    // The slot is free again, so an earlier CLAIMED offer of it belongs to a booking that no longer stands. Left as it was, it held the
    // unique index (uniq_slot_offer_claimed_minute) and every new claim answered "taken" (2026-11-18 audit; the owner's own offer route,
    // app/api/slots/offer, already released them since 2026-10-20). Released before anyone is chosen, so that client can be offered again.
    try {
      const { error: relErr } = await db.from("slot_offers").update({ status: "cancelled" })
        .eq("tenant_id", tenantId).eq("slot_date", date).eq("status", "claimed")
        .or(`slot_start_minute.eq.${minute},and(slot_start_minute.is.null,slot_hour.eq.${Math.floor(minute / 60)})`);
      if (relErr) console.warn("[waitlistOffers] could not release earlier claims:", relErr.message);
    } catch (e) {
      console.warn("[waitlistOffers] could not release earlier claims:", e instanceof Error ? e.message : e); // best-effort: never blocks the offer
    }

    const { data: waitingAll, error: wErr } = await db.from("waitlist").select("*").eq("tenant_id", tenantId).eq("status", "waiting");
    if (wErr) return done("waitlist_unreadable");
    // Compatible treatments: her active services that fit inside the freed time (duration + their own buffer within the freed
    // duration + the cancelled appointment's buffer). The menu also says which services need a deposit, so a menu that cannot be
    // read offers nothing (fail closed, PR #39 security review).
    // The menu read above: one that could not be read offers nothing (fail closed).
    if (menuErr) return done("menu_unreadable");
    const fits = compatibleServices(menu, { service, duration, buffer: Number(appt.buffer_minutes) || 0, businessDefault: businessBufferDefault(settingsRow?.branding) });
    // Her slot: only the treatments she does.
    if (staffMember) for (const name of [...fits.keys()]) if (!performs(staffMember, name)) fits.delete(name);
    // The claim link books CONFIRMED in one tap. A service the public page would book only with her cancellation policy or a deposit
    // (lib/claimGuard.ts, the booking route's own predicate) is never offered through it: an expired deposit hold must not become a
    // free, confirmed booking for someone else on the list. Her policy that cannot be read counts as applying.
    const pol = await policyFor(tenantId).catch(() => ({ ok: false }));
    if (!pol || pol.ok !== true) return done("policy_unreadable");
    const offeredService = (w) => (w.service && w.service !== service && fits.has(w.service) ? w.service : service);
    const fitting = (waitingAll || []).filter((w) => !w.service || w.service === service || fits.has(w.service));
    const waiting = fitting.filter((w) => !claimNeedsBookingFlow(pol.policy, serviceRowByName(menu, offeredService(w))));
    const needsBooking = fitting.length - waiting.length;
    if (fitting.length && !waiting.length) return done("needs_booking", { matching: needsBooking });
    const slot = { date, startMinute: minute, service, compatible: fits };

    // Who is already holding an offer for this slot (from this feature or the "offer it?" card) is never offered it twice.
    const { data: existing } = await db.from("slot_offers").select("phone, status").eq("tenant_id", tenantId).eq("slot_date", date).eq("slot_start_minute", minute).in("status", ["sent", "claimed"]);
    const alreadyOfferedPhones = new Set((existing || []).map((o) => phoneKey(o.phone)).filter(Boolean));

    const variants = [...new Set((waiting || []).flatMap((w) => phoneVariants(w.phone)))];
    const optedOutPhones = new Set();
    if (variants.length) {
      const { data: cl, error: cErr } = await db.from("clients").select("phone, marketing_opted_out_at").eq("tenant_id", tenantId).in("phone", variants);
      if (cErr) return done("clients_unreadable"); // cannot prove nobody opted out: send nothing
      for (const c of cl || []) if (c.marketing_opted_out_at) optedOutPhones.add(phoneKey(c.phone));
      // ...and the hashed "הסר" that outlives an erased card (map 2026-12-28 round 2). Unreadable = send nothing.
      const sup = await suppressedPhoneKeys(db, tenantId, (waiting || []).map((w) => w.phone));
      if (!sup) return done("clients_unreadable");
      for (const k of sup) optedOutPhones.add(k);
    }

    // The person who just cancelled is not offered her own slot back, even if she is on the list under another entry.
    let cancelledPhone = appt.client_phone || null;
    if (!cancelledPhone && appt.client_id) {
      const { data: cc } = await db.from("clients").select("phone").eq("tenant_id", tenantId).eq("id", appt.client_id).maybeSingle();
      cancelledPhone = cc?.phone || null;
    }
    const { chosen, skipped } = chooseRecipients(waiting, { slot, cancelledClientId: appt.client_id, cancelledPhone, optedOutPhones, alreadyOfferedPhones });
    skipped.needs_booking = needsBooking;
    if (!chosen.length) return done("no_match", { skipped });

    const when = `${service} ב-${niceDate(date)} בשעה ${fmtTime(minute)}`;
    const quiet = offerQuietReason(now, { isYomTov });
    if (quiet) {
      await notify({
        tenantId, kind: "waitlist", settingsRow,
        title: "התפנה תור ויש מי שמחכה",
        body: `התפנה ${when}. ${chosen.length === 1 ? "אחת" : chosen.length} מרשימת ההמתנה ${plural(chosen.length, "מתאימה", "מתאימות")}, אבל בשבת, בחג ובלילה אני לא שולחת הודעות. אפשר להציע את התור בבוקר מהיומן.`,
      }).catch(() => {});
      return done("quiet_hours", { reason: quiet, matching: chosen.length });
    }

    const since = new Date(now.getTime() - 24 * 3600 * 1000).toISOString();
    const { count: usedCount, error: capErr } = await db.from("whatsapp_messages").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("message_type", OFFER_TYPE).gte("created_at", since);
    if (capErr) return done("cap_unreadable"); // a cap that cannot be read is a cap that cannot be kept
    const room = cfg.cap - (usedCount || 0);
    if (room <= 0) {
      await notify({ tenantId, kind: "waitlist", settingsRow, title: "התפנה תור, הגעת לתקרה היומית", body: `התפנה ${when}. כבר יצאו ${usedCount} הצעות ב-24 השעות האחרונות, וזו התקרה שהגדרת, אז לא שלחתי עוד. אפשר להציע ידנית מהיומן.` }).catch(() => {});
      return done("daily_cap", { matching: chosen.length });
    }

    const clinic = clinicName(settingsRow);
    const expiresAt = new Date(Math.min(now.getTime() + OFFER_TTL_MINUTES * 60000, now.getTime() + (minutesUntilIsrael(date, minute, now) - 15) * 60000)).toISOString();
    const counts = { sent: 0, queued: 0, blocked: 0, failed: 0 };
    const offeredNames = [];
    for (const w of chosen.slice(0, Math.min(MAX_PER_SLOT, room))) {
      const token = newToken();
      // Her own treatment when it is a compatible one (and its own duration), so the claim books what she asked for.
      const own = offeredService(w);
      const ownDuration = own === service ? duration : fits.get(own).duration;
      const { error: insErr } = await db.from("slot_offers").insert({
        tenant_id: tenantId, slot_date: date, slot_start_minute: minute, slot_hour: Math.floor(minute / 60), service: own, duration: ownDuration,
        client_id: w.client_id || null, client_name: w.client_name || null, phone: w.phone, token, status: "sent", expires_at: expiresAt,
        // Only for a staff member's slot: the owner's offers never name the column, so they work before the migration.
        ...(staffId ? { staff_id: staffId } : {}),
      });
      // No slot_offers.staff_id yet: a staff member's slot is not offered at all, never as the owner's.
      if (insErr && staffId && isMissingColumnError(insErr)) return done("staff_offer_needs_migration");
      if (insErr) { console.error("[waitlistOffers] offer row failed:", insErr.message); counts.failed++; continue; }
      const text = offerMessage({ name: w.client_name, clinic, service: own, date, minute, url: `${baseUrl}/claim/${token}`, lang: langOfSettings(settingsRow) });
      let res;
      try { res = await send(w.phone, text, { name: w.client_name || null, type: OFFER_TYPE, tenantId }); } catch (e) { res = { ok: false, error: String(e?.message || e) }; }
      const kind = classifySend(res);
      counts[kind]++;
      // A link nobody received must not stay live: it would only let someone who was never told take the slot.
      if (kind === "failed" || kind === "blocked") await db.from("slot_offers").update({ status: "cancelled" }).eq("token", token);
      else offeredNames.push(firstName(w.client_name));
    }
    const offered = counts.sent + counts.queued;
    if (offered === 0) return done("nothing_offered", { counts, matching: chosen.length });

    const parts = [];
    if (counts.sent) parts.push(`שלחתי הצעה ל${counts.sent === 1 ? "אחת" : `-${counts.sent}`} מרשימת ההמתנה${offeredNames.filter(Boolean).length ? ` (${offeredNames.filter(Boolean).join(", ")})` : ""}`);
    if (counts.queued) parts.push(`${counts.queued} ${plural(counts.queued, "הצעה מחכה", "הצעות מחכות")} ב"הודעות מוכנות לשליחה", ועוד לא ${plural(counts.queued, "יצאה", "יצאו")}`);
    await notify({
      tenantId, kind: "waitlist", settingsRow,
      title: counts.sent ? "הצעתי את התור שהתפנה" : "הצעות לתור שהתפנה מחכות לך",
      body: `התפנה ${when}. ${parts.join(". ")}. הראשונה שתלחץ על הקישור מקבלת את התור, ואעדכן אותך.`,
    }).catch(() => {});
    return done("offered", { offered, counts, matching: chosen.length, skipped, names: offeredNames.filter(Boolean) });
  } catch (e) {
    console.error("[waitlistOffers] offerFreedSlot failed:", e?.message || String(e));
    return done("error");
  }
}

/**
 * After a waiting-list offer was claimed: take the winner off the list, tell the others kindly that it went, tell her in one line.
 * Not for offers from the "offer it?" card (their tokens have no prefix): those people did not ask to be told.
 */
export async function afterWaitlistWin({ db, send, notify, tenantId, token, claimed, now = new Date() }) {
  const done = (status, extra = {}) => ({ status, ...extra });
  try {
    if (!String(token || "").startsWith(TOKEN_PREFIX)) return done("not_waitlist");
    const minute = apptStart({ start_minute: claimed.slot_start_minute, hour: claimed.slot_hour });
    if (minute === null) return done("bad_slot");
    const service = claimed.service || "";

    // The winner is no longer waiting: she has the appointment.
    const wv = phoneVariants(claimed.phone);
    if (wv.length) {
      const { error } = await db.from("waitlist").update({ status: "booked" }).eq("tenant_id", tenantId).eq("status", "waiting").eq("service", service).in("phone", wv);
      if (error) console.warn("[waitlistOffers] could not mark the winner as booked:", error.message);
    }

    const { data: others } = await db.from("slot_offers").select("token, phone, client_name, status, claimed_at, service")
      .eq("tenant_id", tenantId).eq("slot_date", claimed.slot_date).eq("slot_start_minute", minute).like("token", `${TOKEN_PREFIX}%`).neq("token", token);
    const { data: settingsRow } = await db.from("settings").select("business_name, business_phone, automations, branding").eq("tenant_id", tenantId).maybeSingle();
    const clinic = clinicName(settingsRow);
    const losers = []; const seen = new Set();
    for (const o of others || []) {
      if (o.claimed_at || !["sent", "superseded"].includes(o.status)) continue;
      const k = phoneKey(o.phone);
      if (!k || seen.has(k) || k === phoneKey(claimed.phone)) continue;
      seen.add(k); losers.push(o);
    }
    const counts = { sent: 0, queued: 0, blocked: 0, failed: 0 };
    let withdrawn = 0;
    for (const o of losers) {
      await db.from("slot_offers").update({ status: "superseded" }).eq("token", o.token).eq("status", "sent");
      // Her offer to this person is still waiting in her queue, so it never reached her: off the list (sending it now would offer a
      // slot that is gone), and no "it went" message for an offer she never got (audit 2026-12-15).
      let neverSent = false;
      try {
        const { data: gone } = await db.from("whatsapp_messages").update({ status: "dismissed", error_detail: "superseded: slot taken" })
          .eq("tenant_id", tenantId).eq("status", "pending_manual").eq("message_type", OFFER_TYPE).like("message_body", `%/claim/${o.token}%`).select("id");
        neverSent = Array.isArray(gone) && gone.length > 0;
      } catch { /* best effort: then she is told it went, as before */ }
      if (neverSent) { withdrawn++; continue; }
      let res;
      try { res = await send(o.phone, takenMessage({ name: o.client_name, clinic, service: o.service || service, date: claimed.slot_date, minute, lang: langOfSettings(settingsRow) }), { name: o.client_name || null, type: TAKEN_TYPE, tenantId }); } catch (e) { res = { ok: false }; }
      counts[classifySend(res)]++;
    }
    const who = claimed.client_name || "לקוחה";
    const bits = [`${who} תפסה את התור ל${service || "טיפול"} ב-${niceDate(claimed.slot_date)} בשעה ${fmtTime(minute)}, והוא כבר ביומן.`];
    if (counts.sent) bits.push(`${counts.sent} ${plural(counts.sent, "אחרת קיבלה", "אחרות קיבלו")} הודעה עדינה שהתור נתפס.`);
    if (counts.queued) bits.push(`${counts.queued} ${plural(counts.queued, "הודעה עדינה על שהתור נתפס מחכה", "הודעות עדינות על שהתור נתפס מחכות")} ב"הודעות מוכנות לשליחה".`);
    if (withdrawn) bits.push(`${withdrawn === 1 ? "הצעה אחת שעוד לא יצאה הוסרה" : `${withdrawn} הצעות שעוד לא יצאו הוסרו`} מ"הודעות מוכנות לשליחה".`);
    await notify({ tenantId, kind: "waitlist", settingsRow, title: "התור שהתפנה התמלא", body: bits.join(" ") }).catch(() => {});
    return done("won", { losers: losers.length, counts, withdrawn });
  } catch (e) {
    console.error("[waitlistOffers] afterWaitlistWin failed:", e?.message || String(e));
    return done("error");
  }
}
