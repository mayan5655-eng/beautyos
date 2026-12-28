"use client";
// app/useOwnerLang.ts
//
// Her language on the owner screens that are routes of their own (/dashboard/monthly, /dashboard/digest, /dashboard/feedback,
// /dashboard/academy, the phone gate): opened straight from a push notification or a link, they never pass through
// app/beautyos.jsx, which is the only other place that calls applyOwnerLang(). Without this they showed Hebrew to an Arabic or
// English business even though every word on them is translated (i18n audit 2026-12-15, 1b).
//
// Same two steps as beautyos.jsx: the language this browser last used at once (no Hebrew flash), then the saved one from her
// settings row (settings.branding.language, read through RLS). Returns the language on screen, so the caller re-renders when
// it changes; uiDir() and tr() read the module state lib/i18n/ownerLang.ts sets.
import { useEffect, useState } from "react";
import { langOfSettings, type Lang } from "@/lib/i18n/core";
import { applyOwnerLang, cachedOwnerLang, devLangOverride } from "@/lib/i18n/ownerLang";
import { getActiveLang } from "@/lib/i18n/tr";

export function useOwnerLang(): Lang {
  const [lang, setLang] = useState<Lang>(() => getActiveLang());
  useEffect(() => {
    let gone = false;
    const first = devLangOverride() || cachedOwnerLang();
    if (first !== getActiveLang()) applyOwnerLang(first).then((l) => { if (!gone) setLang(l); });
    (async () => {
      try {
        // Imported here, not at the top: the screens using this hook are also rendered by tests in node, with no browser client.
        const { supabase } = await import("./supabase");
        const { data, error } = await supabase.from("settings").select("branding").limit(1).maybeSingle();
        if (gone || error || !data) return;
        const saved = devLangOverride() || langOfSettings(data);
        const l = await applyOwnerLang(saved);
        if (!gone) setLang(l);
      } catch { /* the cached language stays */ }
    })();
    return () => { gone = true; };
  }, []);
  return lang;
}
