"use client";
// The waiting-list card: one line on what happens when a slot frees (the smart waitlist, lib/waitlistOffers.js), and what it did
// in the last two weeks ("הצענו את התור ל..."), from /api/waitlist/activity. Read only. A failed read shows nothing rather than
// a wrong history; the card above it still works.
import { useCallback, useEffect, useState } from "react";
import { useDeployFlags } from "./useDeployFlags";
import { tr, trv } from "@/lib/i18n/tr";
import { CardSkeleton, CardLoadError } from "./CardLoadState";

// What it says depends on whether the central number sends by itself: today it does not, so the offer is "prepared for you to send",
// never "offered automatically" (2026-11-09 owner rule). Exported for test-hide-inactive.ts.
export const WAITLIST_ACTIVITY_ON = {
  auto: "כשמתבטל תור, אני מציעה אותו אוטומטית למי שמחכה ושהוא מתאים לה, והראשונה שלוחצת מקבלת.",
  manual: "כשמתבטל תור, אני מכינה לך ב\"הודעות מוכנות לשליחה\" הצעה למי שמחכה ושהתור מתאים לה. את שולחת בלחיצה, והראשונה שלוחצת מקבלת.",
};
export const WAITLIST_ACTIVITY_OFF = {
  auto: "ההצעה האוטומטית לרשימת ההמתנה כבויה. כשמתבטל תור, אפשר להציע אותו מהיומן.",
  manual: "ההצעה לרשימת ההמתנה כבויה. כשמתבטל תור, אפשר להציע אותו מהיומן.",
};

export default function WaitlistActivity({ onOpenSettings }) {
  const [data, setData] = useState(null); // null while loading, { failed } when the read failed
  const mode = useDeployFlags().autoSend ? "auto" : "manual";
  const load = useCallback((alive = { current: true }) => {
    fetch("/api/waitlist/activity", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (alive.current) setData(j?.success ? j : { failed: true }); })
      .catch(() => { if (alive.current) setData({ failed: true }); });
  }, []);
  useEffect(() => {
    const alive = { current: true };
    load(alive);
    return () => { alive.current = false; };
  }, [load]);
  // Never a wrong history: while loading a skeleton, on a failed read one line and a retry.
  if (!data) return <CardSkeleton bare lines={2} testid="waitlist-activity-loading" />;
  if (data.failed) return <CardLoadError bare onRetry={() => { setData(null); load(); }} testid="waitlist-activity-error" />;
  return (
    <div data-testid="waitlist-activity" style={{ marginTop: 10, fontSize: "var(--t-sm)", color: "var(--ink-2)", lineHeight: 1.6 }}>
      <p style={{ margin: "0 0 6px" }}>
        {data.on ? WAITLIST_ACTIVITY_ON[mode] : WAITLIST_ACTIVITY_OFF[mode]}
        {onOpenSettings && (
          <button type="button" onClick={onOpenSettings} style={{ background: "none", border: "none", color: "var(--ink)", fontWeight: 700, textDecoration: "underline", textUnderlineOffset: 3, cursor: "pointer", fontFamily: "inherit", fontSize: "inherit", minHeight: 44, padding: "0 4px" }}>
            {data.on ? tr("הגדרות") : tr("להפעלה")}
          </button>
        )}
      </p>
      {data.items.length > 0 && (
        <>
          <p style={{ margin: "4px 0 4px", fontWeight: 700, color: "var(--ink)" }}>{tr("מה קרה לאחרונה")}</p>
          <ul style={{ margin: 0, paddingInlineStart: 18 }}>
            {data.items.map((x) => (
              <li key={x.key} style={{ marginBottom: 4, color: x.outcome === "won" ? "var(--ink)" : "var(--ink-2)" }}>{trv(x.line)}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
