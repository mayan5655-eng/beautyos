"use client";
// The business advisor's action cards (lib/advisor/actionCards.ts, app/api/advisor/route.ts): 0 to 3 next steps under an answer,
// each with one button that OPENS an existing screen, where she sees the list and approves. This component never sends
// anything and never calls an API: the button only calls onOpen(kind, card), and the parent opens the screen
// (winback: the lapsed-clients list; rebook: Settings > הודעות; gap_fill: the calendar, or the gap queue once it exists;
// open_screen: the dashboard tab in card.target.tab).
//
// Props:
//   cards       the validated cards from the route (re-checked here: an unknown kind or a missing target is not shown)
//   onOpen      (kind, card) => void. Required: without it nothing is rendered (a button that does nothing is not shown).
//   canOpenTab  optional (tab) => boolean: a card whose screen is hidden for her (a flag, her view) is not shown.
//   isDemo      in the demo the card is shown, with a line saying nothing is sent there.
import { tr } from "@/lib/i18n/tr";

const KINDS = ["winback", "rebook", "gap_fill", "open_screen"];

const buttonLabel = (card) => {
  switch (card.kind) {
    case "winback": return tr("לרשימת הלקוחות");
    case "rebook": return tr("למי מגיעה תזכורת היום");
    case "gap_fill": return tr("לחורים ביומן");
    default: return tr("פתיחת המסך");
  }
};

export default function AdvisorActionCards({ cards, onOpen, canOpenTab, isDemo = false }) {
  if (typeof onOpen !== "function" || !Array.isArray(cards)) return null;
  const shown = cards
    .filter((c) => c && KINDS.includes(c.kind) && typeof c.title === "string" && c.title && c.target && typeof c.target.tab === "string")
    .filter((c) => (typeof canOpenTab === "function" ? canOpenTab(c.target.tab) : true))
    .slice(0, 3);
  if (!shown.length) return null;

  return (
    <div data-testid="advisor-action-cards" role="group" aria-label={tr("הצעות לפעולה")} style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
      {shown.map((c, i) => (
        <div key={`${c.kind}-${c.target.tab}-${i}`} data-kind={c.kind} style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: "var(--r-md)", padding: "10px 12px", boxShadow: "var(--shadow-xs)", display: "flex", flexDirection: "column", gap: 4 }}>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
            <p style={{ fontSize: "var(--t-sm)", fontWeight: 700, color: "var(--ink)", margin: 0 }}>{c.title}</p>
            {typeof c.count === "number" && c.count > 0 && (
              <span style={{ fontSize: "var(--t-xs)", fontWeight: 700, color: "var(--pc-deep)", background: "var(--pc-tint)", borderRadius: "var(--r-lg)", padding: "2px 9px", whiteSpace: "nowrap" }}>
                {c.count} {tr("לקוחות")}
              </span>
            )}
          </div>
          {c.reason && <p style={{ fontSize: "var(--t-xs)", color: "var(--ink-2)", lineHeight: 1.55, margin: 0 }}>{c.reason}</p>}
          <button
            type="button"
            onClick={() => onOpen(c.kind, c)}
            style={{ alignSelf: "flex-start", marginTop: 4, background: "var(--pc-tint)", color: "var(--pc-deep)", border: "1px solid var(--line-2)", borderRadius: "var(--r-sm)", padding: "7px 13px", minHeight: 36, fontSize: "var(--t-xs)", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}
          >
            {buttonLabel(c)} ←
          </button>
        </div>
      ))}
      <p style={{ fontSize: "var(--t-xs)", color: "var(--ink-3)", margin: 0, lineHeight: 1.5 }}>
        {isDemo ? tr("בתצוגה לא נשלח כלום. הכפתור רק פותח את המסך.") : tr("הכפתור רק פותח את המסך. שום הודעה לא יוצאת בלי שתאשרי.")}
      </p>
    </div>
  );
}
