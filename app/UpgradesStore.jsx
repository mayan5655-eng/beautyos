'use client';

// app/UpgradesStore.jsx
//
// "שדרוגים": what she can buy from Kalmea in one tap, and the small upgrade chip on each screen that has a metered feature.
// Not treatment add-ons for her clients: this is Kalmea's own store, so it wears Kalmea's chrome (the --k-* palette), not her accent.
//
//   UpgradesStore (default)  the sheet, mounted once in app/beautyos.jsx. Opened by openUpgrades() (lib/upgradesStore.ts), optionally
//                            straight at one pack's confirm sheet.
//   UpgradeChip              "רוצה עוד רילסים? לחצי כאן" under each metered screen (posts, reels, advisor, skin scan). Quiet below 80%
//                            of the month's amount, the stronger nudge from 80% and at the cap. Opens that screen's pack.
//   UsageMeter               "השתמשת ב-7 מתוך 10 החודש" with a small bar.
//   UpgradesEntry            the entry points: Settings (always, when the store has a card) and home (only when something runs out).
//
// Safety: a tap never charges. Every purchase goes through a confirm sheet that names the price and the card's last four ("39 ₪ יחויבו
// בכרטיס שמסתיים ב-4242"), and only "אישור וחיוב" charges, through the existing /api/billing/addon. The button is disabled while the
// request runs, and each sheet carries one requestId so a double tap is answered once (the route and buyAddon guard the rest).
//
// Flags: nothing renders and nothing is fetched unless one of NEXT_PUBLIC_ADDON_PACKS / NEXT_PUBLIC_ANNUAL_PLAN / NEXT_PUBLIC_REFERRALS
// is on, and the server decides what is really offered (packs and yearly also need BILLING_UI_ENABLED). An empty store hides its entries.

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import Sheet from './Sheet';
import { ADDON_PACKS, addonButtonHe, addonPacksEnabled, priceHe } from '@/lib/pricing';
import { annualOfferHe, trialEndDateHe } from '@/lib/planCopy';
import { billingAnnualConsentBody, consentLang } from '@/lib/billing/consent';
import { KALMEA_TERMS_HREF } from '@/lib/paymentTerms';
import { tr, getActiveLang } from "@/lib/i18n/tr";
import {
  UPGRADES_EVENT, UPGRADES_CHANGED_EVENT, upgradesFlagsOn, storeCards, packFor, homeNudgePack, usageLevel, usagePct, usageLineHe,
  pageChipHe, packTitleHe, packWhatHe, priceNoteHe, confirmChargeHe, successHe, annualSavingHe, newRequestId, openUpgrades,
  isFinalRefusal, requestVerdict, requestStateHe, LOST_ANSWER_HE, entrySubtitleKinds,
} from '@/lib/upgradesStore';

/** Above every drawer and sheet that can hold a chip (the client drawer 1200, the scan report 1300, the "more" sheet 1401), below the
 *  confirm dialog (4000) and the toasts (5000). Rendered into document.body, so no parent's stacking context can trap it. */
export const STORE_Z = 1450;

// ── one shared read of /api/billing/upgrades for every chip, entry and the sheet ────────────────────────────────────────────────────
// Security review 2026-11-10 (information disclosure): this cache outlives a client-side logout and login in the same tab, so it is
// KEYED BY IDENTITY. The signed-in user is set by app/beautyos.jsx (setUpgradesIdentity, from supabase.auth and on sign-out); the
// server echoes { userId, tenantId } with every answer. Data is shown only while its key matches the current user; an identity change
// clears it at once, drops every read still in flight, and clears the purchase intents; a 401/403 clears it too.
let identity = null;           // the signed-in user's id, or null (signed out / not known yet: nothing is shown or fetched)
let lastKnown = null;          // the last user that was known in this tab: "unknown -> her again" (a reload) is not a change of user
let shared = { data: null, owner: null, loading: false, at: 0 };
// Vercel review 2026-11-09: a forced read (after a purchase) must never be satisfied by an older read still in flight, and an older
// answer arriving late must never overwrite a newer one. Every read takes a number; only the newest one may write.
let seq = 0;
let inflight = null;
const listeners = new Set();

/** The cached answer, only when it belongs to the user signed in now. */
function visible() {
  const d = shared.data;
  if (!d || !identity || shared.owner !== identity) return null;
  if (d.identity && d.identity.userId !== identity) return null;
  return d;
}
const emit = () => { const v = visible(); for (const l of listeners) l(v); };

function wipe() {
  shared = { data: null, owner: null, loading: false, at: 0 };
  seq++;               // every read still in flight now belongs to someone else: its answer is dropped
  inflight = null;
}

/**
 * Who is signed in (app/beautyos.jsx), or null while it is not known. Any change wipes the cached billing data and drops reads in flight.
 * The saved purchase ids are a different matter (Vercel review 2026-11-10: a reload after a lost answer starts with no user, and wiping
 * the ids on the first auth let a retry be charged again): they are stored per user and are NEVER cleared on "unknown -> first user";
 * only a change from one known user to a different known user clears the previous user's, and an explicit sign-out clears hers.
 */
export function setUpgradesIdentity(userId) {
  const next = userId ? String(userId) : null;
  if (next === identity) return;
  if (next && lastKnown && lastKnown !== next) clearIntents(lastKnown);
  identity = next;
  if (next) lastKnown = next;
  wipe();
  emit();
  if (next && listeners.size) loadUpgrades(true);
}

/** Explicit sign-out (the sign-out button, supabase SIGNED_OUT): forget everything at once, and this user's saved purchase ids too. */
export function clearUpgrades() {
  const who = identity || lastKnown;
  if (who) clearIntents(who);
  lastKnown = null;
  setUpgradesIdentity(null);
}

/** The last answer the store holds for the current user (tests, and the toast's availability check). */
export function currentUpgrades() { return visible(); }

/** Tests (and only tests) seed the data a server render would otherwise wait for, as the current user's. */
export function primeUpgrades(data) { shared = { data, owner: data ? identity : null, loading: false, at: data ? Date.now() : 0 }; emit(); }

export async function loadUpgrades(force = false) {
  if (!upgradesFlagsOn() || !identity) return null;
  if (!force && inflight) return inflight;
  if (!force && visible() && Date.now() - shared.at < 60_000) return visible();
  const mine = ++seq;
  const asked = identity;
  shared = { ...shared, loading: true };
  const run = (async () => {
    let fresh = null;
    let denied = false;
    try {
      const r = await fetch('/api/billing/upgrades', { cache: 'no-store' });
      denied = r.status === 401 || r.status === 403;
      const j = await r.json().catch(() => null);
      if (r.ok && j?.success) fresh = j;
    } catch { /* keep what we had, for this same user only */ }
    // Another user signed in meanwhile, or a newer read started: this answer is dropped (it may be someone else's, or predate a purchase).
    if (mine !== seq || asked !== identity) return null;
    // An answer for a different user than the one who asked (a session switched under the request): never kept.
    if (fresh && fresh.identity && fresh.identity.userId !== asked) fresh = null;
    if (denied) shared = { data: null, owner: null, loading: false, at: 0 };
    else shared = fresh ? { data: fresh, owner: asked, loading: false, at: Date.now() } : { ...shared, loading: false };
    inflight = null;
    emit();
    return fresh;
  })();
  inflight = run;
  return run;
}

/** Can this pack be bought right now (the last answer from the server)? For buttons rendered outside a hook (the cap-hit toast). */
export function packAvailable(key) { return addonPacksEnabled() && !!packFor(visible(), key); }

// ── purchase intents: one request id per pack until the server gives a definitive outcome ───────────────────────────────────────
// Kept in memory and in sessionStorage (a reload in the same tab keeps it too; a blocked storage only loses that convenience), KEYED BY
// USER ID: each user reads only her own, so the first auth after a reload simply finds hers, and nothing has to be wiped to keep users apart.
// Without a known user there is no intent at all (the store renders nothing then).
const intents = new Map();
const PACK_KEYS = Object.keys(ADDON_PACKS);
const PREFIX = 'kalmea:addon-intent:';
const intentKey = (user, k) => `${PREFIX}${user}:${k}`;

/** Clears ONE user's saved purchase ids (a switch to another user, or her sign-out). Never anyone else's. */
function clearIntents(user) {
  if (!user) return;
  for (const k of [...intents.keys()]) if (k.startsWith(`${user}:`)) intents.delete(k);
  try {
    const ss = window.sessionStorage;
    for (let i = ss.length - 1; i >= 0; i--) { const k = ss.key(i); if (k && k.startsWith(`${PREFIX}${user}:`)) ss.removeItem(k); }
  } catch { /* no storage */ }
}

/** The unresolved purchase id for this pack, for the signed-in user, or ''. */
export function openIntent(key) {
  if (!PACK_KEYS.includes(key) || !identity) return '';
  const k = `${identity}:${key}`;
  if (intents.has(k)) return intents.get(k);
  try { const v = window.sessionStorage.getItem(intentKey(identity, key)); if (v) { intents.set(k, v); return v; } } catch { /* no storage */ }
  return '';
}
/** The id to send for this pack: the unresolved one, or a fresh one that is kept until settled. '' without a signed-in user. */
export function purchaseIntent(key) {
  if (!identity) return '';
  const have = openIntent(key);
  if (have) return have;
  const id = newRequestId();
  intents.set(`${identity}:${key}`, id);
  try { window.sessionStorage.setItem(intentKey(identity, key), id); } catch { /* no storage */ }
  return id;
}
/** A definitive outcome (succeeded, or refused / declined for this id): the next purchase of this pack is a new intent. */
export function settleIntent(key) {
  if (!identity) return;
  intents.delete(`${identity}:${key}`);
  try { window.sessionStorage.removeItem(intentKey(identity, key)); } catch { /* no storage */ }
}

/** What the server knows about one purchase id. A failed lookup is 'unreachable', never "not charged". */
export async function requestStatus(rid) {
  try {
    const r = await fetch(`/api/billing/upgrades?request=${encodeURIComponent(rid)}`, { cache: 'no-store' });
    const j = await r.json().catch(() => null);
    return r.ok && j?.success && j.request ? j.request : { state: 'unreachable' };
  } catch { return { state: 'unreachable' }; }
}

export function useUpgrades() {
  const [d, setD] = useState(() => visible());
  useEffect(() => {
    listeners.add(setD);
    loadUpgrades();
    return () => { listeners.delete(setD); };
  }, []);
  // Rendered only while it still belongs to the user signed in now (an identity change between renders shows nothing).
  return d && d === visible() ? d : null;
}

const day = (iso) => (iso ? trialEndDateHe(new Date(iso)) : '');

// ── pieces ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export function UsageMeter({ used, cap, compact = false }) {
  const level = usageLevel(used, cap);
  const pct = usagePct(used, cap);
  const fill = level === 'full' ? 'var(--danger)' : level === 'near' ? 'var(--k-pink)' : 'var(--k-green)';
  return (
    <div data-testid="usage-meter" data-level={level} style={{ marginTop: compact ? 4 : 8 }}>
      <p style={{ fontSize: 'var(--t-sm)', color: 'var(--ink-2)', marginBottom: 4, unicodeBidi: 'isolate' }}>{usageLineHe(used, cap)}</p>
      <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={usageLineHe(used, cap)}
        style={{ height: 6, borderRadius: 'var(--r-full)', background: 'var(--k-sage)', overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', borderRadius: 'var(--r-full)', background: fill, transition: 'width .4s ease' }} />
      </div>
    </div>
  );
}

/**
 * The small, always-visible upgrade button on a metered screen. `used`/`cap` override the server's numbers when the screen already holds
 * a fresher count (the post generator). Hidden with packs off, with billing off, or when the server does not offer this pack.
 */
export function UpgradeChip({ pack, used, cap, meter = false, style }) {
  const d = useUpgrades();
  if (!addonPacksEnabled()) return null;
  const p = packFor(d, pack);
  if (!p || !ADDON_PACKS[pack]) return null;
  const u = used ?? p.used;
  const c = cap ?? p.cap;
  const level = usageLevel(u, c);
  const loud = level === 'near' || level === 'full';
  return (
    <div data-testid={`upgrade-chip-wrap-${pack}`} style={{ marginTop: 10, ...style }}>
      {meter && <UsageMeter used={u} cap={c} compact />}
      <button type="button" data-testid={`upgrade-chip-${pack}`} data-pack={pack} data-level={level} onClick={() => openUpgrades(pack)}
        style={loud
          ? { marginTop: meter ? 8 : 0, background: 'var(--k-green)', color: 'var(--k-cream)', border: 'none', borderRadius: 'var(--r-full)', padding: '9px 16px', minHeight: 40, fontSize: 'var(--t-sm)', fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'right' }
          : { marginTop: meter ? 8 : 0, background: 'transparent', color: 'var(--ink-2)', border: '1px dashed var(--k-pink)', borderRadius: 'var(--r-full)', padding: '6px 14px', minHeight: 36, fontSize: 'var(--t-sm)', fontWeight: 600, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'right' }}>
        <bdi>{pageChipHe(pack, level)}</bdi>
      </button>
    </div>
  );
}

/** The words under "שדרוגים", one per store card kind; only the kinds the store shows right now are named (lib/upgradesStore.ts). */
const ENTRY_PART = {
  pack: () => tr("עוד יצירות AI"),
  annual: () => tr("תשלום שנתי"),
  bot: () => tr("בוט ווטסאפ חכם"),
  referral: () => tr("חברה מביאה חברה"),
};

/** Entry points. `settings`: a row at the top of Settings. `home`: a soft card on home, only when a feature is about to run out. */
export function UpgradesEntry({ variant = 'settings', style }) {
  const d = useUpgrades();
  if (!upgradesFlagsOn()) return null;
  const cards = storeCards(d);
  if (!cards.length) return null;
  if (variant === 'home') {
    const p = homeNudgePack(d);
    if (!p) return null;
    const level = usageLevel(p.used, p.cap);
    return (
      <div data-testid="upgrades-home" className="glass-card card-boxed" style={{ display: 'flex', flexDirection: 'column', gap: 4, width: '100%', maxWidth: 1180, marginInline: 'auto', marginBottom: 12, padding: '14px 17px', background: 'var(--k-petal)', border: '1px solid var(--line)', ...style }}>
        <p style={{ fontSize: 'var(--t-md)', fontWeight: 700, color: 'var(--ink)' }}>{packTitleHe(p.key)}</p>
        <UsageMeter used={p.used} cap={p.cap} compact />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <button type="button" data-testid="upgrades-home-buy" data-pack={p.key} onClick={() => openUpgrades(p.key)} style={{ background: 'var(--k-green)', color: 'var(--k-cream)', border: 'none', borderRadius: 'var(--r-sm)', padding: '9px 14px', minHeight: 44, fontWeight: 700, fontSize: 'var(--t-sm)', cursor: 'pointer', fontFamily: 'inherit', textAlign: 'right' }}>
            <bdi>{level === 'full' ? addonButtonHe(ADDON_PACKS[p.key]) : pageChipHe(p.key, level)}</bdi>
          </button>
          <button type="button" onClick={() => openUpgrades()} style={{ background: 'transparent', color: 'var(--ink-2)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-sm)', padding: '9px 14px', minHeight: 44, fontWeight: 600, fontSize: 'var(--t-sm)', cursor: 'pointer', fontFamily: 'inherit' }}>{tr("כל השדרוגים")}</button>
        </div>
      </div>
    );
  }
  return (
    <button type="button" data-testid="upgrades-entry" onClick={() => openUpgrades()} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', background: 'var(--k-petal)', border: '1px solid var(--line)', borderRadius: 'var(--r-sm)', padding: '10px 12px', marginBottom: 14, cursor: 'pointer', fontFamily: 'inherit', textAlign: 'right', ...style }}>
      <span aria-hidden style={{ fontSize: 'var(--t-lg)', flexShrink: 0 }}>✨</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 'var(--t-sm)', fontWeight: 700, color: 'var(--ink)' }}>{tr("שדרוגים")}</span>
        <span style={{ display: 'block', fontSize: 'var(--t-sm)', color: 'var(--ink-2)' }}>{tr("{0}, בלחיצה אחת", [entrySubtitleKinds(cards).map((k) => ENTRY_PART[k]()).join(', ')])}</span>
      </span>
      <span aria-hidden style={{ color: 'var(--ink-2)', flexShrink: 0 }}>‹</span>
    </button>
  );
}

// ── the store ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const cardBox = { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 'var(--r-md)', padding: '14px 16px', boxShadow: 'var(--shadow-xs)' };
const primaryBtn = { background: 'var(--k-green)', color: 'var(--k-cream)', border: 'none', borderRadius: 'var(--r-sm)', padding: '11px 16px', minHeight: 44, fontWeight: 700, fontSize: 'var(--t-sm)', cursor: 'pointer', fontFamily: 'inherit' };
const ghostBtn = { background: 'var(--surface)', color: 'var(--ink)', border: '1px solid var(--line-2)', borderRadius: 'var(--r-sm)', padding: '11px 16px', minHeight: 44, fontWeight: 700, fontSize: 'var(--t-sm)', cursor: 'pointer', fontFamily: 'inherit' };
const text = { fontSize: 'var(--t-sm)', color: 'var(--ink-2)', lineHeight: 1.7 };
const title = { fontSize: 'var(--t-md)', fontWeight: 700, color: 'var(--ink)' };

/** The store's body, separate from the sheet so a test can render each state. */
export function StoreBody({ d, view, busy, err, consentOk, isDemo, onView, onBuy, onAnnual, onConsent, onOpenCard, onOpenReferral, onOpenBot, onClose }) {
  const cards = storeCards(d);
  const demo = isDemo || d?.demo;
  const card = d?.card || null;

  // One pack's confirm sheet: what she gets, the price, the card, one "confirm". A pack that cannot be bought falls back to the list.
  const viewPack = view?.kind === 'pack' || view?.kind === 'success' ? packFor(d, view.key) : null;
  if (view?.kind === 'pack' && viewPack) {
    const p = viewPack;
    return (
      <div data-testid={`upgrade-confirm-${view.key}`} data-pack={view.key}>
        <p style={{ ...title, fontSize: 'var(--t-lg)' }}><bdi>{addonButtonHe(ADDON_PACKS[view.key])}</bdi></p>
        <p style={{ ...text, marginTop: 4 }}>{packWhatHe(view.key)}</p>
        <UsageMeter used={p.used} cap={p.cap} />
        {demo ? (
          <p style={{ ...text, marginTop: 14 }}>{tr("זו תצוגה, בחשבון הדגמה לא מחייבים.")}</p>
        ) : !card ? (
          <div data-testid="upgrade-no-card" style={{ marginTop: 14, background: 'var(--k-petal)', borderRadius: 'var(--r-sm)', padding: '12px 14px' }}>
            <p style={{ ...text, color: 'var(--ink)' }}>{tr("כדי להוסיף בלחיצה אחת צריך כרטיס שמור במנוי שלך. שומרים אותו פעם אחת, וזהו.")}</p>
            <button type="button" data-testid="upgrade-add-card" style={{ ...primaryBtn, marginTop: 10 }} onClick={onOpenCard}>{tr("לשמירת כרטיס")}</button>
          </div>
        ) : (
          <div style={{ marginTop: 14, background: 'var(--k-petal)', borderRadius: 'var(--r-sm)', padding: '12px 14px' }}>
            <p data-testid="upgrade-charge-line" style={{ ...title, fontSize: 'var(--t-md)' }}>
              {priceHe(p.price)} {tr("יחויבו בכרטיס שמסתיים ב-")}<b dir="ltr" style={{ unicodeBidi: 'isolate' }}>{card.last4}</b>
            </p>
            <p style={{ ...text, marginTop: 2 }}>{tr("חיוב אחד, לחודש הזה בלבד ·")} {priceNoteHe()}</p>
            {d?.mode === 'mock' && <p style={{ ...text, fontWeight: 700, color: 'var(--ink)' }}>{tr("מצב בדיקה: לא נגבה כסף אמיתי")}</p>}
            {err && <p role="alert" style={{ ...text, color: 'var(--danger)', fontWeight: 700, marginTop: 6 }}>{err}</p>}
            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <button type="button" data-testid={`upgrade-pay-${view.key}`} aria-label={confirmChargeHe(p.price, card.last4)} style={{ ...primaryBtn, flex: '1 1 160px', opacity: busy ? 0.7 : 1 }} disabled={busy} onClick={() => onBuy(view.key)}>{busy ? tr("מחייבת…") : tr("אישור וחיוב")}</button>
              <button type="button" style={ghostBtn} disabled={busy} onClick={() => onView(null)}>{tr("ביטול")}</button>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (view?.kind === 'success') {
    const p = packFor(d, view.key);
    return (
      <div data-testid="upgrade-success" style={{ textAlign: 'center', padding: '10px 0' }}>
        <p aria-hidden style={{ fontSize: 'var(--t-3xl)', lineHeight: 1 }}>🌸</p>
        <p style={{ ...title, fontSize: 'var(--t-lg)', marginTop: 8 }}>{successHe(view.key, p?.cap)}</p>
        {p && <div style={{ maxWidth: 320, margin: '6px auto 0' }}><UsageMeter used={p.used} cap={p.cap} /></div>}
        <p style={{ ...text, marginTop: 8 }}>{tr("המסמך על החיוב יופיע ברשימת החיובים במנוי שלך.")}</p>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 14, flexWrap: 'wrap' }}>
          <button type="button" style={primaryBtn} onClick={onClose}>{tr("להמשיך ליצור")}</button>
          <button type="button" style={ghostBtn} onClick={() => onView(null)}>{tr("לכל השדרוגים")}</button>
        </div>
      </div>
    );
  }

  if (view?.kind === 'annual') {
    const a = d?.annual;
    if (!a) return null;
    return (
      <div data-testid="upgrade-confirm-annual">
        <p style={{ ...title, fontSize: 'var(--t-lg)' }}>{tr("מעבר לתשלום שנתי")}</p>
        <p style={{ ...text, marginTop: 4 }}>{annualOfferHe(a.monthly)} · {annualSavingHe(a.monthly)}</p>
        {demo ? (
          <p style={{ ...text, marginTop: 14 }}>{tr("זו תצוגה, בחשבון הדגמה אי אפשר לשנות מנוי.")}</p>
        ) : !card ? (
          <div data-testid="upgrade-no-card" style={{ marginTop: 14, background: 'var(--k-petal)', borderRadius: 'var(--r-sm)', padding: '12px 14px' }}>
            <p style={{ ...text, color: 'var(--ink)' }}>{tr("כדי לעבור לשנתי צריך קודם כרטיס שמור במנוי שלך.")}</p>
            <button type="button" style={{ ...primaryBtn, marginTop: 10 }} onClick={onOpenCard}>{tr("לשמירת כרטיס")}</button>
          </div>
        ) : (
          <div style={{ marginTop: 14, background: 'var(--k-petal)', borderRadius: 'var(--r-sm)', padding: '12px 14px' }}>
            <p style={{ ...text, color: 'var(--ink)' }}>{tr("עכשיו לא מחויב כלום. המעבר נכנס לתוקף בחידוש הבא")}{d.nextChargeAt ? tr(", ב-{0}", [day(d.nextChargeAt)]) : ''}.</p>
            <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', cursor: 'pointer', marginTop: 10, ...text }}>
              <input type="checkbox" data-testid="upgrade-annual-consent" checked={!!consentOk} onChange={(e) => onConsent(e.target.checked)} style={{ accentColor: 'var(--k-green)', width: 20, height: 20, marginTop: 2, flexShrink: 0 }} />
              <span>{billingAnnualConsentBody(a.yearly, day(d.nextChargeAt), consentLang(getActiveLang()))}{' '}{tr("קראתי ואני מסכימה ל")}<a href={KALMEA_TERMS_HREF} target="_blank" rel="noreferrer" style={{ color: 'inherit', fontWeight: 700, textDecoration: 'underline' }}>{tr("תנאי השימוש")}</a> {tr("של קלמיה.")}</span>
            </label>
            {err && <p role="alert" style={{ ...text, color: 'var(--danger)', fontWeight: 700, marginTop: 6 }}>{err}</p>}
            <div style={{ display: 'flex', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
              <button type="button" data-testid="upgrade-annual-confirm" style={{ ...primaryBtn, flex: '1 1 160px', opacity: busy || !consentOk ? 0.6 : 1 }} disabled={busy || !consentOk} onClick={onAnnual}>{busy ? tr("שומרת…") : tr("כן, לעבור לשנתי")}</button>
              <button type="button" style={ghostBtn} disabled={busy} onClick={() => onView(null)}>{tr("ביטול")}</button>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (view?.kind === 'annual-done') {
    return (
      <div data-testid="upgrade-annual-done" style={{ textAlign: 'center', padding: '10px 0' }}>
        <p aria-hidden style={{ fontSize: 'var(--t-3xl)', lineHeight: 1 }}>🌸</p>
        <p style={{ ...title, fontSize: 'var(--t-lg)', marginTop: 8 }}>{tr("נשמר! המעבר לשנתי ייכנס לתוקף בחידוש הבא")}</p>
        <p style={{ ...text, marginTop: 6 }}>{tr("עד אז לא משתנה דבר ולא יהיה חיוב נוסף.")}</p>
        <button type="button" style={{ ...primaryBtn, marginTop: 14 }} onClick={() => onView(null)}>{tr("לכל השדרוגים")}</button>
      </div>
    );
  }

  // The list of cards.
  if (!cards.length) return d ? null : <p style={text}>{tr("טוענת…")}</p>;
  return (
    <div data-testid="upgrades-list" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {cards.map((c) => {
        if (c.kind === 'pack') {
          const pk = ADDON_PACKS[c.key];
          const level = usageLevel(c.usage.used, c.usage.cap);
          return (
            <div key={c.key} data-testid={`upgrade-card-${c.key}`} style={{ ...cardBox, borderColor: level === 'near' || level === 'full' ? 'var(--k-pink)' : 'var(--line)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                <p style={title}><bdi>{packTitleHe(c.key)}</bdi></p>
                <p style={{ ...title, fontFamily: "'Frank Ruhl Libre', serif" }}>{priceHe(pk.price)}</p>
              </div>
              <p style={{ ...text, marginTop: 2 }}>{packWhatHe(c.key)} · {priceNoteHe()}</p>
              <UsageMeter used={c.usage.used} cap={c.usage.cap} />
              <button type="button" data-testid={`upgrade-buy-${c.key}`} data-pack={c.key} style={{ ...primaryBtn, width: '100%', marginTop: 10 }} onClick={() => onView({ kind: 'pack', key: c.key })}><bdi>{addonButtonHe(pk)}</bdi></button>
            </div>
          );
        }
        if (c.kind === 'annual') {
          return (
            <div key="annual" data-testid="upgrade-card-annual" style={cardBox}>
              <p style={title}>{tr("תשלום שנתי, חודשיים מתנה")}</p>
              <p style={{ ...text, marginTop: 2 }}>{annualOfferHe(c.monthly)} · {annualSavingHe(c.monthly)}. {priceNoteHe()}.</p>
              {c.pending ? (
                <p style={{ ...text, color: 'var(--ink)', fontWeight: 700, marginTop: 8 }}>{tr("✓ המעבר לשנתי ייכנס לתוקף בחידוש הבא")}</p>
              ) : (
                <button type="button" data-testid="upgrade-buy-annual" style={{ ...primaryBtn, width: '100%', marginTop: 10 }} onClick={() => onView({ kind: 'annual' })}>{tr("לעבור לשנתי ולחסוך")}</button>
              )}
            </div>
          );
        }
        if (c.kind === 'bot') {
          return (
            <div key="bot" data-testid="upgrade-card-bot" style={cardBox}>
              <p style={title}>{tr("בוט ווטסאפ חכם")}</p>
              <p style={{ ...text, marginTop: 2 }}>{tr("עונה ללקוחות שלך בווטסאפ בכל שעה ומציע להן תורים פנויים מהיומן.")} {tr("{0} לחודש", [priceHe(c.price)])}. {tr(priceNoteHe())}.</p>
              {c.view === 'active' && <p style={{ ...text, color: 'var(--ink)', fontWeight: 700, marginTop: 8 }}>{tr("הבוט פעיל אצלך")}</p>}
              <button type="button" data-testid="upgrade-bot" style={{ ...(c.view === 'active' ? ghostBtn : primaryBtn), width: '100%', marginTop: 10 }} onClick={onOpenBot}>{c.view === 'active' ? tr("לניהול הבוט") : c.view === 'lapsed' ? tr("להפעלה מחדש") : tr("לפרטים ולהפעלה")}</button>
            </div>
          );
        }
        return (
          <div key="referral" data-testid="upgrade-card-referral" style={{ ...cardBox, background: 'var(--k-petal)' }}>
            <p style={title}>{tr("חברה מביאה חברה")}</p>
            <p style={{ ...text, marginTop: 2 }}>{tr("מזמינה קוסמטיקאית חברה, ואחרי התשלום הראשון שלה שתיכן מקבלות חודש במתנה.")}</p>
            <button type="button" data-testid="upgrade-referral" style={{ ...ghostBtn, width: '100%', marginTop: 10 }} onClick={onOpenReferral}>{tr("להזמנת חברה")}</button>
          </div>
        );
      })}
    </div>
  );
}

export default function UpgradesStore({ toast, isDemo, onOpenCard, onOpenReferral, onOpenBot }) {
  const d = useUpgrades();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [consentOk, setConsentOk] = useState(false);
  const goTo = useCallback((v) => { setView(v); setErr(''); setConsentOk(false); }, []);

  // Reopening a pack whose last purchase never got a clear answer: ask the server about THAT request first, so she sees where it stands.
  const recheck = useCallback(async (key) => {
    const rid = openIntent(key);
    if (!rid) return;
    const a = await requestStatus(rid);
    const v = requestVerdict(a);
    if (v === 'wait') { setErr(requestStateHe(a)); return; }
    settleIntent(key);
    if (v === 'done') { await loadUpgrades(true); try { window.dispatchEvent(new CustomEvent(UPGRADES_CHANGED_EVENT, { detail: { pack: key } })); } catch { /* old browser */ } }
  }, []);

  useEffect(() => {
    if (!upgradesFlagsOn()) return undefined;
    window.__kalmeaUpgradesMounted = true;
    const on = (e) => {
      const pack = e?.detail?.pack;
      setOpen(true);
      const isPack = !!(pack && ADDON_PACKS[pack]);
      goTo(isPack ? { kind: 'pack', key: pack } : null);
      loadUpgrades(true);
      if (isPack) recheck(pack);
    };
    window.addEventListener(UPGRADES_EVENT, on);
    return () => { window.removeEventListener(UPGRADES_EVENT, on); window.__kalmeaUpgradesMounted = false; };
  }, [goTo, recheck]);

  if (!upgradesFlagsOn()) return null;

  const close = () => { if (!busy) { setOpen(false); goTo(null); } };

  const landed = async (key) => {
    settleIntent(key);
    await loadUpgrades(true);
    try { window.dispatchEvent(new CustomEvent(UPGRADES_CHANGED_EVENT, { detail: { pack: key } })); } catch { /* old browser */ }
    setView({ kind: 'success', key });
    toast?.('החבילה נוספה, אפשר להמשיך ליצור');
  };

  // The answer was lost or is not a clear one: ask the server what happened to THIS request id. A few tries, a few seconds apart,
  // because a lost answer can mean the server is still charging. The id is kept until the server gives a definitive outcome.
  const verify = async (key, rid) => {
    setErr(LOST_ANSWER_HE);
    let a = null;
    for (let i = 0; i < 3; i++) {
      if (i) await new Promise((res) => setTimeout(res, 2000 * i));
      a = await requestStatus(rid);
      if (requestVerdict(a) !== 'wait') break;
    }
    const v = requestVerdict(a);
    if (v === 'done') { setErr(''); await landed(key); return; }
    if (v === 'declined') settleIntent(key);
    setErr(requestStateHe(a));
  };

  const buy = async (key) => {
    if (busy) return;
    setBusy(true); setErr('');
    try {
      // One id per purchase intent, kept until a definitive outcome: a retry, a double tap, or the sheet reopened all send the same id,
      // and the server never charges one id twice (lib/billing/service.ts buyAddon).
      const rid = purchaseIntent(key);
      let r = null;
      let j = null;
      try {
        r = await fetch('/api/billing/addon', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pack: key, requestId: rid }) });
        j = await r.json().catch(() => null);
      } catch { r = null; }
      if (r && r.ok && j?.success) { await landed(key); return; }
      if (r && isFinalRefusal(r.status, j)) {
        // Refused before any charge, or the provider's "no" for this id: definitive. The next tap is a new intent.
        settleIntent(key);
        setErr(j?.error || tr("החיוב לא הצליח, נסי שוב"));
        return;
      }
      // No answer, a body that is not JSON, a server error, "pending", "in progress": ask the server about this id.
      await verify(key, rid);
    } finally { setBusy(false); }
  };

  const switchAnnual = async () => {
    if (busy || !consentOk) return;
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/billing/period', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ period: 'annual', consent: true, lang: getActiveLang() }) });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.success) { setErr(j?.error || tr("לא הצלחנו לשמור, נסי שוב")); return; }
      await loadUpgrades(true);
      try { window.dispatchEvent(new CustomEvent(UPGRADES_CHANGED_EVENT, { detail: { annual: true } })); } catch { /* old browser */ }
      setView({ kind: 'annual-done' });
    } catch {
      setErr(tr("אין חיבור. לא נשמר, נסי שוב"));
    } finally { setBusy(false); }
  };

  if (!open || typeof document === 'undefined') return null;
  return createPortal(
    <Sheet open={open} onClose={close} busy={busy} width={460} zIndex={STORE_Z} ariaLabel={tr("שדרוגים")}
      title={view ? undefined : tr("שדרוגים")} subtitle={view ? undefined : tr("חבילה שמוסיפים נכנסת לתוקף מיד, בלי התחייבות.")}>
      <div data-testid="upgrades-store" style={{ paddingTop: view ? 4 : 0 }}>
        <StoreBody d={d} view={view} busy={busy} err={err} consentOk={consentOk} isDemo={isDemo}
          onView={goTo} onBuy={buy} onAnnual={switchAnnual} onConsent={setConsentOk}
          onOpenCard={() => { setOpen(false); goTo(null); onOpenCard?.(); }}
          onOpenReferral={() => { setOpen(false); goTo(null); onOpenReferral?.(); }}
          onOpenBot={() => { setOpen(false); goTo(null); onOpenBot?.(); }}
          onClose={close} />
      </div>
    </Sheet>,
    document.body,
  );
}
