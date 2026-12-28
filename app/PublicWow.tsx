"use client";
// app/PublicWow.tsx
//
// Two blocks on her public page (app/PublicLandingPage.tsx), built only from her real data:
//  - NextSlot: "תור פנוי קרוב". Her real diary through the public /api/availability (merged busy times only, never names),
//    then the same rules /book applies (lib/botSlots.ts nextFreeSlots: hours, holidays, break, buffer, notice). The tap
//    opens /book on that treatment, day and time; /book re-checks the time before it selects it. Hidden on the team
//    calendar (the rules here are for one practitioner), while loading, and on any failure: never a guessed time.
//  - TreatmentQuiz: "תאמי לי טיפול ב-15 שניות". Answers come from the kinds of treatment on her own menu, the result is one
//    of her existing services (lib/treatmentQuiz.ts), and choosing it moves the "next free slot" to that treatment.
// The demo businesses have a real seeded diary (lib/demoWeek.ts), so both work there unchanged.

import { useEffect, useMemo, useState } from "react";
import { useTr } from "@/lib/i18n/useTr";
import { nextFreeSlots, type BusyRange, type BotSlot } from "@/lib/botSlots";
import { quizAreas, quizAvailable, recommend, onlyArea, type QuizService, type QuizAnswers } from "@/lib/treatmentQuiz";

const ink = "var(--ink, #2A2233)";
const ink2 = "var(--ink-2, #4E4658)";

type Svc = QuizService & { name?: string | null };
const DAY_HE = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** The day in words a client reads at a glance: היום / מחר / יום שלישי 30.12 */
export function slotDayLabel(date: string, today: string, tomorrow: string, tr: (s: string, a?: (string | number)[]) => string): string {
  if (date === today) return tr("היום");
  if (date === tomorrow) return tr("מחר");
  const [y, mo, d] = date.split("-").map(Number);
  const wd = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  return tr("יום {0} {1}.{2}", [tr(DAY_HE[wd]), d, mo]);
}

const isoLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function NextSlot({ tenantId, settings, service, bookBase }: {
  tenantId: string; settings: Record<string, unknown>; service: Svc | null; bookBase: string;
}) {
  const tr = useTr();
  const [busy, setBusy] = useState<BusyRange[] | null>(null);
  useEffect(() => {
    let off = false;
    fetch(`/api/availability?t=${encodeURIComponent(tenantId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (!off) setBusy(j && j.success !== false && !j.team && Array.isArray(j.busy) ? j.busy : null); })
      .catch(() => { if (!off) setBusy(null); });
    return () => { off = true; };
  }, [tenantId]);

  const slot: BotSlot | null = useMemo(() => {
    if (!busy || !service) return null;
    try {
      const s = nextFreeSlots({ settings: settings as never, branding: (settings as { branding?: unknown })?.branding ?? null, busy, service: service as never, count: 1 });
      return s[0] || null;
    } catch { return null; }
  }, [busy, service, settings]);

  if (!slot || !service) return null;
  const now = new Date();
  const today = isoLocal(now);
  const tmr = new Date(now); tmr.setDate(now.getDate() + 1);
  const href = `${bookBase}&${new URLSearchParams({ service: String(service.name), date: slot.date, time: hhmm(slot.start) }).toString()}`;
  return (
    <a href={href} data-testid="next-free-slot" style={{
      display: "flex", alignItems: "center", gap: 10, margin: "14px auto 0", maxWidth: 420, padding: "10px 14px",
      borderRadius: "var(--r-full, 999px)", background: "var(--pc-tint)", border: "1px solid var(--pc-soft)",
      color: "var(--pc-text)", textDecoration: "none", fontWeight: 700, fontSize: "var(--t-sm, 15px)", justifyContent: "center", flexWrap: "wrap",
    }}>
      <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--success, #2E8B57)" }} />
      <span>{tr("תור פנוי קרוב: {0} ב-{1}", [slotDayLabel(slot.date, today, isoLocal(tmr), tr), hhmm(slot.start)])}</span>
      <span style={{ fontWeight: 500, color: ink2 }}>· {String(service.name)}</span>
    </a>
  );
}

const chip = (on: boolean): React.CSSProperties => ({
  display: "inline-flex", alignItems: "center", minHeight: 40, padding: "6px 14px", borderRadius: "var(--r-full, 999px)",
  border: "1.5px solid " + (on ? "var(--pc)" : "var(--pc-soft)"), background: on ? "var(--pc-tint)" : "var(--brand-surface, #fff)",
  color: on ? "var(--pc-text)" : ink, fontFamily: "inherit", fontSize: "var(--t-sm, 15px)", fontWeight: 600, cursor: "pointer",
});

export function TreatmentQuiz({ services, onPick, bookBase }: { services: Svc[]; onPick: (s: Svc) => void; bookBase: string }) {
  const tr = useTr();
  const areas = useMemo(() => quizAreas(services), [services]);
  const single = useMemo(() => onlyArea(services), [services]);
  const [a, setA] = useState<Partial<QuizAnswers>>(() => (single ? { area: single } : {}));
  const done = !!a.area && !!a.time && typeof a.first === "boolean";
  const pick = useMemo(() => (done ? recommend(services, a as QuizAnswers) : null), [done, a, services]);
  useEffect(() => { if (pick) onPick(pick); }, [pick, onPick]);
  if (!quizAvailable(services)) return null;

  const q = (title: string, body: React.ReactNode) => (
    <div style={{ marginBottom: 12 }}>
      <p style={{ margin: "0 0 6px", fontSize: "var(--t-sm, 15px)", fontWeight: 700, color: ink }}>{title}</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>{body}</div>
    </div>
  );
  const price = pick ? Number(pick.price) : 0;
  const mins = pick ? Number(pick.duration) : 0;
  return (
    <div className="lp-card" data-testid="treatment-quiz">
      <p style={{ margin: "0 0 12px", fontSize: "var(--t-sm, 15px)", color: ink2, lineHeight: 1.6 }}>{single ? tr("שתי שאלות קצרות, ונמליץ על טיפול מתוך המחירון.") : tr("שלוש שאלות קצרות, ונמליץ על טיפול מתוך המחירון.")}</p>
      {!single && q(tr("מה מעניין אותך?"), areas.map((x) => (
        <button key={x.key} type="button" aria-pressed={a.area === x.key} style={chip(a.area === x.key)} onClick={() => setA((p) => ({ ...p, area: x.key }))}>{tr(x.label)}</button>
      )))}
      {q(tr("כמה זמן יש לך?"), ([["short", "עד שעה"], ["long", "יש לי זמן"], ["any", "לא משנה"]] as const).map(([k, l]) => (
        <button key={k} type="button" aria-pressed={a.time === k} style={chip(a.time === k)} onClick={() => setA((p) => ({ ...p, time: k }))}>{tr(l)}</button>
      )))}
      {q(tr("פעם ראשונה אצלנו?"), ([[true, "כן"], [false, "לא"]] as const).map(([k, l]) => (
        <button key={String(k)} type="button" aria-pressed={a.first === k} style={chip(a.first === k)} onClick={() => setA((p) => ({ ...p, first: k }))}>{tr(l)}</button>
      )))}
      {pick && (
        <div role="status" data-testid="quiz-result" style={{ marginTop: 6, padding: 14, borderRadius: "var(--r-md, 12px)", background: "var(--pc-tint)" }}>
          <p style={{ margin: 0, fontSize: "var(--t-sm, 15px)", color: ink2 }}>{tr("נראה שהכי יתאים לך:")}</p>
          <p className="serif" style={{ margin: "4px 0 0", fontSize: "var(--t-lg, 19px)", fontWeight: 700, color: ink }}>{String(pick.name)}</p>
          {(mins > 0 || price > 0) && (
            <p style={{ margin: "2px 0 0", fontSize: "var(--t-sm, 15px)", color: ink2 }}>
              {[mins > 0 ? tr("{0} דק׳", [mins]) : "", price > 0 ? `${price}\u00A0₪` : ""].filter(Boolean).join(" · ")}
            </p>
          )}
          <a href={`${bookBase}&service=${encodeURIComponent(String(pick.name))}`} className="lp-btn lp-primary" style={{ marginTop: 10, width: "100%" }}>{tr("לקביעת תור")}</a>
        </div>
      )}
    </div>
  );
}
