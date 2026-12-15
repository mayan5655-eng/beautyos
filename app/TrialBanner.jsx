"use client";
// app/TrialBanner.jsx
// The in-app trial notice. Reads a PlanState from lib/planState and says as
// little as it can get away with.
//
// Loudness comes entirely from plan.tone, so the thresholds live in one place
// (lib/planState) rather than being re-decided here:
//   none    -> renders NOTHING. A paying tenant must never be nagged.
//   gentle  -> one slim line, most of the trial.
//   urgent  -> a real card with a way to reach a human, the final 7 days.
//   blocked -> the trial has run out, or the account is paused.
//
// On `blocked`: since 2026-10-21 the system closes completely, and beautyos.jsx
// renders app/PlanBlockedScreen.jsx INSTEAD of the dashboard, so this banner is
// not on screen for a blocked tenant. The branch stays as a fallback for any
// surface that still mounts the banner. Wording comes from lib/planCopy.
//
// Colour comes from her own primary_color via the pc* props, so the notice
// belongs to her brand rather than looking like a system warning. Hebrew copy
// deliberately contains no em-dashes.

import { supportWhatsAppUrl } from "@/lib/support";
import { ICON_FLOWER } from "@/lib/brand";
import BrandImage from "@/app/BrandImage";
import { tr, trv, uiDir, getActiveLang } from "@/lib/i18n/tr";
// All Hebrew comes from lib/planCopy so this banner and the blocked screen can
// never drift apart.
import {
  trialGentleHe,
  trialEndDateHe,
  trialUrgentTitleHe,
  trialUrgentBodyHe,
  blockedNoticeHe,
  planPayCtaHe,
  CTA_WHATSAPP_HE,
} from "@/lib/planCopy";
import { publicGraceDays } from "@/lib/planState";
import { planPayUrl } from "@/lib/planPay";
import { PLAN_PRICES } from "@/lib/pricing";

// `cta` (optional) is a button node from BillingNotices: "add a card" or "pay and continue". The WhatsApp button below stays as the fallback.
// `hideGentle`: the quiet line shows on the home screen only (2026-12-02 clarity pass); the urgent card and the blocked notice show everywhere.
export default function TrialBanner({ plan, pc, pcDeep, pcTint, pcGrad, pcShadow, cta = null, hideGentle = false }) {
  // Covers 'active', a tenant whose row could not be read, and a trial with no
  // end date: all of them resolve to tone 'none' and show nothing at all.
  if (!plan || plan.tone === "none") return null;

  const days = plan.daysRemaining;

  // ── GENTLE: a quiet single line for most of the trial. No button, no alarm.
  if (plan.tone === "gentle") {
    if (hideGentle) return null;
    return (
      <div
        role="status"
        style={{
          maxWidth: 1180,
          margin: "0 auto 14px",
          display: "flex",
          alignItems: "center",
          gap: 9,
          flexWrap: "wrap",
          background: pcTint,
          border: "1px solid var(--line)",
          borderRadius:"var(--r-md)",
          padding: "9px 15px",
          boxShadow: "var(--shadow-xs)",
        }}
      >
        <span
          aria-hidden
          style={{ width: 7, height: 7, borderRadius: "50%", background: pcGrad, flexShrink: 0 }}
        />
        <p style={{ fontSize:"var(--t-sm)", fontWeight: 600, color: "var(--ink-2)" }}>
          {/* Hebrew keeps its dual form ("יומיים"); Arabic and English get the count as a number. */}
          {getActiveLang() === "he" ? trialGentleHe(days, plan.trialEndsAt)
            : trialEndDateHe(plan.trialEndsAt) ? tr("תקופת ההתנסות שלך פעילה: נשארו {0} ימים, עד {1}", [days, trialEndDateHe(plan.trialEndsAt)])
            : tr("תקופת ההתנסות שלך פעילה: נשארו {0} ימים", [days])}
        </p>
        {/* Only with the upgrade buttons on (BillingNotices passes a small text button); null otherwise. */}
        {trv(cta)}
      </div>
    );
  }

  // ── URGENT / BLOCKED: a card with a title, a reassurance, and a way to talk.
  const blocked = plan.tone === "blocked";

  let title;
  let body;
  if (blocked) {
    // blockedNoticeHe softens the wording for 'paused': that is an arrangement,
    // not a debt. It also states plainly that viewing still works.
    const notice = blockedNoticeHe(plan.status, plan.trialEndsAt);
    title = notice.title;
    body = notice.body;
  } else {
    title = trialUrgentTitleHe(days);
    body = trialUrgentBodyHe(plan.trialEndsAt, publicGraceDays());
  }

  return (
    <div
      role="status"
      style={{
        position: "relative",
        overflow: "hidden",
        maxWidth: 1180,
        margin: "0 auto 16px",
        display: "flex",
        alignItems: "center",
        gap: 16,
        flexWrap: "wrap",
        background: "var(--surface)",
        border: `1px solid ${pc}55`,
        borderRadius:"var(--r-lg)",
        padding: "15px 19px",
        boxShadow:"var(--shadow-accent)",
      }}
    >
      {/* Accent on the inline-start edge. The shell is dir={uiDir()}, so that is the right. */}
      <div
        aria-hidden
        style={{ position: "absolute", top: 0, bottom: 0, right: 0, width: 4, background: pcGrad }}
      />

      <div style={{ flex: 1, minWidth: 210, display: "flex", gap: 12, alignItems: "flex-start" }}>
        {/* Only on the urgent/blocked card, which has real room for it - the
            gentle one-line notice above stays as bare as it already was. */}
        <BrandImage width={48} height={48} aria-hidden alt="" src={ICON_FLOWER} style={{ width: 48, height: 48, objectFit: "contain", flexShrink: 0 }} />
        <div>
          <p
            className="serif"
            style={{ fontSize:"var(--t-lg)", fontWeight: 600, color: pcDeep, marginBottom: 3 }}
          >
            {trv(title)}
          </p>
          <p style={{ fontSize:"var(--t-sm)", color: "var(--ink-2)", lineHeight: 1.6 }}>{trv(body)}</p>
          {!supportWhatsAppUrl() && (
            <p style={{ fontSize:"var(--t-sm)", color: "var(--ink-2)", lineHeight: 1.6, marginTop: 4 }}>{tr("אפשר לכתוב לנו דרך הכפתור 'תקועה?' שבתחתית המסך.")}</p>
          )}
        </div>
      </div>

      {trv(cta)}

      {/* Her own payment page for the plan (NEXT_PUBLIC_PLAN_PAY_URL, lib/planPay.ts), last week of the trial only, only when set. */}
      {!blocked && planPayUrl() && (
        <a
          href={planPayUrl()}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="trial-banner-pay"
          style={{ background: "transparent", border: `1px solid ${pc}`, color: pcDeep, fontSize: "var(--t-sm)", fontWeight: 600, padding: "10px 18px", minHeight: 44, display: "inline-flex", alignItems: "center", borderRadius: "var(--r-sm)", textDecoration: "none", whiteSpace: "nowrap", flexShrink: 0 }}
        >
          {planPayCtaHe(Number(plan.planPrice) > 0 ? Number(plan.planPrice) : PLAN_PRICES.launch)}
        </a>
      )}

      {/* No number configured means no WhatsApp route. The banner still says
          what is wrong; it just stops offering a link that goes nowhere. */}
      {supportWhatsAppUrl() && (
      <a
        href={supportWhatsAppUrl()}
        target="_blank"
        rel="noopener noreferrer"
        className="primary-btn"
        style={{
          background: pcGrad,
          color: "var(--pc-contrast)",
          fontSize:"var(--t-sm)",
          fontWeight: 600,
          padding: "10px 18px",
          minHeight: 44,
          display: "inline-flex",
          alignItems: "center",
          borderRadius:"var(--r-sm)",
          textDecoration: "none",
          whiteSpace: "nowrap",
          boxShadow:"var(--shadow-accent)",
          flexShrink: 0,
        }}
      >
        {CTA_WHATSAPP_HE}
      </a>
      )}
    </div>
  );
}
