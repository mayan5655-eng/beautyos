"use client";
// app/landing/AvatarPop.jsx
//
// Maayan steps out of a petal-pink card (owner, 2026-12-26: "like an avatar, not inside a video"). The frames are cut out and
// composed on the section's own deep green (#14261F), so the video edge disappears into the page; a CSS mask feathers it.
// Plays muted when it scrolls into view (browsers only allow that), with captions drawn here as live text, never burned in.
// One tap turns the sound on and starts it from the beginning. Respects prefers-reduced-motion (no autoplay; tap to play).

import { useEffect, useRef, useState } from "react";

export default function AvatarPop({ src, poster, cues, soundLabel, label }) {
  const ref = useRef(null);
  const [line, setLine] = useState("");
  const [muted, setMuted] = useState(true);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const onTime = () => {
      const t = v.currentTime;
      const c = cues.find((x) => t >= x[0] && t < x[1]);
      setLine(c ? c[2] : "");
    };
    v.addEventListener("timeupdate", onTime);
    let io;
    if (!reduce && "IntersectionObserver" in window) {
      io = new IntersectionObserver(([e]) => {
        if (e.isIntersecting) v.play().catch(() => {});
        else v.pause();
      }, { threshold: 0.45 });
      io.observe(v);
    }
    return () => { v.removeEventListener("timeupdate", onTime); io?.disconnect(); };
  }, [cues]);

  const sound = () => {
    const v = ref.current;
    if (!v) return;
    v.muted = false;
    setMuted(false);
    v.currentTime = 0;
    v.play().catch(() => {});
  };

  return (
    <figure className="avatar">
      <video ref={ref} src={src} poster={poster} muted={muted} playsInline loop preload="metadata" aria-label={label} onClick={muted ? sound : undefined} />
      <figcaption className="cap" aria-live="off">{line}</figcaption>
      {muted && <button type="button" className="snd" onClick={sound}>🔊 {soundLabel}</button>}
    </figure>
  );
}
