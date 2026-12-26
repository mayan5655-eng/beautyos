"use client";
// app/landing/BookingPhone.jsx
//
// The one picture on the new landing page (owner, 2026-12-26: "the solution is at Kalmea", not how it works): a phone showing a
// booking page the way Kalmea builds one, full and alive, tilted in 3D and settling flat as she scrolls.
// Everything inside is the real product's look with its real default pictures (public/defaults, what every new business gets),
// a real photo of a cosmetician (no AI faces), and example treatments and prices; the page says it is an example.
// No JavaScript or prefers-reduced-motion: the phone simply stands still.

import { useEffect, useRef } from "react";
import Image from "next/image";

export default function BookingPhone({ t }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      // 0 when the phone's top is at the bottom of the screen, 1 when its middle reaches the middle.
      const p = Math.min(1, Math.max(0, (vh - r.top) / (vh * 0.5 + r.height * 0.5)));
      el.style.setProperty("--ry", `${(1 - p) * -22}deg`);
      el.style.setProperty("--rx", `${(1 - p) * 8}deg`);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); if (raf) cancelAnimationFrame(raf); };
  }, []);

  const services = [
    { img: "/defaults/facial-classic.jpg", name: t.s1, meta: t.m1 },
    { img: "/defaults/deep-cleansing.jpg", name: t.s2, meta: t.m2 },
    { img: "/defaults/peel-green.jpg", name: t.s3, meta: t.m3 },
    { img: "/defaults/anti-aging.jpg", name: t.s4, meta: t.m4 },
  ];

  return (
    <div className="ph3d" ref={ref} aria-label={t.label} role="img">
      <div className="ph">
        <div className="notch" aria-hidden="true" />
        <div className="scr" aria-hidden="true">
          <div className="feed">
            <div className="top">
              <Image src="/defaults/hero.jpg" alt="" fill sizes="300px" style={{ objectFit: "cover" }} priority />
              <div className="topin">
                <b>{t.biz}</b>
                <span>{t.tag}</span>
                <i className="btn">{t.book}</i>
              </div>
            </div>
            <div className="me">
              <span className="av"><Image src="/landing/photo-cosmetician.jpg" alt="" width={96} height={96} style={{ objectFit: "cover", objectPosition: "50% 18%" }} /></span>
              <span><b>{t.who}</b><small>{t.open}</small></span>
            </div>
            <div className="slots"><small>{t.free}</small><span><i>10:30</i><i>13:00</i><i className="on">16:30</i><i>18:15</i></span></div>
            <div className="grid">
              {services.map((s) => (
                <div className="card" key={s.name}>
                  <span className="pic"><Image src={s.img} alt="" fill sizes="140px" style={{ objectFit: "cover" }} /></span>
                  <b>{s.name}</b><small>{s.meta}</small><i>{t.book}</i>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="chip c1" aria-hidden="true"><span className="dot" />{t.chip1}</div>
      <div className="chip c2" aria-hidden="true"><span className="ok">✓</span>{t.chip2}</div>
    </div>
  );
}
