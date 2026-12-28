// lib/demoSeed.ts
//
// Everything about what the two demo tenants LOOK like, and the one function
// (resetDemoTenant) that brings a tenant back to that canonical state. Used
// both by scripts/provision-demo-tenants.ts (once, by hand) and
// app/api/demo/reset/route.ts (nightly cron) - one seed, never two copies to
// keep in sync.
//
// All fake. No real client, appointment, receipt, lead or review from any
// real tenant is ever read or copied here - every value below is written out
// by hand or generated from a fixed list of common Hebrew first names.
//
// Dates are computed relative to `now` at reset time, not hardcoded, so the
// demo always shows "today" and "this week" correctly whenever it last reset.

import { DEMO_TENANT_IDS, DEMO_AUTH_EMAILS, type DemoField } from './demoTenants.ts';
import { serviceTemplateGroupsFor, suggestedPrice, buildSeedSettings, DEFAULT_AUTOMATIONS } from './tenantTemplate.ts';
import { AUTOMATIONS_PROTECTED_KEYS } from './settingsColumns.ts';
import { isMissingColumnError } from './pgError.ts';
import { insertPickedServices, type PickedService } from './seedServices.ts';
import { serviceColorAt } from './serviceColors.ts';
import { getTemplate } from './design/templates/index.ts';
import { buildDemoWeek, clientDetails, fullName, type WeekService } from './demoWeek.ts';
import { seedDemoProducts, withProductSales, seedDemoProductLedger, seedDemoExtras } from './demoSeedExtras.ts';

type Db = {
  from: (table: string) => any;
  storage?: { from: (bucket: string) => any };
  auth?: unknown; // the service-role client's auth (admin.listUsers), only to find the demo owner when its tenants row is gone
};

const FIRST_NAMES = [
  'מאיה', 'נועה', 'שירה', 'טליה', 'רוני', 'יעל', 'ליה', 'אור', 'דנה', 'עדי',
  'מיכל', 'הילה', 'שני', 'גלית', 'נטע', 'קרן',
];
const LAST_INITIALS = ['כ.', 'ל.', 'מ.', 'ר.', 'ש.', 'ב.', 'ג.', 'ד.'];

function fakeClientName(i: number): string {
  return `${FIRST_NAMES[i % FIRST_NAMES.length]} ${LAST_INITIALS[i % LAST_INITIALS.length]}`;
}
function fakePhone(i: number): string {
  // 05X-000#### - obviously a block of demo numbers, never a real prefix
  // range and never in numeric sequence with a real phone.
  return `050${(1000000 + i * 137).toString().slice(0, 7)}`;
}

const SKIN_TYPES = ['רגיל', 'יבש', 'שמן', 'מעורב', 'רגיש'];

const LEAD_SOURCES = ['פייסבוק', 'אינסטגרם', 'גוגל', 'טיקטוק', 'המלצה', 'הליכה ברחוב'];
// Only the five statuses the app writes since owner decision 8 (lib/leads/statuses.ts); same spread as before.
const LEAD_STATUSES = ['new', 'new', 'in_progress', 'in_progress', 'in_progress', 'closed', 'closed', 'irrelevant'];

// Reviews in the words of each field's clients (map 2026-12-28 round 3: the nails demo showed "עור זוהר").
const NAIL_REVIEW_BODIES = [
  'הלק מחזיק כבר שלושה שבועות בלי סדק אחד. עבודה מדויקת ונקייה!',
  'תמיד יוצאת עם ציפורניים מושלמות, היא מקשיבה בדיוק למה שאני רוצה.',
  'עיצוב מהמם לחתונה, כולם שאלו איפה עשיתי. ממליצה בחום!',
  'אווירה נעימה, סטרילי ומקצועי. חוזרת כל שלושה שבועות.',
];
const reviewBodies = (field: DemoField): string[] => (field === 'nails' ? NAIL_REVIEW_BODIES : REVIEW_BODIES);
const REVIEW_BODIES = [
  'טיפול מדהים, יצאתי עם עור זוהר ותחושה מפנקת. ממליצה בחום!',
  'תמיד יוצאת מרוצה, שירות אדיב ומקצועי. חוזרת שוב ושוב.',
  'המקום הכי טוב שהייתי בו. יחס אישי וחם, ותוצאות שרואים.',
  'אווירה נעימה, מקצועיות ברמה גבוהה. ממש שווה!',
];

const DESIGN_TEMPLATE_KEYS: Record<DemoField, string[]> = {
  cosmetics: ['offer-feed', 'review-feed', 'tip-feed', 'package-feed', 'acne-feed'],
  nails: ['nail-design-showcase-feed', 'nail-colour-week-feed', 'nail-new-shade-feed', 'nail-bridal-feed', 'nail-event-feed'],
};

const BUSINESS_NAME: Record<DemoField, string> = {
  cosmetics: 'קליניקת דמו - קוסמטיקה',
  nails: 'סטודיו דמו - ציפורניים',
};

/** Real menu items from lib/tenantTemplate.ts - never invented service names,
 *  durations or prices. Takes `count` of them, one from each of that field's groups in turn. */
function pickSeedServices(field: DemoField, count: number): PickedService[] {
  const groups = serviceTemplateGroupsFor([field])[0]?.groups || [];
  // Round-robin across the groups (map 2026-12-28 round 3): taking the first `count` in order filled the nails demo with
  // manicure only (its first group has 8 items), so a prospect never saw gel, extensions or pedicure in the diary.
  const items: typeof groups[number]['items'] = [];
  for (let k = 0; items.length < count && groups.some((g) => g.items.length > k); k++) {
    for (const g of groups) if (g.items[k] && items.length < count) items.push(g.items[k]);
  }
  return items.map((item) => ({
    name: item.name,
    price: suggestedPrice(item),
    duration: item.duration,
    description: item.description,
    field,
  }));
}

// ── What the reset wipes, and what it leaves (audit 2026-12-27, LO-12) ──────────────────────────────────────────────
//
// Every public table with a tenant_id column is in exactly ONE of the two lists below (test-audit-2026-12-27-demo-storage.ts holds
// that against the live list, read from information_schema on 2026-12-27: 94 tables). The demo session is shared and
// public, so anything a visitor can create must go at the next reset: before this, only 10 of them were wiped, and the rest
// (health forms, client photos, push subscriptions of visitors' phones, community posts other businesses read...) stayed.
// A table added later must be put in one of the lists, or the test fails.
//
// Stages run in order, the tables inside a stage in parallel: a child whose foreign key to another wiped table is
// `no action` / `restrict` goes in an earlier stage than its parent (receipt_voids -> receipts, gift_voucher_ledger ->
// gift_vouchers -> receipts, product_stock_ledger -> products, appointments / slot_offers -> staff_members). Cascading or
// set-null keys need no order. A delete that fails is logged and the reset goes on; it never fails the reset.
export const DEMO_WIPE_STAGES: string[][] = [
  [
    'receipt_voids', 'gift_voucher_ledger', 'product_stock_ledger', 'membership_redemptions', 'membership_periods',
    'package_entries', 'content_item_platforms', 'campaign_posts', 'lead_activities', 'loyalty_redemptions',
    'loyalty_adjustments', 'cancellation_fee_items', 'publish_events', 'owner_notifications', 'visit_feedback',
    'appointment_policy_consents', 'reviews', 'slot_offers', 'post_performance', 'share_events',
  ],
  [
    'gift_vouchers', 'appointments', 'client_memberships', 'packages', 'content_items', 'publish_jobs', 'campaigns',
    'leads', 'designs', 'waitlist', 'treatment_results', 'client_photos', 'client_pages', 'client_credits', 'forms',
    'skin_scans', 'expenses', 'advisor_messages', 'community_posts', 'notifications', 'owner_questions',
    'auto_reminders_log', 'whatsapp_messages', 'whatsapp_inbound', 'wa_cloud_messages', 'wa_auto_claims',
    'wa_auto_optouts', 'marketing_suppressions', 'push_subscriptions', 'owner_phones', 'academy_lesson_progress',
    'content_preferences', 'facebook_groups', 'facebook_oauth_states', 'treatment_protocols',
  ],
  [
    'receipts', 'products', 'staff_members', 'membership_plans', 'package_offerings', 'content_plans',
    'service_prices', 'clients',
  ],
];

// Left alone on purpose: the rows the demo itself stands on (restored separately below), money and platform records a
// demo never has and the reset must never be the thing that removes, and platform-side logs about the tenant.
export const DEMO_KEEP_TABLES: string[] = [
  'settings', 'tenant_members',                     // restored to canonical values by resetDemoTenant itself
  'ai_usage',                                       // the AI cost caps count these: wiping would reset the demo's AI budget
  'admin_audit_log', 'admin_tenant_contacts',       // platform admin records
  'support_messages', 'product_feedback',           // messages to Kalmea itself
  'billing_addons', 'billing_card_consents', 'billing_payments', 'billing_recurring_addons', 'billing_subscriptions',
  'book_purchases', 'academy_course_access', 'referral_codes', 'referral_rewards',
  'grow_account_secrets', 'grow_accounts', 'grow_cancel_policies', 'grow_card_consents', 'grow_card_tokens',
  'grow_onboarding_pending', 'grow_payments', 'grow_signup_requests', 'grow_token_charges',
  'legal_receipt_accounts', 'owner_welcome_messages',
  'facebook_pages', 'facebook_webhook_events', 'ad_actions', 'ad_spend',
];

async function deleteDemoRows(db: Db, tenantId: string): Promise<string[]> {
  // Never anyone else's rows: this is the one function that deletes by tenant id across the whole schema.
  if (!Object.values(DEMO_TENANT_IDS).includes(tenantId)) throw new Error('deleteDemoRows: not a demo tenant');
  const failed: string[] = [];
  for (const stage of DEMO_WIPE_STAGES) {
    await Promise.all(stage.map(async (table) => {
      try {
        const { error } = await db.from(table).delete().eq('tenant_id', tenantId);
        // A table not on this install (a migration not run) is nothing to wipe; anything else is logged.
        if (error && !/42P01|PGRST205/.test(String(error.code || '')) && !/does not exist|Could not find the table/i.test(String(error.message || ''))) {
          failed.push(table);
          console.error(`[demoSeed] ${table} not wiped:`, error.message);
        }
      } catch (e) {
        failed.push(table);
        console.error(`[demoSeed] ${table} not wiped:`, e instanceof Error ? e.message : e);
      }
    }));
  }
  await wipeDemoFiles(db, tenantId);
  return failed;
}

// Every file under the demo tenant's folder in both buckets: the demo session is shared and public, so anything a visitor
// uploaded (a logo, a before/after photo, a client photo) must not outlive the next reset. Best-effort: a listing or removal
// that fails leaves the files for the next run, it never fails the reset.
const DEMO_BUCKETS = ['community-images', 'client-images'];
async function listFiles(bucket: any, prefix: string, depth = 0): Promise<string[]> {
  if (depth > 4) return [];
  const { data } = await bucket.list(prefix, { limit: 1000 });
  const out: string[] = [];
  for (const e of (data || []) as Array<{ id: string | null; name: string }>) {
    const path = `${prefix}/${e.name}`;
    if (e.id) out.push(path); else out.push(...await listFiles(bucket, path, depth + 1));
  }
  return out;
}
export async function wipeDemoFiles(db: Db, tenantId: string): Promise<number> {
  if (!db.storage || !Object.values(DEMO_TENANT_IDS).includes(tenantId)) return 0; // never anyone else's folder
  let removed = 0;
  for (const name of DEMO_BUCKETS) {
    try {
      const bucket = db.storage.from(name);
      const paths = await listFiles(bucket, tenantId);
      for (let i = 0; i < paths.length; i += 100) {
        const { error } = await bucket.remove(paths.slice(i, i + 100));
        if (!error) removed += Math.min(100, paths.length - i);
      }
    } catch (e) {
      console.error(`[demoSeed] files in ${name} not removed:`, e instanceof Error ? e.message : e);
    }
  }
  return removed;
}

// ── HI-06 / HI-11 helpers ───────────────────────────────────────────────────────────────────────────────────────────

/** The demo's own auth user id: the tenants row's owner, or (row gone) the fixed demo auth user found by email. */
async function demoOwnerId(db: Db, field: DemoField): Promise<string | null> {
  const tenantId = DEMO_TENANT_IDS[field];
  try {
    const { data } = await db.from('tenants').select('owner_id').eq('id', tenantId).maybeSingle();
    if (data?.owner_id) return String(data.owner_id);
  } catch { /* fall through to the auth lookup */ }
  try {
    type ListUsers = (o: { perPage: number }) => Promise<{ data?: { users?: Array<{ id: string; email?: string }> } }>;
    const admin = (db.auth as { admin?: { listUsers?: ListUsers } } | undefined)?.admin;
    const list = await admin?.listUsers?.({ perPage: 200 });
    const user = (list?.data?.users || []).find((u) => u.email === DEMO_AUTH_EMAILS[field]);
    return user?.id ? String(user.id) : null;
  } catch {
    return null;
  }
}

/** The demo tenants row (upserted, with a trial that never runs out) and exactly one membership: its owner's. */
export async function healDemoTenantRows(db: Db, field: DemoField, now: Date = new Date()): Promise<void> {
  const tenantId = DEMO_TENANT_IDS[field];
  const ownerId = await demoOwnerId(db, field);
  // A trial that never runs out. The demo rows were provisioned with a 30-day trial (2026-09-30 → 2026-10-30) that nothing
  // extended: past it the public demo booking pages would close and the RLS write gate (is_tenant_active) would refuse every
  // demo write. Each reset rolls it 30 days ahead.
  const tenantRow: Record<string, unknown> = {
    id: tenantId,
    name: BUSINESS_NAME[field],
    is_demo: true,
    plan_status: 'active',
    slug: `demo-${field}`,
    trial_ends_at: new Date(now.getTime() + 30 * 86_400_000).toISOString(),
  };
  if (ownerId) tenantRow.owner_id = ownerId;
  const { error: tenantErr } = await db.from('tenants').upsert(tenantRow, { onConflict: 'id' });
  if (tenantErr) console.error(`[demoSeed] ${field}: tenants row not restored:`, tenantErr.message);
  if (!ownerId) {
    console.error(`[demoSeed] ${field}: demo owner not found, membership not restored`);
    return;
  }
  const { error: memberErr } = await db.from('tenant_members')
    .upsert({ tenant_id: tenantId, user_id: ownerId, role: 'owner' }, { onConflict: 'tenant_id,user_id' });
  if (memberErr) console.error(`[demoSeed] ${field}: owner membership not restored:`, memberErr.message);
  // Nobody else belongs to the demo business (a visitor could add an account of her own while the grant allowed it).
  const { error: strayErr } = await db.from('tenant_members').delete().eq('tenant_id', tenantId).neq('user_id', ownerId);
  if (strayErr) console.error(`[demoSeed] ${field}: extra memberships not removed:`, strayErr.message);
}

const DEMO_PRIMARY_COLOR: Record<DemoField, string> = {
  cosmetics: '#8E5A7C',
  nails: '#C98BA6',
};

/**
 * Every settings column a tenant can edit (lib/settingsColumns.ts SETTINGS_EDITABLE_COLUMNS), at the value the demo was
 * provisioned with (scripts/provision-demo-tenants.ts + buildSeedSettings), as read live on 2026-12-27. Pure, for the test.
 */
export function demoCanonicalSettings(field: DemoField): Record<string, unknown> {
  return {
    ...buildSeedSettings(),
    business_name: BUSINESS_NAME[field],
    therapist_name: 'רונית',
    business_phone: '050-0000000',
    primary_color: DEMO_PRIMARY_COLOR[field],
    business_fields: [field],
    review_url: null,
    // A new signup gets a full free-trial month with full access, so the demo shows a licensed clinic: the income summary then
    // has its month picker and a month-by-month view (an "עוסק פטור" gets only the annual figure).
    business_tax_status: 'licensed',
    meta_pixel_id: null,
    tiktok_pixel_id: null,
    google_tag_id: null,
    // The demo shows the bot answering (a new signup starts with it off: DEFAULT_AUTOMATION_FLAGS).
    bot_active: true,
    // The tour is done in the demo: a prospect lands on the working app, not on step 1.
    automations: { ...DEFAULT_AUTOMATIONS, onboarding_tour_seen: true, onboarding_tour_step: 5 },
    branding: {
      reviews: reviewBodies(field).slice(0, 3).map((text, i) => ({
        name: fakeClientName(i),
        rating: 5,
        text,
      })),
    },
  };
}

// The columns that existed before the pixel / tax-date migrations: the fallback when the full write names a missing column.
const DEMO_SETTINGS_MINIMAL = ['business_name', 'business_tax_status', 'branding'];

async function restoreDemoSettings(db: Db, field: DemoField): Promise<void> {
  const tenantId = DEMO_TENANT_IDS[field];
  const canonical = demoCanonicalSettings(field);
  // Platform-owned keys inside automations (feature flags, calendar-feed nonce, greetings) are not hers to reset: kept.
  try {
    const { data } = await db.from('settings').select('automations').eq('tenant_id', tenantId).maybeSingle();
    const stored = data?.automations && typeof data.automations === 'object' ? data.automations as Record<string, unknown> : {};
    const autos = { ...(canonical.automations as Record<string, unknown>) };
    for (const k of AUTOMATIONS_PROTECTED_KEYS) if (k in stored) autos[k] = stored[k];
    canonical.automations = autos;
  } catch { /* the canonical bag alone */ }
  const { error } = await db.from('settings').update(canonical).eq('tenant_id', tenantId);
  if (!error) return;
  console.error(`[demoSeed] ${field}: full settings restore failed, writing the basic columns:`, error.message);
  if (!isMissingColumnError(error)) return;
  const minimal = Object.fromEntries(DEMO_SETTINGS_MINIMAL.map((k) => [k, canonical[k]]));
  const { error: minErr } = await db.from('settings').update(minimal).eq('tenant_id', tenantId);
  if (minErr) console.error(`[demoSeed] ${field}: settings not restored:`, minErr.message);
}

/**
 * Wipes and re-seeds one demo tenant's data to its canonical fake state.
 * `db` must be a service-role client (RLS has no policy that lets a fixed
 * demo auth user read/write another tenant's rows, and this writes rows with
 * no session behind them at all when called from the nightly cron).
 */
export async function resetDemoTenant(db: Db, field: DemoField, now: Date = new Date()): Promise<{ ok: boolean; error?: string; notWiped?: string[] }> {
  const tenantId = DEMO_TENANT_IDS[field];
  try {
    // The tables a wipe could not empty (map 2026-12-28 round 3): the reset still goes on, but they are returned so the
    // cron can raise them instead of reporting a clean reset over a visitor's leftovers.
    const notWiped = await deleteDemoRows(db, tenantId);

    // ── The rows the demo stands on (audit 2026-12-27, HI-06): its tenants row and its owner's membership. A visitor holds
    // the owner session, so before tenant_rows_locked_2026-12-27.sql one request could delete or demote the owner row and
    // log every later visitor into an empty account. Whatever happened, each reset puts them back. ──
    await healDemoTenantRows(db, field, now);

    // ── Settings: every column she can edit, back to the demo's canonical values (HI-11). The save route refuses the demo
    // now, but anything written before (a tracking pixel, a phone, a review link on the public demo page) must not survive. ──
    await restoreDemoSettings(db, field);

    // ── Services ──
    const picked = pickSeedServices(field, 8);
    const { inserted: insertedServices, error: svcErr } = await insertPickedServices(db, tenantId, picked);
    if (svcErr) return { ok: false, error: `services: ${svcErr.message}` };
    const services = insertedServices.length ? insertedServices : picked.map((p) => ({ ...p }));

    // ── Clients (14), with full Hebrew names ──
    const CLIENT_COUNT = 14;
    const clientRows = Array.from({ length: CLIENT_COUNT }, (_, i) => ({
      tenant_id: tenantId,
      name: fullName(i),
      phone: fakePhone(i),
      // Skin type is a cosmetics detail: a nails client card has none (map 2026-12-28 round 3).
      skinType: field === 'nails' ? null : SKIN_TYPES[i % SKIN_TYPES.length],
      status: 'active',
    }));
    // With the details a cosmetician writes on a card (note, allergy, medical line, birthday). If the live table lacks one of those columns the
    // insert is retried plain: a missing column must never take the demo down.
    let { data: clients, error: clientErr } = await db.from('clients').insert(clientRows.map((r, i) => ({ ...r, ...clientDetails(i, field) }))).select('id');
    if (clientErr) {
      console.error('[demo-seed] clients with details failed, retrying plain:', clientErr.message);
      ({ data: clients, error: clientErr } = await db.from('clients').insert(clientRows).select('id'));
    }
    if (clientErr) return { ok: false, error: `clients: ${clientErr.message}` };
    const clientIds: string[] = (clients || []).map((c: { id: string }) => c.id);

    // ── Appointments: a clinic's week (lib/demoWeek.ts): busy and quiet days, uneven start times, a gap, a cancellation,
    // a no-show. Sequential per day, so no two ever overlap (add_appointment_no_overlap.sql's EXCLUDE constraint). ──
    const week = buildDemoWeek(services as WeekService[], CLIENT_COUNT, now);
    const apptRows = week.appts.map((a) => ({
      date: a.date,
      start_minute: a.start_minute,
      hour: Math.floor(a.start_minute / 60),
      duration: a.duration,
      name: fullName(a.clientIndex),
      service: a.service,
      price: a.price,
      color: serviceColorAt(a.serviceIndex),
      client_id: clientIds[a.clientIndex],
      confirmation_status: a.status,
      tenant_id: tenantId,
      kind: 'appointment',
    }));
    const { data: insertedAppts, error: apptErr } = await db.from('appointments').insert(apptRows).select('id, date, start_minute, duration, service, client_id, name, confirmation_status');
    if (apptErr) return { ok: false, error: `appointments: ${apptErr.message}` };
    const apptIdByKey = new Map<string, string>((insertedAppts || []).map((a: { id: string; date: string; start_minute: number }) => [`${a.date}#${a.start_minute}`, a.id]));
    const pastAppts = (insertedAppts || []).filter((a: { confirmation_status: string; date: string }) => a.confirmation_status === 'confirmed' && a.date < week.today).slice(0, 8);

    // ── Receipts: dated on the day each treatment was paid (UTC, as the column holds it), for the real service, so a
    // day's revenue is a few hundred to a couple of thousand shekels instead of one lump at reset time ──
    const receiptRow = (r: (typeof week.receipts)[number]) => ({
      tenant_id: tenantId,
      client_id: r.clientIndex != null ? clientIds[r.clientIndex] : null,
      client_name: r.clientName,
      appointment_id: r.apptKey ? apptIdByKey.get(r.apptKey) ?? null : null,
      service: r.service,
      amount: r.amount,
      payment_method: r.method,
      items: JSON.stringify([{ id: '1', name: r.service, price: r.amount, qty: 1 }]),
      created_at: r.createdAtUtc,
    });
    // ── Products (lib/demoSeedExtras.ts): the catalog first, so a few of this month's treatment receipts can carry a product line
    // the way the till writes it, then the stock ledger behind the numbers. Best-effort: no products, plain receipts. ──
    const products = await seedDemoProducts(db, tenantId, field, now);
    if (week.receipts.length) {
      const rows = withProductSales(week.receipts.map(receiptRow), products, field, now);
      const { data: insertedReceipts, error: recErr } = await db.from('receipts').insert(rows).select('id, items, created_at');
      if (recErr) return { ok: false, error: `receipts: ${recErr.message}` };
      await seedDemoProductLedger(db, tenantId, products, insertedReceipts || [], now);
    }
    // Last month, so "this month vs last month" and the month screen have something to show. NOT fatal: it is decoration, and a
    // failure here must never leave the demo half-seeded.
    try {
      if (week.lastMonth.length) {
        const { error: lmErr } = await db.from('receipts').insert(week.lastMonth.map(receiptRow));
        if (lmErr) console.error('[demo-seed] last-month receipts skipped:', lmErr.message);
      }
    } catch (e) {
      console.error('[demo-seed] last-month receipts skipped:', e instanceof Error ? e.message : String(e));
    }

    // ── Reviews (public.reviews): a few of the past appointments get a real
    // review row. Only INSERT ever happens here - the table's own trigger
    // blocks UPDATE, never INSERT, so a fresh seed each night is fine. ──
    const reviewAppts = pastAppts.slice(0, 4);
    if (reviewAppts.length) {
      const reviewRows = reviewAppts.map((a: any, i: number) => ({
        tenant_id: tenantId,
        appointment_id: a.id,
        client_id: a.client_id,
        client_name: a.name,
        rating: 5,
        body: reviewBodies(field)[i % reviewBodies(field).length],
        status: 'published',
      }));
      const { error: revErr } = await db.from('reviews').insert(reviewRows);
      if (revErr) return { ok: false, error: `reviews: ${revErr.message}` };
    }

    // ── Waitlist (2) ──
    const { error: wlErr } = await db.from('waitlist').insert([
      { tenant_id: tenantId, client_name: fakeClientName(CLIENT_COUNT), phone: fakePhone(CLIENT_COUNT), service: (services[0] as any)?.name || '', status: 'waiting' },
      { tenant_id: tenantId, client_name: fakeClientName(CLIENT_COUNT + 1), phone: fakePhone(CLIENT_COUNT + 1), service: (services[1 % services.length] as any)?.name || '', status: 'waiting' },
    ]);
    if (wlErr) return { ok: false, error: `waitlist: ${wlErr.message}` };

    // ── Leads (14) ──
    const leadRows = Array.from({ length: 14 }, (_, i) => ({
      tenant_id: tenantId,
      name: fakeClientName(CLIENT_COUNT + 2 + i),
      phone: fakePhone(CLIENT_COUNT + 2 + i),
      source: LEAD_SOURCES[i % LEAD_SOURCES.length],
      service_interest: (services[i % services.length] as any)?.name || '',
      status: LEAD_STATUSES[i % LEAD_STATUSES.length],
    }));
    const { error: leadErr } = await db.from('leads').insert(leadRows);
    if (leadErr) return { ok: false, error: `leads: ${leadErr.message}` };

    // ── Designs: real templates, no images - the seed-image fallback fills
    // the gallery in automatically (lib/design/templateSeedImages.ts). ──
    const designRows = DESIGN_TEMPLATE_KEYS[field].map((key) => {
      const t = getTemplate(key);
      if (!t) return null;
      return {
        tenant_id: tenantId,
        template_key: t.key,
        template_version: t.version,
        category: t.category,
        format: t.format,
        name: t.name,
        values: {},
        images: {},
        overrides: {},
        status: 'draft',
      };
    }).filter(Boolean);
    if (designRows.length) {
      const { error: designErr } = await db.from('designs').insert(designRows);
      if (designErr) return { ok: false, error: `designs: ${designErr.message}` };
    }

    // ── The rest of the clinic (lib/demoSeedExtras.ts): gift vouchers, packages, signed forms, expenses, the WhatsApp log and
    // queue, visit feedback. Each part is best-effort and never fails the reset. ──
    await seedDemoExtras({
      db, tenantId, field, now,
      services: services.map((s: any) => ({ name: String(s.name || ''), price: Number(s.price) || 0, duration: Number(s.duration) || 60 })),
      clientIds, nameOf: fullName, phoneOf: fakePhone,
      appts: (insertedAppts || []) as any[],
      feedbackAppts: pastAppts.slice(reviewAppts.length) as any[],
    });

    return notWiped.length ? { ok: true, notWiped } : { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
