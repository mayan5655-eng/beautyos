// lib/dashboardAccent.ts
//
// "צבע המערכת": the colour of HER dashboard's main buttons, active tab and focus ring (the --action-* family in
// app/globals.css). Owner decision 2026-12-29 ("this is the style, and the colour can also be changed"): the classic look
// in deep forest green by default, with four other quiet, classic choices.
//
// DASHBOARD ONLY. It never touches settings.primary_color, which is HER public brand colour (booking page, templates,
// receipts, the --pc-* family). Nothing public reads --action-* (test-map-round4 walks the public pages to prove it).
//
// Stored as settings.automations.dashboard_accent, one of the ids below. Missing or unknown reads as 'forest', so every
// existing business gets the green classic look. lib/settingsColumns.ts pickSettingsPayload drops any other value on save.

import { contrastRatio, darken, hexToRgb } from './theme.ts';

export const DASHBOARD_ACCENT_KEY = 'dashboard_accent';

export type DashboardAccent = { id: string; label: string; hex: string };

/** The choices, in the order she sees them. The first is the default. */
export const DASHBOARD_ACCENTS: readonly DashboardAccent[] = [
  { id: 'forest', label: 'ירוק יער', hex: '#1F3A30' },
  { id: 'charcoal', label: 'שחור פחם', hex: '#1C1B19' },
  { id: 'midnight', label: 'כחול לילה', hex: '#1E2A44' },
  { id: 'bordeaux', label: 'בורדו', hex: '#5A1E2A' },
  { id: 'mocha', label: 'מוקה', hex: '#4A3A2E' },
] as const;

export const DEFAULT_DASHBOARD_ACCENT = 'forest';

const CREAM = '#FBF8F1';
const INK = '#1F3A30';

/** Strict: exactly one of the ids, or null. */
export function cleanDashboardAccent(value: unknown): string | null {
  return typeof value === 'string' && DASHBOARD_ACCENTS.some((a) => a.id === value) ? value : null;
}

type SettingsLike = { automations?: unknown } | null | undefined;

/** The chosen accent; anything missing or unknown is the green default. */
export function dashboardAccentOf(settings: SettingsLike): DashboardAccent {
  const a = settings?.automations;
  const raw = a && typeof a === 'object' && !Array.isArray(a) ? (a as Record<string, unknown>)[DASHBOARD_ACCENT_KEY] : null;
  const id = cleanDashboardAccent(raw) ?? DEFAULT_DASHBOARD_ACCENT;
  return DASHBOARD_ACCENTS.find((x) => x.id === id) || DASHBOARD_ACCENTS[0];
}

/** Mix a colour toward the cream page: amt 0 = the colour, 1 = cream. A warm, very light wash of the accent. */
export function washOf(hex: string, amt: number): string {
  const c = hexToRgb(hex);
  const p = hexToRgb(CREAM);
  const f = (v: number, to: number) => Math.round(v + (to - v) * amt);
  return `#${[f(c.r, p.r), f(c.g, p.g), f(c.b, p.b)].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

/**
 * The --action-* family for one accent. Forest uses the palette's own sage washes, so the runtime values are exactly the
 * defaults declared in app/globals.css (no flash, no drift). The others derive their washes the same way, toward cream.
 * Text on the accent is cream when it reads at 4.5:1 or more (it does for all five), otherwise the deep green ink.
 */
export function dashboardAccentTokens(accent: DashboardAccent | string | null | undefined): Record<string, string> {
  const a = typeof accent === 'string' ? (DASHBOARD_ACCENTS.find((x) => x.id === accent) || DASHBOARD_ACCENTS[0]) : (accent || DASHBOARD_ACCENTS[0]);
  const hex = a.hex;
  const forest = a.id === 'forest';
  const tint = forest ? '#E6ECE3' : washOf(hex, 0.93);
  const tint2 = forest ? '#DCE4D5' : washOf(hex, 0.87);
  return {
    '--action': hex,
    '--action-hover': forest ? '#14261F' : darken(hex, 0.3),
    '--action-contrast': contrastRatio(hex, CREAM) >= 4.5 ? CREAM : INK,
    '--action-tint': tint,
    '--action-tint-2': tint2,
    '--action-text': hex,
    '--focus-ring': hex,
  };
}
