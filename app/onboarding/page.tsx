"use client";

import { useState, useEffect } from "react";
import { displayName } from "@/lib/personName";
import { ONBOARDING_SWATCHES, swatchLabel } from "@/lib/brandSwatches";
import Image from "next/image";
import Icon from "../Icon";
import Spinner from "../Spinner";
import { useRouter } from "next/navigation";
import { supabase } from "../supabase";
import ImportChooser, { type ImportKind } from "../ImportChooser";
import ServiceTemplatePicker from "../ServiceTemplatePicker";
import FieldPicker from "../FieldPicker";
import { lighten, contrastOn } from "@/lib/theme";
import { isPlaceholderSlug, claimNameSlug } from "@/lib/autoSlug";
import { buildSeedSettings } from "@/lib/tenantTemplate";
import { insertPickedServices, type PickedService } from "@/lib/seedServices";
import type { FieldKey } from "@/lib/businessFields";
import BrandBackdrop from "../BrandBackdrop";
import PhoneGate from "../PhoneGate";
import { toWhatsAppNumber } from "@/lib/phone";
import { LOGO_COMPACT, BANNER_WIDE, BANNER_WIDE_W, BANNER_WIDE_H } from "@/lib/brand";
import { tr, trv, uiDir } from "@/lib/i18n/tr";
import { LANGS, LANG_LABELS, normalizeLang, type Lang } from "@/lib/i18n/core";
import { applyOwnerLang, cachedOwnerLang, devLangOverride } from "@/lib/i18n/ownerLang";

// The missing-column retry that used to live here moved with the insert into
// app/api/settings/save; lib/pgError.ts is its one definition now.

// Real hex values, by name (lib/brandSwatches.js): this list had been run through the token sweep and offered
// "var(--success)" and friends as colours, which saved a string her page cannot use.
const PRESET_COLORS = ONBOARDING_SWATCHES;

type OnboardingData = {
  business_name: string;
  therapist_name: string;
  business_phone: string;
  /** 'exempt' | 'licensed' | 'company' | '' - chosen by her, never defaulted (it decides which legal document is issued). */
  business_tax_status: string;
  primary_color: string;
  working_hours_start: number;
  working_hours_end: number;
  /** Which field(s) she practices in. Empty until she picks — no field is
   *  pre-checked, on purpose: defaulting to cosmetics would put a nails
   *  technician's own onboarding through a facial-treatment menu. See
   *  lib/businessFields.ts. */
  business_fields: FieldKey[];
};

// The step names, matching the headings shown in each step body. The list IS
// the step count — `next` and the footer both cap on its length, so adding a
// step here and a `step === n` block below is the whole change.
const STEP_NAMES = ["ברוכה הבאה", "פרטי קשר ועיצוב", "שעות עבודה", "התחום והשירותים", "ייבוא נתונים"];

// Reloading mid-flow used to restart her from step 1, losing everything she'd
// already typed - nothing touched the database until finish(). Keyed by
// tenant, not just "the" draft, so two different onboarding attempts on the
// same browser (e.g. a second signup after abandoning the first) never
// cross-contaminate. Cleared on a successful finish(), so a completed
// signup never leaves a stale draft behind for anyone to stumble into.
const draftKey = (tenantId: string) => `kalmea-onboarding-draft:${tenantId}`;

type OnboardingDraft = {
  step: number;
  data: OnboardingData;
  pickedServices: PickedService[];
};

function loadDraft(tenantId: string): OnboardingDraft | null {
  try {
    const raw = window.localStorage.getItem(draftKey(tenantId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as OnboardingDraft;
  } catch {
    // Private browsing, blocked storage, or corrupted JSON - a lost draft is
    // a minor inconvenience (she retypes), not a reason to break onboarding.
    return null;
  }
}

function saveDraft(tenantId: string, draft: OnboardingDraft) {
  try {
    window.localStorage.setItem(draftKey(tenantId), JSON.stringify(draft));
  } catch {
    // Same as above: storage failing silently is fine, onboarding still works.
  }
}

function clearDraft(tenantId: string) {
  try {
    window.localStorage.removeItem(draftKey(tenantId));
  } catch {
    // Nothing to do if this fails - worst case a stale draft lingers.
  }
}

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  // Written step flow, taken from the three step headings below.
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [tenantId, setTenantId] = useState<string | null>(null);
  // "עוד לא פתחתי תיק": past the tax step without a type (nothing saved). Not part of the draft: after a reload she answers again.
  const [taxLater, setTaxLater] = useState(false);
  // The import chooser is rendered here, in this step, rather than waiting for
  // the save round-trip and a redirect. Tapping the button must feel instant.
  const [showChooser, setShowChooser] = useState(false);

  // Her language (settings.branding.language, lib/i18n). No settings row exists yet while she is here. It opens in the
  // language she signed up in (/signup/ar, /signup/en keep it in her account as kl_lang), else the one this browser last
  // used; the one picker at the top of the card can change it, and finish() saves it with the rest into branding.language,
  // the same key the Settings picker writes. These steps, the pickers inside them and the app after them speak it.
  const [lang, setLang] = useState<Lang>("he");
  const chooseLang = (l: Lang) => { applyOwnerLang(l).then(setLang); };
  useEffect(() => {
    const l = devLangOverride() || cachedOwnerLang();
    if (l !== "he") chooseLang(l);
  }, []);

  // Treatments she ticked in step 4. Held here rather than written on tap:
  // onboarding is "complete" when a settings row exists, so services inserted
  // before that row would leave an abandoned signup with a menu and no
  // settings — and send her back through onboarding over populated tables.
  // They go in inside finish(), straight after the settings insert.
  const [pickedServices, setPickedServices] = useState<PickedService[]>([]);

  const [data, setData] = useState<OnboardingData>({
    business_name: "",
    therapist_name: "",
    business_phone: "",
    business_tax_status: "",
    primary_color: "#E9A9A1", // Kalmea's DEFAULT_ACCENT (lib/theme.ts) - a product default, not her choice yet
    working_hours_start: 8,
    working_hours_end: 19,
    business_fields: [],
  });

  // === Auth + onboarding-status check ===
  useEffect(() => {
    const init = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          router.replace("/login");
          return;
        }
        // Before anything is drawn: the owner tables load, tr() switches, <html> turns to her direction.
        const signupLang = normalizeLang(user.user_metadata?.kl_lang);
        if (signupLang !== "he" && !devLangOverride()) setLang(await applyOwnerLang(signupLang));

        // Resolve the tenant with the SAME function the RLS policies use,
        // like beautyos.jsx does. Reading tenant_members directly from the
        // client is itself gated by RLS and can return empty instead of
        // erroring - a query that cannot succeed pretending it succeeded
        // with no rows. An error and a null result are kept distinct: an
        // error means we do not know, null means "this user has no tenant".
        const { data: rpcTenant, error: memberErr } = await supabase.rpc(
          "get_user_tenant_id"
        );
        if (memberErr) {
          console.error("[onboarding] get_user_tenant_id failed", memberErr);
          setError(tr("משהו נתקע אצלנו בטעינת העסק שלך. נסי לרענן את הדף בעוד רגע."));
          setLoading(false);
          return;
        }
        if (!rpcTenant) {
          setError(tr("העסק שלך עוד מתכונן. רענני את הדף בעוד כמה שניות, ואם זה נשאר, צאי והיכנסי שוב."));
          setLoading(false);
          return;
        }
        setTenantId(rpcTenant);
        // An older sign-up's language (user_metadata.language), when kl_lang is not set and this browser has none of its own yet.
        const metaLang = user.user_metadata?.language;
        if (signupLang === "he" && typeof metaLang === "string" && cachedOwnerLang() === "he" && normalizeLang(metaLang) !== "he") chooseLang(normalizeLang(metaLang));

        // Which ad brought her? The landing page left a first-party cookie (app/AttributionCapture.jsx); hand it
        // to the server once, now that she has an account, and clear it. Fire-and-forget: a failure here must
        // never stand between her and her first screen. (lib/attribution.js)
        try {
          // The cookie of THIS browser, else what the signup form stored in her account (she may well confirm her email
          // on her phone after signing up on a laptop: a cookie alone would lose the ad). The server re-parses either.
          const raw = document.cookie.split("; ").find((c) => c.startsWith("kl_attr="))?.slice("kl_attr=".length)
            || (typeof user.user_metadata?.kl_attr === "string" ? (user.user_metadata.kl_attr as string) : "");
          if (raw) {
            fetch("/api/attribution", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ attr: raw }), keepalive: true })
              // Cleared only when the server took it: a 401/500 used to clear it too, and the ad was lost for good.
              .then((r) => { if (r.ok) document.cookie = "kl_attr=; Max-Age=0; Path=/; SameSite=Lax"; })
              .catch(() => {});
          }
        } catch { /* attribution is a nicety */ }

        // If settings already exist → onboarding already complete
        // HER row, by tenant (map 2026-12-28 round 3): RLS limits the read today, but a member of two businesses, or a
        // policy change, must not send a new business to the dashboard because another one has settings.
        const { data: existing } = await supabase
          .from("settings")
          .select("id")
          .eq("tenant_id", rpcTenant)
          .limit(1);
        if (existing && existing.length > 0) {
          // Already onboarded: straight to the app, no import detour.
          // A stale draft from this same tenant (e.g. she finished, then hit
          // back) is meaningless now - clear it rather than leave it to be
          // found by a future, unrelated onboarding attempt.
          clearDraft(rpcTenant);
          router.replace("/dashboard");
          return;
        }

        // A reload mid-flow: restore exactly what she'd typed, on the step
        // she was on, instead of restarting her at step 1.
        const draft = loadDraft(rpcTenant);
        if (draft) {
          setData(draft.data);
          setPickedServices(draft.pickedServices || []);
          setStep(draft.step || 1);
          setLoading(false);
          return;
        }

        // Pre-fill her name ONLY from a name she gave (user_metadata.full_name), never from the email: the email's
        // local part ("maya.cohen") used to be saved as her name when she skipped the field, and her clients
        // then read "נעים מאוד, אני maya.cohen" on her booking page (found 2026-10-06). Empty is honest: the
        // page and the messages are written in the first person without a name. See lib/personName.js.
        const fullName = user.user_metadata?.full_name as string | undefined;
        // Pre-fill business name from signup too (app/signup/page.tsx sends it
        // as user_metadata.business_name) - she already typed it once there.
        // Missed before today: therapist_name got this same treatment, business
        // name didn't, so she was asked for it again a few seconds later.
        const signupBusinessName = user.user_metadata?.business_name as string | undefined;
        setData(d => ({
          ...d,
          therapist_name: displayName(fullName),
          business_name: signupBusinessName || d.business_name,
        }));
        setLoading(false);
      } catch (e: unknown) {
        const err = e as { message?: string };
        console.error("[onboarding] init failed", err);
        setError(tr("משהו נתקע אצלנו בטעינה. נסי לרענן את הדף."));
        setLoading(false);
      }
    };
    init();
  }, [router]);

  // Writes the draft on every change, once the initial load (including any
  // restore above) has finished - gated on !loading so this never fires
  // before restoration and overwrites a just-loaded draft with the blank
  // default state.
  useEffect(() => {
    if (loading || !tenantId) return;
    saveDraft(tenantId, { step, data, pickedServices });
  }, [loading, tenantId, step, data, pickedServices]);

  // Capped by the step list, not a literal: adding the import step left this at
  // 3 and made the last step unreachable from "הבא".
  const next = () => {
    // Her business name is what clients see on her page, her messages and her receipts. An empty one went
    // through (2026-10-23 pass), and the page and the booking link were left without a name.
    if (step === 1 && !data.business_name.trim()) {
      setError(tr("מה השם של העסק? הוא יופיע ללקוחות בדף ובהודעות. אפשר לשנות אותו אחר כך."));
      return;
    }
    // The field decides the menu, the forms and the content she sees. Skipping it silently made a nail technician
    // a facial cosmetician (businessFieldsOf falls back to cosmetics), so this step needs one pick.
    // Her business type decides whether Morning can issue a legal receipt at all (no type = no receipt, silently). Required for
    // every new business since 2026-10-23 (owner's decision): no skip past this step without it.
    // Optional, and a landline or a number abroad is fine, but "abc" or "05" put a dead number on her booking page and payment requests (2026-12-26 audit).
    if (step === 2 && data.business_phone.trim() && !toWhatsAppNumber(data.business_phone)) {
      setError(tr("מספר הטלפון לא נראה תקין. אפשר לתקן או להשאיר ריק."));
      return;
    }
    if (step === 2 && !data.business_tax_status && !taxLater) {
      setError(tr("בחרי סוג עסק (פטור, מורשה או חברה). זה קובע איך יחושב סיכום ההכנסות שלך."));
      return;
    }
    if (step === 4 && data.business_fields.length === 0) {
      setError(tr("בחרי לפחות תחום אחד כדי שנתאים לך את התפריט והתכנים."));
      return;
    }
    // A closing hour that is not after the opening hour used to be replaced by 9 to 19 without a word.
    // An emptied field (the input stores Number("") = 0) skipped the check below and was then silently filled with 8 (2026-10-21).
    if (step === 3 && (!(Number(data.working_hours_start) > 0) || !(Number(data.working_hours_end) > 0))) {
      setError(tr("צריך למלא שעת התחלה ושעת סיום."));
      return;
    }
    // A typed "0900" is 900, which the seed silently cut to 23:00 (2026-12-26 audit): whole hours only, 0-23 to open and 1-24 to close.
    if (step === 3 && (Number(data.working_hours_start) > 23 || Number(data.working_hours_end) > 24 || !Number.isInteger(Number(data.working_hours_start)) || !Number.isInteger(Number(data.working_hours_end)))) {
      setError(tr("שעה צריכה להיות מספר שלם בין 0 ל-24, למשל 9 או 19."));
      return;
    }
    if (step === 3 && Number(data.working_hours_end) && Number(data.working_hours_start) && Number(data.working_hours_end) <= Number(data.working_hours_start)) {
      setError(tr("שעת הסיום צריכה להיות אחרי שעת ההתחלה."));
      return;
    }
    setError("");
    setStep(s => Math.min(STEP_NAMES.length, s + 1));
  };
  const prev = () => setStep(s => Math.max(1, s - 1));

  // Saves onboarding, then lands her wherever she asked to go. importKind is
  // set once she has already chosen what to bring across, so the app opens
  // that wizard directly instead of asking her the same question again.
  const finish = async (importKind: ImportKind | null = null) => {
    if (saving || !tenantId) return;
    // Same for a draft from before the business name was required.
    if (!data.business_name.trim()) {
      setStep(1);
      setError(tr("מה השם של העסק? הוא יופיע ללקוחות בדף ובהודעות. אפשר לשנות אותו אחר כך."));
      return;
    }
    // A draft saved before the step became required can land her past step 2 without a type: send her back to it.
    if (!data.business_tax_status && !taxLater) {
      setStep(2);
      setError(tr("עוד שלב קטן: בחרי סוג עסק (פטור, מורשה או חברה). זה קובע איך יחושב סיכום ההכנסות שלך."));
      return;
    }
    setSaving(true);
    setError("");
    try {
      const openHour = Number(data.working_hours_start) || 8;
      const closeHour = Number(data.working_hours_end) || 19;

      const settings = {
        // Starting configuration every new cosmetician gets: a per-day week
        // built around the hours just above, the automation toggles written
        // down explicitly instead of left to a default buried in a render, and
        // five blank FAQ questions for her bot. Hand-written generic values
        // only — see lib/tenantTemplate.ts for what is deliberately absent and
        // why, and scripts/check-template-clean.mjs for the build check that
        // keeps it that way.
        //
        // Spread FIRST so that anything she actually typed below wins on any
        // key the two ever come to share.
        ...buildSeedSettings(openHour, closeHour),
        tenant_id: tenantId,
        // Left blank rather than backfilled with a fake placeholder: the app
        // shows a neutral greeting and a first-run checklist prompting her to
        // fill these in, so no "העסק שלי" / "רונית" ever leaks to real clients.
        business_name: data.business_name.trim(),
        therapist_name: data.therapist_name.trim(),
        business_phone: data.business_phone.trim(),
        // Only what she chose. Left unset otherwise: Settings and the income summary ask for it explicitly.
        ...(data.business_tax_status ? { business_tax_status: data.business_tax_status, business_tax_status_set_at: new Date().toISOString() } : {}),
        primary_color: data.primary_color,
        // Her language (signup's kl_lang or the picker above; lib/i18n/core.ts langOfSettings reads it): the app, her booking
        // page and every page her clients open.
        branding: { language: lang },
        // Written as-is, even empty: if she skipped the field picker,
        // businessFieldsOf() (lib/businessFields.ts) is what every reader
        // goes through, and it falls back to cosmetics on an empty array —
        // the same "don't fake a value, let the reader default it" shape
        // business_name uses above.
        business_fields: data.business_fields,
        // working_hours_start/end are NOT set here. They come from
        // buildSeedSettings above, derived from the same per-day map as
        // business_hours and working_days, so the four scheduling columns
        // cannot disagree with one another. openHour/closeHour are what she
        // typed; they reach the row through that one derivation.
      };

      // Through the server, like every settings write (app/api/settings/save).
      // The route stamps tenant_id from her session, keeps only the columns in
      // lib/settingsColumns.ts, and carries the retry-with-the-seed-stripped
      // that used to live here: migrations are applied by hand and can lag
      // the code, and an insert naming one column that does not exist fails
      // the whole row - on the signup path, for every new cosmetician.
      // The browser can no longer insert into settings directly
      // (supabase/migrations/add_settings_write_guard.sql).
      const saveRes = await fetch("/api/settings/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settings }),
      });
      const saveData = await saveRes.json().catch(() => ({}));
      if (!saveRes.ok || !saveData.success) {
        console.error("[Onboarding] settings save failed", saveRes.status, saveData.error);
        throw Object.assign(new Error(tr("משהו נתקע אצלנו בשמירה. הנתונים שמילאת נשארו כאן, נסי שוב בעוד רגע.")), { ours: true });
      }

      // Her picked treatments, now that the settings row exists. A failure here
      // is reported but does NOT block the redirect: she has an account, and
      // the same picker is waiting in Settings → שירותים. Losing the menu is a
      // retry; losing the finished signup is not.
      let svcFailed = false;
      if (pickedServices.length > 0) {
        const { error: svcErr } = await insertPickedServices(
          supabase,
          tenantId,
          pickedServices
        );
        if (svcErr) {
          console.error("[Onboarding] service seed failed", svcErr);
          svcFailed = true;
        }
      }

      // Update tenant.name only if user actually filled it in
      if (data.business_name.trim()) {
        await supabase.from("tenants").update({ name: data.business_name.trim() }).eq("id", tenantId);
        // Her booking link from her business name, while it is still the signup placeholder built from her
        // email (lib/autoSlug.ts). Best-effort: a refusal keeps the placeholder, which still works.
        try {
          const { data: tRow } = await supabase.from("tenants").select("slug").eq("id", tenantId).maybeSingle();
          const { data: { user: me } } = await supabase.auth.getUser();
          if (isPlaceholderSlug(tRow?.slug, [me?.id, tenantId])) {
            await claimNameSlug((fn, args) => supabase.rpc(fn, args), data.business_name.trim());
          }
        } catch (e) {
          console.warn("[Onboarding] slug from business name skipped", e);
        }
      }

      clearDraft(tenantId);
      const dest = importKind ? `/dashboard?import=1&kind=${importKind}` : "/dashboard";
      router.replace(svcFailed ? `${dest}${dest.includes("?") ? "&" : "?"}svc=failed` : dest);
    } catch (e: unknown) {
      const err = e as { message?: string; ours?: boolean };
      console.error("[Onboarding save error]", err);
      // Only our own Hebrew messages reach her; a browser's "Failed to fetch" / "Load failed" is English (competitor audit 2026-11-16).
      // (In her language: our own message is already translated and marked `ours`, since it may be Arabic or English now;
      // a Hebrew server message goes through trv.)
      setError(err.ours && err.message ? err.message : err.message && /[\u0590-\u05FF]/.test(err.message) ? trv(err.message) : tr("לא הצלחנו לשמור. בדקי שיש חיבור לאינטרנט ונסי שוב."));
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div style={containerStyle}>
        <p style={{ fontSize:"var(--t-md)", color: "var(--ink-3)", fontFamily: "'Heebo','Assistant',sans-serif" }}><Spinner inline label={tr("רגע, טוענת")} /></p>
      </div>
    );
  }

  if (!tenantId) {
    return (
      <div dir={uiDir()} lang={lang} style={containerStyle}>
        <div data-testid="onboarding-load-failed" style={{ maxWidth: 420, margin: "0 auto", textAlign: "center", padding: "0 16px" }}>
          <p role="alert" style={{ fontSize: "var(--t-md)", color: "var(--ink)", lineHeight: 1.6, marginBottom: 16 }}>{error || tr("משהו נתקע אצלנו בטעינה. נסי לרענן את הדף.")}</p>
          <button type="button" onClick={() => window.location.reload()} style={{ minHeight: 48, padding: "0 28px", borderRadius: 999, border: "none", background: "var(--k-green, #1F3A30)", color: "var(--k-cream, #FBF8F1)", fontWeight: 700, fontSize: "var(--t-md)", fontFamily: "inherit", cursor: "pointer" }}>{tr("נסי שוב")}</button>
        </div>
      </div>
    );
  }

  const pc = data.primary_color || "#E9A9A1";
  // Onboarding runs before the app applies the --pc-* tokens, so derive the
  // tint here rather than relying on a variable that is not set on this route.
  const pcTint = lighten(pc, 0.90);

  return (
    <div dir={uiDir()} lang={lang} style={containerStyle}>
      {/* Ad-aligned pass: onboarding is a "moment" screen, same as /login and
          /signup - BrandBackdrop's bold corner flowers replace the old
          single quiet ChromeFlowerBg it shared with the dashboard chrome. */}
      <BrandBackdrop density="full" idPrefix="onboarding" />
      {/* One account per mobile: claims the number she verified at signup, or asks for it (app/PhoneGate.tsx). */}
      <PhoneGate />
      <style>{`
        @keyframes fadeIn { from {opacity:0;transform:translateY(8px)} to {opacity:1;transform:translateY(0)} }
        .step-body { animation: fadeIn 0.28s ease-out; }
        .ob-input:focus { border-color: ${pc} !important; background: var(--surface) !important; }
        .ob-btn-primary:hover:not(:disabled) { transform: translateY(-1px); box-shadow: 0 6px 16px ${pc}55; }
        .ob-btn-secondary:hover { background: var(--brand-cream, #F0EADE); }
        .swatch:hover { transform: scale(1.1); }
      `}</style>

      <div style={{ position: "relative", zIndex: 1, width: "100%", maxWidth: 460 }}>
        {/* Step 1 only: the FULL banner, flowers included - a real "welcome" moment. Steps 2-5 show the compact
            mark: the cropped banner took ~210px of a phone screen and pushed the form below the fold (found in the
            new-tenant walkthrough, 2026-10-12). */}
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 18 }}>
          {/* The wide banner has the Hebrew slogan drawn into it: an Arabic or English business gets the compact mark on every step. */}
          {step === 1 && lang === "he" ? (
            <Image
              src={BANNER_WIDE}
              alt={tr("קלמיה — עסק שפורח. חיים עם יותר שקט.")}
              width={BANNER_WIDE_W}
              height={BANNER_WIDE_H}
              priority
              style={{ width: "min(460px, 100%)", height: "auto", filter: "drop-shadow(0 10px 22px rgba(48,24,72,0.16))" }}
            />
          ) : (
            <Image
              src={LOGO_COMPACT}
              alt={tr("קלמיה")}
              width={150}
              height={44}
              style={{ width: 140, height: "auto" }}
            />
          )}
        </div>

      <div style={cardStyle}>

        {/* Her language, before anything else: the whole flow (and later her app and her clients' pages) follows it. */}
        <div role="radiogroup" aria-label={tr("שפת המערכת")} data-testid="onboarding-language" style={{ display: "flex", gap: 6, marginBottom: 18 }}>
          {LANGS.map((l) => {
            const sel = lang === l;
            return (
              <button key={l} type="button" role="radio" aria-checked={sel} lang={l} data-testid={`onboarding-language-${l}`} onClick={() => chooseLang(l)}
                style={{ flex: 1, minHeight: 40, padding: "6px 4px", borderRadius: "var(--r-sm)", fontSize: "var(--t-sm)", fontWeight: sel ? 700 : 600, border: sel ? `1.5px solid ${pc}` : "1px solid var(--line)", background: sel ? pcTint : "var(--surface)", color: "var(--ink)", cursor: "pointer", fontFamily: "inherit" }}>
                {LANG_LABELS[l]}
              </button>
            );
          })}
        </div>

        {/* Progress — written, not graphic. Step names with arrows between
            them, the current one in her accent. RTL reads right to left, so
            "←" points forward. */}
        <nav aria-label={tr("התקדמות")} style={{ marginBottom: 24 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8, fontSize: "var(--t-sm)" }}>
            <span aria-current="step" style={{ color: pc, fontWeight: 700 }}>{trv(STEP_NAMES[step - 1])}</span>
            <span style={{ color: "var(--ink-3)" }}>{tr("שלב {0} מתוך {1}", [step, STEP_NAMES.length])}</span>
          </div>
          <div aria-hidden style={{ display: "flex", gap: 5 }}>
            {STEP_NAMES.map((name, i) => (
              <span key={name} style={{ flex: 1, height: 4, borderRadius: 4, background: i + 1 <= step ? pc : "var(--line)" }} />
            ))}
          </div>
        </nav>

        {/* Steps */}
        <div key={step} className="step-body">
          {step === 1 && (
            <>
              <h1 style={titleStyle}><Icon name="smile" size={22}/> {tr("ברוכה הבאה!")}</h1>
              <p style={subtitleStyle}>{tr("שמחים שאת איתנו. נתחיל מהבסיס, ואת כל זה אפשר לשנות אחר כך.")}</p>
              <Field label={tr("שם העסק (יופיע ללקוחות שלך)")}>
                <input
                  className="ob-input"
                  value={data.business_name}
                  onChange={e => setData({ ...data, business_name: e.target.value })}
                  placeholder={tr("למשל: סטודיו רונית")}
                  style={inputStyle}
                />
              </Field>
              <Field label={tr("השם שלך")}>
                <input
                  className="ob-input"
                  value={data.therapist_name}
                  onChange={e => setData({ ...data, therapist_name: e.target.value })}
                  placeholder={tr("השם שלך")}
                  style={inputStyle}
                />
              </Field>
            </>
          )}

          {step === 2 && (
            <>
              <h1 style={titleStyle}><Icon name="phone" size={22}/> {tr("פרטי קשר ועיצוב")}</h1>
              <p style={subtitleStyle}>{tr("הטלפון שלך יופיע ללקוחות בדף הקביעה ובהודעות, ויצורף לבקשות תשלום בביט. אפשר להשאיר ריק.")}</p>
              <Field label={tr("טלפון העסק (וואטסאפ, ביט)")}>
                <input
                  className="ob-input"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  value={data.business_phone}
                  onChange={e => setData({ ...data, business_phone: e.target.value })}
                  placeholder="0501234567"
                  style={{ ...inputStyle, direction: "ltr" }}
                />
              </Field>
              {/* Her registration decides which legal document can be issued and how the income summary is
                  worked out. No button is pre-selected: it is her answer or it is blank (and the app says so). */}
              <Field label={tr("סוג העסק (עוסק פטור, מורשה או חברה) *")}>
                <div style={{ display: "flex", gap: 8 }}>
                  {[{ k: "exempt", l: tr("עוסק פטור") }, { k: "licensed", l: tr("עוסק מורשה") }, { k: "company", l: tr("חברה בע\"מ") }].map((o) => {
                    const on = (data.business_tax_status || "") === o.k;
                    return (
                      <button key={o.k} type="button" aria-pressed={on} onClick={() => { setData({ ...data, business_tax_status: o.k }); setTaxLater(false); setError(""); }}
                        style={{ flex: 1, padding: "11px 6px", borderRadius: "var(--r-sm)", fontSize: "var(--t-sm)", fontWeight: 600, cursor: "pointer", fontFamily: "inherit", border: on ? `1.5px solid ${pc}` : "1px solid var(--line)", background: on ? "var(--pc-tint)" : "var(--surface)", color: "var(--ink)" }}>
                        {trv(o.l)}
                      </button>
                    );
                  })}
                </div>
                <button type="button" data-testid="tax-later" aria-pressed={taxLater} onClick={() => { setData({ ...data, business_tax_status: "" }); setTaxLater(true); setError(""); }}
                  style={{ width: "100%", marginTop: 8, padding: "10px 6px", minHeight: 44, borderRadius: "var(--r-sm)", fontSize: "var(--t-sm)", fontWeight: 600, cursor: "pointer", fontFamily: "inherit", border: taxLater ? `1.5px solid ${pc}` : "1px dashed var(--line)", background: taxLater ? "var(--brand-cream, #FBF8F1)" : "transparent", color: "var(--ink)" }}>
                  {tr("עוד לא פתחתי תיק / לא בטוחה")}
                </button>
                {taxLater && <p data-testid="tax-later-note" style={{ fontSize: "var(--t-xs)", color: "var(--ink-2)", lineHeight: 1.5, marginTop: 6 }}>{tr("אין בעיה, אפשר להמשיך. כשתפתחי תיק, בוחרים את סוג העסק בהגדרות, ועד אז הקופה רושמת אישורי תשלום בלבד.")}</p>}
                <p style={{ fontSize: "var(--t-xs)", color: "var(--ink-3)", lineHeight: 1.5, marginTop: 6 }}>
                  {tr("זה קובע איך יחושב סיכום ההכנסות, ואיזה מסמך יופק אם תחברי בהמשך תוכנת קבלות. בחרי את מה שרשום אצלך במע״מ. לא בטוחה? אפשר לשנות בכל רגע בהגדרות.")}
                </p>
              </Field>
              {/* The one thing every new tenant must be told before her first
                  payment, not after: "אישור תשלום" (what she issues by default)
                  is not a legal receipt. The real disclosure text already lives
                  in Settings → תשלום and on every receipt/WhatsApp message - this
                  is just the first time she hears it, early enough to matter. */}
              <div style={{ background: "var(--brand-cream, #FBF8F1)", border: "1px solid var(--line)", borderRadius:"var(--r-sm)", padding: "11px 14px", fontSize:"var(--t-sm)", color: "var(--ink-2)", lineHeight: 1.6, marginBottom: 14 }}>
                {tr("שימי לב: המערכת מפיקה \"אישור תשלום\" בלבד, לא קבלה או חשבונית מס. קבלה חוקית צריכה לצאת מתוכנה רשומה; אפשר לחבר אחת (למשל מורנינג) מאוחר יותר תחת")} <strong style={{ color: pc }}>{tr("הגדרות ← תשלומים וקבלות")}</strong>.
              </div>
              <Field label={tr("הצבע של העסק שלך (בדף ההזמנות ובעיצובים)")}>
                <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
                  {PRESET_COLORS.map(c => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setData({ ...data, primary_color: c })}
                      className="swatch"
                      title={swatchLabel(c)}
                      aria-label={swatchLabel(c)}
                      aria-pressed={data.primary_color.toLowerCase() === c.toLowerCase()}
                      style={{
                        width: 40, height: 40, borderRadius: "50%", padding: 0, // 40px: a finger hits it on a phone (was 30)
                        border: data.primary_color.toLowerCase() === c.toLowerCase() ? `3px solid var(--ink)` : "2px solid var(--line)",
                        background: c, cursor: "pointer", transition: "transform 0.15s",
                      }}
                    />
                  ))}
                  {/* Any other colour: the phone's own picker, behind one more circle. No colour-code field (2026-12-02 clarity pass:
                      a "#E9A9A1" box is jargon on day one; the exact code is still editable later in Settings). */}
                  <label className="swatch" title={tr("צבע אחר")} aria-label={tr("צבע אחר")}
                    style={{ position: "relative", width: 40, height: 40, borderRadius: "50%", cursor: "pointer", overflow: "hidden",
                      border: PRESET_COLORS.some(c => c.toLowerCase() === data.primary_color.toLowerCase()) ? "2px solid var(--line)" : "3px solid var(--ink)",
                      background: "conic-gradient(#e57373, #ffb74d, #fff176, #81c784, #64b5f6, #ba68c8, #e57373)" }}>
                    <input type="color" value={data.primary_color} onChange={e => setData({ ...data, primary_color: e.target.value })}
                      style={{ position: "absolute", inset: 0, opacity: 0, width: "100%", height: "100%", cursor: "pointer" }} />
                  </label>
                </div>
              </Field>
            </>
          )}

          {step === 4 && (
            <>
              <h1 style={titleStyle}>{tr("התחום שלך והשירותים")}</h1>
              <p style={subtitleStyle}>
                {tr("באיזה תחום את עובדת? אפשר לסמן יותר מאחד. מכאן והלאה נראה לך רק טיפולים רלוונטיים.")}
              </p>
              <div style={{ marginBottom: 18 }}>
                <FieldPicker
                  value={data.business_fields}
                  onChange={(fields) => {
                    setData({ ...data, business_fields: fields });
                    // The "pick at least one field" warning stayed on screen after she picked one (2026-11-08 QA).
                    if (fields.length > 0) setError("");
                    // A field she unticks takes its picked treatments with it: they are no longer in the picker, so they must not be
                    // inserted onto her booking page behind her back (2026-10-21 audit). Picks with no field stay.
                    setPickedServices((prev) => prev.filter((p) => !p.field || (fields as string[]).includes(p.field)));
                  }}
                  accent={pc}
                  accentTint={pcTint}
                />
              </div>

              {data.business_fields.length === 0 ? (
                <div style={{ background: "var(--brand-cream, #FBF8F1)", borderRadius:"var(--r-sm)", padding: "11px 14px", fontSize:"var(--t-sm)", color: "var(--ink-2)", lineHeight: 1.6 }}>
                  {tr("בחרי את התחום שלך כדי שנציע לך טיפולים מתאימים.")}
                </div>
              ) : (
                <>
                  <p style={{ fontSize:"var(--t-sm)", color: "var(--ink-3)", marginBottom: 12, lineHeight: 1.6 }}>
                    {tr("סימני את הטיפולים שאת מבצעת, ורק אותם נוסיף. המחירים הם הצעה לפי המקובל בשוק ואפשר לשנות כל אחד מהם כאן, או אחר כך בהגדרות.")}
                  </p>
                  <ServiceTemplatePicker
                    value={pickedServices}
                    onChange={setPickedServices}
                    fields={data.business_fields}
                    accent={pc}
                    accentTint={pcTint}
                  />
                </>
              )}
              {data.business_fields.length > 0 && (
              <div style={{ background: pcTint, border: "1px solid var(--line)", borderRadius:"var(--r-md)", padding: "12px 15px", marginTop: 12 }}>
                <p style={{ fontSize:"var(--t-sm)", color: "var(--ink-2)", lineHeight: 1.7, margin: 0 }}>
                  {pickedServices.length === 0
                    ? tr("לא נוסיף שום טיפול שלא סימנת. אפשר להוסיף הכל ידנית מאוחר יותר תחת הגדרות ← שירותים.")
                    : tr("{0} טיפולים יתווספו למחירון שלך. משם הם שלך לגמרי. אפשר לשנות שם, מחיר או משך בכל רגע.", [pickedServices.length])}
                </p>
              </div>
              )}
            </>
          )}

          {step === 5 && (
            <>
              <h1 style={titleStyle}><Icon name="download" size={22}/> {tr("את רוצה להביא לקוחות ממקום אחר?")}</h1>
              {!showChooser ? (
                <>
                  <p style={subtitleStyle}>
                    {tr("אם את עוברת ממערכת אחרת, אפשר להעביר את רשימת הלקוחות והמחירון לכאן בכמה דקות, בלי להקליד הכל מחדש. מייצאים מהתוכנה הקודמת לאקסל, מעתיקים ומדביקים. אנחנו נשאל מה כל עמודה מייצגת.")}
                  </p>
                  <div style={{ background: pcTint, border: "1px solid var(--line)", borderRadius:"var(--r-md)", padding: "13px 15px", marginTop: 4 }}>
                    <p style={{ fontSize:"var(--t-sm)", color: "var(--ink-2)", lineHeight: 1.7, margin: 0 }}>
                      {tr("אפשר גם לדלג עכשיו ולעשות את זה מתי שנוח. הייבוא תמיד מחכה לך תחת")} <strong style={{ color: pc }}>{tr("הגדרות ← לקוחות ופניות")}</strong>{tr(", וגם בכרטיס \"3 צעדים לתור הראשון\" במסך הבית.")}
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <p style={subtitleStyle}>
                    {saving
                      ?<Spinner inline label={tr("רגע, שומרים את ההגדרות ופותחים את הייבוא")}/>: tr("מה להעביר קודם? נשמור את ההגדרות ונמשיך ישר לשם.")}
                  </p>
                  <ImportChooser onPick={k => finish(k)} accent={pc} accentTint={pcTint} />
                </>
              )}
            </>
          )}

          {step === 3 && (
            <>
              <h1 style={titleStyle}><Icon name="clock" size={22}/> {tr("שעות עבודה")}</h1>
              <p style={subtitleStyle}>{tr("מתי את בדרך כלל מתחילה ומסיימת (בשעון של 24 שעות, למשל 9 עד 18). נתחיל עם השעות האלה בימים ראשון עד חמישי, שישי עד 14:00 ושבת סגור. בהגדרות ← שעות אפשר לשנות כל יום, כולל שישי, שבת ושעות ערב.")}</p>
              <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 14 }}>
                <Field label={tr("התחלה")} inline>
                  <input
                    className="ob-input"
                    type="number"
                    min={0}
                    max={23}
                    value={data.working_hours_start}
                    onChange={e => setData({ ...data, working_hours_start: Number(e.target.value) })}
                    style={{ ...inputStyle, textAlign: "center" }}
                  />
                </Field>
                <span style={{ fontSize:"var(--t-xl)", color: "var(--ink-3)", marginTop: 22, fontWeight: 600 }}>{tr("עד")}</span>
                <Field label={tr("סיום")} inline>
                  <input
                    className="ob-input"
                    type="number"
                    min={1}
                    max={24}
                    value={data.working_hours_end}
                    onChange={e => setData({ ...data, working_hours_end: Number(e.target.value) })}
                    style={{ ...inputStyle, textAlign: "center" }}
                  />
                </Field>
              </div>
              <div style={{ background: "var(--brand-cream, #FBF8F1)", borderRadius:"var(--r-sm)", padding: "11px 14px", fontSize:"var(--t-sm)", color: "var(--ink-2)", lineHeight: 1.6 }}>
                {STEP_NAMES.length - step === 1 ? tr("כמעט סיימנו, עוד שלב אחד ואנחנו בפנים.") : tr("כמעט סיימנו, עוד {0} שלבים קצרים ואנחנו בפנים.", [STEP_NAMES.length - step])}
              </div>
            </>
          )}
        </div>

        {/* Error */}
        {error && (
          <div style={{ background: "rgba(224,91,111,0.10)", border: "1px solid var(--danger)", color: "var(--danger)", padding: "10px 14px", borderRadius:"var(--r-sm)", fontSize:"var(--t-sm)", marginTop: 14, textAlign: "start" }}>
            ⚠️ {error}
          </div>
        )}

        {/* Footer */}
        <div style={{ display: "flex", gap: 8, marginTop: 26, alignItems: "center", flexWrap: "wrap" }}>
          {step > 1 && !saving && (
            <button onClick={prev} className="ob-btn-secondary" style={btnSecondaryStyle}>
              {tr("→ הקודם")}
            </button>
          )}

          {step < STEP_NAMES.length ? (
            <>
              {!(step === 1 && !data.business_name.trim()) && !(step === 4 && data.business_fields.length === 0) && !(step === 2 && !data.business_tax_status && !taxLater) && (
                <button onClick={next} className="ob-btn-secondary" style={{ ...btnSecondaryStyle, marginInlineStart: "auto", color: "var(--ink-3)" }}>
                  {tr("דלגי")}
                </button>
              )}
              <button onClick={next} className="ob-btn-primary" style={{ ...btnPrimaryStyle, background: pc, color: contrastOn(pc) }}>
                {tr("הבא ←")}
              </button>
            </>
          ) : (
            // "ייבוא נתונים" only opens the chooser - it deliberately does NOT
            // save first. Saving before showing the list made the button feel
            // broken: nothing happened until the round-trip came back. The save
            // now runs once she picks a kind, on her way into the wizard.
            <>
              {!showChooser && (
                <button onClick={()=>setShowChooser(true)} className="ob-btn-secondary"
                  style={{ ...btnSecondaryStyle, marginInlineStart: "auto", color: "var(--ink-3)" }}>
                  {tr("יש לי נתונים לייבוא")}
                </button>
              )}
              <button onClick={()=>finish(null)} disabled={saving} className="ob-btn-primary"
                style={{ ...btnPrimaryStyle, background: pc, color: contrastOn(pc) }}>
                {saving ?<Spinner inline label={tr("שומרת")}/>: tr("סיום ופתיחת היומן ←")}
              </button>
            </>
          )}
        </div>
      </div>
      </div>

      {/* Tiny footer hint */}
      <p style={{ marginTop: 14, fontSize:"var(--t-sm)", color: "var(--ink-3)", fontFamily: "'Heebo','Assistant',sans-serif" }}>
        {/* The gear is an inline SVG in the app now, so naming an emoji here
            points her at a glyph that no longer appears anywhere. */}
        {tr("תמיד אפשר לעדכן את כל ההגדרות מאוחר יותר במסך ההגדרות")}
      </p>
    </div>
  );
}

// === Sub-components ===
function Field({ label, children, inline = false }: { label: string; children: React.ReactNode; inline?: boolean }) {
  return (
    <div style={{ marginBottom: inline ? 0 : 14, flex: inline ? 1 : undefined }}>
      <label style={{ display: "block", fontSize:"var(--t-xs)", color: "var(--ink-2)", fontWeight: 600, marginBottom: 6 }}>{trv(label)}</label>
      {children}
    </div>
  );
}

// === Styles ===
const containerStyle: React.CSSProperties = {
  position: "relative",
  zIndex: 0,
  overflow: "hidden",
  minHeight: "100dvh",
  // Flat cream now, not a (visually identical) two-stop gradient - the real
  // wash comes from BrandBackdrop, same as /login and /signup.
  background: "var(--brand-cream, #F0EADE)",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  padding: 18,
  fontFamily: "'Heebo','Assistant',sans-serif",
};

const cardStyle: React.CSSProperties = {
  width: "100%",
  maxWidth: 460,
  background: "var(--surface)",
  borderRadius:"var(--r-lg)",
  padding: 28,
  boxShadow:"var(--shadow-lg)",
  border: "1px solid var(--line)",
};

const titleStyle: React.CSSProperties = {
  fontSize:"var(--t-2xl)",
  fontWeight: 800,
  color: "var(--ink)",
  marginBottom: 6,
  lineHeight: 1.3,
};

const subtitleStyle: React.CSSProperties = {
  fontSize:"var(--t-sm)",
  color: "var(--ink-3)",
  marginBottom: 22,
  lineHeight: 1.6,
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  border: "1.5px solid var(--line)",
  borderRadius:"var(--r-sm)",
  padding: "11px 13px",
  fontSize:"var(--t-md)",
  fontFamily: "inherit",
  outline: "none",
  background: "var(--brand-cream, #FBF8F1)",
  color: "var(--ink)",
  transition: "border-color 0.15s, background 0.15s",
};

const btnPrimaryStyle: React.CSSProperties = {
  padding: "11px 24px",
  border: "none",
  borderRadius:"var(--r-sm)",
  color: "var(--surface)",
  fontSize:"var(--t-md)",
  fontWeight: 700,
  cursor: "pointer",
  fontFamily: "inherit",
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  transition: "transform 0.15s, box-shadow 0.15s",
};

const btnSecondaryStyle: React.CSSProperties = {
  padding: "11px 16px",
  border: "1.5px solid var(--line)",
  borderRadius:"var(--r-sm)",
  background: "var(--surface)",
  fontSize:"var(--t-md)",
  color: "var(--ink-2)",
  cursor: "pointer",
  fontFamily: "inherit",
  fontWeight: 500,
  transition: "background 0.15s",
};
