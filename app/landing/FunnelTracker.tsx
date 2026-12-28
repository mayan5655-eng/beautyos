"use client";

// app/landing/FunnelTracker.tsx
//
// Renders nothing. On the homepage (/, /ar, /en): counts the visit, reading half the page, and which link she pressed
// (start free, the clinic check, a demo, the WhatsApp question). One listener on the document, so no button in
// LandingPage.jsx (a server component) needs to change. lib/funnel.ts has the whole story.

import { useEffect } from "react";
import { trackFunnel, linkStep } from "@/lib/funnel";

export default function FunnelTracker({ lang = "he" }: { lang?: string }) {
  useEffect(() => {
    trackFunnel("landing_view", { lang });

    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a) return;
      const hit = linkStep(a.getAttribute("href"));
      if (!hit) return;
      // Which of the page's buttons: the header, the hero, the price card or the last one. Counted by order on the page.
      const same = Array.from(document.querySelectorAll("a")).filter((x) => linkStep(x.getAttribute("href"))?.step === hit.step);
      const detail = hit.detail || `#${same.indexOf(a) + 1}`;
      trackFunnel(hit.step, { lang, detail });
    };

    const onScroll = () => {
      const h = document.documentElement.scrollHeight - window.innerHeight;
      if (h > 0 && window.scrollY / h >= 0.5) {
        trackFunnel("scroll_50", { lang });
        window.removeEventListener("scroll", onScroll);
      }
    };

    document.addEventListener("click", onClick, { capture: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      document.removeEventListener("click", onClick, { capture: true });
      window.removeEventListener("scroll", onScroll);
    };
  }, [lang]);
  return null;
}
