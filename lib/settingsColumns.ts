// lib/settingsColumns.ts
//
// The one list of settings columns a tenant may write, and the function that
// reduces any client payload to exactly those.
//
// ── Why a list ──────────────────────────────────────────────────────────────
// The settings save used to be `update({...editSettings})`: the whole row the
// browser had read, minus four keys, written back. Whatever else was on the
// row went with it. That let any signed-up tenant write, on her OWN row:
//
//   green_api_instance    the key the WhatsApp webhook uses to map an inbound
//                         message to a tenant - write another tenant's id here
//                         and the lookup, which took the first row it found,
//                         could route the other tenant's conversations to her
//   lead_api_key_hash     bypassing /api/settings/lead-key, the "only path"
//   automations.feature_flags   self-enabling the hidden stub tabs
//
// and anything a future migration adds, whether or not it should be hers.
//
// The fix is a server route (app/api/settings/save) that accepts only the
// keys below, and an SQL grant change that stops the browser writing the
// table at all (supabase/migrations/add_settings_write_guard.sql). This file
// is what both agree on. A column not here cannot be written by a tenant,
// full stop; adding one is a deliberate edit to this list.
//
// ── What is NOT here, and why ──────────────────────────────────────────────
//   id, created_at, tenant_id      identity - the server stamps tenant_id
//   green_api_instance, _url, _id  her own WhatsApp number for the bot: written only
//                                  by /api/settings/whatsapp after GreenAPI confirms
//                                  the pair (lib/greenApi/connect.ts), or by SQL
//   green_api_token,
//   green_api_token_encrypted      written only by /api/settings/whatsapp
//   lead_api_key_hash              written only by /api/settings/lead-key
//   automations.feature_flags      platform-controlled (lib/featureFlags.ts);
//                                  preserved across saves by the route, never
//                                  taken from the client
//   facebook_*                     legacy columns nothing writes

import { moveEveningSummaryOnSave } from './eveningSummarySetting.ts';
import { leadChoiceOf } from './waCloud/autoVisible.js';
import { VIEW_MODE_KEY, cleanViewMode } from './viewMode.ts';
import { DASHBOARD_ACCENT_KEY, cleanDashboardAccent } from './dashboardAccent.ts';

export const SETTINGS_EDITABLE_COLUMNS = [
  // Identity she shows clients
  'business_name',
  'therapist_name',
  'business_phone',
  'primary_color',
  'branding',
  'review_url',
  // Which field(s) she practices in — cosmetics, nails, or both. Drives the
  // seed service menu, default images and the marketing template gallery.
  // See lib/businessFields.ts.
  'business_fields',
  // Hours: the per-day map and the legacy trio derived from it
  'business_hours',
  'working_days',
  'working_hours_start',
  'working_hours_end',
  // Tax
  'business_tax_status',
  // When she actually chose it (add_business_tax_status_set_at.sql). The live column defaults to 'exempt', so the type alone
  // cannot say whether she picked it. Optional: the save route drops it when the column is not there yet.
  'business_tax_status_set_at',
  // Her own ad pixels (add_tracking_pixels.sql). Format-checked again in the save route.
  'meta_pixel_id',
  'tiktok_pixel_id',
  'google_tag_id',
  // Automation toggles
  'bot_active',
  'bot_mode',
  'gap_fill_enabled',
  'send_receipt_auto',
  'reminders_enabled',
  'review_requests_enabled',
  'winback_enabled',
  'package_reminders_enabled',
  // Structured config
  'automations',
  'faq',
] as const;

export type SettingsEditableColumn = (typeof SETTINGS_EDITABLE_COLUMNS)[number];

const EDITABLE = new Set<string>(SETTINGS_EDITABLE_COLUMNS);

// Keys inside `automations` the Settings screen never edits and the tour writes on its own, from its own copy of the row:
// the stored value always wins on a save, so a draft opened before the tour ended cannot bring the tour back.
export const AUTOMATIONS_STORED_WINS_KEYS = ['onboarding_tour_seen', 'onboarding_tour_step'] as const;

// Keys inside `automations` that belong to the platform, not the tenant.
// calendar_feed_nonce: the secret part of her calendar-feed link (lib/calendarFeed.ts). Only
// app/api/calendar-feed/link writes it, so a Settings screen opened before a reset can't bring the old link back.
// greetings: the personal-greetings switches, texts and unticked names (lib/greetings). Only app/api/greetings writes it, so a Settings
// screen opened before she turned a greeting on cannot switch it off again, or the other way round, when she saves something else.
export const AUTOMATIONS_PROTECTED_KEYS = ['feature_flags', 'calendar_feed_nonce', 'greetings'] as const;

export type PickedSettings = {
  /** Exactly the editable columns that were present in the input. */
  payload: Record<string, unknown>;
  /** Every input key that was refused, for the log. Never for the client. */
  dropped: string[];
};

/**
 * Reduce a client payload to the writable columns.
 *
 * - Unknown and protected top-level keys are dropped and named in `dropped`.
 * - `bot_active` is normalised the way the old save did: anything but a
 *   literal false / "false" is true.
 * - `automations`, if present and an object, loses its protected keys. The
 *   route re-attaches the stored ones so a save never erases a flag set by
 *   SQL; this function only guarantees the CLIENT's value is not the source.
 * - A non-object `automations` (a string, null) is dropped rather than
 *   written: the readers all guard on typeof === 'object', and a null here
 *   would erase lead templates, the pause switch and the quiet stamps at once.
 */
export function pickSettingsPayload(input: unknown): PickedSettings {
  const payload: Record<string, unknown> = {};
  const dropped: string[] = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { payload, dropped: ['(not an object)'] };
  }
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!EDITABLE.has(key)) {
      dropped.push(key);
      continue;
    }
    if (key === 'automations') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        dropped.push('automations (not an object)');
        continue;
      }
      const autos: Record<string, unknown> = { ...(value as Record<string, unknown>) };
      for (const k of AUTOMATIONS_PROTECTED_KEYS) {
        if (k in autos) {
          delete autos[k];
          dropped.push(`automations.${k}`);
        }
      }
      // Her reminder lead time is one of the offered choices (24 or 48), stored as a plain number; anything else
      // (an object, an array, junk) is dropped so stored settings can never break the automatic-message run.
      if ('wa_auto_lead_hours' in autos) {
        const lead = leadChoiceOf(autos.wa_auto_lead_hours);
        if (lead === null) { delete autos.wa_auto_lead_hours; dropped.push('automations.wa_auto_lead_hours'); }
        else autos.wa_auto_lead_hours = lead;
      }
      // Her opt-in is a plain boolean too.
      if ('wa_auto_messages' in autos && typeof autos.wa_auto_messages !== 'boolean') {
        delete autos.wa_auto_messages; dropped.push('automations.wa_auto_messages');
      }
      // What she sees (lib/viewMode.ts): exactly 'all' or 'till_only'. Anything else is dropped, never stored.
      if (VIEW_MODE_KEY in autos) {
        const mode = cleanViewMode(autos[VIEW_MODE_KEY]);
        if (mode === null) { delete autos[VIEW_MODE_KEY]; dropped.push(`automations.${VIEW_MODE_KEY}`); }
      }
      // Her dashboard colour (lib/dashboardAccent.ts): one of the five ids. Anything else is dropped, never stored.
      if (DASHBOARD_ACCENT_KEY in autos && cleanDashboardAccent(autos[DASHBOARD_ACCENT_KEY]) === null) {
        delete autos[DASHBOARD_ACCENT_KEY]; dropped.push(`automations.${DASHBOARD_ACCENT_KEY}`);
      }
      payload.automations = autos;
      continue;
    }
    if (key === 'bot_active') {
      payload.bot_active = !(value === false || value === 'false');
      continue;
    }
    payload[key] = value;
  }
  return { payload, dropped };
}

/**
 * Carry the platform-owned automation keys from the stored row onto a payload
 * about to be written, so a save can never drop them. Pure; the route calls
 * it with the row it just read.
 */
export function preserveProtectedAutomations(
  payload: Record<string, unknown>,
  stored: unknown
): Record<string, unknown> {
  if (!('automations' in payload)) return payload;
  const storedAutos =
    stored && typeof stored === 'object' && !Array.isArray(stored)
      ? (stored as Record<string, unknown>)
      : {};
  const next = { ...(payload.automations as Record<string, unknown>) };
  for (const k of AUTOMATIONS_PROTECTED_KEYS) {
    if (k in storedAutos) next[k] = storedAutos[k];
  }
  return { ...payload, automations: next };
}

/**
 * A save MERGES into the two jsonb bags instead of replacing them. The screen sends the whole row as it was when
 * Settings was opened; anything another screen wrote to `automations` or `branding` in the meantime (the tour's
 * progress, a lead template saved from the leads screen, a design preference) was overwritten by that older copy.
 * Now the stored bag is the base and what she sent wins key by key, except the tour keys, where the stored value
 * always wins. A key she cleared is sent as an empty value (the UI never relies on omission), so clearing still
 * sticks. Pure; the route calls it with the row it just read.
 */
export function mergeStoredBags(
  payload: Record<string, unknown>,
  stored: { automations?: unknown; branding?: unknown } | null | undefined
): Record<string, unknown> {
  const asObj = (v: unknown): Record<string, unknown> | null =>
    v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  const next = { ...payload };
  const storedAutos = asObj(stored?.automations);
  const incomingAutos = asObj(payload.automations);
  if (incomingAutos && storedAutos) {
    const merged: Record<string, unknown> = { ...storedAutos, ...incomingAutos };
    for (const k of AUTOMATIONS_STORED_WINS_KEYS) if (k in storedAutos) merged[k] = storedAutos[k];
    next.automations = merged;
  }
  const storedBranding = asObj(stored?.branding);
  const incomingBranding = asObj(payload.branding);
  if (incomingBranding && storedBranding) next.branding = { ...storedBranding, ...incomingBranding };
  // The evening-summary switch moved from the public branding bag to automations (lib/eveningSummarySetting.ts): a save
  // that writes both bags carries an old value across and removes it from branding.
  return moveEveningSummaryOnSave(next);
}
