"use client";
// "רשימת מעקב" (lib/followUps.ts): "היום צריך לחזור ל-N לקוחות". One row per client to chase, most urgent first: a call nobody
// answered, a WhatsApp message waiting for her, a callback she asked for, a prepared nudge to an inquiry that did not book. Each row
// has the reason, WhatsApp and phone links, and her choices: שלחי (a prepared nudge only), קבעה, לוותר.
//
// NOTHING goes to a client from here except the nudge she taps "שלחי" on, and even that waits in her "הודעות מוכנות לשליחה" and leaves
// from her own WhatsApp (the answer says so, never "sent" for a message that only waits). The only automatic message in the feature is
// the reply to a missed call, sent by the webhook; its row says what happened to it.
//
// Renders NOTHING unless both switches are on (lib/followUpsFlag.js; app/beautyos.jsx checks them before rendering this, and the list
// route answers on:false otherwise) and there is at least one row due.
//
// FollowUpCallbackControl: the small "תזכירי לי לחזור אליה" control for the client card and the lead card (same switches).
import { useCallback, useEffect, useState } from "react";
import { tr } from "@/lib/i18n/tr";
import { toWhatsAppNumber } from "@/lib/phone";

const btn = (primary) => ({
  minHeight: 44, padding: "0 14px", borderRadius: "var(--r-full)", fontFamily: "inherit", fontSize: "var(--t-sm)", fontWeight: 700, cursor: "pointer",
  border: primary ? "none" : "1px solid var(--line-2)", background: primary ? "var(--brand-ink, #1F3A30)" : "transparent", color: primary ? "#FBF8F1" : "var(--ink)",
});
const linkStyle = { display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 4px", color: "var(--ink)", fontSize: "var(--t-sm)", fontWeight: 700, textDecoration: "underline", textUnderlineOffset: 3 };

/** Why she is on the list, in one line. */
export function reasonLine(r) {
  if (r.kind === "missed_call") {
    const s = r.send_status;
    if (s === "sent") return tr("התקשרה ולא נענתה. קיבלה ממך הודעה אוטומטית עם קישור לקביעה");
    if (s === "queued") return tr("התקשרה ולא נענתה. ההודעה אליה מחכה ב\"הודעות מוכנות לשליחה\"");
    if (s === "cooldown") return tr("התקשרה שוב ולא נענתה. כבר קיבלה ממך הודעה היום");
    if (s === "opted_out") return tr("התקשרה ולא נענתה. ביקשה לא לקבל הודעות, אז לא נשלח לה כלום");
    if (s === "paused") return tr("התקשרה ולא נענתה. האוטומציות מושהות, אז לא נשלחה הודעה");
    if (s === "failed") return tr("התקשרה ולא נענתה. ההודעה האוטומטית לא יצאה");
    return tr("התקשרה ולא נענתה");
  }
  if (r.kind === "unanswered_message") return tr("כתבה לך בוואטסאפ ומחכה לתשובה");
  if (r.kind === "callback") return tr("ביקשת שאזכיר לך לחזור אליה");
  if (r.kind === "nudge_1") return tr("פנתה ועוד לא קבעה. הכנתי לה הודעה");
  if (r.kind === "nudge_2") return tr("עדיין לא קבעה. הכנתי הודעה אחרונה");
  return "";
}

/** What she is told after "שלחי": the truth, never "sent" for a message that only waits for her. */
export function sendNote(j) {
  if (!j) return tr("לא הצלחנו לשלוח כרגע");
  if (!j.success) return j.error || tr("לא הצלחנו לשלוח כרגע");
  const s = j.status;
  if (s === "queued") return tr("ההודעה מחכה ב\"הודעות מוכנות לשליחה\" ותצא מהוואטסאפ שלך");
  if (s === "sent") return tr("ההודעה נשלחה");
  if (s === "booked") return tr("היא כבר קבעה תור, אז לא נשלח כלום");
  if (s === "replied") return tr("היא כבר ענתה, אז לא נשלח כלום");
  if (s === "opted_out") return tr("היא ביקשה לא לקבל הודעות, אז לא נשלח כלום");
  if (s === "paused") return tr("האוטומציות מושהות כרגע");
  if (s === "not_allowed") return tr("עבר יותר משבוע מהפנייה שלה, אז לא שולחים לה הודעה");
  if (s === "demo") return tr("בדמו לא נשלחות הודעות");
  if (s === "failed") return tr("ההודעה לא יצאה");
  return tr("לא נשלח כלום");
}

export default function FollowUpsCard() {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState(null); // { text, link }
  const [open, setOpen] = useState({});

  const loadList = useCallback(() => {
    let alive = true;
    fetch("/api/followups/list", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (alive && j?.success) setData(j); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  useEffect(() => loadList(), [loadList]);

  // Off, not installed, or nobody to chase today: nothing at all on her screen.
  if (!data || data.on !== true || !Array.isArray(data.rows) || data.rows.length === 0) return null;
  const rows = data.rows;

  const post = async (path, body) => {
    const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return r.json().catch(() => null);
  };
  const drop = (id) => setData((d) => (d ? { ...d, rows: d.rows.filter((x) => x.id !== id) } : d));
  const act = async (id, action) => {
    if (busy) return;
    setBusy(id);
    setNote(null);
    try {
      const j = await post("/api/followups/action", { id, action });
      if (j?.success) drop(id); else setNote({ text: j?.error || tr("לא הצלחנו לעדכן כרגע, אפשר לנסות שוב") });
    } catch { setNote({ text: tr("לא הצלחנו לעדכן כרגע, אפשר לנסות שוב") }); }
    setBusy("");
  };
  const send = async (id) => {
    if (busy) return;
    setBusy(id);
    setNote(null);
    try {
      const j = await post("/api/followups/send", { id });
      setNote({ text: sendNote(j), link: j?.status === "queued" ? j.waLink || null : null });
      if (j?.success && j.status !== "demo" && j.status !== "paused") drop(id);
    } catch { setNote({ text: tr("לא הצלחנו לשלוח כרגע") }); }
    setBusy("");
  };

  const n = rows.length;
  return (
    <section data-testid="followups-card" className="card" style={{ padding: 18, marginBottom: 14 }}>
      <h3 style={{ margin: "0 0 4px", fontFamily: "var(--font-display, inherit)", fontSize: "var(--t-lg)", color: "var(--ink)" }}>
        {n === 1 ? tr("היום צריך לחזור ללקוחה אחת") : tr("היום צריך לחזור ל-{0} לקוחות", [String(n)])}
      </h3>
      <p style={{ margin: "0 0 8px", fontSize: "var(--t-sm)", color: "var(--ink-2)", lineHeight: 1.6 }}>
        {tr("הכי דחופות למעלה. הודעות מוכנות יוצאות רק כשאת לוחצת שלחי.")}
      </p>
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {rows.map((r) => {
          const digits = toWhatsAppNumber(r.phone);
          const nudge = r.kind === "nudge_1" || r.kind === "nudge_2";
          return (
            <li key={r.id} data-testid="followup-row" style={{ borderTop: "1px solid var(--line-2)", padding: "10px 0" }}>
              <div style={{ fontWeight: 700, color: "var(--ink)" }}>{r.name || <bdi dir="ltr">{r.phone}</bdi>}</div>
              <div style={{ fontSize: "var(--t-sm)", color: "var(--ink-2)", lineHeight: 1.5 }}>{reasonLine(r)}</div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 4 }}>
                {digits && <a href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer" style={linkStyle}>{tr("וואטסאפ")}</a>}
                {digits && <a href={`tel:+${digits}`} style={linkStyle}>{tr("להתקשר")}</a>}
                {nudge && r.message_preview && (
                  <button type="button" data-testid="followup-send" style={btn(true)} disabled={!!busy} onClick={() => send(r.id)}>{busy === r.id ? tr("רק רגע") : tr("שלחי")}</button>
                )}
                <button type="button" data-testid="followup-done" style={btn(false)} disabled={!!busy} onClick={() => act(r.id, "done")}>{tr("קבעה")}</button>
                <button type="button" data-testid="followup-dismiss" style={btn(false)} disabled={!!busy} onClick={() => act(r.id, "dismiss")}>{tr("לוותר")}</button>
              </div>
              {nudge && r.message_preview && (
                <>
                  <button type="button" onClick={() => setOpen((o) => ({ ...o, [r.id]: !o[r.id] }))} aria-expanded={!!open[r.id]}
                    style={{ background: "none", border: "none", padding: "6px 0", minHeight: 44, color: "var(--ink)", textDecoration: "underline", textUnderlineOffset: 3, cursor: "pointer", fontFamily: "inherit", fontSize: "var(--t-sm)" }}>
                    {open[r.id] ? tr("הסתרת ההודעה") : tr("ההודעה שתצא")}
                  </button>
                  {open[r.id] && (
                    <p data-testid="followup-preview" style={{ whiteSpace: "pre-wrap", margin: "4px 0 0", padding: 12, borderRadius: "var(--r-md)", background: "var(--brand-tint, #FBEDE9)", fontSize: "var(--t-sm)", color: "var(--ink)", lineHeight: 1.6 }}>
                      {r.message_preview}
                    </p>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
      {note && (
        <p data-testid="followup-note" role="status" style={{ margin: "10px 0 0", fontSize: "var(--t-sm)", color: "var(--ink-2)" }}>
          {note.text}
          {note.link && <> · <a href={note.link} target="_blank" rel="noreferrer" style={{ color: "var(--ink)", fontWeight: 700 }}>{tr("לפתוח בוואטסאפ")}</a></>}
        </p>
      )}
    </section>
  );
}

const choices = () => [
  { when: "evening", label: tr("הערב") },
  { when: "tomorrow", label: tr("מחר ב-10:00") },
  { when: "week", label: tr("בעוד שבוע") },
];

/** "תזכירי לי לחזור אליה": three choices; at that time she gets a notification with the name, phone and links. */
export function FollowUpCallbackControl({ clientId, leadId, toast, onSaved }) {
  const [busyWhen, setBusyWhen] = useState("");
  const [savedNote, setSavedNote] = useState("");
  const save = async (when) => {
    if (busyWhen) return;
    setBusyWhen(when);
    setSavedNote("");
    let text = tr("לא הצלחנו לשמור את התזכורת, אפשר לנסות שוב");
    try {
      const r = await fetch("/api/followups/callback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(clientId ? { clientId, when } : { leadId, when }) });
      const j = await r.json().catch(() => null);
      if (j?.success && j.status === "saved") {
        text = tr("אזכיר לך לחזור אליה");
        if (typeof onSaved === "function" && j.due_at) onSaved(j.due_at);
      }
      else if (j?.error) text = j.error;
    } catch { /* the default text */ }
    if (typeof toast === "function") toast(text); else setSavedNote(text);
    setBusyWhen("");
  };
  if (!clientId && !leadId) return null;
  return (
    <div data-testid="followup-callback" style={{ marginTop: 12 }}>
      <p style={{ fontSize: "var(--t-sm)", color: "var(--ink-3)", margin: "0 0 4px", fontWeight: 600 }}>{tr("תזכירי לי לחזור אליה")}</p>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {choices().map((c) => (
          <button key={c.when} type="button" style={btn(false)} disabled={!!busyWhen} onClick={() => save(c.when)}>{busyWhen === c.when ? tr("רק רגע") : c.label}</button>
        ))}
      </div>
      {savedNote && <p role="status" style={{ margin: "6px 0 0", fontSize: "var(--t-xs)", color: "var(--ink-2)" }}>{savedNote}</p>}
    </div>
  );
}
