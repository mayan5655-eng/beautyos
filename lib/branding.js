// lib/branding.js
import { businessFieldsOf, pickByFields } from "./businessFields.ts";
import { stripPrivateBranding } from "./eveningSummarySetting.ts";
import { resolveBookingRules } from "./bookingPolicy.ts";
import { displayName } from "./personName.js";
import { normalizeLang } from "./i18n/core.ts";
// ONE shared, tenant-scoped branding source for the PUBLIC customer experiences
// (skin scanner, results, booking).
//
// SECURITY: the public fetch selects ONLY an explicit allowlist of non-sensitive
// columns — it must NEVER read secrets (green_api_*, automations, bot_*, faq,
// tax, internal config). No `select('*')` on the public side. (Root-cause note:
// the settings RLS currently lets anon read the whole row; narrowing the query
// removes OUR exposure, and a DB-side RLS/RPC fix is proposed separately.)
//
// resolveBranding() applies safe FALLBACKS + CONTRAST VALIDATION so a clinic's
// chosen colors can never make text unreadable or break the UI.

// Kalmea neutral defaults (used for missing/invalid tenant, missing branding,
// or a clinic color that fails the contrast check). Same role as
// lib/theme.ts's DEFAULT_ACCENT (Kalmea's petal pink) - a product default a
// tenant hasn't chosen, not her own pick. DEFAULT_DEEP is unused (`deep` is
// always darken(primary) below) but kept in sync for whoever reads it next.
// DEFAULT_SECONDARY echoes the flower's own pink-and-leaf pairing: sage
// alongside petal pink, rather than two shades of the same pink.
const DEFAULT_PRIMARY = "#E9A9A1";
const DEFAULT_DEEP = "#C48E87";
const DEFAULT_SECONDARY = "#DCE4D5";
// The product's own button text. It is not stored as her label: left empty, every page shows tr("קביעת תור") in the business's
// language, so an Arabic or English page never gets the Hebrew default. A label she typed herself is shown as she typed it.
const DEFAULT_CTA = "קביעת תור";

// Non-secret columns safe for anonymous access — used ONLY as a TRANSITION
// fallback until the hardened RPC is live. NEVER secrets. Includes the scheduling
// fields /book needs to render availability + therapist_name for the /[slug] page.
// business_fields is not a secret - it only names which service categories
// the business offers (cosmetics/nails) - and the public page needs it to
// pick the right hero/about default photo (see defaultHeroKey/defaultAboutKey
// in lib/defaultImages.js) instead of always showing the cosmetics one.
const PUBLIC_SETTINGS_COLUMNS =
  "business_name, therapist_name, primary_color, business_phone, business_hours, working_hours_start, working_hours_end, working_days, business_fields";
// Back-compat aliases (same allowlist).
const PUBLIC_BRANDING_COLUMNS = PUBLIC_SETTINGS_COLUMNS;
const BOOK_SETTINGS_COLUMNS = PUBLIC_SETTINGS_COLUMNS;

// --- color safety (WCAG relative luminance) ---
function hexToRgb(hex) {
  const h = String(hex || "").replace("#", "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function luminance(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return null;
  const a = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
}
function contrastRatio(h1, h2) {
  const l1 = luminance(h1), l2 = luminance(h2);
  if (l1 == null || l2 == null) return 0;
  const hi = Math.max(l1, l2), lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}
// Readable text color (white or dark ink) for a given background.
function readableTextOn(bg) {
  return contrastRatio(bg, "#FFFFFF") >= contrastRatio(bg, "#2A2233") ? "#FFFFFF" : "#2A2233";
}
// There is deliberately no "safe primary" guard here any more. One used to
// swap a colour whose contrast with white was under 2.4:1 for DEFAULT_PRIMARY,
// which turned a gold (#C9A24B, 2.40:1 with white, 6.37:1 with ink) into our
// mauve on every public page - her brand erased to protect white text that
// did not need to be white. Her colour is always kept; readableTextOn() and
// --pc-contrast pick dark ink on it whenever white would not read.
function normHex(hex, fallback) {
  const h = String(hex || "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(h) ? h : fallback;
}
function darken(hex, f = 0.68) {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  return "#" + rgb.map((v) => Math.round(v * f).toString(16).padStart(2, "0")).join("");
}

/**
 * Build a safe, normalized branding object from a settings row (existing columns
 * now; the additive `branding` jsonb is read defensively when present later).
 * Never returns broken images, empty required colors, or unreadable combinations.
 */
// The seeded "how I work" steps: shown on /book until she writes her own, and
// pre-filled in the settings editor so she sees the shape instead of a blank.
// A cosmetician who SAVES an emptied list has said "no section" - that is an
// explicit [], distinct from never having touched it (undefined).
//
// FIELD-AWARE (per lib/businessFields.ts's pickByFields): only the first
// step actually said anything field-specific ("what your SKIN needs"); the
// other three read fine for either world and are kept identical across
// variants rather than paraphrased for the sake of it. `both` gets its own
// line too, not a silent reuse of cosmetics - see pickByFields's own header
// on why copy, unlike a single default photo, can speak to both at once.
const HOW_I_WORK_BY_FIELD = {
  cosmetics: [
    "שיחת היכרות קצרה ואבחון - מבינות יחד מה העור שלך צריך",
    "תוכנית טיפול אישית - מותאמת לך, לא תבנית",
    "הטיפול עצמו - בקצב שלך, עם הסברים על כל שלב",
    "ליווי והמלצות להמשך טיפוח בבית",
  ],
  nails: [
    "שיחת היכרות קצרה - מבינות יחד איזה עיצוב הכי מתאים לציפורניים שלך",
    "תוכנית טיפול אישית - מותאמת לך, לא תבנית",
    "הטיפול עצמו - בקצב שלך, עם הסברים על כל שלב",
    "ליווי והמלצות להמשך טיפוח בבית",
  ],
  both: [
    "שיחת היכרות קצרה - מבינות יחד מה הכי מתאים לך",
    "תוכנית טיפול אישית - מותאמת לך, לא תבנית",
    "הטיפול עצמו - בקצב שלך, עם הסברים על כל שלב",
    "ליווי והמלצות להמשך טיפוח בבית",
  ],
};
/** The seeded "how I work" steps for a tenant's field(s). Nails-only never
 *  sees "your skin"; a dual-field tenant gets its own opening line. */
export function defaultHowIWork(fields) {
  return pickByFields(fields, HOW_I_WORK_BY_FIELD);
}
/** Back-compat: the cosmetics copy, unqualified - callers not yet updated to
 *  pass fields keep exactly what they always got. */
export const DEFAULT_HOW_I_WORK = HOW_I_WORK_BY_FIELD.cosmetics;

// What the public page says until she writes her own. Deliberately claims
// nothing a clinic might not be able to stand behind (no "advanced
// technology", no years of experience): these appear on every new page.
//
// FIELD-AWARE: the headline names the body part her work is actually about,
// so it can't be the one thing on a nails tenant's live page that still
// talks about skin. See HOW_I_WORK_BY_FIELD's header for `both`.
const HERO_HEADLINE_BY_FIELD = {
  cosmetics: "העור שלך.\nהטיפול המדויק בשבילך.",
  nails: "הציפורניים שלך.\nהעיצוב המדויק בשבילך.",
  both: "היופי שלך.\nהטיפול המדויק בשבילך.",
};
export function defaultHeroHeadline(fields) {
  return pickByFields(fields, HERO_HEADLINE_BY_FIELD);
}
export const DEFAULT_HERO_HEADLINE = HERO_HEADLINE_BY_FIELD.cosmetics;

// The default "about" paragraph (app/BookingPage.jsx's aboutText), same
// field-aware treatment as the headline above - this one used to be a bare
// string inline in BookingPage.jsx with no field check at all.
const ABOUT_TEXT_BY_FIELD = {
  cosmetics: "ברוכה הבאה! כאן תמצאי טיפולים המותאמים אישית לעור שלך, באווירה רגועה ונעימה.",
  nails: "ברוכה הבאה! כאן תמצאי עיצוב ציפורניים מותאם אישית, באווירה רגועה ונעימה.",
  both: "ברוכה הבאה! כאן תמצאי טיפול אישי מותאם לך, באווירה רגועה ונעימה.",
};
export function defaultAboutText(fields) {
  return pickByFields(fields, ABOUT_TEXT_BY_FIELD);
}

export const DEFAULT_HERO_BENEFITS = "אבחון מקצועי · טיפול אישי · תוצאה שרואים";
// The same line and the four value props by trade. A nails-only business used to open her page with "professional
// diagnosis"; these say what a nail studio can stand behind. The cosmetics wording is unchanged.
const HERO_BENEFITS_BY_FIELD = {
  cosmetics: DEFAULT_HERO_BENEFITS,
  nails: "הקשבה למה שאת אוהבת · עבודה מוקפדת · סט שמרגישים בו נוח",
  both: "הקשבה · טיפול אישי · עבודה מוקפדת",
};
export function defaultHeroBenefits(fields) {
  return pickByFields(fields, HERO_BENEFITS_BY_FIELD);
}
export const DEFAULT_VALUE_PROPS = [
  "אבחון מקצועי והקשבה אמיתית",
  "טיפול אישי מותאם לך",
  "אווירה רגועה ונעימה",
  "קביעת תור פשוטה ומהירה",
];

const VALUE_PROPS_BY_FIELD = {
  cosmetics: DEFAULT_VALUE_PROPS,
  nails: [
    "הקשבה למה שאת רוצה",
    "עיצוב אישי שמתאים לך",
    "אווירה רגועה ונעימה",
    "קביעת תור פשוטה ומהירה",
  ],
  both: [
    "הקשבה אמיתית",
    "טיפול אישי מותאם לך",
    "אווירה רגועה ונעימה",
    "קביעת תור פשוטה ומהירה",
  ],
};
export function defaultValueProps(fields) {
  return pickByFields(fields, VALUE_PROPS_BY_FIELD);
}

const textList = (v, max) =>
  Array.isArray(v) ? v.map((x) => String(x || "").trim()).filter(Boolean).slice(0, max) : null;

export function resolveBranding(row) {
  // Accept BOTH shapes: the hardened RPC returns EXPLICIT flat fields (logo_url,
  // secondary_color, …); a legacy direct select may carry a nested `branding`
  // jsonb. Prefer flat fields; fall back to nested. Never trust unknown jsonb keys.
  const b = row && row.branding && typeof row.branding === "object" ? row.branding : {};
  const pick = (flat, nested) => (row?.[flat] != null ? row[flat] : b[nested]);
  // Malformed or missing -> the default. A colour she chose is never replaced.
  const primary = normHex(row?.primary_color, DEFAULT_PRIMARY);
  let secondary = normHex(pick("secondary_color", "secondary_color"), DEFAULT_SECONDARY);
  if (luminance(secondary) == null) secondary = DEFAULT_SECONDARY;
  return {
    // The language her public pages speak (settings.branding.language, lib/i18n/core.ts). Hebrew when unset.
    language: normalizeLang(pick("language", "language")),
    // Which field(s) this tenant is active in — drives the public page's
    // hero/about default photo (see defaultHeroKey/defaultAboutKey). Falls
    // back to cosmetics like everywhere else when absent, per businessFieldsOf.
    fields: businessFieldsOf(row),
    businessName: (row?.business_name || "").toString().trim(),
    // A login handle ("maya.cohen") is not a name: see lib/personName.js.
    therapistName: displayName(row?.therapist_name),
    primary,
    deep: darken(primary),
    secondary,
    onPrimary: readableTextOn(primary), // readable text on the primary button
    ctaLabel: ((l) => (l === DEFAULT_CTA ? "" : l))((row?.cta_label || b.booking_cta_label || "").toString().trim()),
    whatsapp: (row?.business_phone || b.public_whatsapp_number || "").toString().trim(),
    instagram: (b.instagram || row?.instagram_business_account || b.instagram_url || "").toString().trim(),
    logoUrl: (pick("logo_url", "logo_url") || "").toString().trim(),
    welcomeHeadline: (pick("welcome_headline", "welcome_headline") || row?.cover_title || "").toString().trim(),
    welcomeMessage: (pick("welcome_message", "welcome_message") || "").toString().trim(),
    address: (pick("public_address", "public_address") || pick("address", "address") || "").toString().trim(),
    heroImageUrl: (pick("hero_image_url", "hero_image_url") || "").toString().trim(),
    // Her, or her room. Deliberately separate from hero_image_url rather than
    // reusing it: a background crop and a photograph you look at are different
    // pictures, and the same file rarely works as both. portraitOgUrl is the
    // same photo cropped to 1200x630 at upload time - it is what a link
    // preview shows, and a background crop makes a poor one.
    // What she does, beside her name, under her photograph. Optional.
    therapistTitle: (pick("therapist_title", "therapist_title") || "").toString().trim(),
    portraitUrl: (pick("portrait_url", "portrait_url") || "").toString().trim(),
    portraitOgUrl: (pick("portrait_og_url", "portrait_og_url") || "").toString().trim(),
    // Google-business-card fields (all live in the branding jsonb, returned whole by the RPC)
    businessDescription: (pick("business_description", "business_description") || "").toString().trim(),
    gallery: Array.isArray(b.gallery) ? b.gallery.filter((x) => typeof x === "string" && x.trim()) : [],
    // Up to 3 atmosphere shots of the clinic - the room, not the work.
    clinicPhotos: Array.isArray(b.clinic_photos)
      ? b.clinic_photos.filter((x) => typeof x === "string" && x.trim()).slice(0, 3)
      : [],
    // null = never set (page shows the seeded default); [] = explicitly
    // cleared (section hidden); array = her own words.
    howIWork: Array.isArray(b.how_i_work)
      ? b.how_i_work.map((x) => String(x || "").trim()).filter(Boolean).slice(0, 4)
      : null,
    // Public-page copy. Empty string = never set: the page falls back to the
    // defaults above, so a clinic with nothing filled in still reads complete.
    heroBenefits: (b.hero_benefits || "").toString().trim(),
    logoTagline: (b.logo_tagline || "").toString().trim(),
    scriptAccent: (b.script_accent || "").toString().trim(),
    aboutSignoff: (b.about_signoff || "").toString().trim(),
    valueProps: textList(b.value_props, 4), // null = never set -> DEFAULT_VALUE_PROPS
    // Her self-booking rules (min notice, how far ahead); defaults when she set none. lib/bookingPolicy.ts.
    bookingRules: resolveBookingRules(b),
    // service id -> her own photo. A service missing here wears its default.
    serviceImages: b.service_images && typeof b.service_images === "object" && !Array.isArray(b.service_images)
      ? Object.fromEntries(Object.entries(b.service_images).filter(([, u]) => typeof u === "string" && u.trim()))
      : {},
    // Client photos are NOT here: they carry a consent record, which must never sit
    // in a jsonb this function returns whole. See lib/results.js and treatment_results.
    reviews: Array.isArray(b.reviews)
      ? b.reviews
          .filter((r) => r && typeof r === "object" && (String(r.text || "").trim() || String(r.name || "").trim()))
          .map((r) => ({
            name: String(r.name || "").trim(),
            rating: Math.max(1, Math.min(5, Number(r.rating) || 5)),
            text: String(r.text || "").trim(),
          }))
      : [],
    whatsappNumber: (b.whatsapp_number || row?.business_phone || "").toString().trim(),
    facebook: (b.facebook || "").toString().trim(),
    tiktok: (b.tiktok || "").toString().trim(),
    website: (b.website || "").toString().trim(),
    hasBranding: !!row,
  };
}

/**
 * Public branding fetch — allowlist columns ONLY, strictly tenant-scoped, never
 * secrets. Missing/invalid tenant or any error -> neutral Kalmea defaults (never
 * another clinic's data).
 */
/**
 * Fetch the public-safe settings ROW, strictly tenant-scoped. Prefers the hardened
 * `get_public_branding` RPC (which returns ONLY explicit non-secret fields and no
 * direct table access). Falls back to the column allowlist ONLY while the RPC is
 * not yet live (transition). Unknown/missing tenant -> null (never another clinic).
 */
/**
 * A settings row as a public page may hold it: private owner preferences that still sit in the branding bag (the old
 * evening-summary switch, lib/eveningSummarySetting.ts) are removed before anything renders or serialises it.
 */
export function publicSettingsRow(row) {
  if (!row || typeof row !== "object" || !row.branding) return row;
  const branding = stripPrivateBranding(row.branding);
  return branding === row.branding ? row : { ...row, branding };
}

export async function fetchPublicSettings(supabase, tenantId, { strict = false } = {}) {
  if (!tenantId) return null;
  try {
    const rpc = await supabase.rpc("get_public_branding", { p_tenant_id: tenantId });
    if (!rpc.error) {
      const d = rpc.data;
      if (Array.isArray(d)) return publicSettingsRow(d[0] || null);     // returns table shape
      if (d && typeof d === "object") return publicSettingsRow(d);        // returns jsonb object shape
      return null; // RPC live but unknown tenant -> null (never a cross-tenant fallback)
    }
    // RPC not present yet -> transition fallback (explicit allowlist, never secrets).
    const { data, error } = await supabase.from("settings").select(PUBLIC_SETTINGS_COLUMNS).eq("tenant_id", tenantId).limit(1);
    // strict: a failed read is an ERROR, not "no such business". The link-preview route needs the difference: a
    // failure must answer 502 (never cached), not a neutral banner the CDN keeps for ten minutes.
    if (error && strict) throw new Error(`public settings read failed: ${error.message || error.code || "unknown"}`);
    return (data && data[0]) || null;
  } catch (e) {
    if (strict) throw e;
    return null;
  }
}

export async function fetchPublicBranding(supabase, tenantId) {
  return resolveBranding(await fetchPublicSettings(supabase, tenantId));
}

/**
 * The accent a public page should paint with, from a settings row (or a
 * partial one that has primary_color). Same safety rule as the booking page:
 * a malformed or near-white colour falls back to the default, never to
 * another clinic's. The API routes behind /form, /confirm, /review and
 * /claim return this as `primaryColor`; the page hands it to accentStyle()
 * so every var(--pc*) on it is hers.
 */
export function publicAccent(row) {
  return resolveBranding(row).primary;
}

export { PUBLIC_SETTINGS_COLUMNS, PUBLIC_BRANDING_COLUMNS, BOOK_SETTINGS_COLUMNS, readableTextOn, contrastRatio, DEFAULT_PRIMARY, DEFAULT_DEEP };
