"use client";
// app/BookCountdownCard.jsx
// The free month's last days: "עוד 3 ימים מסתיים חודש הניסיון" (map 2026-12-28 item 4: it used to say the book "opens" in 3 days,
// as if by itself; it opens only with a paid plan or a bought book, lib/protocolBook.ts + app/api/protocol-book/access.ts), with the continue button and a look at the book
// (lib/protocolBook.ts bookCountdownDays). In the app only, no WhatsApp and no email (owner decision 2026-10-18).
// She can close it; closing is remembered on this phone, per business. Same look as app/TrialNudge.jsx.
import { useEffect, useState } from "react";
import { bookCountdownDays, bookCountdownStorageKey, SAMPLE_IDS, BOOK_COUNT } from "@/lib/protocolBook";
import { continueUrl } from "./bookContinue";
import { tr } from "@/lib/i18n/tr";

// onWant / blocked: at most one account banner at a time (lib/accountBanner.ts, owner decision 3).
export default function BookCountdownCard({ plan, tenantId, suppress, onOpenBook, onContact, pc, pcDeep, pcTint, pcGrad, onWant, blocked = false }) {
  const days = plan ? bookCountdownDays({ status: plan.status, trialEndsAt: plan.trialEndsAt }) : null;
  const key = bookCountdownStorageKey(tenantId);
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => {
    try { setDismissed(window.localStorage.getItem(key) === "1"); } catch { setDismissed(false); }
  }, [key]);
  const wants = !!days && !dismissed && !suppress;
  useEffect(() => { onWant?.("bookCountdown", wants); }, [wants, onWant]);
  if (!wants || blocked) return null;

  const close = () => {
    setDismissed(true);
    try { window.localStorage.setItem(key, "1"); } catch { /* private window */ }
  };
  const url = continueUrl();
  const btn = { fontSize: "var(--t-sm)", fontWeight: 600, padding: "10px 16px", minHeight: 44, borderRadius: "var(--r-sm)", whiteSpace: "nowrap", fontFamily: "inherit", cursor: "pointer", display: "inline-flex", alignItems: "center", textDecoration: "none" };

  return (
    <div role="status" data-testid="book-countdown"
      style={{ maxWidth: 1180, margin: "0 auto 14px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", background: pcTint, border: `1px solid ${pc}55`, borderRadius: "var(--r-lg)", padding: "13px 16px" }}>
      <div style={{ flex: 1, minWidth: 200 }}>
        <p className="serif" style={{ fontSize: "var(--t-md)", fontWeight: 600, color: pcDeep, marginBottom: 3 }}>
          {days === 3 ? tr("עוד 3 ימים מסתיים חודש הניסיון") : tr("עוד יומיים מסתיים חודש הניסיון")}
        </p>
        <p style={{ fontSize: "var(--t-sm)", color: "var(--ink-2)", lineHeight: 1.6 }}>
          {tr("בחודש הניסיון פתוחים לך {0} פרוטוקולים לדוגמה. כשממשיכים עם Kalmea במנוי, נפתחים כל {1}: פנים, פילינג, מכשירים, שעווה, ריסים, ציפורניים וגוף.", [SAMPLE_IDS.length, BOOK_COUNT])}
        </p>
      </div>
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="primary-btn" style={{ ...btn, background: pcGrad, color: "var(--pc-contrast)" }}>{tr("להמשיך עם Kalmea")}</a>
      ) : (
        <button type="button" onClick={onContact} className="primary-btn" style={{ ...btn, border: "none", background: pcGrad, color: "var(--pc-contrast)" }}>{tr("להמשיך עם Kalmea")}</button>
      )}
      <button type="button" onClick={onOpenBook} data-testid="book-countdown-open" style={{ ...btn, background: "transparent", border: `1px solid ${pc}`, color: pcDeep }}>{tr("הצצה בספר")}</button>
      <button type="button" onClick={close} aria-label={tr("סגירה")} style={{ background: "none", border: "none", color: "var(--ink-2)", fontSize: "var(--t-md)", cursor: "pointer", minWidth: 44, minHeight: 44 }}>✕</button>
    </div>
  );
}
