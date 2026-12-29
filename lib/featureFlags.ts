// lib/featureFlags.ts
//
// Per-tenant visibility for features that exist but are not ready to be seen.
import { businessFieldsOf } from './businessFields.ts';
//
// The tabs below are stubs: `treatment_protocols` and `community` each have
// exactly one write path. They look finished in the nav and feel abandoned on
// contact, and a half-built feature costs more trust than an absent one - a
// cosmetician evaluating this in ten minutes cannot tell what the product is
// FOR when nine of the thirteen tabs are things she did not ask for.
//
// `packages` was the third stub and is no longer one. Since it was hidden it
// gained a catalogue (package_offerings), a ledger (package_entries) with a
// trigger that derives used_sessions, a receipt written at the moment of sale,
// and a draw at checkout. The chain was traced end to end on 2026-09-22 -
// offering, sale plus receipt, draw, counter - and unhidden.
//
// `community` is not a network of cosmeticians: it is HER announcements feed
// to her own clients (app/community/page.tsx, /api/community), with one write
// path. It stays an opt-in stub until it is worth showing on its own, or is
// folded into the client's personal page (2026-11-05 product review, 2.9).
//
// `protocols`, re-confirmed still a stub on 2026-09-30 (the field-separation
// audit): CREATE and LIST only (app/beautyos.jsx's handleSaveProtocol /
// loadProtocols) - no edit, no delete, and no connection to anything else in
// the product (not a client card, not a service, not a design template).
// Deliberately NOT made field-derived like skin_scan below, even though
// treatment protocols are conceptually cosmetics-only content: turning an
// empty, dead-end screen ON by default for every cosmetics/dual tenant is
// worse than leaving it an opt-in stub for everyone. Before this is worth
// unhiding, or made field-derived, it needs: an edit path, a delete path,
// and a real connection to something - a client card or a service - the
// same bar `packages` cleared above.
//
// HIDDEN, NOT DELETED. Every tab's state, loader, render block and table is
// untouched; only the two nav lists are filtered. Flipping one flag brings a
// tab back with its data intact, which is the whole point of doing it this way
// rather than ripping the code out and rewriting it later.
//
// Explicitly NOT hidden: `campaigns` and `insights`. An earlier draft of the
// review proposed hiding campaigns too and was wrong - ad and campaign
// management is the reason this product exists and is what separates it from
// Fresha, which does bookings but not a clinic's marketing. Hiding the
// differentiator to look simpler would have made it look like everything else.
// See the corrections log in REVIEW.md.
//
// ── Where the flag lives ────────────────────────────────────────────────────
// Two sources, checked in order, so this works today and stays clean later:
//
//   settings.automations.feature_flags   the one that works NOW. `automations`
//                                        is an existing jsonb column on the
//                                        settings row and is already a general
//                                        per-tenant config bag (lead_templates
//                                        lives there). Needs no migration,
//                                        which matters because there is
//                                        currently no way to apply DDL to this
//                                        project from the repo.
//
//   settings.feature_flags               a dedicated jsonb column, if one is
//                                        ever added. Wins over the above so a
//                                        migration can move the flags without
//                                        a second code change.
//
// Absent, malformed or non-object flags mean "hidden" for a stub tab, because
// the safe default for a half-built feature is not to show it.

/** Tabs that are hidden unless a tenant explicitly opts back in. */
export const STUB_TABS = ['protocols', 'community'] as const;

/**
 * Switchable tabs whose Settings toggle is NOT offered to a tenant who has not turned them on.
 * `protocols` is create-and-list only (see above), so a toggle for it in Settings -> מתקדם -> מסכים נוספים was a
 * one-tap door to a dead-end screen for every new tenant (2026-11-05 review, "broken or inconsistent" 2).
 * HIDDEN, NOT DELETED: a tenant who already turned it on keeps the tab AND the toggle, so she can turn it off again.
 */
// `community` joined it 2026-12-28 (map round 2): a stub with one write path, offered to every tenant as a toggle that opened a
// half-built tab. Same rule as protocols: a tenant who already turned it on keeps the toggle, to turn it off.
export const SETTINGS_TOGGLE_ONLY_WHEN_ON = ['protocols', 'community'] as const;
/**
 * Tabs she can switch off herself (Settings -> אוטומציות -> מסכים נוספים).
 * On by default; only an explicit false hides one. Stored under
 * automations.screens, which - unlike feature_flags - the settings save
 * route lets a tenant write, because it only ever hides a screen she owns.
 */
export const SWITCHABLE_TABS = ['packages', 'advisor', 'leads', 'protocols', 'community'] as const;
export const SWITCHABLE_LABELS: Record<(typeof SWITCHABLE_TABS)[number], string> = {
  packages: 'חבילות',
  advisor: 'יועץ AI',
  leads: 'פניות',
  protocols: 'פרוטוקולים',
  community: 'קהילה',
};

/** Tabs that must never be hidden by this mechanism. Guarded, not documented. */
export const NEVER_HIDDEN = ['campaigns', 'insights'] as const;

/**
 * A label for the one non-tab flag below, for the same Settings toggle row
 * component the tab flags use (see SWITCHABLE_LABELS).
 */
export const SKIN_SCAN_LABEL = 'סריקת עור AI בכרטיס לקוחה';

type Flags = Record<string, unknown>;

type SettingsLike = {
  feature_flags?: unknown;
  automations?: unknown;
} | null | undefined;

const asObject = (v: unknown): Flags =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Flags) : {};

/**
 * The tenant's flags, merged. A dedicated column overrides the automations bag
 * key by key, so a partial migration cannot lose a flag that only exists in one
 * of the two places.
 */
export function tenantFlags(settings: SettingsLike): Flags {
  const automations = asObject(settings?.automations);
  return {
    ...screensFlags(automations.screens),
    ...asObject(automations.feature_flags),
    ...asObject(settings?.feature_flags),
  };
}

/**
 * Should this tab appear in the navigation?
 *
 * Only the stub tabs can ever be false. Anything else - including a tab added
 * after this file was written - is visible, so a new feature is never hidden by
 * forgetting to register it. That is the opposite default from PLAN_FEATURES in
 * beautyos.jsx, and deliberately so: that map gates paid access, where the safe
 * default is to withhold; this one gates polish, where the safe default is to
 * show.
 */
export function isTabVisible(settings: SettingsLike, tabId: string): boolean {
  if ((NEVER_HIDDEN as readonly string[]).includes(tabId)) return true;
  const flags = tenantFlags(settings);
  if ((STUB_TABS as readonly string[]).includes(tabId)) return flags[tabId] === true;
  if ((SWITCHABLE_TABS as readonly string[]).includes(tabId)) return flags[tabId] !== false;
  return true;
}

/**
 * The tabs Settings offers a switch for, in order. Pass the SAVED settings row (not the draft being edited), so a toggle
 * she just switched off does not vanish under her finger before she saves.
 */
export function settingsToggleTabs(settings: SettingsLike): string[] {
  return SWITCHABLE_TABS.filter((id) =>
    !(SETTINGS_TOGGLE_ONLY_WHEN_ON as readonly string[]).includes(id) || isTabVisible(settings, id));
}

/** Filter a list of tab ids. Order is preserved. */
export function visibleTabIds(settings: SettingsLike, ids: readonly string[]): string[] {
  return ids.filter((id) => isTabVisible(settings, id));
}

/**
 * Should the skin-scan button show on a client card?
 *
 * Not a nav tab - it's a button on every client card (app/beautyos.jsx),
 * not a place in SWITCHABLE_TABS, which the nav filters are keyed off. Same
 * rule as a switchable tab, stored in the same flags bag, under its own key
 * since it isn't one of them: an explicit stored value, set from Settings in
 * either direction, always wins. With no explicit value, the default is
 * derived from business_fields - facial skin analysis is cosmetics work, so
 * a nails-only tenant (no 'cosmetics' in her fields) gets it off by default;
 * a cosmetics tenant, or one active in both fields, gets it on, unchanged
 * from before business_fields existed. Switching fields later never
 * overrides a choice she already made in Settings.
 */
export function skinScanVisible(
  settings: (SettingsLike & { business_fields?: unknown }) | null | undefined
): boolean {
  const flags = tenantFlags(settings);
  if (typeof flags.skin_scan === 'boolean') return flags.skin_scan;
  return businessFieldsOf(settings).includes('cosmetics');
}

/**
 * The "old texts" (טקסטים ישנים) list under her designs: campaigns and their posts from the generator that the
 * content studio replaced. Nothing creates a campaign any more (only list, delete and the shooting list's
 * "do not repeat" clause read them), so for every new tenant the section is an empty shelf, and for an old one
 * it is a read-only archive. HIDDEN, NOT DELETED: the Archive component, its route and its tables are
 * untouched; the section appears only for a tenant that opts in.
 *
 * Not a nav tab, and not a screen she switches in Settings: an explicit stored `true` under
 * automations.screens.legacy_campaign_texts (or feature_flags) shows it. Absent, false or malformed: hidden.
 */
/**
 * The weekly content plan in the Content tab (docs/specs/content-publishing.md, stage 1). Off by default: an explicit
 * stored `true` under automations.feature_flags.content_plan (or screens, or the settings.feature_flags column) shows it.
 */
export function contentPlanVisible(settings: SettingsLike, env: string | undefined = process.env.CONTENT_PLAN_ENABLED): boolean {
  // Platform switch (owner decision 2026-12-28): CONTENT_PLAN_ENABLED = "1" turns the weekly plan on for every business, with no
  // write to any business's settings. A business's own explicit false still hides it.
  const own = tenantFlags(settings).content_plan;
  if (own === false) return false;
  return own === true || String(env ?? '').trim() === '1';
}

/** Automatic publishing of approved posts to Instagram and Facebook (stage 2). Off unless explicitly true; also needs content_plan. */
export function contentPublishVisible(settings: SettingsLike): boolean {
  const f = tenantFlags(settings);
  return f.content_plan === true && f.content_publish_meta === true;
}

/**
 * "תבניות רילס" (app/design/ReelTemplates.jsx): reel templates with a shot list, generated music and effects, next to
 * "רילס מהצילומים שלי". ON by default; an explicit stored `false` under automations.feature_flags.reel_templates
 * (or screens, or the settings.feature_flags column) hides the entry points. Nothing is removed when it is off.
 */
export function reelTemplatesVisible(settings: SettingsLike): boolean {
  return tenantFlags(settings).reel_templates !== false;
}

/**
 * The floating microphone ("שליטה קולית"). It only shows what it understood and cannot book yet, so it is OFF by
 * default: an explicit stored `true` under automations.feature_flags.voice_booking (or screens, or the
 * settings.feature_flags column) shows it. Hidden, not deleted: the button, the sheet and /api/voice-intent stay.
 */
export function voiceBookingVisible(settings: SettingsLike): boolean {
  return tenantFlags(settings).voice_booking === true;
}

/**
 * Facebook connect, lead sync and the campaigns view: off until Meta approves the Facebook app (owner decision 2026-12-15).
 * NEXT_PUBLIC_FB_CONNECT_ENABLED = "1" turns it on for every business. Hidden, not deleted: the help text that promises it is
 * gated by this (lib/helpSections.ts gate "fbConnect"), and so are the connect button and the campaigns tab.
 * The default reads process.env.NEXT_PUBLIC_FB_CONNECT_ENABLED literally, so Next inlines it in the browser.
 */
export function fbConnectEnabled(v: string | undefined = process.env.NEXT_PUBLIC_FB_CONNECT_ENABLED): boolean {
  return String(v ?? '').trim() === '1';
}

/**
 * Facebook connection for ONE business: on for everyone with NEXT_PUBLIC_FB_CONNECT_ENABLED=1, or for a single business with
 * settings.automations.feature_flags.facebook_connect = true. The per-business switch is how the owner tests the Facebook
 * features (My ads, campaign templates) on a test business while nobody else sees them.
 */
export function fbConnectVisible(settings: SettingsLike, env: string | undefined = process.env.NEXT_PUBLIC_FB_CONNECT_ENABLED): boolean {
  return fbConnectEnabled(env) || tenantFlags(settings).facebook_connect === true;
}

export function legacyCampaignTextsVisible(settings: SettingsLike): boolean {
  return tenantFlags(settings).legacy_campaign_texts === true;
}

/**
 * Turning one back on for a tenant, until there is a settings screen for it:
 *
 *   update public.settings
 *      set automations = coalesce(automations, '{}'::jsonb)
 *          || jsonb_build_object(
 *               'feature_flags',
 *               coalesce(automations->'feature_flags', '{}'::jsonb)
 *                 || '{"protocols": true}'::jsonb
 *             )
 *    where tenant_id = '<tenant-id>';   -- always filter, and check it is the right one
 *
 * Set the value back to false, or drop the key, to hide it again.
 */

/**
 * Campaign templates ("קמפיין חדש מתבנית", stage 3 of "המודעות שלי"): creating a paused campaign in HER ad account from a
 * ready template. Needs ads_management, which Meta grants only to people with a role on the app until App Review approves
 * it. So it is OFF for everyone, and turned on for one business by automations.feature_flags.campaign_templates = true (or the
 * settings.feature_flags column) to test on the owner's own account, and for every business by
 * NEXT_PUBLIC_CAMPAIGN_TEMPLATES = "1" only after Meta approves. Always also needs the Facebook connection itself (fbConnectEnabled).
 */
export function campaignTemplatesVisible(
  settings: SettingsLike,
  env: string | undefined = process.env.NEXT_PUBLIC_CAMPAIGN_TEMPLATES,
  fbOn: boolean = fbConnectVisible(settings),
): boolean {
  if (!fbOn) return false;
  return String(env ?? '').trim() === '1' || tenantFlags(settings).campaign_templates === true;
}

/**
 * automations.screens is written by the tenant herself (the settings save lets her), so it may only HIDE a screen, or turn ON one of the
 * few switches that are hers to turn on (the switchable tabs, the skin scan, the old texts). Any other true there is ignored: before
 * 2026-12-26 a hand-made save with screens.facebook_connect / content_plan / voice_booking = true opened features the platform keeps off.
 */
const SCREENS_MAY_TURN_ON = new Set<string>(['packages', 'advisor', 'leads', 'protocols', 'community', 'skin_scan', 'legacy_campaign_texts']);
function screensFlags(v: unknown): Flags {
  const out: Flags = {};
  for (const [k, val] of Object.entries(asObject(v))) {
    if (val === false || SCREENS_MAY_TURN_ON.has(k)) out[k] = val;
  }
  return out;
}
