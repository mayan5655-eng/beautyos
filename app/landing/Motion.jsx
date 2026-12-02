"use client";
// app/new/Motion.jsx
//
// The scroll motion of the workshop design (Idan Waller, 2026-12-02): blocks rise in staggered, each section settles from a card
// into full width, and the thread under "יש דרך אחרת" fills as she scrolls. Pure decoration: without JavaScript, or with
// prefers-reduced-motion, every block is simply visible (the hidden state only exists under .wl.js).

import { useEffect } from "react";

const SEL = ".eb,h2,.hd,.see,.pn,.stage,.clip,.sp,.pl,details,.note,.flood p,.last .pill,.founder p";

export default function Motion() {
  useEffect(() => {
    const root = document.querySelector(".wl");
    if (!root || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    // Phones: no reveal at all (2026-12-03). On a long page a fast flick showed empty sections until each block faded in.
    if (window.matchMedia?.("(max-width: 820px)").matches) return;
    root.classList.add("js");
    const secs = Array.from(root.querySelectorAll(":scope > section"));
    secs.forEach((s) => {
      s.classList.add("fold");
      s.querySelectorAll(SEL).forEach((el) => { if (!el.classList.contains("rv")) el.classList.add("bd"); });
    });
    const io = new IntersectionObserver((entries) => {
      let k = 0;
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        const el = e.target;
        if (el.classList.contains("bd")) el.style.setProperty("--d", `${Math.min(k++, 6) * 110}ms`);
        el.classList.add("seen");
        io.unobserve(el);
      });
    }, { rootMargin: "0px 0px -10% 0px" });
    root.querySelectorAll(".bd,.rv,.pn,.track").forEach((el) => io.observe(el));

    let tick = false;
    const upd = () => {
      tick = false;
      const H = window.innerHeight;
      secs.forEach((s) => {
        const t = s.getBoundingClientRect().top;
        s.style.setProperty("--p", Math.max(0, Math.min(1, (H - t) / (H * 0.55))).toFixed(3));
      });
      const th = root.querySelector(".thread");
      if (th) {
        const r = th.getBoundingClientRect();
        const q = Math.max(0, Math.min(1, (H * 0.82 - r.top) / (r.height * 0.95)));
        th.style.setProperty("--t", q.toFixed(3));
        th.classList.toggle("done", q >= 1);
      }
    };
    const onScroll = () => { if (!tick) { tick = true; requestAnimationFrame(upd); } };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", upd);
    upd();
    // Anything already on screen when the page opens shows at once, even if the observer is slow.
    const t = setTimeout(() => {
      root.querySelectorAll(".bd:not(.seen)").forEach((el) => { if (el.getBoundingClientRect().top < window.innerHeight) el.classList.add("seen"); });
    }, 1800);
    return () => { io.disconnect(); window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", upd); clearTimeout(t); };
  }, []);
  return null;
}
