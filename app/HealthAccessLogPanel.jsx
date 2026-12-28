"use client";
// app/HealthAccessLogPanel.jsx
// "מי צפה במידע הרפואי שלה": on the client card, the last views of this client's health data (Amendment 13 access log,
// lib/healthAccessLog.js, supabase/migrations/health_access_log_2026-12-28.sql).
//
// Shows NOTHING until it has something true to show:
//   * the table does not exist yet (migration not run)  -> hidden, and not asked again in this tab;
//   * she is not the owner (RLS returns no rows to staff) -> hidden;
//   * no view recorded for this client yet                -> hidden.
// It reads one small page for one client, only on her own card, with the owner-only RLS policy doing the scoping.

import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { tr } from "@/lib/i18n/tr";

let tableMissing = false;
const isMissingTable = (e) => !!e && (e.code === "42P01" || e.code === "PGRST205" || e.status === 404 || /does not exist|could not find the table/i.test(String(e.message || "")));

const kindLabel = (k) =>
  k === "health_fields" ? tr("אלרגיות ומידע רפואי")
    : k === "allergies" ? tr("אלרגיות, בכרטיס הלקוחה הבאה")
      : k === "health_form" ? tr("תשובות בטופס")
        : tr("מידע רפואי");

const fmt = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("he-IL", { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem" });
};

export default function HealthAccessLogPanel({ clientId }) {
  const [rows, setRows] = useState(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (tableMissing || !clientId) return undefined;
    let gone = false;
    supabase
      .from("health_access_log")
      .select("id, viewer_email, kind, created_at")
      .eq("client_id", clientId)
      .order("created_at", { ascending: false })
      .limit(20)
      .then(({ data, error }) => {
        if (gone) return;
        if (error) { if (isMissingTable(error)) tableMissing = true; setRows(null); return; }
        setRows(data || []);
      }, () => { if (!gone) setRows(null); });
    return () => { gone = true; };
  }, [clientId]);

  if (!rows || rows.length === 0) return null;
  return (
    <div data-testid="health-access-log" style={{ padding: "8px 10px", background: "var(--surface-2)", borderRadius: "var(--r-sm)" }}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        style={{ minHeight: 40, width: "100%", textAlign: "start", background: "none", border: "none", padding: 0, fontSize: "var(--t-sm)", fontWeight: 700, color: "var(--ink-2)", cursor: "pointer", fontFamily: "inherit" }}>
        {tr("מי צפה במידע הרפואי שלה")} ({rows.length}) {open ? "▴" : "▾"}
      </button>
      {open && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4 }}>
          <p style={{ fontSize: "var(--t-xs)", color: "var(--ink-3)", lineHeight: 1.5, margin: 0 }}>{tr("נרשם אוטומטית בכל צפייה באלרגיות, במידע רפואי ובתשובות לטפסים, כפי שהחוק מבקש.")}</p>
          {rows.map((r) => (
            <p key={r.id} style={{ fontSize: "var(--t-sm)", color: "var(--ink)", margin: 0 }}>
              {fmt(r.created_at)} · {kindLabel(r.kind)} · {r.viewer_email || tr("משתמשת לא ידועה")}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
