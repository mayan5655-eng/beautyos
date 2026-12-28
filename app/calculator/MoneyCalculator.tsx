"use client";
// app/calculator/MoneyCalculator.tsx
//
// The calculator itself (page: app/calculator/page.tsx, Arabic: app/calculator/ar/page.tsx; math and copy: lib/moneyCalc.ts).
// The headline amount is free and live as she types. The full result (a year, a 1-in-4 return, the ready message, how Kalmea
// does it) opens after she leaves her name and WhatsApp number (app/api/calculator-lead). If the save fails for any reason other
// than her own typo, she still gets the full result: the page must never hold her numbers hostage to our database.

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  COPY, DEFAULTS, LAPSED_PCTS, RHYTHM_CHIPS, LIMITS, NAME_MAX,
  calculate, fill, fmt, lapsedFromPct, parseInput, sourceFrom, summaryText,
  CALC_LANGS, CALC_PATH, type CalcLang,
} from "@/lib/moneyCalc";
import { LANG_LABELS, dirOf } from "@/lib/i18n/core";
import MetaPixel from "../MetaPixel";
import { trackLead } from "@/lib/metaPixel";

const digits = (v: string) => v.replace(/\D/g, "").slice(0, 5);

type FieldProps = { id: string; label: string; hint?: string; value: string; onChange: (v: string) => void; min: number; max: number; step: number; suffix?: string };

function Stepper({ id, label, hint, value, onChange, min, max, step, suffix }: FieldProps) {
  const n = Number(value) || 0;
  const set = (x: number) => onChange(String(Math.min(max, Math.max(min, x))));
  return (
    <div className="fld">
      <label htmlFor={id}>{label}</label>
      {hint ? <span className="hint">{hint}</span> : null}
      <div className="stp">
        <button type="button" aria-label="+" onClick={() => set(n + step)}>+</button>
        <span className="num">
          <input id={id} inputMode="numeric" autoComplete="off" value={value} onChange={(e) => onChange(digits(e.target.value))} dir="ltr" />
          {suffix ? <i>{suffix}</i> : null}
        </span>
        <button type="button" aria-label="−" onClick={() => set(n - step)}>−</button>
      </div>
    </div>
  );
}

export default function MoneyCalculator({ lang }: { lang: CalcLang }) {
  const c = COPY[lang];
  const [clients, setClients] = useState(String(DEFAULTS.clients));
  const [lapsed, setLapsed] = useState(String(DEFAULTS.lapsed));
  const [price, setPrice] = useState(String(DEFAULTS.price));
  const [rhythm, setRhythm] = useState(String(DEFAULTS.rhythm));
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState(""); // honeypot, hidden from people
  const [stage, setStage] = useState<"calc" | "full">("calc");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<{ field?: string; text: string } | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [phoneE164, setPhoneE164] = useState<string | null>(null);

  useEffect(() => { setSource(sourceFrom(window.location.search)); }, []);

  const input = useMemo(() => parseInput({ clients, lapsed, price, rhythm }), [clients, lapsed, price, rhythm]);
  const result = useMemo(() => (input ? calculate(input) : null), [input]);
  const tooMany = Number(lapsed) > Number(clients) && Number(clients) > 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!input || sending) return;
    if (!name.trim()) { setErr({ field: "name", text: c.errName }); return; }
    if (phone.replace(/\D/g, "").length < 9) { setErr({ field: "phone", text: c.errPhone }); return; }
    setErr(null);
    setSending(true);
    try {
      const res = await fetch("/api/calculator-lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lang, name, phone, consent, website, source, ...input }),
      });
      const j = await res.json().catch(() => ({}));
      if (res.status === 400 && j?.field) { setErr({ field: j.field, text: j.error || c.errGeneric }); return; }
      if (res.status === 429) { setErr({ text: j?.error || c.errGeneric }); return; }
      // The server took the lead: Kalmea's own pixel counts one Lead (after consent only, no parameters, lib/metaPixel.ts).
      if (res.ok) trackLead();
      // Anything else (a server hiccup included) still opens her result.
      const d = phone.replace(/\D/g, "");
      setPhoneE164(d.startsWith("972") ? d : d.startsWith("0") ? "972" + d.slice(1) : null);
      setStage("full");
      requestAnimationFrame(() => document.getElementById("full")?.scrollIntoView({ behavior: "smooth", block: "start" }));
    } catch {
      setStage("full");
    } finally {
      setSending(false);
    }
  }

  const signupHref = `/signup?utm_source=${encodeURIComponent(source || "calculator")}&utm_medium=calculator&utm_campaign=money-${lang}`;
  const saveHref = input && result && phoneE164 ? `https://wa.me/${phoneE164}?text=${encodeURIComponent(summaryText(lang, input, result))}` : null;

  return (
    <div className="calc" dir={dirOf(lang)} lang={lang}>
      {/* Kalmea's own Meta Pixel: nothing loads before the visitor accepts its bar, nothing at all while the id is empty. */}
      <MetaPixel lang={lang} />
      <nav className="top">
        <Image src="/kalmea-wordmark.png" alt="Kalmea" width={600} height={176} priority className="wm" />
        <span className="lngs">
          {CALC_LANGS.filter((l) => l !== lang).map((l) => (
            <Link key={l} href={CALC_PATH[l]} hrefLang={l} lang={l} className="lng">{LANG_LABELS[l]}</Link>
          ))}
        </span>
      </nav>

      <header className="hero">
        <p className="tag"><span>{c.tag1}</span><b>{c.tag2}</b></p>
        <h1>{c.h1}</h1>
        <p className="sub">{c.sub}</p>
      </header>

      <section className="card" aria-label={c.tag1}>
        <Stepper id="clients" label={c.clients} hint={c.clientsHint} value={clients} onChange={setClients} min={LIMITS.clients.min} max={LIMITS.clients.max} step={10} />
        <div className="fld-wrap">
          <Stepper id="lapsed" label={c.lapsed} value={lapsed} onChange={setLapsed} min={LIMITS.lapsed.min} max={LIMITS.lapsed.max} step={1} />
          <div className="chips" role="group" aria-label={c.lapsedHint}>
            <span>{c.lapsedHint}</span>
            {LAPSED_PCTS.map((p) => {
              const v = String(lapsedFromPct(Number(clients) || 0, p));
              return <button type="button" key={p} className={v === lapsed ? "on" : ""} onClick={() => setLapsed(v)} dir="ltr">{p}%</button>;
            })}
          </div>
          {tooMany ? <p className="warn" role="status">{c.lapsedTooMany}</p> : null}
        </div>
        <Stepper id="price" label={c.price} value={price} onChange={setPrice} min={LIMITS.price.min} max={LIMITS.price.max} step={10} suffix="₪" />
        <div className="fld">
          <span className="lbl" id="rhythm-l">{c.rhythm}</span>
          <div className="chips big" role="radiogroup" aria-labelledby="rhythm-l">
            {RHYTHM_CHIPS.map((w) => (
              <button type="button" role="radio" aria-checked={String(w) === rhythm} key={w} className={String(w) === rhythm ? "on" : ""} onClick={() => setRhythm(String(w))}>
                {w} {c.weeks}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="res" aria-live="polite">
        {result && input ? (
          <>
            <p className="amt"><bdi dir="ltr">{fmt(result.waiting)} ₪</bdi></p>
            <p className="lbl2">{c.resultLabel}</p>
            <p className="exp">{fill(c.resultExplain, { lapsed: input.lapsed, price: fmt(input.price) })}</p>
            <p className="mon">{fill(c.resultMonthly, { monthly: fmt(result.monthly) })}</p>
          </>
        ) : (
          <p className="exp">{c.clientsHint}</p>
        )}
        <p className="kl">{c.kalmeaLine}</p>
      </section>

      {stage === "calc" ? (
        <form className="card gate" onSubmit={submit} noValidate>
          <h2>{c.gateTitle}</h2>
          <p className="gt">{c.gateText}</p>
          <label htmlFor="nm">{c.name}</label>
          <input id="nm" value={name} maxLength={NAME_MAX} autoComplete="given-name" onChange={(e) => setName(e.target.value)} aria-invalid={err?.field === "name"} />
          {err?.field === "name" ? <p className="err" role="alert">{err.text}</p> : null}
          <label htmlFor="ph">{c.phone}</label>
          <input id="ph" value={phone} inputMode="tel" autoComplete="tel" dir="ltr" placeholder="050-1234567" onChange={(e) => setPhone(e.target.value)} aria-invalid={err?.field === "phone"} />
          {err?.field === "phone" ? <p className="err" role="alert">{err.text}</p> : null}
          <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={website} onChange={(e) => setWebsite(e.target.value)} name="website" />
          <label className="cns"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> <span>{c.consent}</span></label>
          {err && !err.field ? <p className="err" role="alert">{err.text}</p> : null}
          <button type="submit" className="go" disabled={!input || sending}>{sending ? c.sending : c.submit}</button>
          <p className="pv">{c.privacy} <Link href="/privacy">{c.privacyLink}</Link></p>
        </form>
      ) : null}

      {stage === "full" && result && input ? (
        <section className="card full" id="full">
          <h2>{c.fullTitle}</h2>
          <dl>
            <div><dt>{c.rowMonth}</dt><dd><bdi dir="ltr">{fmt(result.monthly)} ₪</bdi></dd></div>
            <div><dt>{c.rowYear}</dt><dd><bdi dir="ltr">{fmt(result.yearly)} ₪</bdi></dd></div>
            <div className="hl"><dt>{c.rowQuarter}</dt><dd><bdi dir="ltr">{fmt(result.quarter)} ₪</bdi> <small>{c.perMonth}</small></dd></div>
          </dl>
          <p className="mt">{c.msgTitle}</p>
          <p className="bubble">{c.msg}</p>
          <h3>{c.stepsTitle}</h3>
          <ol>{c.steps.map((s) => <li key={s}>{s}</li>)}</ol>
          {saveHref ? <a className="save" href={saveHref} target="_blank" rel="noopener noreferrer">{c.save}</a> : null}
        </section>
      ) : null}

      <section className="cta">
        <p className="tag"><span>{c.ctaTitle}</span><b>{c.ctaSub}</b></p>
        <a className="go" href={signupHref}>{c.ctaButton}</a>
        {c.arabicNote ? <p className="note">{c.arabicNote}</p> : null}
        <p className="url" dir="ltr">kalmea.app</p>
      </section>

      <footer className="ft">{c.footer}</footer>
    </div>
  );
}
