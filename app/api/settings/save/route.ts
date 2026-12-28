// app/api/settings/save/route.ts
//
// The ONLY path that writes a tenant's settings row from the app.
//
// Mirrors /api/settings/whatsapp and /api/settings/lead-key: session-
// authenticated, tenant from get_user_tenant_id() on HER session and never
// from the body, and the write itself is narrowed to the columns in
// lib/settingsColumns.ts. Everything else in the body is dropped and logged.
//
// Before this route the browser did `update({...editSettings})` straight at
// the table - the whole row it had read, written back - so a tenant could
// set green_api_instance (the webhook's tenant lookup key), lead_api_key_hash
// and the platform's feature flags on her own row. The grant change in
// supabase/migrations/add_settings_write_guard.sql removes the browser's
// ability to write the table at all; this route is what replaces it.
//
// POST { settings: {...} }
//   -> { success: true, settings: <the row as stored> }
//
// Update first, keyed on the session tenant. A tenant with no row yet (the
// onboarding insert) gets one created with the same payload plus tenant_id.
// The onboarding retry-with-the-seed-stripped lives here now, for the same
// reason it existed there: migrations are applied by hand and can lag the
// code, and an insert naming one column that does not exist fails the whole
// row - on the signup path, for every new cosmetician.

import { NextResponse, after } from 'next/server';
import { createClient as createSessionClient } from '@/lib/supabase/server';
import { createClient } from '@supabase/supabase-js';
import { pickSettingsPayload, preserveProtectedAutomations, mergeStoredBags } from '@/lib/settingsColumns';
import { SEEDED_SETTINGS_KEYS } from '@/lib/tenantTemplate';
import { isMissingColumnError } from '@/lib/pgError';
import { notifyOwnerOfSignup } from '@/lib/ownerSignupAlert';
import { sendOwnerWelcome } from '@/lib/ownerWelcome';
import { sanitizeVoucherAutomations } from '@/lib/giftVouchers';
import { storageHostOf } from '@/lib/giftVoucherDesign';
import { sanitizeProductAutomations } from '@/lib/products';
import { googleReviewUrlOf, GOOGLE_LINK_INVALID_HE } from '@/lib/reviewRequests';
import { PIXEL_FIELDS, checkPixelId } from '@/lib/pixels/ids';
import { isDemoTenantId } from '@/lib/demoTenants';

// The demo is a real signed-in session anyone can open (app/demo/[field]). What a stranger could point the PUBLIC demo page at stays
// locked there: her phone, the review link and the tracking tags (2026-12-27 audit HI-04). Everything else can still be tried.
const DEMO_LOCKED = ['business_phone', 'review_url', ...PIXEL_FIELDS] as const;
const DEMO_LOCKED_HE = 'בחשבון הדמו אי אפשר לשנות את הטלפון, את קישור הביקורות או את קודי המעקב. בחשבון שלך זה עובד.';

function admin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}

async function resolveTenant() {
  const session = await createSessionClient();
  const { data: { user } } = await session.auth.getUser();
  if (!user) return { error: 'לא מחוברת', status: 401 as const, tenantId: null, userId: null, waOptIn: false };

  const { data: tenantId, error } = await session.rpc('get_user_tenant_id');
  if (error || !tenantId) {
    console.error('[settings/save] tenant resolve failed:', error?.message);
    return { error: 'לא זוהה עסק', status: 400 as const, tenantId: null, userId: null, waOptIn: false };
  }
  return { error: null, status: 200 as const, tenantId: tenantId as string, userId: user.id, waOptIn: user.user_metadata?.wa_welcome_optin === true };
}

// 200 KB is generous for a settings row (the FAQ and branding JSON are the
// bulk of it) and far below anything a browser would send by accident.
const MAX_BODY_BYTES = 200_000;

// Columns that arrive with a hand-run migration and must never cost her the whole save while it has not run.
const OPTIONAL_COLUMNS = ['business_tax_status_set_at'];
const withoutOptional = (row: Record<string, unknown>) => {
  const out = { ...row };
  for (const k of OPTIONAL_COLUMNS) delete out[k];
  return out;
};

export async function POST(request: Request) {
  const t = await resolveTenant();
  if (!t.tenantId) return NextResponse.json({ success: false, error: t.error }, { status: t.status });
  const tenantId = t.tenantId;

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) {
    return NextResponse.json({ success: false, error: 'ההגדרות גדולות מדי לשמירה' }, { status: 413 });
  }
  let body: { settings?: unknown } = {};
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ success: false, error: 'בקשה לא תקינה' }, { status: 400 });
  }

  const { payload, dropped } = pickSettingsPayload(body.settings);
  if (dropped.length) {
    // Expected on every save from the current UI: the browser still holds the
    // whole row (id, tenant_id, created_at, the token ciphertext) and sends it
    // back. Logged so a NEW dropped key - one the UI started editing without
    // being added to the list - is visible, not silently ignored.
    console.log(`[settings/save] tenant ${tenantId}: dropped ${dropped.join(', ')}`);
  }
  // Tracking IDs end up inside a script on her public page: strict shape or nothing. Empty clears.
  for (const f of PIXEL_FIELDS) {
    if (!(f in payload)) continue;
    const c = checkPixelId(f, (payload as Record<string, unknown>)[f]);
    if (c.error) return NextResponse.json({ success: false, error: c.error }, { status: 400 });
    (payload as Record<string, unknown>)[f] = c.value;
  }
  if (Object.keys(payload).length === 0) {
    return NextResponse.json({ success: false, error: 'אין מה לשמור' }, { status: 400 });
  }

  const db = admin();

  // The stored automations, so the platform-owned keys survive the save even
  // though the client's copy of them is never trusted.
  const { data: existing, error: readErr } = await db
    .from('settings')
    .select('id, automations, branding, review_url, business_phone, meta_pixel_id, tiktok_pixel_id, google_tag_id')
    .eq('tenant_id', tenantId)
    .maybeSingle();
  if (readErr) {
    console.error('[settings/save] read failed:', readErr.message);
    return NextResponse.json({ success: false, error: 'שגיאה בקריאת ההגדרות' }, { status: 500 });
  }

  if (isDemoTenantId(tenantId)) {
    const stored = (existing || {}) as Record<string, unknown>;
    const norm = (v: unknown) => String(v ?? '').trim();
    for (const k of DEMO_LOCKED) {
      if (!(k in payload)) continue;
      if (norm((payload as Record<string, unknown>)[k]) !== norm(stored[k])) {
        return NextResponse.json({ success: false, error: DEMO_LOCKED_HE, field: k }, { status: 403 });
      }
      delete (payload as Record<string, unknown>)[k];
    }
  }

  // Her Google review link (lib/reviewRequests googleReviewUrlOf): /api/reviews/go redirects clients to it, so only https on a
  // Google host is stored. A link saved before this check and sent back unchanged is left as it is (dropped from the write, so
  // the rest of her save goes through); the redirect refuses it anyway. Empty clears it.
  if ('review_url' in payload) {
    const rawUrl = String(payload.review_url ?? '').trim();
    if (!rawUrl) payload.review_url = '';
    else if (googleReviewUrlOf(rawUrl)) payload.review_url = googleReviewUrlOf(rawUrl);
    else if (rawUrl === String((existing as { review_url?: unknown } | null)?.review_url ?? '').trim()) delete payload.review_url;
    else return NextResponse.json({ success: false, error: GOOGLE_LINK_INVALID_HE, field: 'review_url' }, { status: 400 });
  }

  // Merge into the stored bags so a save from an older copy of the row cannot erase what another screen wrote since.
  // Gift voucher setup and design (lib/giftVouchers.ts): validated here, so only clean values are ever stored.
  // Her products switch and default threshold (lib/products.ts automations.products) are validated first, the same way: the
  // payload's automations bag is replaced by its cleaned copy before the voucher validation reads it.
  Object.assign(payload, sanitizeProductAutomations(payload));
  const vouchersClean = sanitizeVoucherAutomations(payload, tenantId, storageHostOf(process.env.NEXT_PUBLIC_SUPABASE_URL));
  const toWrite = mergeStoredBags(preserveProtectedAutomations(vouchersClean, existing?.automations), existing);

  if (existing) {
    let { data, error } = await db
      .from('settings')
      .update(toWrite)
      .eq('tenant_id', tenantId)
      .select()
      .maybeSingle();
    // add_business_tax_status_set_at.sql not run yet: save everything else, as before.
    if (error && isMissingColumnError(error) && OPTIONAL_COLUMNS.some((k) => k in toWrite)) {
      ({ data, error } = await db.from('settings').update(withoutOptional(toWrite)).eq('tenant_id', tenantId).select().maybeSingle());
    }
    if (error) {
      console.error('[settings/save] update failed:', error.code, error.message);
      return NextResponse.json({ success: false, error: 'לא הצלחנו לשמור את ההגדרות. מה ששמור כבר לא נפגע. נסי שוב בעוד רגע.' }, { status: 500 });
    }
    return NextResponse.json({ success: true, settings: data });
  }

  // No row yet: onboarding. Insert, and on a column the database does not
  // have yet, retry with the seeded keys stripped - she gets her account with
  // what she typed, and the seed applies on its own once the migration lands.
  const insertRow = { ...toWrite, tenant_id: tenantId };
  let { data, error } = await db.from('settings').insert([insertRow]).select().maybeSingle();
  if (error && isMissingColumnError(error)) {
    console.warn('[settings/save] insert rejected a seeded column; retrying with the seed stripped:', error.message);
    const reduced: Record<string, unknown> = { ...insertRow };
    for (const key of SEEDED_SETTINGS_KEYS) delete reduced[key];
    for (const key of OPTIONAL_COLUMNS) delete reduced[key];
    ({ data, error } = await db.from('settings').insert([reduced]).select().maybeSingle());
  }
  if (error) {
    console.error('[settings/save] insert failed:', error.code, error.message);
    return NextResponse.json({ success: false, error: 'יצירת ההגדרות נכשלה' }, { status: 500 });
  }
  // A new business has finished onboarding (its settings row now exists): tell the platform owner ONCE, after the response has gone, so
  // nothing here can slow or break her signup. No personal data in the alert; see lib/ownerSignupAlert.ts.
  const signupName = (data as { business_name?: unknown } | null)?.business_name ?? (insertRow as { business_name?: unknown }).business_name;
  after(async () => {
    try {
      await notifyOwnerOfSignup({ db, tenantId, businessName: signupName, to: String(process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || '').trim() });
    } catch (e) {
      console.error('[settings/save] owner signup alert failed:', e instanceof Error ? e.message : 'unknown');
    }
  });
  // And one welcome WhatsApp to HER, with the tutorial videos. Off unless OWNER_WELCOME_WA is set; once only, by a DB marker. See
  // lib/ownerWelcome.ts.
  const signupPhone = (data as { business_phone?: unknown } | null)?.business_phone ?? (insertRow as { business_phone?: unknown }).business_phone;
  after(async () => {
    try {
      const r = await sendOwnerWelcome({ db, tenantId, userId: t.userId, optedIn: t.waOptIn, businessName: signupName, businessPhone: signupPhone });
      if (r.status !== 'skipped' || r.reason !== 'off') console.log(`[settings/save] owner welcome for ${tenantId}: ${r.status}${'reason' in r ? ` (${r.reason})` : ''}`);
    } catch (e) {
      console.error('[settings/save] owner welcome failed:', e instanceof Error ? e.message : 'unknown');
    }
  });
  return NextResponse.json({ success: true, settings: data, created: true });
}
