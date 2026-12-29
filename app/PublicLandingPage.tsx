"use client";
// app/PublicLandingPage.tsx
//
// The public landing page at /[slug] (v2). Mobile-first, RTL, one column.
//
// The rule this page is built on: NOTHING is invented. Every section reads a
// value the tenant actually entered (or a client actually wrote, for reviews)
// and hides itself when that value is missing - no placeholder reviews, no
// stock "before/after", no follower counts, no default hours. A brand-new
// tenant gets a short, clean page with her name, her services and a way to
// reach her; it grows as she fills in Settings.
//
// Booking itself is not re-implemented here: "Book online" goes to the existing
// flow at /book?t=<tenant>, which is the same BookingPage the old /[slug] showed
// (still reachable at /[slug]?v=old).
//
// Colours: only the tenant's accent tokens (--pc-*, set once by accentStyle on
// the root) and the shared ink / cream tokens. Nothing hardcoded except the nail
// polish swatches, which are content (a colour to pick), not theme.

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { rememberSource } from "@/lib/bookingSource";
import Image from "next/image";
import Icon from "./Icon";
import { PoweredBy } from "./PublicChrome";
import PublicFooterLinks from "./PublicFooterLinks";
import GiftVoucherLink from "./GiftVoucherLink";
import { NextSlot, TreatmentQuiz } from "./PublicWow";
import { quizAvailable } from "@/lib/treatmentQuiz";
import { accentStyle } from "@/lib/theme";
import { resolveBranding } from "@/lib/branding";
import { logoSrc } from "@/lib/logoSrc";
import { displayName, reviewerName } from "@/lib/personName";
import { normalizeBusinessHours } from "@/lib/businessHours";
import { useTr } from "@/lib/i18n/useTr";
import { useLang } from "@/lib/i18n/react";
import { dirOf, localeOf } from "@/lib/i18n/core";
import {
  DAYS_HE, fmtHour, israelClock, openStatus, openStatusLabel, planMessage, todayHours, waHref,
  publicContact, serviceMetaText, moneyText, gridLayout, firstShown, cleanMedia, cleanResultMedia,
  type OpenStatus,
} from "@/lib/publicLanding";

type Service = { id?: string | number; name?: string; price?: number | string | null; duration?: number | string | null; description?: string | null; field?: string | null; active?: boolean | null };
type Review = { client_name?: string | null; rating?: number | null; body?: string | null; created_at?: string | null };
// A published treatment result, already cleaned by lib/results.js's cleanPublicResults (consent-recorded rows only).
export type PublicResult = { id: string; serviceId: string; serviceName: string; before: string; after: string; caption: string; sessions: number | null };
type LightboxItem = { src: string; before?: string; caption?: string };

// Classic salon shades. Shown only to a tenant that works in nails; the pick is
// optional and only adds one line to the WhatsApp message.
const POLISH = [
  { name: "נוד", hex: "#E3BFA6" },
  { name: "ורוד עדין", hex: "#F2B8C6" },
  { name: "אדום קלאסי", hex: "#B3122E" },
  { name: "בורדו", hex: "#6B1A2C" },
  { name: "לבן חלבי", hex: "#F4EFE6" },
  { name: "פרנץ'", hex: "#FBEFEA" },
  { name: "שחור", hex: "#1E1B1F" },
  { name: "כחול נייבי", hex: "#1F2B4D" },
  { name: "ירוק זית", hex: "#5E6B3A" },
  { name: "סגול לילך", hex: "#B49AC9" },
];

const FIELD_TITLE: Record<string, string> = { cosmetics: "קוסמטיקה וטיפוח", nails: "ציפורניים" };

const ink = "var(--ink, #2A2233)";
const ink2 = "var(--ink-2, #4E4658)";
const hair = "var(--pc-soft)";
const surface = "var(--brand-surface, #FFFFFF)";
const cream = "var(--brand-cream, #FDFBF9)";

function priceOf(s: Service): number { const n = Number(s.price); return Number.isFinite(n) && n > 0 ? n : 0; }
function minutesOf(s: Service): number { const n = Number(s.duration); return Number.isFinite(n) && n > 0 ? n : 0; }

function Stars({ value, size = 14 }: { value: number; size?: number }) {
  const full = Math.round(value);
  return (
    <span aria-hidden="true" style={{ color: "var(--pc-text)", fontSize: size, letterSpacing: 1 }}>
      {[1, 2, 3, 4, 5].map((n) => <span key={n}>{n <= full ? "★" : "☆"}</span>)}
    </span>
  );
}

// onFail: the picture did not load. A gallery or result tile then removes itself (the page drops that address), so a
// visitor never sees an empty frame where her work should be. Without onFail (hero, portrait) a soft wash of her colour stays.
function Photo({ src, eager = false, sizes, style, onFail }: { src: string; eager?: boolean; sizes: string; style?: CSSProperties; onFail?: (src: string) => void }) {
  const [bad, setBad] = useState(false);
  if (bad) return <div aria-hidden="true" style={{ ...style, background: "var(--pc-tint)" }} />;
  return (
    <div style={{ position: "relative", overflow: "hidden", ...style }}>
      <Image src={src} alt="" fill sizes={sizes} quality={75}
        preload={eager} fetchPriority={eager ? "high" : undefined} loading={eager ? undefined : "lazy"}
        unoptimized={/\.svg(\?|$)/i.test(src)} onError={() => { setBad(true); onFail?.(src); }}
        style={{ objectFit: "cover", objectPosition: "center" }} />
    </div>
  );
}

// Before/after: drag anywhere on the photo (pointer events, so touch and mouse both work; vertical scrolling stays
// with the page), or use the arrow keys on the hidden range input.
function BeforeAfter({ before, after }: { before: string; after: string }) {
  const tr = useTr();
  const [pos, setPos] = useState(50);
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (r.width) setPos(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)));
  };
  const pill: CSSProperties = { position: "absolute", bottom: 8, padding: "2px 10px", borderRadius: 999, background: "rgba(0,0,0,.5)", color: "#fff", fontSize: 13, fontWeight: 700 };
  return (
    <div dir="ltr"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e); }}
      style={{ position: "relative", width: "100%", height: "100%", touchAction: "pan-y", userSelect: "none" }}>
      <Photo src={after} sizes="(max-width: 560px) 100vw, 520px" style={{ position: "absolute", inset: 0 }} />
      <div style={{ position: "absolute", inset: 0, clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
        <Photo src={before} sizes="(max-width: 560px) 100vw, 520px" style={{ position: "absolute", inset: 0 }} />
      </div>
      <div aria-hidden="true" style={{ position: "absolute", top: 0, bottom: 0, left: pos + "%", width: 2, marginLeft: -1, background: "#fff" }}>
        <span style={{ position: "absolute", top: "50%", left: "50%", width: 32, height: 32, margin: "-16px 0 0 -16px", borderRadius: "50%", background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", color: "#444", boxShadow: "0 2px 8px rgba(0,0,0,.25)" }}>‹›</span>
      </div>
      <span aria-hidden="true" style={{ ...pill, left: 8 }}>{tr("לפני")}</span>
      <span aria-hidden="true" style={{ ...pill, right: 8 }}>{tr("אחרי")}</span>
      <input type="range" min={0} max={100} value={Math.round(pos)} onChange={(e) => setPos(Number(e.target.value))} aria-label={tr("השוואת לפני ואחרי")}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, pointerEvents: "none", margin: 0 }} />
    </div>
  );
}

// Full-screen viewer for the gallery and the results. Arrows, swipe, Esc and the backdrop all work; the page behind
// does not scroll while it is open. A swipe is ignored on a before/after item, where dragging moves the slider.
function Lightbox({ items, index, title, onClose, onStep }: { items: LightboxItem[]; index: number; title: string; onClose: () => void; onStep: (d: number) => void }) {
  const tr = useTr();
  // RTL (he/ar): left goes forward. LTR (en): right goes forward. Glyphs, keys and swipes all follow.
  const fwd = useLang() === "en" ? -1 : 1;
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const startX = useRef<number | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      // RTL: the left arrow goes forward, the right arrow goes back (LTR: the other way round).
      if (e.key === "ArrowLeft") onStep(fwd);
      if (e.key === "ArrowRight") onStep(-fwd);
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose, onStep, fwd]);
  const it = items[index];
  if (!it) return null;
  const arrow: CSSProperties = { width: 44, height: 44, borderRadius: "50%", border: "none", background: "rgba(255,255,255,.16)", color: "#fff", fontSize: 26, cursor: "pointer", fontFamily: "inherit" };
  return (
    <div role="dialog" aria-modal="true" aria-label={title} onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 100, background: "rgba(15,12,18,.92)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "56px 12px 20px" }}>
      <button ref={closeRef} onClick={onClose} aria-label={tr("סגירה")} style={{ ...arrow, position: "absolute", top: 10, left: 10 }}>×</button>
      <div onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => { if (!it.before) startX.current = e.clientX; }}
        onPointerUp={(e) => {
          if (startX.current == null) return;
          const dx = e.clientX - startX.current;
          startX.current = null;
          // RTL: a swipe to the right moves forward (LTR: to the left).
          if (Math.abs(dx) > 40) onStep(dx > 0 ? fwd : -fwd);
        }}
        style={{ position: "relative", width: "min(100%, 520px)", aspectRatio: it.before ? "3 / 4" : "1 / 1", maxHeight: "72vh", borderRadius: 14, overflow: "hidden", background: "#000", touchAction: it.before ? "pan-y" : "none" }}>
        {it.before
          ? <BeforeAfter key={it.src} before={it.before} after={it.src} />
          : (
            <div style={{ position: "absolute", inset: 0 }}>
              <Image src={it.src} alt="" fill sizes="(max-width: 560px) 100vw, 520px" quality={80} unoptimized={/\.svg(\?|$)/i.test(it.src)} style={{ objectFit: "contain" }} />
            </div>
          )}
      </div>
      {it.caption && <p onClick={(e) => e.stopPropagation()} style={{ margin: "12px 0 0", maxWidth: 520, color: "#fff", fontSize: 15, lineHeight: 1.6, textAlign: "center" }}>{it.caption}</p>}
      {items.length > 1 && (
        <div onClick={(e) => e.stopPropagation()} style={{ display: "flex", alignItems: "center", gap: 18, marginTop: 12, color: "#fff" }}>
          <button onClick={() => onStep(-1)} aria-label={tr("הקודמת")} style={arrow}>{fwd === 1 ? "›" : "‹"}</button>
          <span style={{ fontSize: 14 }}>{index + 1} / {items.length}</span>
          <button onClick={() => onStep(1)} aria-label={tr("הבאה")} style={arrow}>{fwd === 1 ? "‹" : "›"}</button>
        </div>
      )}
    </div>
  );
}

function Section({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="lp-sec" aria-label={title}>
      <h2 className="serif lp-h2">{title}</h2>
      {children}
    </section>
  );
}

export default function PublicLandingPage({
  tenantId, settings, services: servicesIn, reviews: reviewsIn, results: resultsIn,
}: {
  tenantId: string;
  settings: Record<string, any> | null;
  services: Service[] | null;
  reviews: Review[] | null;
  results?: PublicResult[] | null;
}) {
  const tr = useTr();
  const lang = useLang();
  const brand = useMemo(() => resolveBranding(settings), [settings]);
  // The visit's source (?src= / ?ref=), remembered so the booking page it leads to can record it (lib/bookingSource.ts).
  useEffect(() => { if (typeof window !== "undefined") rememberSource(tenantId, window.location.search); }, [tenantId]);
  const services = useMemo(
    () => (servicesIn || []).filter((s) => s && s.active !== false && String(s.name || "").trim()),
    [servicesIn]
  );
  const reviews = useMemo(
    () => (reviewsIn || []).filter((r) => r && Number(r.rating) >= 1 && (String(r.body || "").trim() || String(r.client_name || "").trim())),
    [reviewsIn]
  );

  // The clock is read only in the browser: the server render and the first
  // client render must match, and "open now" is about the visitor's moment.
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  // The sticky bar appears once the hero's own buttons have scrolled away, so
  // the two rows of the same buttons are never on screen together.
  const heroCtaRef = useRef<HTMLDivElement | null>(null);
  const [heroCtaVisible, setHeroCtaVisible] = useState(true);
  useEffect(() => {
    const el = heroCtaRef.current;
    // No hero buttons at all (no services, no phone): nothing to duplicate, so the bar shows from the start.
    if (!el) { setHeroCtaVisible(false); return; }
    if (typeof IntersectionObserver === "undefined") return;
    // "Visible" also while the buttons are still BELOW the fold (a tall hero photo pushes them there on a phone):
    // the bar is for after she has scrolled past them, not a second copy under them on first load.
    const io = new IntersectionObserver(([e]) => setHeroCtaVisible(e.isIntersecting || e.boundingClientRect.top > 0), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Plan-your-treatment state.
  const [picked, setPicked] = useState<string[]>([]);
  const [polish, setPolish] = useState<string | null>(null);

  // ── Derived, all from real data ────────────────────────────────────────────
  const bizName = brand.businessName || "";
  const person = [displayName(brand.therapistName || ""), brand.therapistTitle].filter(Boolean).join(" · ");
  const headline = brand.welcomeHeadline || "";
  const personName = displayName(brand.therapistName || "");
  // "Nice to meet you" needs her own photo: without one the section is hidden and her description stays in the hero.
  // With it, the longer description moves to that section and the hero keeps the short welcome line, so the same
  // paragraph is never on the page twice.
  const aboutShown = !!brand.portraitUrl && !!(brand.businessDescription || personName);
  const description = aboutShown
    ? (brand.welcomeMessage && brand.welcomeMessage !== brand.businessDescription ? brand.welcomeMessage : "")
    : brand.businessDescription || brand.welcomeMessage || "";
  // Every contact and location value comes from her own settings row, through one reader (lib/publicLanding.ts publicContact):
  // no demo values, no defaults, nothing from another business. An empty field hides its line or button.
  const contact = useMemo(() => publicContact(settings), [settings]);
  const { arrivalNote, fbHref, waPhone, phoneShown, tel, address, google, igHandle, hoursKnown, navHref } = contact;
  const waBase = waHref(waPhone, planMessage(bizName, [], null, tr));
  const week = hoursKnown ? normalizeBusinessHours(settings) : null;
  const status: OpenStatus | null = now ? openStatus(settings, now) : null;
  const today = now ? todayHours(settings, now) : null;
  const todayDow = now ? israelClock(now).dow : -1;
  // The polish picker needs a nails business AND a nails treatment to pick it for. A tenant marked "nails" whose
  // menu is all cosmetics would otherwise be offered polish colours for a facial. Services saved before
  // service_prices.field existed carry no field, so a menu with no field at all still counts.
  const isNails = brand.fields.includes("nails")
    && (services.some((s) => s.field === "nails") || !services.some((s) => s.field));
  const fieldsInMenu = Array.from(new Set(services.map((s) => (s.field === "nails" || s.field === "cosmetics" ? s.field : "")))).filter(Boolean);
  const groupByField = brand.fields.length > 1 && fieldsInMenu.length > 1;
  const groups: { key: string; title: string; items: Service[] }[] = groupByField
    ? [...fieldsInMenu.map((f) => ({ key: f, title: FIELD_TITLE[f] ? tr(FIELD_TITLE[f]) : f, items: services.filter((s) => s.field === f) })),
       { key: "other", title: tr("עוד טיפולים"), items: services.filter((s) => s.field !== "nails" && s.field !== "cosmetics") }]
        .filter((g) => g.items.length)
    : [{ key: "all", title: "", items: services }];

  // Pictures that failed to load in this visit: their tiles leave the grid, and a section left with none hides itself.
  const [broken, setBroken] = useState<string[]>([]);
  const markBroken = useCallback((src: string) => setBroken((b) => (b.includes(src) ? b : [...b, src])), []);

  // Gallery: her uploads only (gallery + atmosphere photos), loadable addresses, each once, never her logo again.
  const gallery = cleanMedia([...(brand.gallery || []), ...(brand.clinicPhotos || [])], [brand.logoUrl])
    .filter((src) => !broken.includes(src));
  const [galleryOpen, setGalleryOpen] = useState(false);
  const GALLERY_FIRST = 6;
  const galleryFirst = firstShown(gallery.length, GALLERY_FIRST);
  const galleryShown = galleryOpen ? gallery : gallery.slice(0, galleryFirst);
  const galleryGrid = gridLayout(galleryShown.length, 3);

  // Treatment results: published with a consent record (the database serves nothing else), with a loadable photo.
  const results = cleanResultMedia(resultsIn).filter((r) => !broken.includes(r.after));
  const RESULTS_FIRST = 4;
  const [resultsOpen, setResultsOpen] = useState(false);
  // "One more result" behind a button is a tap for one photo: with one left over, all of them show.
  const resultsFirst = firstShown(results.length, RESULTS_FIRST);
  const resultsShown = resultsOpen ? results : results.slice(0, resultsFirst);
  const resultsGrid = gridLayout(resultsShown.length, 2);

  // One viewer for both lists: which list and which item is open.
  const [viewer, setViewer] = useState<{ kind: "gallery" | "results"; index: number } | null>(null);
  const viewerItems: LightboxItem[] = viewer?.kind === "results"
    ? results.map((r) => ({ src: r.after, before: r.before || undefined, caption: [r.serviceName, r.caption, r.sessions ? tr("{0} טיפולים", [r.sessions]) : ""].filter(Boolean).join(" · ") }))
    : gallery.map((src) => ({ src }));
  const closeViewer = useCallback(() => setViewer(null), []);
  const resultsCount = results.length, galleryCount = gallery.length;
  const stepViewer = useCallback((d: number) => setViewer((v) => {
    if (!v) return v;
    const n = v.kind === "results" ? resultsCount : galleryCount;
    return n ? { ...v, index: (v.index + d + n) % n } : null;
  }), [resultsCount, galleryCount]);

  // Her own photo per treatment (Settings > treatment photos). Services without one stay in the plain list:
  // a stock default photo would be someone else's work presented as hers.
  const ownImage = (s: Service): string => {
    const u = brand.serviceImages?.[String(s.id ?? "")];
    return typeof u === "string" ? u.trim() : "";
  };

  // Real reviews only (written by clients, published). Their own average.
  const reviewsAvg = reviews.length ? reviews.reduce((a, r) => a + Number(r.rating || 0), 0) / reviews.length : 0;

  const bookBase = `/book?t=${encodeURIComponent(tenantId)}`;
  // The treatment the "next free slot" is for: the first line of her menu, or what the quiz just recommended (app/PublicWow.tsx).
  const [slotService, setSlotService] = useState<Service | null>(null);
  const onQuizPick = useCallback((x: unknown) => setSlotService(x as Service), []);
  const canBook = services.length > 0;
  // Her main "book" buttons skip the second landing: one treatment opens straight on its dates, several land on
  // the list of treatments (2026-10-23 pass: three taps from her link to a calendar).
  const bookStart = services.length === 1 ? `${bookBase}&service=${encodeURIComponent(String(services[0].name))}` : `${bookBase}&go=services`;

  const pickedServices = services.filter((s) => picked.includes(String(s.name)));
  const totalMin = pickedServices.reduce((a, s) => a + minutesOf(s), 0);
  const allPriced = pickedServices.length > 0 && pickedServices.every((s) => priceOf(s) > 0);
  const totalPrice = pickedServices.reduce((a, s) => a + priceOf(s), 0);
  const planWa = waHref(waPhone, planMessage(bizName, picked, polish, tr));

  // Stats: only values that exist. Rating prefers Google; with no Google rating,
  // the clients' own published reviews (three or more, so one 5 is not a statistic).
  const stats: { value: string; label: string }[] = [];
  if (google) stats.push({ value: google.rating.toFixed(1) + "★", label: tr("דירוג בגוגל") });
  else if (reviews.length >= 3) stats.push({ value: reviewsAvg.toFixed(1) + "★", label: tr("דירוג לקוחות") });
  if (google?.count) stats.push({ value: google.count.toLocaleString(localeOf(lang)), label: tr("ביקורות בגוגל") });
  else if (reviews.length >= 3) stats.push({ value: String(reviews.length), label: tr("ביקורות לקוחות") });
  if (today) stats.push({ value: fmtHour(today.close), label: tr("שעת סגירה היום") });

  const toggle = (name: string) => setPicked((p) => (p.includes(name) ? p.filter((x) => x !== name) : [...p, name]));

  const barItems = [
    waBase && { key: "wa", href: waBase, label: tr("וואטסאפ"), icon: "whatsapp", external: true },
    tel && { key: "call", href: tel, label: tr("התקשרות"), icon: "phone", external: false },
    navHref && { key: "nav", href: navHref, label: tr("ניווט"), icon: "pin", external: true },
    canBook && { key: "book", href: bookStart, label: tr("קביעת תור"), icon: "calendar", external: false, primary: true },
  ].filter(Boolean) as { key: string; href: string; label: string; icon: string; external: boolean; primary?: boolean }[];
  const barShown = barItems.length > 0 && !heroCtaVisible;

  return (
    <div dir={dirOf(lang)} lang={lang} style={{ ...accentStyle(brand.primary), background: cream, color: ink, minHeight: "100dvh", fontFamily: "var(--font-assistant), 'Assistant', sans-serif", overflowX: "hidden" }}>
      <style>{`
        .serif { font-family: var(--font-frank), 'Frank Ruhl Libre', serif; }
        .lp-wrap { width: 100%; max-width: 560px; margin: 0 auto; padding-bottom: calc(96px + env(safe-area-inset-bottom, 0px)); }
        /* Kalmea's own homepage uses the same .lp-sec / .lp-h2 names in app/globals.css (52px, 76px on wide screens, of padding),
           and they leaked onto her page: 36px side insets and a tall empty band between sections. Set here in full, so only these apply. */
        .lp-sec { margin: 0 16px 36px; padding: 0; }
        .lp-h2 { margin: 0 0 12px; font-size: var(--t-xl, 22px); font-weight: 700; line-height: 1.3; color: ${ink}; text-align: center; }
        .lp-card { background: ${surface}; border: 1px solid ${hair}; border-radius: var(--r-card, 18px); padding: 16px; box-shadow: var(--shadow-sm); }
        .lp-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 48px; padding: 0 20px; border-radius: var(--r-full, 999px); font-family: inherit; font-size: var(--t-md, 16px); font-weight: 700; text-decoration: none; cursor: pointer; border: none; transition: transform .15s, filter .15s; -webkit-tap-highlight-color: transparent; }
        .lp-btn:active { transform: scale(.98); }
        .lp-primary { background: var(--pc); color: var(--pc-contrast, #fff); box-shadow: 0 10px 24px -14px var(--pc-shadow); }
        .lp-ghost { background: ${surface}; color: var(--pc-text); border: 1.5px solid var(--pc); }
        .lp-chips { display: grid; gap: 8px; }
        .lp-chip { display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; min-width: 0; min-height: 44px; padding: 6px 12px; border-radius: var(--r-full, 999px); border: 1.5px solid ${hair}; background: ${surface}; color: ${ink}; font-family: inherit; font-size: var(--t-sm, 15px); font-weight: 600; line-height: 1.25; cursor: pointer; text-align: center; overflow-wrap: anywhere; }
        .lp-chip > svg { flex-shrink: 0; }
        .lp-chip[aria-pressed="true"] { background: var(--pc-tint); border-color: var(--pc); color: var(--pc-text); }
        .lp-link { color: var(--pc-text); font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
        .lp-bar { position: fixed; inset-inline: 0; bottom: 0; z-index: 50; background: ${surface}; border-top: 1px solid ${hair}; box-shadow: 0 -8px 24px -18px rgba(0,0,0,.35); padding: 8px 10px calc(8px + env(safe-area-inset-bottom, 0px)); transform: translateY(110%); transition: transform .22s ease-out; }
        .lp-bar[data-shown="true"] { transform: none; }
        .lp-bar a { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-height: 52px; border-radius: var(--r-md, 12px); text-decoration: none; font-size: var(--t-xs, 13px); font-weight: 700; color: var(--pc-text); background: var(--pc-tint); }
        .lp-bar a[data-primary="true"] { background: var(--pc); color: var(--pc-contrast, #fff); }
        .lp-foot { text-align: center; padding: 20px 16px 0; margin-top: 8px; border-top: 1px solid ${hair}; }
        .lp-foot .pub-powered { justify-content: center; margin: 0; min-height: 44px; }
        @media (prefers-reduced-motion: reduce) { .lp-bar, .lp-btn { transition: none; } }
      `}</style>

      <div className="lp-wrap">
        {/* 1. HERO */}
        {/* Her photo, shown as a photo: full width on top, fading into the page, with the text below it rather than
            on it. With no photo of her own the hero is a wash of her accent colour - never a stock picture. */}
        <header style={{ position: "relative", marginBottom: 20, background: brand.heroImageUrl ? undefined : "linear-gradient(180deg, var(--pc-tint) 0%, " + cream + " 100%)" }}>
          {brand.heroImageUrl && (
            <div style={{ position: "relative", height: "min(58vh, 440px)", minHeight: 260 }}>
              <Photo src={brand.heroImageUrl} eager sizes="(max-width: 560px) 100vw, 560px" style={{ position: "absolute", inset: 0 }} />
              <div aria-hidden="true" style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(0,0,0,0) 55%, " + cream + " 100%)" }} />
            </div>
          )}
          <div style={{ position: "relative", padding: brand.heroImageUrl ? "0 16px 22px" : "28px 16px 22px", textAlign: "center" }}>
            {brand.logoUrl && (
              <div style={brand.heroImageUrl
                ? { position: "relative", width: 96, height: 96, margin: "-60px auto 12px", borderRadius: "50%", background: surface, boxShadow: "0 8px 24px -12px rgba(0,0,0,.35)", border: "3px solid " + surface, overflow: "hidden" }
                : { margin: "0 auto 12px" }}>
                <Image src={logoSrc(brand.logoUrl, tenantId)} alt="" width={240} height={84} sizes="240px"
                  // logoSrc() rewrites to /logo/<tenant>?v=..., a query string next/image only accepts unoptimized.
                  unoptimized={/\.svg(\?|$)/i.test(brand.logoUrl) || logoSrc(brand.logoUrl, tenantId).startsWith("/logo/")}
                  style={brand.heroImageUrl
                    ? { display: "block", width: "100%", height: "100%", objectFit: "cover" }
                    : { display: "block", margin: "0 auto", maxHeight: 84, maxWidth: "70%", width: "auto", height: "auto", objectFit: "contain" }} />
              </div>
            )}
            {/* No logo and no photo: her initial in a circle of her own colour, so the page opens with a mark of the
                business instead of bare text. Never a stock image. */}
            {!brand.logoUrl && !brand.heroImageUrl && String(bizName || "").trim() !== "" && (
              <div aria-hidden="true" data-testid="biz-monogram" style={{
                width: 72, height: 72, margin: "0 auto 14px", borderRadius: "50%", background: surface,
                border: "2px solid var(--pc)", color: "var(--pc-text)", display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: 32, fontWeight: 700, boxShadow: "0 8px 24px -14px rgba(0,0,0,.35)",
              }} className="serif">{Array.from(String(bizName || "").trim())[0]}</div>
            )}
            <h1 className="serif" style={{ margin: 0, fontSize: "clamp(28px, 8vw, 38px)", fontWeight: 700, lineHeight: 1.15, color: ink }}>{bizName || " "}</h1>
            {person && <p style={{ margin: "6px 0 0", fontSize: "var(--t-md, 16px)", color: ink2, fontWeight: 600 }}>{person}</p>}

            {/* Reserved height: the badge fills in after mount without moving the page. */}
            <div style={{ minHeight: 34, marginTop: 12, display: "flex", justifyContent: "center" }}>
              {status && (
                <span role="status" style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "6px 14px", borderRadius: "var(--r-full, 999px)", background: surface, border: "1px solid " + hair, fontSize: "var(--t-sm, 15px)", fontWeight: 700, color: ink }}>
                  <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: "50%", background: status.open ? "var(--success, #2E8B57)" : "var(--ink-3, #8A8191)" }} />
                  {openStatusLabel(status, tr)}
                </span>
              )}
            </div>

            {headline && (
              <p className="serif" style={{ margin: "14px auto 0", maxWidth: 420, fontSize: "clamp(20px, 5.6vw, 26px)", fontWeight: 600, lineHeight: 1.3, color: "var(--pc-text)", whiteSpace: "pre-line" }}>{headline}</p>
            )}
            {description && (
              <p style={{ margin: "10px auto 0", maxWidth: 420, fontSize: "var(--t-md, 16px)", lineHeight: 1.7, color: ink2, whiteSpace: "pre-line" }}>{description}</p>
            )}

            {(canBook || waBase) && (
              <div ref={heroCtaRef} style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 18 }}>
                {canBook && <a href={bookStart} className="lp-btn lp-primary" style={{ flex: "1 1 160px", maxWidth: 260 }}><Icon name="calendar" size={18} /> {tr("קביעת תור אונליין")}</a>}
                {waBase && <a href={waBase} target="_blank" rel="noreferrer" className="lp-btn lp-ghost" style={{ flex: "1 1 140px", maxWidth: 220 }}><Icon name="whatsapp" size={18} /> {tr("וואטסאפ")}</a>}
              </div>
            )}
            {canBook && <NextSlot tenantId={tenantId} settings={settings as Record<string, unknown>} service={slotService || services[0] || null} bookBase={bookBase} />}
          </div>
        </header>

        {/* 2. GOOGLE CARD - only with a real rating she entered from her Google profile. */}
        {google && (
          <section className="lp-sec" aria-label={tr("דירוג בגוגל")}>
            <div className="lp-card" style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <span className="serif" style={{ fontSize: 36, fontWeight: 700, lineHeight: 1, color: ink }}>{google.rating.toFixed(1)}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <Stars value={google.rating} size={16} />
                <p style={{ margin: "2px 0 0", fontSize: "var(--t-sm, 15px)", color: ink2 }}>
                  {google.count ? tr("{0} ביקורות בגוגל", [google.count.toLocaleString(localeOf(lang))]) : tr("דירוג בגוגל")}
                </p>
              </div>
              {google.url && <a href={google.url} target="_blank" rel="noreferrer" className="lp-link" style={{ fontSize: "var(--t-sm, 15px)", flexShrink: 0 }}>{tr("לביקורות")}</a>}
            </div>
          </section>
        )}

        {/* 2b. FIND YOUR TREATMENT - three taps, a result from her own menu (app/PublicWow.tsx). Hidden on a short menu. */}
        {canBook && quizAvailable(services) && (
          <Section id="quiz" title={tr("איזה טיפול מתאים לך?")}>
            <TreatmentQuiz services={services} onPick={onQuizPick} bookBase={bookBase} />
          </Section>
        )}

        {/* 3. PLAN YOUR TREATMENT - chips from her real menu build a WhatsApp message. Booking and a plain WhatsApp chat are the
            hero's two buttons just above (and the sticky bar after them), so this card has ONE action of its own: send the
            selection, shown once something is picked. Without a WhatsApp number the card has nothing to send and is not shown;
            every treatment in the menu below still books on its own. */}
        {services.length > 0 && waBase && (
          <Section id="plan" title={tr("מתכננות טיפול?")}>
            <div className="lp-card">
              <p style={{ margin: "0 0 12px", fontSize: "var(--t-sm, 15px)", color: ink2, lineHeight: 1.6 }}>
                {tr("בחרי את הטיפולים שמעניינים אותך")}{tr(", ונכין לך הודעה מוכנה לשלוח לנו בוואטסאפ")}.
              </p>
              {groups.map((g) => {
                const grid = gridLayout(g.items.length, 2);
                return (
                <div key={g.key} style={{ marginBottom: 10 }}>
                  {g.title && <p style={{ margin: "0 0 6px", fontSize: "var(--t-xs, 13px)", fontWeight: 700, color: ink2 }}>{g.title}</p>}
                  {/* Equal columns, and an odd last chip spans the row (lib/publicLanding.ts gridLayout): never one chip stranded. */}
                  <div className="lp-chips" data-columns={grid.columns} style={{ gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))` }}>
                    {g.items.map((s, i) => {
                      const name = String(s.name);
                      const on = picked.includes(name);
                      const wide = grid.spanLast && i === g.items.length - 1;
                      return (
                        <button key={String(s.id ?? name)} type="button" className="lp-chip" aria-pressed={on} onClick={() => toggle(name)}
                          style={wide ? { gridColumn: "1 / -1" } : undefined}>
                          {on && <Icon name="check" size={14} />}<span>{name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                );
              })}

              {isNails && (
                <div style={{ marginTop: 6 }}>
                  <p style={{ margin: "0 0 8px", fontSize: "var(--t-xs, 13px)", fontWeight: 700, color: ink2 }}>
                    {tr("צבע לק שאהבת (לא חובה)")}{polish ? ": " + tr(polish) : ""}
                  </p>
                  <div role="radiogroup" aria-label={tr("צבע לק")} style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {POLISH.map((c) => {
                      const on = polish === c.name;
                      return (
                        <button key={c.name} type="button" role="radio" aria-checked={on} aria-label={tr(c.name)} title={tr(c.name)}
                          onClick={() => setPolish(on ? null : c.name)}
                          style={{ width: 34, height: 34, borderRadius: "50%", background: c.hex, cursor: "pointer", padding: 0, border: on ? "3px solid var(--pc)" : "1px solid rgba(0,0,0,.15)", outline: on ? "2px solid " + surface : "none", outlineOffset: -5 }} />
                      );
                    })}
                  </div>
                </div>
              )}

              {pickedServices.length > 0 && (totalMin > 0 || allPriced) && (
                <p style={{ margin: "12px 0 0", fontSize: "var(--t-sm, 15px)", color: ink, fontWeight: 600 }}>
                  {[totalMin > 0 ? tr("כ-{0} דק׳", [totalMin]) : "", allPriced ? moneyText(totalPrice, lang) : ""].filter(Boolean).join(" · ")}
                </p>
              )}

              {picked.length > 0 && planWa && (
                <a href={planWa} target="_blank" rel="noreferrer" className="lp-btn lp-primary" style={{ width: "100%", marginTop: 14 }}>
                  <Icon name="whatsapp" size={18} /> {tr("שליחת הבחירה בוואטסאפ")}
                </a>
              )}
            </div>
          </Section>
        )}

        {/* 4. STATS - only the ones with a real value. */}
        {/* Two or more: a lone closing-hour card would only repeat the hero badge. */}
        {stats.length >= 2 && (
          <section className="lp-sec" aria-label={tr("במספרים")}>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))`, gap: 8 }}>
              {stats.map((s) => (
                <div key={s.label} className="lp-card" style={{ padding: "12px 8px", textAlign: "center" }}>
                  <p className="serif" style={{ margin: 0, fontSize: 24, fontWeight: 700, color: "var(--pc-text)", lineHeight: 1.1 }}>{s.value}</p>
                  <p style={{ margin: "4px 0 0", fontSize: "var(--t-xs, 13px)", color: ink2 }}>{s.label}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* NICE TO MEET YOU - only with her own portrait. */}
        {aboutShown && (
          <Section title={tr("נעים להכיר")}>
            <div className="lp-card" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.25fr)", gap: 14, alignItems: "center" }}>
              <Photo src={brand.portraitUrl} sizes="(max-width: 560px) 45vw, 230px" style={{ width: "100%", aspectRatio: "4 / 5", borderRadius: "var(--r-md, 12px)" }} />
              <div>
                {personName && <p className="serif" style={{ margin: "0 0 6px", fontSize: "var(--t-lg, 18px)", fontWeight: 700, color: ink }}>{tr("נעים מאוד, אני")} {personName}</p>}
                {brand.therapistTitle && <p style={{ margin: "0 0 6px", fontSize: "var(--t-sm, 15px)", fontWeight: 700, color: "var(--pc-text)" }}>{brand.therapistTitle}</p>}
                {brand.businessDescription && <p style={{ margin: 0, fontSize: "var(--t-sm, 15px)", lineHeight: 1.75, color: ink2, whiteSpace: "pre-line" }}>{brand.businessDescription}</p>}
                {brand.aboutSignoff && <p className="serif" style={{ margin: "8px 0 0", fontSize: "var(--t-md, 16px)", fontWeight: 600, color: "var(--pc-text)" }}>{brand.aboutSignoff}</p>}
              </div>
            </div>
          </Section>
        )}

        {/* 5. GALLERY - her own uploads. */}
        {gallery.length > 0 && (
          <Section title={tr("מהעבודות שלי")}>
            {/* Columns that divide the photos evenly where they can (lib/publicLanding.ts gridLayout); a lone last photo spans the row. */}
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${galleryGrid.columns}, minmax(0, 1fr))`, gap: 6, maxWidth: gallery.length === 1 ? 260 : undefined, margin: "0 auto" }}>
              {galleryShown.map((src, i) => {
                const wide = galleryGrid.spanLast && i === galleryShown.length - 1;
                return (
                <button key={src} type="button" onClick={() => setViewer({ kind: "gallery", index: i })} aria-label={tr("הגדלת תמונה {0} מתוך {1}", [i + 1, gallery.length])}
                  style={{ display: "block", width: "100%", padding: 0, border: "none", cursor: "zoom-in", aspectRatio: wide ? "2 / 1" : "1 / 1", gridColumn: wide ? "1 / -1" : undefined, borderRadius: "var(--r-sm, 10px)", overflow: "hidden", background: "none" }}>
                  <Photo src={src} onFail={markBroken} sizes={gallery.length === 1 ? "260px" : wide ? "(max-width: 560px) 100vw, 528px" : "(max-width: 560px) 50vw, 280px"} style={{ width: "100%", height: "100%" }} />
                </button>
                );
              })}
            </div>
            {gallery.length > galleryFirst && (
              <button type="button" onClick={() => setGalleryOpen((o) => !o)} className="lp-btn lp-ghost" style={{ display: "flex", margin: "12px auto 0", minHeight: 44 }}>
                {galleryOpen ? tr("הצגת פחות") : tr("עוד {0} תמונות", [gallery.length - galleryFirst])}
              </button>
            )}
          </Section>
        )}

        {/* RESULTS - real client photos she published with consent. Tap to compare before and after. */}
        {results.length > 0 && (
          <Section title={tr("תוצאות אמיתיות")}>
            {/* The first result that has a before photo, as a live slider right on the page: drag to compare. Every result here was
                published with a consent record (get_public_results serves nothing else), which the line under it says. */}
            {(() => {
              const lead = results.find((r) => r.before);
              if (!lead || !lead.before) return null;
              return (
                <figure data-testid="inline-before-after" style={{ margin: "0 auto 12px", maxWidth: 420 }}>
                  <div style={{ borderRadius: "var(--r-card, 18px)", overflow: "hidden", aspectRatio: "1 / 1", position: "relative" }}>
                    <BeforeAfter before={lead.before} after={lead.after} />
                  </div>
                  <figcaption style={{ marginTop: 6, textAlign: "center", fontSize: "var(--t-xs, 13px)", color: ink2 }}>
                    {[lead.serviceName, tr("גררי לראות לפני ואחרי"), tr("פורסם בהסכמת הלקוחה")].filter(Boolean).join(" · ")}
                  </figcaption>
                </figure>
              );
            })()}
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${resultsGrid.columns}, minmax(0, 1fr))`, gap: 8, maxWidth: results.length === 1 ? 280 : undefined, margin: "0 auto" }}>
              {resultsShown.map((r, i) => {
                const wide = resultsGrid.spanLast && i === resultsShown.length - 1;
                return (
                <button key={r.id || r.after} type="button" onClick={() => setViewer({ kind: "results", index: i })}
                  aria-label={tr("תוצאה {0} מתוך {1}{2}", [i + 1, results.length, r.serviceName ? ": " + r.serviceName : ""])}
                  style={{ position: "relative", display: "block", width: "100%", padding: 0, border: "none", cursor: "zoom-in", aspectRatio: wide ? "2 / 1" : "1 / 1", gridColumn: wide ? "1 / -1" : undefined, borderRadius: "var(--r-sm, 10px)", overflow: "hidden", background: "none" }}>
                  <Photo src={r.after} onFail={markBroken} sizes={wide ? "(max-width: 560px) 100vw, 528px" : "(max-width: 560px) 50vw, 280px"} style={{ position: "absolute", inset: 0 }} />
                  <span aria-hidden="true" style={{ position: "absolute", insetInline: 0, bottom: 0, padding: "18px 8px 6px", background: "linear-gradient(180deg, rgba(0,0,0,0), rgba(0,0,0,.55))", color: "#fff", fontSize: 13, fontWeight: 700, textAlign: "start" }}>
                    {/* One translatable phrase (map 2026-12-28 round 4), each part in its own bidi run so a service name in Latin never reorders the line. */}
                    {r.serviceName && <bdi>{r.serviceName}</bdi>}{r.serviceName && r.before ? " · " : ""}{r.before && <bdi>{tr("לפני ואחרי")}</bdi>}
                  </span>
                </button>
                );
              })}
            </div>
            {/* firstShown() never leaves exactly one behind the button, so it always says two or more. */}
            {results.length > resultsFirst && (
              <button type="button" onClick={() => setResultsOpen((o) => !o)} className="lp-btn lp-ghost" style={{ display: "flex", margin: "12px auto 0", minHeight: 44 }}>
                {resultsOpen ? tr("הצגת פחות") : tr("עוד {0} תוצאות", [results.length - resultsFirst])}
              </button>
            )}
          </Section>
        )}

        {/* 6. REVIEWS - written by clients after a real visit, published only. */}
        {reviews.length > 0 && (
          <Section title={tr("מה הלקוחות אומרות")}>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {reviews.slice(0, 6).map((r, i) => (
                <figure key={i} className="lp-card" style={{ margin: 0 }}>
                  <Stars value={Number(r.rating)} />
                  {r.body && <blockquote style={{ margin: "6px 0 0", fontSize: "var(--t-md, 16px)", lineHeight: 1.7, color: ink }}>{r.body}</blockquote>}
                  {reviewerName(r.client_name) && <figcaption style={{ marginTop: 6, fontSize: "var(--t-sm, 15px)", fontWeight: 700, color: ink2 }}>{reviewerName(r.client_name)}</figcaption>}
                </figure>
              ))}
            </div>
          </Section>
        )}

        {/* Gift vouchers: renders nothing unless they can be bought online (app/GiftVoucherLink.tsx). */}
        <GiftVoucherLink tenantId={tenantId} />

        {/* 7. INSTAGRAM - a real handle and a follow link. Nothing else. */}
        {(igHandle || fbHref) && (
          <section className="lp-sec" aria-label={tr("רשתות חברתיות")} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {igHandle && (
            <div className="lp-card" style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ margin: 0, fontSize: "var(--t-sm, 15px)", color: ink2 }}>{tr("עקבי אחריי באינסטגרם")}</p>
                <p dir="ltr" style={{ margin: "2px 0 0", fontSize: "var(--t-md, 16px)", fontWeight: 700, color: ink, overflow: "hidden", textOverflow: "ellipsis", textAlign: "right" }}>@{igHandle}</p>
              </div>
              <a href={`https://instagram.com/${igHandle}`} target="_blank" rel="noreferrer" className="lp-btn lp-ghost" style={{ minHeight: 42, flexShrink: 0 }}>{tr("מעקב")}</a>
            </div>
            )}
            {fbHref && (
              <div className="lp-card" style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <p style={{ flex: 1, minWidth: 0, margin: 0, fontSize: "var(--t-md, 16px)", fontWeight: 700, color: ink }}>{tr("העמוד שלי בפייסבוק")}</p>
                <a href={fbHref} target="_blank" rel="noreferrer" className="lp-btn lp-ghost" style={{ minHeight: 42, flexShrink: 0 }}>{tr("לעמוד")}</a>
              </div>
            )}
          </section>
        )}

        {/* 8. SERVICES - the full menu. */}
        {services.length > 0 && (
          <Section id="services" title={tr("הטיפולים")}>
            {groups.map((g) => {
              const withPhoto = g.items.filter((s) => ownImage(s));
              const plain = g.items.filter((s) => !ownImage(s));
              return (
              <div key={g.key} style={{ marginBottom: 10 }}>
                {withPhoto.length > 0 && (
                  <div style={{ marginBottom: plain.length ? 10 : 0 }}>
                    {g.title && <p style={{ margin: "0 0 8px", fontSize: "var(--t-xs, 13px)", fontWeight: 700, color: ink2 }}>{g.title}</p>}
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
                      {withPhoto.map((s, i) => {
                        const meta = serviceMetaText(s, lang, tr);
                        // An odd last card spans both columns, so the grid never ends on an empty cell.
                        const wide = withPhoto.length % 2 === 1 && i === withPhoto.length - 1;
                        return (
                          <a key={String(s.id ?? s.name)} href={`${bookBase}&service=${encodeURIComponent(String(s.name))}`} className="lp-card"
                            style={{ gridColumn: wide ? "1 / -1" : undefined, padding: 0, overflow: "hidden", textDecoration: "none", color: ink, display: "flex", flexDirection: "column" }}>
                            <Photo src={ownImage(s)} sizes={wide ? "(max-width: 560px) 100vw, 528px" : "(max-width: 560px) 50vw, 264px"} style={{ width: "100%", aspectRatio: wide ? "16 / 9" : "4 / 3" }} />
                            <div style={{ padding: "10px 12px 12px", flex: 1, display: "flex", flexDirection: "column", gap: 3 }}>
                              <p style={{ margin: 0, fontSize: "var(--t-md, 16px)", fontWeight: 700, lineHeight: 1.3 }}>{s.name}</p>
                              {s.description && <p style={{ margin: 0, fontSize: "var(--t-xs, 13px)", color: ink2, lineHeight: 1.5 }}>{s.description}</p>}
                              {meta && <p style={{ margin: 0, fontSize: "var(--t-sm, 15px)", color: ink2 }}>{meta}</p>}
                              <span style={{ marginTop: "auto", paddingTop: 4, color: "var(--pc-text)", fontWeight: 700, fontSize: "var(--t-sm, 15px)" }}>{tr("לקביעה ‹")}</span>
                            </div>
                          </a>
                        );
                      })}
                    </div>
                  </div>
                )}
                {plain.length > 0 && (
              <div className="lp-card" style={{ padding: "4px 16px" }}>
                {g.title && !withPhoto.length && <p style={{ margin: "12px 0 0", fontSize: "var(--t-xs, 13px)", fontWeight: 700, color: ink2 }}>{g.title}</p>}
                {plain.map((s, i) => {
                  const meta = serviceMetaText(s, lang, tr);
                  return (
                    <a key={String(s.id ?? s.name)} href={`${bookBase}&service=${encodeURIComponent(String(s.name))}`}
                      style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 0", borderTop: i === 0 && (!g.title || withPhoto.length > 0) ? "none" : "1px solid " + hair, textDecoration: "none", color: ink }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ margin: 0, fontSize: "var(--t-md, 16px)", fontWeight: 700 }}>{s.name}</p>
                        {s.description && <p style={{ margin: "2px 0 0", fontSize: "var(--t-sm, 15px)", color: ink2, lineHeight: 1.5 }}>{s.description}</p>}
                        {meta && <p style={{ margin: "2px 0 0", fontSize: "var(--t-sm, 15px)", color: ink2 }}>{meta}</p>}
                      </div>
                      <span aria-hidden="true" style={{ color: "var(--pc-text)", fontWeight: 700, fontSize: "var(--t-sm, 15px)", flexShrink: 0 }}>{tr("לקביעה ‹")}</span>
                    </a>
                  );
                })}
              </div>
                )}
              </div>
              );
            })}
          </Section>
        )}

        {/* 9. HOURS, ADDRESS, PHONE */}
        {(week || address || phoneShown) && (
          <Section title={tr("שעות ופרטי קשר")}>
            <div className="lp-card">
              {week && (
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "var(--t-sm, 15px)" }}>
                  <tbody>
                    {DAYS_HE.map((d, i) => {
                      const h = week[i];
                      const isToday = i === todayDow;
                      return (
                        <tr key={d} style={{ fontWeight: isToday ? 700 : 400, color: isToday ? "var(--pc-text)" : ink }}>
                          <td style={{ padding: "5px 0" }}>{tr(d)}{isToday ? ` (${tr("היום")})` : ""}</td>
                          <td style={{ padding: "5px 0", textAlign: lang === "en" ? "right" : "left", direction: "ltr" }}>{h ? `${fmtHour(h.open)}–${fmtHour(h.close)}` : tr("סגור")}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              {address && (
                <div style={{ marginTop: week ? 14 : 0, paddingTop: week ? 14 : 0, borderTop: week ? "1px solid " + hair : "none" }}>
                  <p style={{ margin: 0, fontSize: "var(--t-md, 16px)", fontWeight: 600, display: "flex", gap: 6, alignItems: "flex-start" }}><Icon name="pin" size={16} /> {address}</p>
                  {arrivalNote && (
                    <p style={{ margin: "8px 0 0", padding: "8px 12px", borderRadius: "var(--r-sm, 10px)", background: "var(--pc-tint)", fontSize: "var(--t-sm, 15px)", lineHeight: 1.6, color: ink }}>
                      <strong>{tr("איך מגיעים:")} </strong>{arrivalNote}
                    </p>
                  )}
                  <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                    {contact.mapsUrl && <a href={contact.mapsUrl} target="_blank" rel="noreferrer" className="lp-btn lp-ghost" style={{ flex: 1, minHeight: 44 }}>Google Maps</a>}
                    {contact.wazeUrl && <a href={contact.wazeUrl} target="_blank" rel="noreferrer" className="lp-btn lp-ghost" style={{ flex: 1, minHeight: 44 }}>Waze</a>}
                  </div>
                </div>
              )}
              {phoneShown && tel && (
                <div style={{ marginTop: week || address ? 14 : 0, paddingTop: week || address ? 14 : 0, borderTop: week || address ? "1px solid " + hair : "none" }}>
                  <a href={tel} className="lp-link" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "var(--t-md, 16px)" }}>
                    <Icon name="phone" size={16} /> <span dir="ltr">{phoneShown}</span>
                  </a>
                </div>
              )}
            </div>
          </Section>
        )}

        <footer className="lp-foot">
          <PoweredBy lang={lang} />
          <PublicFooterLinks lang={lang} />
        </footer>
      </div>

      {viewer && viewerItems.length > 0 && (
        <Lightbox items={viewerItems} index={viewer.index} title={viewer.kind === "results" ? tr("תוצאות") : tr("גלריה")} onClose={closeViewer} onStep={stepViewer} />
      )}

      {/* 10. STICKY BAR - after the hero's buttons scroll away. */}
      {barItems.length > 0 && (
        <nav className="lp-bar" data-shown={barShown ? "true" : "false"} aria-label={tr("יצירת קשר")} aria-hidden={!barShown}>
          <div style={{ display: "flex", gap: 8, maxWidth: 560, margin: "0 auto" }}>
            {barItems.map((b) => (
              <a key={b.key} href={b.href} data-primary={b.primary ? "true" : undefined} tabIndex={barShown ? 0 : -1}
                {...(b.external ? { target: "_blank", rel: "noreferrer" } : {})}>
                <Icon name={b.icon as any} size={18} />
                <span>{b.label}</span>
              </a>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}
