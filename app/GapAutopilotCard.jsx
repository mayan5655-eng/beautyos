"use client";
// The Smart Gap Autopilot card (lib/gapAutopilot.ts): "חורים ביומן השבוע". One row per gap the morning scan found, the clients it
// suggests for it (who, why, and the exact message), and three choices: שלחי (one), דלגי (one), שלחי לכולן (the whole gap).
// NOTHING goes out without her tap and a confirm step ("ההודעה תצא ל-X לקוחות"); the answer says what really happened ("sent" only
// when the provider took it, otherwise it waits in "הודעות מוכנות לשליחה"). In the demo nothing is sent, and the card says so.
//
// Renders NOTHING unless both switches are on (lib/gapAutopilotFlag.js, answered by /api/gap-autopilot/queue as `on`) and there is at
// least one pending gap. Not wired into the dashboard yet: whoever places it renders <GapAutopilotCard /> where it belongs.
import { useCallback, useEffect, useState } from "react";
import { tr, getActiveLang } from "@/lib/i18n/tr";
import { dateLabel } from "@/lib/i18n/dates";
import { fmtTime } from "@/lib/apptTime";

export const DEMO_NOTE_HE = "בדמו לא נשלחות הודעות";

function reasonLine(c) {
  const d = c.detail || {};
  const days = Number(d.daysSince);
  const svc = c.service || tr("הטיפול");
  if (c.reason === "waitlist") return tr("ברשימת ההמתנה, והחור מתאים למה שביקשה");
  if (c.reason === "winback") return tr("לא הגיעה כבר {0} ימים", [String(days)]);
  if (c.reason === "overdue") return days >= 14 ? tr("עברו {0} שבועות מ{1} האחרון", [String(Math.round(days / 7)), svc]) : tr("עברו {0} ימים מ{1} האחרון", [String(days), svc]);
  if (c.reason === "preferred_time") return tr("זו השעה שבה היא בדרך כלל מגיעה");
  return "";
}

/** What she is told after a send: never "sent" for a message that only waits in her queue. */
export function sendSummaryText(r) {
  if (!r) return "";
  if (r.status === "demo") return tr("בדמו לא נשלחות הודעות");
  if (r.status === "quiet_hours") return tr("בשבת, בחג ובלילה לא שולחים הצעות. אפשר לשלוח בבוקר.");
  if (r.status === "off" || r.status === "paused" || r.status === "break") return tr("השליחה כבויה כרגע");
  if (r.status === "needs_migration") return tr("הפיצ'ר עוד לא הותקן עד הסוף");
  const parts = [];
  if (r.sent) parts.push(tr("נשלחו {0}", [String(r.sent)]));
  if (r.queued) parts.push(tr("{0} מחכות ב\"הודעות מוכנות לשליחה\"", [String(r.queued)]));
  if (r.expired) parts.push(tr("{0} כבר לא רלוונטיות (התור נתפס או שהלקוחה כבר לא מתאימה)", [String(r.expired)]));
  if (r.failed) parts.push(tr("{0} לא יצאו", [String(r.failed)]));
  const capped = (r.results || []).filter((x) => x.status === "daily_cap").length;
  if (capped) parts.push(tr("{0} נשארו בגלל התקרה היומית", [String(capped)]));
  return parts.join(" · ") || tr("לא נשלח כלום");
}

const btn = (primary) => ({
  minHeight: 44, padding: "0 16px", borderRadius: "var(--r-full)", fontFamily: "inherit", fontSize: "var(--t-sm)", fontWeight: 700, cursor: "pointer",
  border: primary ? "none" : "1px solid var(--line-2)", background: primary ? "var(--brand-ink, #1F3A30)" : "transparent", color: primary ? "#FBF8F1" : "var(--ink)",
});

export default function GapAutopilotCard() {
  const [data, setData] = useState(null);
  const [confirm, setConfirm] = useState(null); // { ids, count }
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [open, setOpen] = useState({});

  const load = useCallback(() => {
    let alive = true;
    fetch("/api/gap-autopilot/queue", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (alive && j?.success) setData(j); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  useEffect(() => load(), [load]);

  // Off, not installed, or nothing pending: nothing at all on her screen.
  if (!data || data.on !== true || !Array.isArray(data.gaps) || data.gaps.length === 0) return null;
  const demo = data.demo === true;

  const post = async (path, ids) => {
    const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) });
    return r.json().catch(() => null);
  };
  const askSend = (ids) => {
    setNote("");
    if (demo) { setNote(tr("בדמו לא נשלחות הודעות")); return; }
    setConfirm({ ids, count: ids.length });
  };
  const doSend = async () => {
    if (!confirm || busy) return;
    setBusy(true);
    try {
      const j = await post("/api/gap-autopilot/send", confirm.ids);
      setNote(j ? (j.success ? sendSummaryText(j) : j.error || tr("לא הצלחנו לשלוח כרגע")) : tr("לא הצלחנו לשלוח כרגע"));
    } catch { setNote(tr("לא הצלחנו לשלוח כרגע")); }
    setBusy(false);
    setConfirm(null);
    load();
  };
  const doSkip = async (id) => {
    if (busy) return;
    setBusy(true);
    try { await post("/api/gap-autopilot/skip", [id]); } catch { /* the list reloads either way */ }
    setBusy(false);
    load();
  };

  const lang = getActiveLang();
  return (
    <section data-testid="gap-autopilot-card" className="card" style={{ padding: 18, marginBottom: 14 }}>
      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--font-display, inherit)", fontSize: "var(--t-lg)", color: "var(--ink)" }}>{tr("חורים ביומן השבוע")}</h3>
      <p style={{ margin: "0 0 12px", fontSize: "var(--t-sm)", color: "var(--ink-2)", lineHeight: 1.6 }}>
        {tr("מצאתי לקוחות שהגיע הזמן שלהן ושהחור מתאים להן. שום הודעה לא יוצאת בלי שתאשרי.")}
      </p>
      {demo && <p data-testid="gap-demo-note" role="note" style={{ margin: "0 0 12px", fontSize: "var(--t-sm)", fontWeight: 700, color: "var(--ink)" }}>{tr("בדמו לא נשלחות הודעות")}</p>}

      {data.gaps.map((g) => (
        <div key={g.key} data-testid="gap-row" style={{ borderTop: "1px solid var(--line-2)", padding: "12px 0" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <strong style={{ color: "var(--ink)" }}>
              {dateLabel(g.date, lang)} · <bdi dir="ltr">{fmtTime(g.startMinute)}–{fmtTime(g.endMinute)}</bdi>
            </strong>
            {g.candidates.length > 1 && (
              <button type="button" data-testid="gap-send-all" style={btn(true)} disabled={busy} onClick={() => askSend(g.candidates.map((c) => c.id))}>{tr("שלחי לכולן")}</button>
            )}
          </div>
          <ul style={{ listStyle: "none", margin: "8px 0 0", padding: 0 }}>
            {g.candidates.map((c) => (
              <li key={c.id} data-testid="gap-candidate" style={{ padding: "8px 0" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, color: "var(--ink)" }}>{c.name || tr("לקוחה")} · {c.service}</div>
                    <div style={{ fontSize: "var(--t-sm)", color: "var(--ink-2)" }}>{reasonLine(c)}</div>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button type="button" data-testid="gap-send" style={btn(true)} disabled={busy} onClick={() => askSend([c.id])}>{tr("שלחי")}</button>
                    <button type="button" data-testid="gap-skip" style={btn(false)} disabled={busy} onClick={() => doSkip(c.id)}>{tr("דלגי")}</button>
                  </div>
                </div>
                <button type="button" onClick={() => setOpen((o) => ({ ...o, [c.id]: !o[c.id] }))} aria-expanded={!!open[c.id]}
                  style={{ background: "none", border: "none", padding: "6px 0", minHeight: 44, color: "var(--ink)", textDecoration: "underline", textUnderlineOffset: 3, cursor: "pointer", fontFamily: "inherit", fontSize: "var(--t-sm)" }}>
                  {open[c.id] ? tr("הסתרת ההודעה") : tr("ההודעה שתצא")}
                </button>
                {open[c.id] && (
                  <p data-testid="gap-preview" style={{ whiteSpace: "pre-wrap", margin: "4px 0 0", padding: 12, borderRadius: "var(--r-md)", background: "var(--brand-tint, #FBEDE9)", fontSize: "var(--t-sm)", color: "var(--ink)", lineHeight: 1.6 }}>
                    {String(c.preview || "").replace("{{claim_link}}", tr("[קישור אישי לתפיסת התור]"))}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}

      {confirm && (
        <div data-testid="gap-confirm" role="dialog" aria-modal="false" style={{ borderTop: "1px solid var(--line-2)", paddingTop: 12, marginTop: 4 }}>
          <p style={{ margin: "0 0 10px", fontWeight: 700, color: "var(--ink)" }}>
            {confirm.count === 1 ? tr("ההודעה תצא ללקוחה אחת") : tr("ההודעה תצא ל-{0} לקוחות", [String(confirm.count)])}
          </p>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" data-testid="gap-confirm-yes" style={btn(true)} disabled={busy} onClick={doSend}>{busy ? tr("רק רגע") : tr("כן, לשלוח")}</button>
            <button type="button" style={btn(false)} disabled={busy} onClick={() => setConfirm(null)}>{tr("ביטול")}</button>
          </div>
        </div>
      )}
      {note && <p data-testid="gap-note" role="status" style={{ margin: "10px 0 0", fontSize: "var(--t-sm)", color: "var(--ink-2)" }}>{note}</p>}
    </section>
  );
}
