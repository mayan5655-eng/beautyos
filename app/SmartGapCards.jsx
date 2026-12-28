// app/SmartGapCards.jsx
//
// Action cards above the advisor chat (stage 4, 2026-12-28): what she can DO this week, from her own calendar, without
// asking the model anything.
//   * Smart Gap: never-booked time in the next seven days (lib/smartGaps.ts), each with up to three clients she may
//     market to who are due back. "הכנת הודעה" opens HER WhatsApp with a warm message ready; nothing is sent by us.
//   * Win-back: how many lapsed clients she may write to, opening the existing lapsed-clients list (also manual).
// canMarket is enforced in the pure module (only consenting, not opted-out clients are ever suggested) and every message
// carries the marketing footer and the "פרסומת" label. With no gap and no one to suggest, nothing renders: no empty card.
import { useMemo, useState } from "react";
import { findSmartGaps, gapSuggestions, gapLabelHe, gapMessageHe } from "@/lib/smartGaps";
import { resolveLunch } from "@/lib/lunchBreak";
import { canMarket, withMarketingFooter, withAdLabel } from "@/lib/marketingConsent";
import { waMsgLink } from "@/lib/whatsappLink";
import { displayName } from "@/lib/personName";
import { useTr } from "@/lib/i18n/useTr";

const firstOf = (name) => String(displayName(name) || "").trim().split(/\s+/)[0] || "";

export default function SmartGapCards({ appointments, clients, settings, services, lastVisitByClient, coldClients, onOpenLapsed, now: nowIn }) {
  const tr = useTr();
  // The parent hands a fresh Date every render: keyed to the minute, so the scans below run once a minute at most.
  const minute = Math.floor((nowIn || new Date()).getTime() / 60000);
  const now = useMemo(() => new Date(minute * 60000), [minute]);
  const [openGap, setOpenGap] = useState(null);
  const [sent, setSent] = useState(() => new Set());

  const gaps = useMemo(() => {
    const durations = (services || []).filter((s) => s && s.active !== false).map((s) => Number(s.duration)).filter((n) => n > 0);
    const minMinutes = durations.length ? Math.min(...durations) : 30;
    return findSmartGaps(appointments || [], settings, now, { lunch: resolveLunch(settings?.branding), minMinutes });
  }, [appointments, settings, services, now]);

  const suggestions = useMemo(() => {
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const ahead = new Set();
    for (const a of appointments || []) {
      if (a && a.client_id != null && a.date >= todayKey && a.confirmation_status !== "cancelled") ahead.add(String(a.client_id));
    }
    return gapSuggestions(clients || [], lastVisitByClient || new Map(), ahead, now);
  }, [appointments, clients, lastVisitByClient, now]);

  const winback = useMemo(() => (coldClients || []).filter((c) => canMarket(c) && c.phone).length, [coldClients]);
  const showGaps = gaps.length > 0 && suggestions.length > 0;
  if (!showGaps && winback === 0) return null;

  const biz = settings?.business_name || "";
  const card = { background: "var(--surface)", border: "1px solid var(--line)", borderRadius: "var(--r-md)", padding: "12px 14px" };
  const btn = { minHeight: 44, padding: "0 14px", borderRadius: "var(--r-sm)", border: "1px solid var(--line-2)", background: "var(--surface-2)", color: "var(--ink)", fontSize: "var(--t-sm)", fontWeight: 600, fontFamily: "inherit", cursor: "pointer" };

  return (
    <div data-testid="advisor-action-cards" style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
      <p style={{ fontSize: "var(--t-sm)", fontWeight: 700, color: "var(--ink-2)", margin: 0 }}>{tr("מה אפשר לעשות השבוע")}</p>
      {showGaps && gaps.map((g) => {
        const key = `${g.date}:${g.start}`;
        const open = openGap === key;
        return (
          <div key={key} style={card}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <div style={{ minWidth: 0 }}>
                <p style={{ margin: 0, fontWeight: 700, color: "var(--ink)", fontSize: "var(--t-md)" }}>{tr("חור ביומן")}: <bdi>{gapLabelHe(g, now)}</bdi></p>
                <p style={{ margin: "2px 0 0", color: "var(--ink-3)", fontSize: "var(--t-xs)" }}>{tr("זמן שעוד לא נקבע בו תור. אפשר להציע אותו ללקוחות שהגיע הזמן שלהן לחזור.")}</p>
              </div>
              <button type="button" style={btn} aria-expanded={open} onClick={() => setOpenGap(open ? null : key)}>{open ? tr("סגירה") : tr("למי להציע")}</button>
            </div>
            {open && (
              <ul style={{ listStyle: "none", margin: "10px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                {suggestions.map((c) => {
                  const msg = withAdLabel(withMarketingFooter(gapMessageHe(firstOf(c.name), biz, g, now)));
                  const href = waMsgLink(c.phone, msg);
                  const done = sent.has(`${key}:${c.id}`);
                  return (
                    <li key={c.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <span style={{ color: "var(--ink)", fontSize: "var(--t-sm)" }}>{displayName(c.name)} <span style={{ color: "var(--ink-3)" }}>· {tr("לא הגיעה {0} ימים", [c.daysAway])}</span></span>
                      {href && (
                        <a href={href} target="_blank" rel="noreferrer" onClick={() => setSent((p) => new Set(p).add(`${key}:${c.id}`))}
                          style={{ ...btn, display: "inline-flex", alignItems: "center", textDecoration: "none", background: done ? "var(--surface-2)" : "var(--pc)", color: done ? "var(--ink-3)" : "var(--pc-contrast)", border: "none" }}>
                          {done ? tr("נפתח בוואטסאפ ✓") : tr("הכנת הודעה")}
                        </a>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
      {winback > 0 && (
        <div style={{ ...card, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <p style={{ margin: 0, color: "var(--ink)", fontSize: "var(--t-md)", fontWeight: 700 }}>{winback === 1 ? tr("לקוחה אחת שכדאי להחזיר") : tr("{0} לקוחות שכדאי להחזיר", [winback])}</p>
          <button type="button" style={btn} onClick={onOpenLapsed}>{tr("הצעות חזרה")}</button>
        </div>
      )}
    </div>
  );
}
