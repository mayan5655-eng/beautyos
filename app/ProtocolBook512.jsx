"use client";
// app/ProtocolBook512.jsx
//
// "512 פרוטוקולים", the protocol book inside the app (lib/protocolBook.ts). A full-screen layer over the dashboard:
//   * the list: a short intro first (what the book is, how to use it, what is open to her; owner request 2026-12-15, for a
//     beautician who does not know the system yet), then every chapter and every protocol title, with a search. During the
//     free month 5 sample protocols open and the rest show a lock, with one line and a button to continue with Kalmea. A
//     paying business opens all of them.
//   * one protocol: fetched from /api/protocol-book/<id>, which checks the plan on the server, so `full` here only decides
//     what the list looks like. A refused fetch shows the same lock line.
// Content is in Hebrew, Arabic and English (three editions on the server): the edition follows the app's language, with a
// switch between the three. The screen's own words are in he/ar/en through tr().
import { useEffect, useMemo, useState } from "react";
import INDEX from "@/lib/protocolBook/index.json";
import { SAMPLE_IDS, BOOK_COUNT, bookHtml, editionFor } from "@/lib/protocolBook";
import { continueUrl } from "./bookContinue";
import { tr, getActiveLang } from "@/lib/i18n/tr";

const SAMPLE = new Set(SAMPLE_IDS);

// Where in the protocol the smart search found the answer (lib/protocolSearch.ts Section). Literal tr() calls, for the extractor.
const SECTION_LABEL = () => ({
  title: tr("שם הפרוטוקול"), glance: tr("במבט מהיר"), contra: tr("מתי לא לטפל"), suits: tr("למי מתאים"), doctor: tr("מתי לפנות לרופא"),
  adjust: tr("התאמה לפי סוג עור"), steps: tr("שלבי הטיפול"), after: tr("אחרי הטיפול"), mistakes: tr("טעויות נפוצות"), prep: tr("הכנה וציוד"),
  say: tr("מה אומרים ללקוחה"), what: tr("מה הטיפול עושה"), more: tr("עוד בפרוטוקול"),
});

const lockIcon = (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" style={{ fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round", flexShrink: 0 }}>
    <rect x="5" y="10.5" width="14" height="9.5" rx="2.2" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
  </svg>
);
function ContinueBox({ pcDeep, pcTint, pcGrad, pc, onContact, compact }) {
  const url = continueUrl();
  return (
    <div data-testid="book-continue" style={{ background: pcTint, border: `1px solid ${pc}55`, borderRadius: "var(--r-lg)", padding: compact ? "12px 14px" : "14px 16px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      <p style={{ flex: 1, minWidth: 180, fontSize: "var(--t-sm)", color: pcDeep, fontWeight: 600, lineHeight: 1.6, margin: 0 }}>
        {tr("{0} פרוטוקולים נפתחים כשממשיכים עם Kalmea", [BOOK_COUNT])}
      </p>
      {url ? (
        <a href={url} target="_blank" rel="noopener noreferrer" className="primary-btn" data-testid="book-continue-btn"
          style={{ background: pcGrad, color: "var(--pc-contrast)", fontSize: "var(--t-sm)", fontWeight: 600, padding: "10px 16px", minHeight: 44, display: "inline-flex", alignItems: "center", borderRadius: "var(--r-sm)", textDecoration: "none", whiteSpace: "nowrap" }}>
          {tr("להמשיך עם Kalmea")}
        </a>
      ) : (
        <button type="button" onClick={onContact} className="primary-btn" data-testid="book-continue-btn"
          style={{ background: pcGrad, color: "var(--pc-contrast)", fontSize: "var(--t-sm)", fontWeight: 600, padding: "10px 16px", minHeight: 44, borderRadius: "var(--r-sm)", border: "none", whiteSpace: "nowrap", cursor: "pointer", fontFamily: "inherit" }}>
          {tr("להמשיך עם Kalmea")}
        </button>
      )}
    </div>
  );
}

const H = ({ children, sec }) => (
  <h3 className="serif" data-sec={sec} style={{ fontSize: "var(--t-lg)", fontWeight: 600, color: "var(--ink)", margin: "22px 0 8px", scrollMarginTop: 72 }}>{children}</h3>
);
const Why = ({ html }) => (html ? <p className="pb-why" style={{ fontSize: "var(--t-sm)", color: "var(--ink-2)", lineHeight: 1.7, background: "var(--surface-2)", borderRadius: "var(--r-sm)", padding: "8px 12px", margin: "8px 0 0" }} dangerouslySetInnerHTML={{ __html: html }} /> : null);
const P = ({ html, style }) => <p style={{ fontSize: "var(--t-md)", color: "var(--ink)", lineHeight: 1.75, margin: "0 0 6px", ...style }} dangerouslySetInnerHTML={{ __html: html }} />;
const List = ({ items, h }) => (Array.isArray(items) && items.length ? (
  <ul style={{ margin: 0, paddingInlineStart: 20, display: "flex", flexDirection: "column", gap: 5 }}>
    {items.map((x, i) => <li key={i} style={{ fontSize: "var(--t-md)", color: "var(--ink)", lineHeight: 1.7 }} dangerouslySetInnerHTML={{ __html: h(x) }} />)}
  </ul>
) : null);
const Pairs = ({ rows, h }) => (Array.isArray(rows) && rows.length ? (
  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 8 }}>
    {rows.map((r, i) => (
      <div key={i} style={{ background: "var(--surface-2)", border: "1px solid var(--line)", borderRadius: "var(--r-sm)", padding: "9px 12px" }}>
        <p style={{ fontSize: "var(--t-sm)", fontWeight: 700, color: "var(--ink)", margin: "0 0 3px" }} dangerouslySetInnerHTML={{ __html: h(r[0]) }} />
        <p style={{ fontSize: "var(--t-sm)", color: "var(--ink-2)", lineHeight: 1.65, margin: 0 }} dangerouslySetInnerHTML={{ __html: h(r[1]) }} />
      </div>
    ))}
  </div>
) : null);

// Headings inside a protocol, for the Arabic edition (feminine address to the beautician, as the book text).
const EDITION_AR = {
  "מחמיר": "متشدّد",
  "רגיל": "عادي",
  "פחות מחמיר": "أقل تشدّداً",
  "פרוטוקול": "بروتوكول",
  "מה זה ולמה זה עובד": "ما هو ولماذا يعمل",
  "למי זה מתאים": "لمن يناسب",
  "מתי לא לטפל (התוויות נגד)": "متى لا نعالج (موانع الاستعمال)",
  "מטפלים, אבל בהתאמה": "نعالج، لكن مع ملاءمة",
  "התאמה: מחמיר או פחות מחמיר": "الملاءمة: متشدّد أو أقل تشدّداً",
  "הכנה לפני הטיפול": "التحضير قبل العلاج",
  "ציוד": "المعدّات",
  "שלבי הטיפול": "مراحل العلاج",
  "בדיקה:": "فحص:",
  "עוצרים אם:": "نتوقف إذا:",
  "הנחיות ללקוחה אחרי הטיפול": "تعليمات للزبونة بعد العلاج",
  "מתי לפנות לרופא": "متى نحيل إلى الطبيب",
  "סדרה והתקדמות": "السلسلة والتقدّم",
  "טעויות נפוצות": "أخطاء شائعة",
  "מה אומרים ללקוחה": "ماذا نقول للزبونة",
  "טיפ מקצועי": "نصيحة مهنية",
  "מילון המונחים": "قاموس المصطلحات",
  "עוצמות וזמנים מדויקים תמיד לפי היצרן וההסמכה שלך.": "الشدّة والأوقات الدقيقة دائماً حسب تعليمات الشركة المصنّعة وتأهيلك."
};

// Headings inside a protocol, for the English edition (lib/protocolBook.ts editionFor).
const EDITION_EN = {
  "מחמיר": "Stricter",
  "רגיל": "Standard",
  "פחות מחמיר": "Less strict",
  "פרוטוקול": "Protocol",
  "מה זה ולמה זה עובד": "What it is and why it works",
  "למי זה מתאים": "Who it suits",
  "מתי לא לטפל (התוויות נגד)": "When not to treat (contraindications)",
  "מטפלים, אבל בהתאמה": "Treat, but adapted",
  "התאמה: מחמיר או פחות מחמיר": "Adjusting: stricter or less strict",
  "הכנה לפני הטיפול": "Before the treatment",
  "ציוד": "Equipment",
  "שלבי הטיפול": "Treatment steps",
  "בדיקה:": "Check:",
  "עוצרים אם:": "Stop if:",
  "הנחיות ללקוחה אחרי הטיפול": "Aftercare for the client",
  "מתי לפנות לרופא": "When to refer to a doctor",
  "סדרה והתקדמות": "Series and progress",
  "טעויות נפוצות": "Common mistakes",
  "מה אומרים ללקוחה": "What to say to the client",
  "טיפ מקצועי": "Professional tip",
  "מילון המונחים": "Glossary",
  "עוצמות וזמנים מדויקים תמיד לפי היצרן וההסמכה שלך.": "Exact settings and times always follow the manufacturer and your training."
};

// Her personal PDF copy (app/api/protocol-book/pdf): only for full access (a bought book or a paying business; the server checks
// again). Each copy is stamped with her name for this request, which takes a few seconds, so the button says it is preparing.
function PdfDownload({ ed, pcDeep, pcTint, pc }) {
  const [st, setSt] = useState("idle"); // idle | busy | error
  const go = async () => {
    if (st === "busy") return;
    setSt("busy");
    try {
      const r = await fetch(`/api/protocol-book/pdf?lang=${ed}`, { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url; a.download = `kalmea-512-protocols-${ed}.pdf`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      setSt("idle");
    } catch { setSt("error"); }
  };
  return (
    <section data-testid="book-pdf" style={{ background: pcTint, border: `1px solid ${pc}55`, borderRadius: "var(--r-lg)", padding: "12px 14px", marginBottom: 16, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      <p style={{ flex: 1, minWidth: 180, fontSize: "var(--t-sm)", color: pcDeep, lineHeight: 1.6, margin: 0 }}>
        {st === "error" ? tr("ההורדה לא הצליחה. אפשר לנסות שוב בעוד רגע.") : tr("עותק אישי עם השם שלך, בשפה שבחרת למעלה. לא להעביר הלאה.")}
      </p>
      <button type="button" onClick={go} disabled={st === "busy"} data-testid="book-pdf-btn" aria-busy={st === "busy"}
        style={{ minHeight: 44, padding: "10px 16px", borderRadius: "var(--r-sm)", border: `1px solid ${pcDeep}`, background: "var(--surface)", color: pcDeep, fontWeight: 700, fontSize: "var(--t-sm)", cursor: st === "busy" ? "wait" : "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}>
        {st === "busy" ? tr("מכינה עותק אישי…") : tr("הורדת הספר בקובץ PDF")}
      </button>
    </section>
  );
}

function ProtocolView({ data, ed }) {
  const forms = data.forms || {};
  const h = (s) => bookHtml(s, (id) => (forms[id] && (forms[id][ed] || forms[id].he)) || id);
  const p = data.protocol;
  // The labels inside a protocol follow the BOOK's language, not the app's: an English page gets English headings, a Hebrew page
  // Hebrew ones, an Arabic page Arabic ones.
  const L = (he) => (ed === "en" && EDITION_EN[he]) || (ed === "ar" && EDITION_AR[he]) || he;
  const cols = [["s", L("מחמיר")], ["m", L("רגיל")], ["r", L("פחות מחמיר")]];
  return (
    <article dir={ed === "en" ? "ltr" : "rtl"} lang={ed} data-testid="book-protocol" style={{ textAlign: "start" }}>
      <p style={{ fontSize: "var(--t-sm)", color: "var(--ink-3)", margin: "0 0 4px" }}>{L("פרוטוקול")} {p.number}</p>
      <h2 className="serif" style={{ fontSize: "var(--t-2xl)", fontWeight: 600, color: "var(--ink)", lineHeight: 1.3, margin: "0 0 8px" }}>{p.title}</h2>
      {p.subtitle && <P html={h(p.subtitle)} style={{ color: "var(--ink-2)" }} />}
      {Array.isArray(p.glance) && p.glance.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 6, margin: "12px 0" }}>
          {p.glance.map((g, i) => (
            <div key={i} style={{ background: "var(--surface-2)", borderRadius: "var(--r-sm)", padding: "7px 10px" }}>
              <p style={{ fontSize: "var(--t-xs)", color: "var(--ink-3)", margin: 0 }}>{g[0]}</p>
              <p style={{ fontSize: "var(--t-sm)", color: "var(--ink)", fontWeight: 600, margin: 0 }} dangerouslySetInnerHTML={{ __html: h(g[1]) }} />
            </div>
          ))}
        </div>
      )}
      {p.what && (<><H sec="what">{L("מה זה ולמה זה עובד")}</H><P html={h(p.what.text)} /><Why html={p.what.why && h(p.what.why)} /></>)}
      {p.suits?.length > 0 && (<><H sec="suits">{L("למי זה מתאים")}</H><List items={p.suits} h={h} /></>)}
      {p.contra && (<><H sec="contra">{L("מתי לא לטפל (התוויות נגד)")}</H><List items={p.contra.items} h={h} /><Why html={p.contra.why && h(p.contra.why)} />
        {p.contra.adapt?.length > 0 && (<><p style={{ fontSize: "var(--t-sm)", fontWeight: 700, color: "var(--ink)", margin: "10px 0 4px" }}>{L("מטפלים, אבל בהתאמה")}</p><List items={p.contra.adapt} h={h} /></>)}</>)}
      {p.adjust && (
        <>
          <H sec="adjust">{L("התאמה: מחמיר או פחות מחמיר")}</H>
          {p.adjust.intro && <P html={h(p.adjust.intro)} />}
          {p.adjust.who && cols.map(([k, label]) => p.adjust.who[k] ? <p key={k} style={{ fontSize: "var(--t-sm)", color: "var(--ink)", lineHeight: 1.65, margin: "0 0 4px" }}><b>{label}:</b> <span dangerouslySetInnerHTML={{ __html: h(p.adjust.who[k]) }} /></p> : null)}
          {Array.isArray(p.adjust.rows) && p.adjust.rows.length > 0 && (
            <div style={{ overflowX: "auto", margin: "8px 0" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--t-sm)", minWidth: 420 }}>
                <thead><tr>{["", ...cols.map((c) => c[1])].map((c, i) => <th key={i} style={{ textAlign: "start", padding: "6px 8px", background: "var(--surface-2)", color: "var(--ink)", borderBottom: "1px solid var(--line)" }}>{c}</th>)}</tr></thead>
                <tbody>{p.adjust.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} style={{ padding: "6px 8px", borderBottom: "1px solid var(--line)", color: j ? "var(--ink-2)" : "var(--ink)", fontWeight: j ? 400 : 600, verticalAlign: "top", lineHeight: 1.55 }} dangerouslySetInnerHTML={{ __html: h(c) }} />)}</tr>)}</tbody>
              </table>
            </div>
          )}
          <Why html={p.adjust.why && h(p.adjust.why)} />
        </>
      )}
      {p.prep && (<><H sec="prep">{L("הכנה לפני הטיפול")}</H><Pairs rows={p.prep.cards} h={h} /><Why html={p.prep.why && h(p.prep.why)} /></>)}
      {p.equipment?.length > 0 && (<><H>{L("ציוד")}</H><List items={p.equipment} h={h} /></>)}
      {p.steps?.length > 0 && (
        <>
          <H sec="steps">{L("שלבי הטיפול")}</H>
          <ol style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 10 }}>
            {p.steps.map((s, i) => (
              <li key={i} style={{ border: "1px solid var(--line)", borderRadius: "var(--r-md)", padding: "10px 12px", background: "var(--surface)" }}>
                <p style={{ fontSize: "var(--t-md)", fontWeight: 700, color: "var(--ink)", margin: "0 0 4px" }}>{i + 1}. <span dangerouslySetInnerHTML={{ __html: h(s.title) }} /></p>
                <P html={h(s.text)} />
                {s.check && <p style={{ fontSize: "var(--t-sm)", color: "var(--ink-2)", margin: "4px 0 0", lineHeight: 1.6 }}><b>{L("בדיקה:")}</b> <span dangerouslySetInnerHTML={{ __html: h(s.check) }} /></p>}
                {s.stop && <p style={{ fontSize: "var(--t-sm)", color: "#9B3B33", margin: "4px 0 0", lineHeight: 1.6 }}><b>{L("עוצרים אם:")}</b> <span dangerouslySetInnerHTML={{ __html: h(s.stop) }} /></p>}
                <Why html={s.why && h(s.why)} />
              </li>
            ))}
          </ol>
        </>
      )}
      {p.after && (<><H sec="after">{L("הנחיות ללקוחה אחרי הטיפול")}</H><List items={p.after.items} h={h} /><Why html={p.after.why && h(p.after.why)} /></>)}
      {p.doctor && (<><H sec="doctor">{L("מתי לפנות לרופא")}</H><P html={h(p.doctor)} /></>)}
      {p.series && (<><H sec="more">{L("סדרה והתקדמות")}</H><Pairs rows={p.series.cards} h={h} /><Why html={p.series.why && h(p.series.why)} /></>)}
      {p.mistakes?.length > 0 && (<><H sec="mistakes">{L("טעויות נפוצות")}</H><Pairs rows={p.mistakes} h={h} /></>)}
      {p.say?.length > 0 && (<><H sec="say">{L("מה אומרים ללקוחה")}</H><Pairs rows={p.say} h={h} /></>)}
      {p.tip && (<><H>{L("טיפ מקצועי")}</H><P html={h(p.tip)} /></>)}
      {p.glossary?.length > 0 && (<><H>{L("מילון המונחים")}</H><Pairs rows={p.glossary} h={h} /></>)}
      <p style={{ fontSize: "var(--t-xs)", color: "var(--ink-3)", margin: "20px 0 0", lineHeight: 1.6 }}>{L("עוצמות וזמנים מדויקים תמיד לפי היצרן וההסמכה שלך.")}</p>
    </article>
  );
}

/** @param {{ full?: boolean, onClose?: () => void, onContact?: () => void, pc?: string, pcDeep?: string, pcTint?: string, pcGrad?: string, standalone?: boolean, extra?: import('react').ReactNode }} props */
export default function ProtocolBook512({ full: planFull, onClose, onContact, pc, pcDeep, pcTint, pcGrad, standalone = false, extra = null }) {
  const lang = getActiveLang();
  // `full` from the caller is her plan. Someone who also bought the book on its own (lib/bookSale.ts) opens everything: the server
  // says so once (/api/protocol-book/access), and only ever widens what the plan already gives.
  const [bought, setBought] = useState(false);
  const full = !!planFull || bought;
  useEffect(() => {
    if (planFull) return;
    let alive = true;
    fetch("/api/protocol-book/access", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (alive && j?.access === "full") setBought(true); })
      .catch(() => {});
    return () => { alive = false; };
  }, [planFull]);
  const [ed, setEd] = useState(editionFor(lang));
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState(null);
  const [state, setState] = useState({ status: "idle" }); // idle | loading | ok | locked | error
  const [lockedTap, setLockedTap] = useState(null);
  // The smart search (app/api/protocol-book/search): the question over the whole content, a moment after she stops typing.
  const [smart, setSmart] = useState({ q: "", status: "idle", hits: [] }); // idle | loading | ok | error
  useEffect(() => {
    const needle = q.trim();
    if (needle.length < 2) { setSmart({ q: "", status: "idle", hits: [] }); return; }
    let alive = true;
    const t = setTimeout(() => {
      setSmart((s) => ({ ...s, q: needle, status: "loading" }));
      fetch(`/api/protocol-book/search?ed=${ed}&q=${encodeURIComponent(needle)}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((j) => { if (alive) setSmart({ q: needle, status: "ok", hits: Array.isArray(j?.hits) ? j.hits : [] }); })
        .catch(() => { if (alive) setSmart({ q: needle, status: "error", hits: [] }); });
    }, 350);
    return () => { alive = false; clearTimeout(t); };
  }, [q, ed]);
  // Opened from a search answer: the protocol opens at the section that answered (contra, steps...).
  const [jump, setJump] = useState(null);
  useEffect(() => {
    if (!jump || state.status !== "ok") return;
    const el = document.querySelector(`[data-testid="book-protocol"] [data-sec="${jump}"]`);
    if (el) el.scrollIntoView({ block: "start" });
    setJump(null);
  }, [jump, state.status]);
  const byId = useMemo(() => new Map(INDEX.protocols.map((p) => [p.id, p])), []);

  const title = (p) => (ed !== "he" && p[ed]) || p.he;
  const chTitle = (c) => (ed !== "he" && c[ed]) || c.he;
  const isOpen = (id) => full || SAMPLE.has(id);

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return INDEX.chapters.map((c) => ({
      c,
      items: INDEX.protocols.filter((p) => p.ch === c.n && (!needle || `${p.n} ${p.he} ${p.en || ""} ${p.ar || ""}`.toLowerCase().includes(needle))),
    })).filter((g) => g.items.length > 0);
  }, [q]);
  const samples = useMemo(() => SAMPLE_IDS.map((id) => INDEX.protocols.find((p) => p.id === id)).filter(Boolean), []);

  useEffect(() => {
    if (!openId) return;
    let alive = true;
    setState({ status: "loading" });
    fetch(`/api/protocol-book/${encodeURIComponent(openId)}?ed=${ed}`, { cache: "no-store" })
      .then(async (r) => {
        if (!alive) return;
        if (r.status === 403) return setState({ status: "locked" });
        if (!r.ok) return setState({ status: "error" });
        const j = await r.json();
        if (alive) setState({ status: "ok", data: j });
      })
      .catch(() => alive && setState({ status: "error" }));
    return () => { alive = false; };
  }, [openId, ed]);

  // Back closes the protocol first, then the book; the phone's back gesture does the same.
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") { if (openId) setOpenId(null); else onClose?.(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openId, onClose]);

  const back = () => { if (openId) { setOpenId(null); setState({ status: "idle" }); } else onClose?.(); };
  const boxProps = { pc, pcDeep, pcTint, pcGrad, onContact };

  const row = (p, inSamples) => {
    const open = isOpen(p.id);
    return (
      <li key={(inSamples ? "s-" : "") + p.id}>
        <button type="button" data-testid={open ? "book-open-item" : "book-locked-item"} aria-label={open ? undefined : `${p.n} ${title(p)}, ${tr("נעול")}`}
          onClick={() => (open ? setOpenId(p.id) : setLockedTap(p.id))}
          style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, minHeight: 46, padding: "8px 12px", background: open ? "var(--surface)" : "transparent", border: `1px solid ${open ? "var(--line)" : "transparent"}`, borderRadius: "var(--r-sm)", cursor: "pointer", fontFamily: "inherit", textAlign: "start", color: open ? "var(--ink)" : "var(--ink-3)" }}>
          <span style={{ fontSize: "var(--t-xs)", minWidth: 34, color: "var(--ink-3)", fontVariantNumeric: "tabular-nums" }}>{p.n}</span>
          <span dir={ed === "en" && p.en ? "ltr" : "rtl"} style={{ flex: 1, fontSize: "var(--t-sm)", fontWeight: open ? 600 : 500, lineHeight: 1.45 }}>{title(p)}</span>
          {open ? (!full && <span style={{ fontSize: "var(--t-xs)", fontWeight: 700, color: pcDeep, background: pcTint, borderRadius: "var(--r-full)", padding: "2px 8px", whiteSpace: "nowrap" }}>{tr("פתוח")}</span>) : lockIcon}
        </button>
        {lockedTap === p.id && !inSamples && <div style={{ margin: "6px 0 8px" }}><ContinueBox {...boxProps} compact /></div>}
      </li>
    );
  };

  return (
    <div role={standalone ? undefined : "dialog"} aria-modal={standalone ? undefined : "true"} aria-label={tr("{0} פרוטוקולים", [BOOK_COUNT])} data-testid="protocol-book"
      style={standalone ? { minHeight: "100dvh", background: "var(--bg, var(--surface))" } : { position: "fixed", inset: 0, zIndex: 1500, background: "var(--bg, var(--surface))", overflowY: "auto", WebkitOverflowScrolling: "touch" }}>
      <style>{`.pb-term{border-bottom:1px dotted currentColor}.pb-form{font-weight:600;color:${pcDeep}}`}</style>
      <header style={{ position: "sticky", top: 0, zIndex: 2, background: "var(--surface)", borderBottom: "1px solid var(--line)", padding: "calc(8px + env(safe-area-inset-top, 0px)) 12px 8px", display: "flex", alignItems: "center", gap: 8 }}>
        {(openId || !standalone) ? (
          <button type="button" onClick={back} aria-label={openId ? tr("חזרה לרשימה") : tr("סגירה")} data-testid="book-back"
            style={{ minWidth: 44, minHeight: 44, background: "none", border: "none", fontSize: 22, color: "var(--ink)", cursor: "pointer" }}>{openId ? "‹" : "✕"}</button>
        ) : <span style={{ width: 8 }} aria-hidden="true" />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <p className="serif" style={{ fontSize: "var(--t-lg)", fontWeight: 600, color: "var(--ink)", margin: 0 }}>{tr("{0} פרוטוקולים", [BOOK_COUNT])}</p>
          <p style={{ fontSize: "var(--t-xs)", color: "var(--ink-3)", margin: 0 }}>{tr("מהאבחון ועד התוצאה")}</p>
        </div>
        <div role="group" aria-label={tr("שפת הספר")} style={{ display: "flex", border: "1px solid var(--line)", borderRadius: "var(--r-full)", overflow: "hidden" }}>
          {[["he", "עברית"], ["ar", "العربية"], ["en", "English"]].map(([k, label]) => (
            <button key={k} type="button" onClick={() => setEd(k)} aria-pressed={ed === k} data-testid={`book-ed-${k}`}
              style={{ minHeight: 36, padding: "0 10px", border: "none", background: ed === k ? pcTint : "transparent", color: ed === k ? pcDeep : "var(--ink-2)", fontWeight: ed === k ? 700 : 500, fontSize: "var(--t-xs)", cursor: "pointer", fontFamily: "inherit" }}>{label}</button>
          ))}
        </div>
      </header>

      <div style={{ maxWidth: 760, margin: "0 auto", padding: "14px 14px calc(40px + env(safe-area-inset-bottom, 0px))" }}>
        {openId ? (
          state.status === "ok" ? <ProtocolView data={state.data} ed={state.data.edition || ed} />
            : state.status === "locked" ? <ContinueBox {...boxProps} />
            : state.status === "error" ? <p style={{ color: "var(--ink-2)", fontSize: "var(--t-sm)" }}>{tr("לא הצלחנו לפתוח את הפרוטוקול. אפשר לנסות שוב בעוד רגע.")}</p>
            : <p style={{ color: "var(--ink-3)", fontSize: "var(--t-sm)" }} aria-live="polite">{tr("פותחת את הפרוטוקול…")}</p>
        ) : (
          <>
            <section data-testid="book-intro" style={{ background: "var(--surface)", border: "1px solid var(--line)", borderRadius: "var(--r-lg)", padding: "14px 16px", marginBottom: 16 }}>
              <h3 className="serif" style={{ fontSize: "var(--t-lg)", fontWeight: 600, color: "var(--ink)", margin: "0 0 6px" }}>{tr("מה יש בספר?")}</h3>
              <p style={{ fontSize: "var(--t-sm)", color: "var(--ink-2)", lineHeight: 1.7, margin: "0 0 6px" }}>
                {tr("{0} פרוטוקולי טיפול מקצועיים, מהאבחון ועד התוצאה: למי הטיפול מתאים, מתי לא לטפל, שלב אחרי שלב, ומה אומרים ללקוחה.", [BOOK_COUNT])}
              </p>
              <p style={{ fontSize: "var(--t-sm)", color: "var(--ink-2)", lineHeight: 1.7, margin: "0 0 6px" }}>
                <b style={{ color: "var(--ink)" }}>{tr("איך משתמשים:")}</b> {tr("כותבים בחיפוש שם של טיפול או שאלה, כמו ״פילינג בהריון״ או ״שעווה וסוכרת״, והחיפוש עובר על כל התוכן של הפרוטוקולים. אפשר גם לגלול לפי הפרקים.")}
              </p>
              <p style={{ fontSize: "var(--t-sm)", color: pcDeep, fontWeight: 600, lineHeight: 1.7, margin: 0 }}>
                {full
                  ? tr("כל {0} הפרוטוקולים פתוחים לך.", [BOOK_COUNT])
                  : tr("בחודש הניסיון פתוחים לך {0} פרוטוקולים לדוגמה. כשממשיכים עם Kalmea נפתחים כל {1}.", [SAMPLE_IDS.length, BOOK_COUNT])}
              </p>
            </section>
            {full && <PdfDownload ed={ed} pcDeep={pcDeep} pcTint={pcTint} pc={pc} />}
            {extra}
            {!full && (
              <section style={{ marginBottom: 18 }}>
                <ContinueBox {...boxProps} />
                <h3 className="serif" style={{ fontSize: "var(--t-lg)", fontWeight: 600, color: "var(--ink)", margin: "18px 0 8px" }}>{tr("פתוחים לך עכשיו")}</h3>
                <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>{samples.map((p) => row(p, true))}</ul>
              </section>
            )}
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("טיפול או שאלה, למשל: פילינג בהריון")} aria-label={tr("חיפוש בספר: שם טיפול או שאלה")} data-testid="book-search"
              style={{ width: "100%", minHeight: 44, border: "1px solid var(--line-2)", borderRadius: "var(--r-sm)", padding: "0 12px", fontSize: 16, fontFamily: "inherit", background: "var(--surface)", color: "var(--ink)", marginBottom: 6 }} />
            {/* Example questions (owner approval 2026-12-22): a first visit sees at once that she can ask, not only type a name.
                Each one is checked against the real book in test-protocol-search.ts. */}
            {!q.trim() && (
              <div data-testid="book-suggest" style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "4px 0 8px", alignItems: "center" }}>
                <span style={{ fontSize: "var(--t-xs)", color: "var(--ink-3)" }}>{tr("למשל:")}</span>
                {[tr("פילינג בהריון"), tr("שעווה וסוכרת"), tr("רואקוטן"), tr("עור כהה ורטינול"), tr("רוזציאה")].map((x) => (
                  <button key={x} type="button" className="k-chip" onClick={() => setQ(x)} data-testid="book-suggest-item"
                    style={{ minHeight: 34, padding: "4px 12px", borderRadius: "var(--r-full)", border: `1px solid ${pc}66`, background: pcTint, color: pcDeep, fontSize: "var(--t-xs)", fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>{x}</button>
                ))}
              </div>
            )}
            {smart.status === "loading" && smart.hits.length === 0 && <p aria-live="polite" style={{ color: "var(--ink-3)", fontSize: "var(--t-sm)", margin: "6px 0" }}>{tr("מחפשת בתוך הפרוטוקולים…")}</p>}
            {smart.hits.length > 0 && q.trim().length >= 2 && (
              <section data-testid="book-smart" aria-live="polite" style={{ margin: "10px 0 4px" }}>
                <h3 className="serif" style={{ fontSize: "var(--t-md)", fontWeight: 600, color: pcDeep, margin: "0 0 6px" }}>{tr("נמצא בתוך הפרוטוקולים")}</h3>
                <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                  {smart.hits.map((h) => {
                    const p = byId.get(h.id);
                    if (!p) return null;
                    const open = isOpen(p.id);
                    return (
                      <li key={"q-" + h.id}>
                        <button type="button" data-testid="book-smart-item" onClick={() => { if (!open) return setLockedTap("q-" + p.id); setJump(h.sec === "title" || h.sec === "glance" ? null : h.sec); setOpenId(p.id); }}
                          style={{ width: "100%", display: "flex", flexDirection: "column", alignItems: "stretch", gap: 3, padding: "9px 12px", background: open ? "var(--surface)" : "transparent", border: "1px solid var(--line)", borderRadius: "var(--r-sm)", cursor: "pointer", fontFamily: "inherit", textAlign: "start", color: open ? "var(--ink)" : "var(--ink-3)" }}>
                          <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <span style={{ fontSize: "var(--t-xs)", minWidth: 34, color: "var(--ink-3)", fontVariantNumeric: "tabular-nums" }}>{p.n}</span>
                            <span dir={ed === "en" && p.en ? "ltr" : "rtl"} style={{ flex: 1, fontSize: "var(--t-sm)", fontWeight: 600, lineHeight: 1.45 }}>{title(p)}</span>
                            {!open && lockIcon}
                          </span>
                          {h.sec !== "title" && <span style={{ fontSize: "var(--t-xs)", fontWeight: 700, color: pcDeep }}>{SECTION_LABEL()[h.sec] || ""}</span>}
                          {h.snippet && <span dir={ed === "en" ? "ltr" : "rtl"} style={{ fontSize: "var(--t-xs)", color: "var(--ink-2)", lineHeight: 1.6 }}>{h.snippet}</span>}
                        </button>
                        {lockedTap === "q-" + p.id && <div style={{ margin: "6px 0 8px" }}><ContinueBox {...boxProps} compact /></div>}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            {groups.length > 0 && smart.hits.length > 0 && q.trim().length >= 2 && <h3 className="serif" style={{ fontSize: "var(--t-md)", fontWeight: 600, color: pcDeep, margin: "18px 0 0" }}>{tr("בשם הפרוטוקול")}</h3>}
            {groups.length === 0 && smart.hits.length === 0 && smart.status !== "loading" && <p style={{ color: "var(--ink-3)", fontSize: "var(--t-sm)" }}>{tr("לא מצאנו. אפשר לנסות מילה אחרת, למשל שם הטיפול או מצב העור.")}</p>}
            {groups.map(({ c, items }) => (
              <section key={c.n}>
                <h3 className="serif" dir={ed === "en" && c.en ? "ltr" : "rtl"} style={{ fontSize: "var(--t-md)", fontWeight: 600, color: pcDeep, margin: "18px 0 6px" }}>{c.n}. {chTitle(c)}</h3>
                <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 4 }}>{items.map((p) => row(p, false))}</ul>
              </section>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
