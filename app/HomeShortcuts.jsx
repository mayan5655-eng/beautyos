"use client";
// app/HomeShortcuts.jsx
//
// One-tap shortcuts on the home screen (differentiators audit, 2026-11-29) for two live things that sat deeper:
//   leads         on a phone: לקוחות, then the פניות segment. The header badge is there only while a lead is new.
//   booking page  gear, then the page settings, then copy.
// Access only. The buttons run what already exists (the leads tab, the app's copy of her booking link, a plain link to her page);
// nothing new is sent, saved or changed here. The caller decides what is shown: the same tab and view switches as the navigation.
import Icon from "./Icon";
import { tr } from "@/lib/i18n/tr";

const btn = { flex: "1 1 140px", minHeight: 48, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "8px 14px", borderRadius: "var(--r-full)", border: "1px solid var(--line-2)", background: "var(--surface)", color: "var(--ink)", fontSize: "var(--t-sm)", fontWeight: 700, fontFamily: "inherit", cursor: "pointer", textDecoration: "none" };

export default function HomeShortcuts({ showLeads, newLeads = 0, onOpenLeads, showBooking, pageUrl, onCopyBooking, style }) {
  if (!showLeads && !showBooking) return null;
  return (
    <nav aria-label={tr("קיצורי דרך")} data-testid="home-shortcuts" className="glass-card card-boxed" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, padding: "12px 14px", marginBottom: 12, maxWidth: 1180, marginInline: "auto", ...style }}>
      {showLeads && (
        <button type="button" onClick={onOpenLeads} data-testid="home-shortcut-leads" style={btn}>
          <Icon name="people" size={16} />
          {newLeads === 0 ? tr("פניות") : newLeads === 1 ? tr("פנייה חדשה אחת") : tr("{0} פניות חדשות", [newLeads])}
        </button>
      )}
      {showBooking && (
        <>
          <button type="button" onClick={onCopyBooking} data-testid="home-shortcut-booking-copy" style={btn}>
            <Icon name="calendar" size={16} />
            {tr("העתקת קישור ההזמנות")}
          </button>
          <a href={pageUrl} target="_blank" rel="noreferrer" data-testid="home-shortcut-booking-view" style={{ flexBasis: "100%", minHeight: 44, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: "var(--t-sm)", fontWeight: 600, color: "var(--ink-2)", textDecoration: "underline", textUnderlineOffset: 3 }}>
            {tr("צפייה בעמוד שלי")}
          </a>
        </>
      )}
    </nav>
  );
}
