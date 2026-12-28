// lib/pixels/ids.ts
//
// The one place that decides what a tracking ID may look like. An ID ends up inside an inline <script> on a public page, so
// anything that is not exactly the documented shape is rejected - never "cleaned". Used by the settings form (client), the save
// route (server) and the public-page loader (server again, in case a row was written some other way).

export const META_PIXEL_RE = /^\d{15,16}$/;
export const TIKTOK_PIXEL_RE = /^[A-Z0-9]{10,30}$/;
export const GOOGLE_TAG_RE = /^(G|AW)-[A-Z0-9]{4,20}$/;

export type PixelIds = { meta_pixel_id: string | null; tiktok_pixel_id: string | null; google_tag_id: string | null };

export const PIXEL_FIELDS = ['meta_pixel_id', 'tiktok_pixel_id', 'google_tag_id'] as const;
export type PixelField = (typeof PIXEL_FIELDS)[number];

const RULES: Record<PixelField, { re: RegExp; error: string }> = {
  meta_pixel_id: { re: META_PIXEL_RE, error: 'מזהה פיקסל של מטא הוא מספר של 15 או 16 ספרות' },
  tiktok_pixel_id: { re: TIKTOK_PIXEL_RE, error: 'מזהה פיקסל של טיקטוק כולל רק אותיות גדולות באנגלית וספרות' },
  google_tag_id: { re: GOOGLE_TAG_RE, error: 'מזהה תג של גוגל נראה כך: G-XXXXXXXXXX או AW-XXXXXXXXXX' },
};

/** '' / null / undefined -> { value: null } (cleared). Valid -> { value }. Anything else -> { error } (Hebrew). */
export function checkPixelId(field: PixelField, raw: unknown): { value: string | null; error?: undefined } | { value?: undefined; error: string } {
  if (raw === null || raw === undefined) return { value: null };
  if (typeof raw !== 'string') return { error: RULES[field].error };
  const v = raw.trim();
  if (v === '') return { value: null };
  return RULES[field].re.test(v) ? { value: v } : { error: RULES[field].error };
}

/** Whatever a row holds, reduced to IDs that pass; a bad one becomes null (never loaded). */
export function safePixelIds(row: unknown): PixelIds {
  const r = (row && typeof row === 'object' ? row : {}) as Record<string, unknown>;
  const pick = (f: PixelField) => { const c = checkPixelId(f, r[f]); return c.error ? null : (c.value ?? null); };
  return { meta_pixel_id: pick('meta_pixel_id'), tiktok_pixel_id: pick('tiktok_pixel_id'), google_tag_id: pick('google_tag_id') };
}
