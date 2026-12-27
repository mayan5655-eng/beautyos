"use client";

// app/landing/WaLeadForm.tsx
//
// "Prefer to talk? Leave your number and I'll get back to you on WhatsApp" (owner, 2026-12-23). A quiet link under the main
// button that opens two fields: name and mobile. Posts to app/api/site-lead, which saves it with Kalmea's other leads and
// tells the owner. On the homepage (/, /ar, /en) under the hero buttons, and under the sign-up form.
// Counted in the funnel (lib/funnel.ts): wa_lead_open when it opens, wa_lead_ok when the server took it; and the Meta
// Pixel's Lead event (lib/metaPixel.ts, off unless the pixel is set), the same event the calculator sends.

import { useState } from "react";
import { siteTrFor } from "@/lib/i18n/siteTr";
import { trackFunnel } from "@/lib/funnel";
import { trackLead } from "@/lib/metaPixel";

type Lang = "he" | "ar" | "en";

export default function WaLeadForm({ lang = "he", where = "home", tone = "light" }: { lang?: Lang; where?: "home" | "signup"; tone?: "light" | "dark" }) {
  const tr = siteTrFor(lang);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const ink = tone === "dark" ? "#1F3A30" : "#fff";
  const fieldStyle: React.CSSProperties = {
    width: "100%", boxSizing: "border-box", padding: "12px 14px", borderRadius: 12, border: "1px solid rgba(31,58,48,.25)",
    background: "#FBF8F1", color: "#1F3A30", fontSize: 16, fontFamily: "inherit",
  };

  if (done) {
    return (
      <p role="status" data-testid={`walead-done-${where}`} style={{ margin: "14px 0 0", color: ink, fontSize: 16, lineHeight: 1.5 }}>
        {tr("תודה! אחזור אלייך בוואטסאפ בהקדם 🌸")}
      </p>
    );
  }

  if (!open) {
    return (
      <p style={{ margin: "14px 0 0" }}>
        <button
          type="button"
          data-testid={`walead-open-${where}`}
          onClick={() => { setOpen(true); trackFunnel("wa_lead_open", { lang, detail: where }); }}
          // A real button, not an underlined line (owner, 2026-12-27): in its first four days 78 visitors and not one opened it.
          style={{ display: "inline-flex", alignItems: "center", gap: 8, background: tone === "dark" ? "#FBF8F1" : "rgba(251,248,241,.14)", border: `1.5px solid ${tone === "dark" ? "rgba(31,58,48,.35)" : "rgba(251,248,241,.75)"}`, borderRadius: 999, padding: "11px 20px", color: ink, fontSize: 15.5, fontWeight: 600, lineHeight: 1.35, cursor: "pointer", fontFamily: "inherit", textAlign: "start" }}
        >
          <span aria-hidden="true">💬</span>{tr("מעדיפה שנדבר? השאירי מספר ואחזור אלייך בוואטסאפ")}
        </button>
      </p>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/site-lead", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name, phone, lang, where, website }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        trackFunnel("wa_lead_ok", { lang, detail: where });
        trackLead();
        setDone(true);
      } else {
        setError(data?.error || tr("משהו נתקע אצלנו. נסי שוב בעוד רגע."));
      }
    } catch {
      setError(tr("משהו נתקע אצלנו. נסי שוב בעוד רגע."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      data-testid={`walead-form-${where}`}
      style={{ marginTop: 14, padding: 16, borderRadius: 16, background: "rgba(251,248,241,.96)", color: "#1F3A30", maxWidth: 420, display: "grid", gap: 10, textAlign: "start" }}
    >
      <b style={{ fontSize: 16 }}>{tr("השאירי מספר, ואחזור אלייך בוואטסאפ")}</b>
      <label style={{ display: "grid", gap: 4, fontSize: 14 }}>
        {tr("שם")}
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" maxLength={60} required style={fieldStyle} />
      </label>
      <label style={{ display: "grid", gap: 4, fontSize: 14 }}>
        {tr("נייד (וואטסאפ)")}
        <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="050-1234567" maxLength={20} required style={{ ...fieldStyle, textAlign: lang === "en" ? "left" : "right" }} />
      </label>
      {/* Honeypot: hidden from people, filled by bots. */}
      <input value={website} onChange={(e) => setWebsite(e.target.value)} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: -9999, width: 1, height: 1, opacity: 0 }} />
      {error && <p role="alert" style={{ margin: 0, color: "#9b2c2c", fontSize: 14 }}>{error}</p>}
      <button type="submit" disabled={busy} style={{ padding: "12px 16px", borderRadius: 999, border: 0, background: "#1F3A30", color: "#FBF8F1", fontSize: 16, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", opacity: busy ? 0.7 : 1 }}>
        {busy ? tr("שולחת...") : tr("שלחי, ואחזור אלייך")}
      </button>
      <p style={{ margin: 0, fontSize: 12.5, color: "#4a5a52" }}>{tr("בלחיצה את מאשרת שנחזור אלייך בוואטסאפ לגבי Kalmea. בלי ספאם.")}</p>
    </form>
  );
}
