"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import Icon from "./Icon";
import Spinner from "./Spinner";
import { supabase } from "./supabase";
import { resizeImage, IMAGE_PRESETS, MAX_SOURCE_BYTES, TOO_LARGE_SOURCE_HE, notUploadable } from "@/lib/imageResize";
import { PUBLIC_BUCKET, PRIVATE_BUCKET } from "@/lib/clientImages";
import { consentComplete, publishBlockers, resultWriteErrorHe } from "@/lib/results";
import { STUCK_HE, SAVE_FAILED_HE } from "@/lib/errorCopy";
import { tr, trv, uiDir } from "@/lib/i18n/tr";

// ============================================================
// SETTINGS -> BRANDING -> TREATMENT RESULTS
//
// Client photos for the public page. Unlike the rest of the branding tab this
// does NOT ride on the page's Save button: each result is its own database row
// (treatment_results) with its own consent record, and saves the moment she
// presses its own button. Keeping the consent record out of settings.branding
// is deliberate - branding is served whole to every visitor of her page.
//
// The rule "no publishing without consent" is enforced by the database; the
// form mirrors it (lib/results.consentComplete) so the button can say what is
// missing instead of failing.
//
// Where the photos live (2026-11-16 audit): a new photo goes to the PRIVATE bucket first and is stored as a bare path
// ("<tenant>/results/…"), shown here through a short-lived signed link. It moves to the public bucket only when the result is
// saved with its consent record complete (that is when her page or the client's own page may show it). Before that, a client's
// face is never at a public address. Results saved before this keep their public URLs. Showing, moving and removing go through
// /api/results/photo: the storage policies do not let the browser read back or delete these objects.
// ============================================================

const isPrivateRef = (v) => !!v && !/^https?:\/\//i.test(String(v));
const photoApi = async (action, paths, extra = {}) => {
  try {
    const res = await fetch("/api/results/photo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, paths, ...extra }) });
    return await res.json();
  } catch { return { success: false }; }
};

// A result photo: a public URL as is, a private path through a signed link.
function ResultImg({ src, style }) {
  const [url, setUrl] = useState(isPrivateRef(src) ? "" : src);
  useEffect(() => {
    if (!isPrivateRef(src)) { setUrl(src); return; }
    let alive = true;
    setUrl("");
    photoApi("sign", [src]).then((d) => { if (alive && d?.urls?.[src]) setUrl(d.urls[src]); });
    return () => { alive = false; };
  }, [src]);
  return url ? <img src={url} alt="" style={style} /> : <span style={{ ...style, display: "block", background: "var(--line)" }} />;
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const blank = () => ({
  id: null, clientId: "", hadClient: false, serviceId: "", serviceName: "", beforeUrl: "", afterUrl: "", caption: "", sessions: "",
  consentName: "", consentGivenOn: today(), consentConfirmed: false, published: false,
});
const fromRow = (r) => ({
  id: r.id, clientId: r.client_id || "", hadClient: !!r.client_id, serviceId: r.service_id || "", serviceName: r.service_name || "", beforeUrl: r.before_url || "", afterUrl: r.after_url || "",
  caption: r.caption || "", sessions: r.sessions ? String(r.sessions) : "",
  consentName: r.consent_name || "", consentGivenOn: r.consent_given_on || today(), consentConfirmed: !!r.consent_confirmed, published: !!r.published,
});

const lbl = { fontSize: "var(--t-sm)", color: "var(--ink-3)", fontWeight: 600, marginBottom: 5 };
const inp = { width: "100%", border: "1px solid var(--line-2)", borderRadius: "var(--r-sm)", padding: "9px 12px", fontSize: "var(--t-sm)", fontFamily: "inherit", outline: "none", direction: uiDir(), background: "var(--surface)" };
const hint = { fontSize: "var(--t-xs)", color: "var(--ink-3)", lineHeight: 1.5, margin: 0 };

export default function ResultsManager({ tenantId, services }) {
  const [rows, setRows] = useState(null); // null = loading
  const [loadError, setLoadError] = useState("");
  const [draft, setDraft] = useState(null); // the form, or null
  const [busy, setBusy] = useState(""); // "save" | "up:before" | "up:after" | row id
  const [msg, setMsg] = useState("");
  const [clients, setClients] = useState([]); // { id, name }: to say whose photo it is (a client's own results page shows only hers)

  const apply = useCallback(({ data, error }) => {
    if (error) {
      setRows([]);
      // 42P01 / PGRST205: the migration has not been run yet.
      setLoadError(/does not exist|schema cache|42P01|PGRST205/i.test(`${error.code} ${error.message}`)
        ? tr("הטבלה של התוצאות עדיין לא נוצרה במסד הנתונים (add_treatment_results.sql). עד שתורץ אי אפשר לשמור תוצאות.")
        : tr("לא הצלחנו לטעון את התוצאות עכשיו, והן שמורות. נסי לרענן."));
      return;
    }
    setLoadError("");
    setRows(data || []);
  }, []);
  const fetchRows = () => supabase.from("treatment_results").select("*").order("created_at", { ascending: false });
  const load = async () => apply(await fetchRows());
  useEffect(() => {
    let alive = true;
    (async () => { const res = await fetchRows(); if (alive) apply(res); })();
    return () => { alive = false; };
  }, [apply]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data } = await supabase.from("clients").select("id, name").order("name").limit(1500);
      if (alive && Array.isArray(data)) setClients(data);
    })();
    return () => { alive = false; };
  }, []);
  const clientName = (id) => (clients.find((c) => String(c.id) === String(id)) || {}).name || "";

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }));

  // The storage path of a photo this screen uploaded (…/object/public/<bucket>/<path>, or a private bare path), or "" for any
  // other value: only our own files under this business's results folder are ever removed.
  const ownPath = (url) => {
    const m = String(url || "").match(new RegExp(`/object/public/${PUBLIC_BUCKET}/(.+)$`));
    const p = isPrivateRef(url) ? String(url) : m ? decodeURIComponent(m[1].split("?")[0]) : "";
    return tenantId && p.startsWith(`${tenantId}/results/`) ? p : "";
  };
  // Best-effort: a file that stays behind is the old behaviour, never an error she has to deal with.
  const dropFiles = async (urls) => {
    const own = urls.filter((u) => ownPath(u));
    for (const [bucket, list] of [["private", own.filter(isPrivateRef)], ["public", own.filter((u) => !isPrivateRef(u))]]) {
      const paths = [...new Set(list.map(ownPath))];
      if (paths.length) await photoApi("remove", paths, { bucket });
    }
  };
  // Consent is complete: a private photo moves to the public bucket (same name), and the private copy goes. Returns the public
  // URL, the value unchanged when it was already public, or "" when the move failed (the result is then not saved).
  const toPublic = async (v) => {
    if (!isPrivateRef(v)) return v;
    const d = await photoApi("publish", [v]);
    return (d?.success && d.urls?.[v]) || "";
  };
  // Photos uploaded in THIS draft and not saved yet: removed if she cancels, or replaced before saving.
  const unsaved = useRef(new Set());

  // A different photo is a different consent question: the confirmation was
  // for the photos she was looking at when she ticked it.
  const setPhoto = (side, url) => {
    const prev = draft ? (side === "before" ? draft.beforeUrl : draft.afterUrl) : "";
    // A photo replaced before it was ever saved goes now; one already on a saved result goes when the new one is saved.
    if (prev && unsaved.current.has(prev)) { unsaved.current.delete(prev); dropFiles([prev]); }
    unsaved.current.add(url);
    set({ [side === "before" ? "beforeUrl" : "afterUrl"]: url, consentConfirmed: false, published: false });
  };

  const upload = async (side, file) => {
    if (!file) return;
    if (!/^image\//.test(file.type || "")) { setMsg(tr("קובץ תמונה בלבד")); return; }
    if (file.size > MAX_SOURCE_BYTES) { setMsg(TOO_LARGE_SOURCE_HE); return; }
    if (!tenantId) { setMsg(STUCK_HE); return; }
    setMsg(""); setBusy("up:" + side);
    try {
      const blob = await resizeImage(file, IMAGE_PRESETS.gallery);
      const why = notUploadable(blob);
      if (why) { setMsg(why); return; }
      // A random name, and the PRIVATE bucket until her consent record is complete (see the header).
      const path = `${tenantId}/results/${side}_${crypto.randomUUID()}.jpg`;
      const { error } = await supabase.storage.from(PRIVATE_BUCKET).upload(path, blob, { contentType: blob.type || "image/jpeg" });
      if (error) { setMsg(tr("לא הצלחנו להעלות את התמונה. נסי שוב בעוד רגע.")); return; }
      setPhoto(side, path);
    } finally { setBusy(""); }
  };

  const pickService = (value) => {
    if (value === "__other") return set({ serviceId: "", serviceName: "" });
    const s = services.find((x) => String(x.id) === value);
    set(s ? { serviceId: String(s.id), serviceName: s.name } : {});
  };

  const save = async (publish) => {
    if (!draft) return;
    setMsg("");
    if (!String(draft.afterUrl).trim()) { setMsg(tr("צריך לפחות תמונת אחרי")); return; }
    if (publish && publishBlockers(draft).length) { setMsg("חסר: " + publishBlockers(draft).join(", ")); return; }
    const sessions = parseInt(draft.sessions, 10);
    let beforeUrl = draft.beforeUrl.trim(), afterUrl = draft.afterUrl.trim();
    if (consentComplete(draft) && (isPrivateRef(beforeUrl) || isPrivateRef(afterUrl))) {
      setBusy("save");
      const [b, a] = await Promise.all([beforeUrl ? toPublic(beforeUrl) : "", toPublic(afterUrl)]);
      setBusy("");
      if ((beforeUrl && !b) || !a) { setMsg(tr("לא הצלחנו להכין את התמונות לפרסום. נסי שוב בעוד רגע.")); return; }
      // The photos moved: the draft now points at the public copies, and the private ones are already gone.
      for (const v of [beforeUrl, afterUrl]) unsaved.current.delete(v);
      for (const v of [b, a]) if (v) unsaved.current.add(v);
      beforeUrl = b; afterUrl = a;
      set({ beforeUrl: b, afterUrl: a });
    }
    const payload = {
      service_id: draft.serviceId || null,
      service_name: draft.serviceName.trim(),
      before_url: beforeUrl || null,
      after_url: afterUrl,
      caption: draft.caption.trim().slice(0, 140),
      sessions: Number.isInteger(sessions) && sessions > 0 && sessions < 100 ? sessions : null,
      consent_name: draft.consentName.trim(),
      consent_given_on: draft.consentGivenOn || null,
      consent_confirmed: draft.consentConfirmed === true,
      published: publish && consentComplete(draft),
    };
    // Only sent when it is set (or was), so saving a result keeps working before add_client_pages.sql has added the column.
    if (draft.clientId || draft.hadClient) payload.client_id = draft.clientId || null;
    setBusy("save");
    try {
      const q = draft.id
        ? supabase.from("treatment_results").update(payload).eq("id", draft.id)
        : supabase.from("treatment_results").insert({ ...payload, tenant_id: tenantId });
      const { error } = await q;
      if (!error) {
        const before = draft.id ? (rows || []).find((x) => x.id === draft.id) : null;
        const kept = [payload.before_url, payload.after_url];
        const stale = [...(before ? [before.before_url, before.after_url] : []), ...unsaved.current].filter((u) => u && !kept.includes(u));
        unsaved.current = new Set();
        dropFiles(stale);
      }
      if (error) { setMsg(/client_id|42703|PGRST204/i.test(`${error.code} ${error.message}`) ? tr("אי אפשר עדיין לשייך תמונה ללקוחה: חסר עדכון במסד הנתונים (kalmea-sql-client-pages.txt). אפשר לשמור בלי לבחור לקוחה.") : resultWriteErrorHe(error)); return; }
      setDraft(null);
      await load();
    } finally { setBusy(""); }
  };

  const togglePublish = async (r) => {
    setMsg(""); setBusy(r.id);
    try {
      const { error } = await supabase.from("treatment_results").update({ published: !r.published }).eq("id", r.id);
      // The reason the database gave; the consent message only when the consent check refused it (an unpublish can never hit that check).
      if (error) setMsg(resultWriteErrorHe(error));
      await load();
    } finally { setBusy(""); }
  };

  const remove = async (r) => {
    if (!window.confirm(tr("למחוק את התוצאה הזו ואת רישום ההסכמה שלה?"))) return;
    setBusy(r.id);
    try {
      const { error } = await supabase.from("treatment_results").delete().eq("id", r.id);
      if (!error) dropFiles([r.before_url, r.after_url]); // the photos go with the result and its consent record
      if (error) { const why = resultWriteErrorHe(error); setMsg(why === SAVE_FAILED_HE ? tr("המחיקה נכשלה. התוצאה עדיין שמורה, נסי שוב בעוד רגע.") : why); }
      await load();
    } finally { setBusy(""); }
  };

  const blockers = draft ? publishBlockers(draft) : [];
  const svcValue = draft ? (draft.serviceId && services.some((s) => String(s.id) === draft.serviceId) ? draft.serviceId : "__other") : "";
  const photoBox = (side, url, label) => (
    <label style={{ flex: 1, textAlign: "center", cursor: "pointer", fontSize: "var(--t-xs)", color: "var(--ink-3)" }}>
      {url
        ? <ResultImg src={url} style={{ width: "100%", aspectRatio: "3 / 4", objectFit: "cover", borderRadius: "var(--r-xs)", display: "block", marginBottom: 4 }} />
        : <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "100%", aspectRatio: "3 / 4", border: "1.5px dashed var(--line-2)", borderRadius: "var(--r-xs)", marginBottom: 4, color: "var(--action-text)", fontWeight: 600 }}>
            {busy === "up:" + side ? <Spinner inline label={tr("מעלה")} /> : "+"}
          </span>}
      {trv(label)}
      <input type="file" accept="image/*" disabled={!!busy} style={{ display: "none" }} onChange={(e) => { upload(side, e.target.files?.[0]); e.target.value = ""; }} />
    </label>
  );

  return (
    <div style={{ borderTop: "1px solid var(--line)", paddingTop: 12 }}>
      <p style={{ fontSize: "var(--t-sm)", color: "var(--ink)", fontWeight: 700, marginBottom: 2 }}><Icon name="image" size={14} /> {tr("תוצאות אמיתיות")}</p>
      <p style={{ ...hint, fontSize: "var(--t-sm)", marginBottom: 10 }}>
        {tr("תמונות של לקוחות, לפי טיפול. מופיעות בדף שלך בחלק \"תוצאות אמיתיות\", וגם בכרטיס הטיפול. אפשר זוג לפני ואחרי או תמונת אחרי בלבד. כל תמונה נשמרת עם רישום הסכמה, ואי אפשר לפרסם אותה בלעדיו. כאן השמירה מיידית, לא בכפתור השמירה של העמוד.")}
      </p>

      {loadError && <p style={{ ...hint, color: "var(--danger)", marginBottom: 8 }}>{loadError}</p>}
      {msg && <p style={{ ...hint, color: "var(--danger)", marginBottom: 8 }}>{trv(msg)}</p>}

      {rows === null && <Spinner inline label={tr("טוענת")} />}

      {/* Empty state (map 2026-12-28 round 4): what this is for, and that the section appears on her page with the first one. */}
      {rows && rows.length === 0 && !draft && !loadError && (
        <div data-testid="results-empty" style={{ textAlign: "center", padding: "14px 12px", marginBottom: 8, border: "1px solid var(--line)", borderRadius: "var(--r-sm)", background: "var(--surface)" }}>
          <p style={{ fontSize: "var(--t-md)", fontWeight: 700, color: "var(--ink)", margin: "0 0 4px" }}>{tr("עוד אין תוצאות")}</p>
          <p style={{ ...hint, margin: 0 }}>{tr("תמונת אחרי אחת עם הסכמת הלקוחה מספיקה. עם הפרסום הראשון, החלק \"תוצאות אמיתיות\" יופיע בדף שלך.")}</p>
        </div>
      )}

      {rows && rows.length > 0 && !draft && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 8 }}>
          {rows.map((r) => (
            <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", border: "1px solid var(--line)", borderRadius: "var(--r-sm)", background: "var(--surface-2)" }}>
              <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                {r.before_url && <ResultImg src={r.before_url} style={{ width: 40, height: 52, objectFit: "cover", borderRadius: "var(--r-xs)" }} />}
                <ResultImg src={r.after_url} style={{ width: 40, height: 52, objectFit: "cover", borderRadius: "var(--r-xs)" }} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: "var(--t-md)", color: "var(--ink)", fontWeight: 600, margin: 0 }}>{r.service_name || tr("ללא טיפול")}</p>
                <p style={{ ...hint, color: r.published ? "var(--action-text)" : "var(--ink-3)" }}>
                  {r.published ? tr("מפורסם") : consentComplete(fromRow(r)) ? tr("טיוטה") : tr("טיוטה, חסרה הסכמה")}
                  {r.sessions ? tr(" · {0} טיפולים", [r.sessions]) : ""}
                  {r.client_id && clientName(r.client_id) ? ` · ${clientName(r.client_id)}` : ""}
                </p>
              </div>
              <button disabled={!!busy || (!r.published && !consentComplete(fromRow(r)))} onClick={() => togglePublish(r)}
                style={{ background: "none", border: "none", minHeight: 40, padding: "0 6px", color: "var(--action-text)", fontSize: "var(--t-sm)", fontWeight: 600, fontFamily: "inherit", textDecoration: "underline", opacity: (!r.published && !consentComplete(fromRow(r))) ? 0.4 : 1, cursor: (!r.published && !consentComplete(fromRow(r))) ? "not-allowed" : "pointer" }}>
                {r.published ? tr("הסרה מהדף") : tr("פרסום")}
              </button>
              <button disabled={!!busy} onClick={() => { dropFiles([...unsaved.current]); unsaved.current = new Set(); setMsg(""); setDraft(fromRow(r)); }}
                style={{ background: "none", border: "none", minHeight: 40, padding: "0 6px", color: "var(--ink-2)", fontSize: "var(--t-sm)", cursor: "pointer", fontFamily: "inherit", textDecoration: "underline" }}>{tr("עריכה")}</button>
              <button disabled={!!busy} onClick={() => remove(r)} aria-label={tr("מחיקה")}
                style={{ background: "none", border: "none", color: "var(--ink-3)", fontSize: "var(--t-lg)", cursor: "pointer", minWidth: 40, minHeight: 40, padding: 0 }}>×</button>
            </div>
          ))}
        </div>
      )}

      {draft && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: 12, border: "1px solid var(--line-2)", borderRadius: "var(--r-md)", background: "var(--surface-2)" }}>
          <div>
            <p style={lbl}>{tr("הטיפול")}</p>
            <select value={svcValue} onChange={(e) => pickService(e.target.value)} style={inp}>
              <option value="__other">{draft.serviceName && svcValue === "__other" ? draft.serviceName : tr("בחרי טיפול…")}</option>
              {services.map((s) => <option key={s.id} value={String(s.id)}>{s.name}</option>)}
            </select>
          </div>

          <div>
            <p style={lbl}>{tr("הלקוחה (לדף האישי שלה, לא חובה)")}</p>
            <select value={draft.clientId} onChange={(e) => set({ clientId: e.target.value })} style={inp} data-testid="result-client">
              <option value="">{tr("לא משויכת ללקוחה")}</option>
              {clients.map((c) => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
            </select>
            <p style={{ ...hint, marginTop: 4 }}>{tr("אם תבחרי לקוחה, התמונה תופיע גם בדף האישי ששולחים לה, ורק בו, ורק אחרי שההסכמה מתועדת.")}</p>
          </div>

          <div>
            <p style={lbl}>{tr("תמונות")}</p>
            <div style={{ display: "flex", gap: 8 }}>
              {photoBox("before", draft.beforeUrl, "לפני (לא חובה)")}
              {photoBox("after", draft.afterUrl, "אחרי")}
            </div>
            {draft.beforeUrl && <button onClick={() => setPhoto("before", "")} style={{ background: "none", border: "none", color: "var(--ink-3)", fontSize: "var(--t-xs)", cursor: "pointer", fontFamily: "inherit", textDecoration: "underline", marginTop: 4 }}>{tr("הסרת תמונת ה\"לפני\"")}</button>}
          </div>

          <div>
            <p style={lbl}>{tr("שורה קצרה על התוצאה (לא חובה)")}</p>
            <input value={draft.caption} maxLength={140} onChange={(e) => set({ caption: e.target.value })} placeholder={tr("למשל: אחרי 6 שבועות של טיפול")} style={inp} />
          </div>
          <div>
            <p style={lbl}>{tr("כמה טיפולים (לא חובה)")}</p>
            <input value={draft.sessions} inputMode="numeric" onChange={(e) => set({ sessions: e.target.value.replace(/\D/g, "").slice(0, 2) })} placeholder={tr("למשל: 4")} style={{ ...inp, maxWidth: 120 }} />
          </div>

          {/* CONSENT - its own box, because it is a different kind of field: it
              is a record, it is never shown on the page, and it gates publishing. */}
          <div style={{ padding: 12, border: "1px solid var(--line-2)", borderRadius: "var(--r-sm)", background: "var(--surface)", display: "flex", flexDirection: "column", gap: 10 }}>
            <p style={{ fontSize: "var(--t-sm)", fontWeight: 700, color: "var(--ink)", margin: 0 }}>{tr("הסכמת הלקוחה")}</p>
            <p style={hint}>{tr("מה שנרשם כאן נשמר אצלך בלבד ולא מופיע בדף. ברגע שהכול מלא אפשר לפרסם.")}</p>
            <div>
              <p style={lbl}>{tr("מי הסכימה")}</p>
              <input value={draft.consentName} onChange={(e) => set({ consentName: e.target.value, consentConfirmed: false, published: false })} style={inp} />
            </div>
            <div>
              <p style={lbl}>{tr("מתי היא הסכימה")}</p>
              <input type="date" value={draft.consentGivenOn} max={today()} onChange={(e) => set({ consentGivenOn: e.target.value })} style={{ ...inp, maxWidth: 190, direction: "ltr" }} />
            </div>
            <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer" }}>
              <input type="checkbox" checked={draft.consentConfirmed} onChange={(e) => set({ consentConfirmed: e.target.checked })}
                style={{ width: 20, height: 20, marginTop: 2, flexShrink: 0, accentColor: "var(--action)" }} />
              <span style={{ fontSize: "var(--t-sm)", color: "var(--ink)", lineHeight: 1.6 }}>
                {tr("הלקוחה ידעה והסכימה שאפרסם את התמונות האלה בדף העסק שלי.")}
              </span>
            </label>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button disabled={!!busy || blockers.length > 0} onClick={() => save(true)} className="primary-btn"
              style={{ flex: 1, minWidth: 140, minHeight: 44, background: "var(--action)", color: "var(--action-contrast)", borderRadius: "var(--r-sm)", padding: "9px 14px", fontSize: "var(--t-sm)", opacity: blockers.length ? 0.5 : 1 }}>
              {busy === "save" ? <Spinner inline label={tr("שומרת")} /> : tr("שמירה ופרסום")}
            </button>
            <button disabled={!!busy} onClick={() => save(false)}
              style={{ flex: 1, minWidth: 120, minHeight: 44, background: "var(--surface)", color: "var(--action-text)", border: "1px solid var(--line-2)", borderRadius: "var(--r-sm)", padding: "9px 14px", fontSize: "var(--t-sm)", fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>
              {tr("שמירה כטיוטה")}
            </button>
            <button disabled={!!busy} onClick={() => { dropFiles([...unsaved.current]); unsaved.current = new Set(); setDraft(null); setMsg(""); }}
              style={{ background: "none", border: "none", minHeight: 44, padding: "0 10px", color: "var(--ink-2)", fontSize: "var(--t-sm)", cursor: "pointer", fontFamily: "inherit" }}>{tr("ביטול")}</button>
          </div>
          {blockers.length > 0 && <p style={hint}>{tr("כדי לפרסם חסר:")} {blockers.join(", ")}.</p>}
        </div>
      )}

      {!draft && !loadError && (
        <button onClick={() => { dropFiles([...unsaved.current]); unsaved.current = new Set(); setMsg(""); setDraft(blank()); }}
          style={{ display: "block", width: "100%", border: "1.5px dashed var(--line-2)", borderRadius: "var(--r-sm)", padding: 12, textAlign: "center", cursor: "pointer", fontSize: "var(--t-sm)", fontWeight: 600, minHeight: 44, color: "var(--action-text)", background: "var(--surface-2)", fontFamily: "inherit" }}>
          {tr("+ הוספת תוצאה")}
        </button>
      )}
    </div>
  );
}
