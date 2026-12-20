"use client";
// app/bdika/ClinicQuiz.tsx
//
// The clinic check itself (pages: app/bdika, app/bdika/ar; copy and scoring: lib/clinicQuiz.ts). Intro, one question per
// screen, then the result: never gated, nothing asked before it. Under the result an optional "call me back" form
// (app/api/quiz-lead) and the free month. The result names her problem and gives hope; it never gives the "how".

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  COPY, QUIZ_LANGS, QUIZ_PATH, SIGNUP_PATH, QUESTION_COUNT, MULTI_Q, Q6_ALL, NAME_MAX,
  resultOf, wishOf, sourceFrom, type Answers, type QuizLang,
} from "@/lib/clinicQuiz";
import { dirOf } from "@/lib/i18n/core";
import MetaPixel from "../MetaPixel";
import { trackLead } from "@/lib/metaPixel";

const LANG_LABEL: Record<QuizLang, string> = { he: "עברית", ar: "العربية" };
const empty = (): Answers => Array.from({ length: QUESTION_COUNT }, (_, i) => (i === MULTI_Q ? [] : null));

export default function ClinicQuiz({ lang }: { lang: QuizLang }) {
  const c = COPY[lang];
  const [step, setStep] = useState(-1); // -1 intro, 0..6 questions, 7 result
  const [answers, setAnswers] = useState<Answers>(empty);
  const [source, setSource] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState(""); // honeypot
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<{ field?: string; text: string } | null>(null);

  useEffect(() => { setSource(sourceFrom(window.location.search)); }, []);
  useEffect(() => { window.scrollTo({ top: 0, behavior: "smooth" }); }, [step]);

  const done = step >= QUESTION_COUNT;
  const result = useMemo(() => (done ? resultOf(answers) : null), [done, answers]);
  const wish = useMemo(() => (done ? wishOf(answers) : null), [done, answers]);

  const pick = (q: number, i: number) => {
    setAnswers((prev) => {
      const next = [...prev];
      if (q === MULTI_Q) {
        const cur = (prev[q] as number[]) || [];
        if (i === Q6_ALL) next[q] = cur.includes(Q6_ALL) ? [] : [Q6_ALL];
        else {
          const base = cur.filter((x) => x !== Q6_ALL);
          next[q] = base.includes(i) ? base.filter((x) => x !== i) : [...base, i];
        }
      } else next[q] = i;
      return next;
    });
    // A single-choice answer moves on by itself; the multi-select waits for "next".
    if (q !== MULTI_Q) setTimeout(() => setStep((s) => (s === q ? s + 1 : s)), 180);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending || !result) return;
    if (!name.trim()) { setErr({ field: "name", text: c.errName }); return; }
    if (phone.replace(/\D/g, "").length < 9) { setErr({ field: "phone", text: c.errPhone }); return; }
    setErr(null);
    setSending(true);
    try {
      const res = await fetch("/api/quiz-lead", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lang, name, phone, consent, website, source, answers }),
      });
      const j = await res.json().catch(() => ({}));
      if (res.status === 400 && j?.field) { setErr({ field: j.field, text: j.error || c.errGeneric }); return; }
      if (!res.ok) { setErr({ text: j?.error || c.errGeneric }); return; }
      trackLead();
      setSent(true);
    } catch {
      setErr({ text: c.errGeneric });
    } finally {
      setSending(false);
    }
  }

  const signupHref = `${SIGNUP_PATH[lang]}?utm_source=${encodeURIComponent(source || "bdika")}&utm_medium=quiz&utm_campaign=bdika-${result || "start"}-${lang}`;
  const q = step >= 0 && step < QUESTION_COUNT ? c.questions[step] : null;
  const multi = step === MULTI_Q;
  const multiPicks = (answers[MULTI_Q] as number[]) || [];

  return (
    <div className="calc quiz" dir={dirOf(lang)} lang={lang}>
      <MetaPixel lang={lang} />
      <nav className="top">
        <Image src="/kalmea-wordmark.png" alt="Kalmea" width={600} height={176} priority className="wm" />
        <span className="lngs">
          {QUIZ_LANGS.filter((l) => l !== lang).map((l) => (
            <Link key={l} href={QUIZ_PATH[l]} hrefLang={l} lang={l} className="lng">{LANG_LABEL[l]}</Link>
          ))}
        </span>
      </nav>

      {step === -1 ? (
        <>
          <header className="hero">
            <h1>{c.introTitle}</h1>
            <p className="sub">{c.introSub}</p>
          </header>
          <button type="button" className="go" onClick={() => setStep(0)} data-testid="quiz-start">{c.start}</button>
        </>
      ) : null}

      {q ? (
        <section className="card" aria-live="polite">
          <div className="prog" aria-hidden="true"><i style={{ width: `${((step + 1) / QUESTION_COUNT) * 100}%` }} /></div>
          <p className="stepn">{c.step.replace("{n}", String(step + 1))}</p>
          <h2 className="qq">{q.q}</h2>
          {q.hint ? <p className="qh">{q.hint}</p> : null}
          <div className="opts" role={multi ? "group" : "radiogroup"} aria-label={q.q}>
            {q.options.map((o, i) => {
              const on = multi ? multiPicks.includes(i) : answers[step] === i;
              return (
                <button type="button" key={o} role={multi ? "checkbox" : "radio"} aria-checked={on} className={`opt${multi ? " multi" : ""}${on ? " on" : ""}`} onClick={() => pick(step, i)}>
                  <span className="bx" aria-hidden="true" />
                  <span>{o}</span>
                </button>
              );
            })}
          </div>
          <div className="nav">
            <button type="button" className="bk" onClick={() => setStep((s) => s - 1)}>{c.back}</button>
            {multi ? <button type="button" className="go" disabled={multiPicks.length === 0} onClick={() => setStep((s) => s + 1)}>{c.next}</button> : null}
          </div>
        </section>
      ) : null}

      {done && result ? (
        <>
          <section className="dx" aria-live="polite" data-testid="quiz-result" data-result={result}>
            <p className="tag"><span>{c.resultTag}</span></p>
            <h2>{c.results[result].title}</h2>
            {c.results[result].body.map((p, i) => <p key={i} className={i === c.results[result].body.length - 1 ? "why" : ""}>{p}</p>)}
            {wish && result !== "ok" ? <p className="hope">{c.hope[wish]}</p> : null}
          </section>

          {sent ? (
            <p className="ok" role="status">{c.sent}</p>
          ) : (
            <form className="card gate" onSubmit={submit} noValidate>
              <h2>{c.leadTitle}</h2>
              <label htmlFor="nm">{c.name}</label>
              <input id="nm" value={name} maxLength={NAME_MAX} autoComplete="given-name" onChange={(e) => setName(e.target.value)} aria-invalid={err?.field === "name"} />
              {err?.field === "name" ? <p className="err" role="alert">{err.text}</p> : null}
              <label htmlFor="ph">{c.phone}</label>
              <input id="ph" value={phone} inputMode="tel" autoComplete="tel" dir="ltr" placeholder="050-1234567" onChange={(e) => setPhone(e.target.value)} aria-invalid={err?.field === "phone"} />
              {err?.field === "phone" ? <p className="err" role="alert">{err.text}</p> : null}
              <input className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={website} onChange={(e) => setWebsite(e.target.value)} name="website" />
              <label className="cns"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /> <span>{c.consent}</span></label>
              {err && !err.field ? <p className="err" role="alert">{err.text}</p> : null}
              <button type="submit" className="go" disabled={sending}>{sending ? c.sending : c.send}</button>
              <p className="pv">{c.privacy} <Link href={lang === "ar" ? "/privacy/ar" : "/privacy"}>{c.privacyLink}</Link></p>
            </form>
          )}

          <section className="cta">
            <p className="close">{c.closing}</p>
            <a className="go" href={signupHref} data-testid="quiz-signup">{c.cta}</a>
            <button type="button" className="bk again" onClick={() => { setAnswers(empty()); setSent(false); setStep(0); }}>{c.restart}</button>
          </section>
        </>
      ) : null}

      <footer className="ft">{c.footer}</footer>
    </div>
  );
}
