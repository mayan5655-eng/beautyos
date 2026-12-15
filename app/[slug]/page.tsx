// app/[slug]/page.tsx
//
// THE CANONICAL PUBLIC PAGE. bloomos.app/dana-beauty, or in the alphabet most
// of these businesses actually use, bloomos.app/דנה-קוסמטיקס.
//
// It replaces the thin landing page that used to live here - a hero, a service
// list and a button that sent visitors on to /book?t=<uuid>. That was backwards
// in two ways at once: the readable URL led to the lesser page, and the rich
// one lived behind a raw UUID. Now the same component renders at both, and this
// is the address she gives people.
//
// ── Why this file is a SERVER component when the page is a client one ──────
//
// generateMetadata only runs in a server component, and metadata is the whole
// point of the move. Until now every public link previewed as
// "BloomOS — Beauty Business OS" with no image, because app/layout.tsx's static
// title was the only title any of these pages had - the same preview for every
// cosmetician on the platform, on the link that is supposed to be her shop
// window in someone else's WhatsApp.
//
// So: this resolves the tenant on the server, emits her metadata, and hands the
// tenant id to the client component that does the rest.

import { reviewerName } from '@/lib/personName';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { createClient } from '@supabase/supabase-js';
import { fetchPublicSettings, resolveBranding } from '@/lib/branding';
import { langOfSettings, normalizeLang, ogLocaleOf } from '@/lib/i18n/core';
import { LangProvider, DocumentLang } from '@/lib/i18n/react';
import { trFor } from '@/lib/i18n/publicTr';
import { APP_URL } from '@/lib/appUrl';
import { fetchPublicServices } from '@/lib/publicServices';
import { fetchPublicPage } from '@/lib/publicPage';
import BookingPage from '../BookingPage';
import TenantPixels from '../TenantPixels';
import PublicLandingPage from '../PublicLandingPage';
import BookingClosed from '../BookingClosed';
import { publicBookingClosed } from '@/lib/publicBookingGate';
import { cleanPublicResults } from '@/lib/results';
import { ogVersion } from '@/lib/og/tenantOg';
import { localBusinessJsonLd, jsonLdString } from '@/lib/localBusinessJsonLd';

type Props = { params: Promise<{ slug: string }>; searchParams?: Promise<Record<string, string | string[] | undefined>> };

// One line per database call on this page, with the region the function ran in. Her public page is the one
// place a stranger on a phone waits for us, and the logs carry no durations of their own: this is how the
// cost of a call from the function (found 2026-10-06: 0.4-0.9 s each, three in series) is read instead of guessed.
async function timed<T>(label: string, p: PromiseLike<T>): Promise<T> {
  const t0 = Date.now();
  try { return await p; } finally { console.log(`[slug-timing] ${label} ${Date.now() - t0}ms region=${process.env.VERCEL_REGION || 'local'}`); }
}

// A bare anon client, no cookies. Both functions it calls are SECURITY DEFINER
// and granted to anon, and nothing here depends on a session - so there is no
// reason to pull in the cookie-bound helper and opt the route out of static
// rendering for a request it never makes.
const publicClient = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );

/**
 * Everything this page needs, in ONE database call when get_public_page is installed
 * (supabase/migrations/pending/public-page-one-call.sql; lib/publicPage.js has the reasoning and the timings:
 * three calls in two serial stages cost 1.5-2.1 s of server time). 'unavailable' means the function is not
 * there yet and the three loaders below use the old reads. Throws on a real failure.
 */
// The page receives a Hebrew slug still percent-encoded ("%D7%A1..."), while generateMetadata gets it decoded, so a business
// whose slug came from a Hebrew name had a working title and a 404 page (found 2026-10-20 on the preview). Both decode here.
function decodeSlug(raw: string): string {
  try { return decodeURIComponent(raw); } catch { return raw; }
}

const loadPage = cache((slug: string) => timed('page', fetchPublicPage(publicClient(), slug)));

/**
 * slug -> { id, name }.
 *
 * null = the lookup WORKED and there is no such business. A lookup that FAILED throws (a 500 the error page
 * handles): it must never read as a missing business, or a database hiccup becomes a 404 a crawler keeps.
 * Never a direct read of public.tenants: it carries plan, trial dates and owner_id; the RPCs return what a
 * public page is entitled to.
 *
 * cache(): generateMetadata and the page both resolve the same slug in one request.
 */
const resolveTenant = cache(async (slug: string): Promise<{ id: string; name: string } | null> => {
  try {
    const page = await loadPage(slug);
    if (page.kind === 'found') return page.tenant as { id: string; name: string };
    if (page.kind === 'none') return null;
    // not installed yet: the separate lookup, as before
    const { data, error } = await timed('tenant-by-slug', publicClient().rpc('get_public_tenant_by_slug', { p_slug: slug }));
    if (error) throw new Error(`tenant lookup failed: ${error.message}`);
    const row = Array.isArray(data) ? data[0] : data;
    return row || null;
  } catch (err) {
    console.error('[slug] tenant lookup failed:', err instanceof Error ? err.message : String(err));
    throw err instanceof Error ? err : new Error('tenant lookup failed');
  }
});

// One read of her public settings per request, shared by generateMetadata and the page itself (React's cache()
// dedupes within a render).
const loadPublicSettings = cache(async (slug: string, tenantId: string) => {
  const page = await loadPage(slug);
  if (page.kind === 'found') return page.settings;
  return timed('settings', fetchPublicSettings(publicClient(), tenantId));
});

// Her active treatments. Null on a failed read, so the client falls back to loading them itself instead of
// showing a business with an empty menu.
const loadServices = cache(async (slug: string, tenantId: string) => {
  try {
    const page = await loadPage(slug);
    if (page.kind === 'found') return page.services;
    const { data, error } = await timed('services', fetchPublicServices(publicClient(), tenantId));
    return error ? null : data || [];
  } catch {
    return null;
  }
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = decodeSlug((await params).slug);
  const tenant = await resolveTenant(slug);
  if (!tenant) return { title: 'Kalmea', robots: { index: false, follow: false } };

  const brand = resolveBranding(await loadPublicSettings(slug, tenant.id));
  const title = brand.businessName || tenant.name || 'Kalmea';
  // Her own words first. A short line gets her treatments after it, and with no words at all
  // the preview names the business and what it offers - never a generic Kalmea sentence.
  const services = ((await loadServices(slug, tenant.id)) || [])
    .map((s: { name?: string }) => String(s?.name || '').trim())
    .filter(Boolean)
    .slice(0, 3);
  const own = brand.welcomeMessage || brand.businessDescription;
  const description = own
    ? own.length < 60 && services.length ? `${own} · ${services.join(', ')}` : own
    : services.length ? trFor(brand.language)('קביעת תור אונליין אצל {0}: {1}', [title, services.join(', ')]) : trFor(brand.language)('קביעת תור אונליין אצל {0}', [title]);

  // Every business has a preview image now, generated per tenant (app/og/[key]): her photo,
  // logo, name and accent colour, or the Kalmea banner with her name when she has uploaded
  // nothing. The hash makes a changed photo / name / colour a new URL, so WhatsApp and
  // Instagram - which cache an image by its URL - pick the change up.
  const image = `${APP_URL}/og/${encodeURIComponent(slug)}?v=${ogVersion(brand, title)}`;

  return {
    metadataBase: new URL(APP_URL),
    title,
    description,
    alternates: { canonical: `/${slug}` },
    openGraph: {
      type: 'website',
      title,
      description,
      url: `${APP_URL}/${encodeURIComponent(slug)}`,
      locale: ogLocaleOf(brand.language),
      siteName: title,
      images: [{ url: image, width: 1200, height: 630, alt: title }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image],
    },
  };
}

// Reviews clients wrote after a real visit, published rows only (get_public_reviews, SECURITY DEFINER, add_reviews.sql).
// Null on any failure: the landing page then hides the section rather than showing a business with "no reviews".
const loadReviews = cache(async (tenantId: string) => {
  try {
    const { data, error } = await timed('reviews', publicClient().rpc('get_public_reviews', { p_tenant_id: tenantId }));
    // First name and an initial BEFORE it reaches the page (2026-11-18 audit: the full name rode in the page data even when the card
    // showed the short one). The database function does the same once public_reviews_first_name_2026-11-18.sql has run.
    return error || !Array.isArray(data) ? null : data.map((r: { client_name?: string | null }) => ({ ...r, client_name: reviewerName(r.client_name) }));
  } catch {
    return null;
  }
});

// Client result photos she published WITH a consent record (get_public_results serves nothing else,
// add_treatment_results.sql). An empty list on any failure: a result is never worth failing the page for.
const loadResults = cache(async (tenantId: string) => {
  try {
    const { data, error } = await timed('results', publicClient().rpc('get_public_results', { p_tenant_id: tenantId }));
    return error ? [] : cleanPublicResults(data);
  } catch {
    return [];
  }
});

export default async function SlugPage({ params, searchParams }: Props) {
  const slug = decodeSlug((await params).slug);
  // ?v=old keeps the previous page (the full BookingPage mini-site) reachable as a fallback.
  const v = (await searchParams)?.v;
  const useOld = (Array.isArray(v) ? v[0] : v) === 'old';
  const tenant = await resolveTenant(slug);

  // No such business: a real 404 (see not-found.tsx for the Hebrew page and why it is not a 200). A FAILED lookup
  // never gets here: resolveTenant throws for that, so a database hiccup is a 500, not a 404 a crawler would keep.
  if (!tenant) notFound();

  // Both reads run together. If either fails the page gets null for it and
  // loads that part in the browser, as it did before this step existed.
  // The closed check runs alongside them, so an open business pays no extra round trip for it.
  const [initialSettings, initialServices, reviews, results, closed] = await Promise.all([
    loadPublicSettings(slug, tenant.id),
    loadServices(slug, tenant.id),
    useOld ? Promise.resolve(null) : loadReviews(tenant.id),
    useOld ? Promise.resolve([]) : loadResults(tenant.id),
    timed('closed', publicBookingClosed(tenant.id)),
  ]);

  // Her Kalmea system is closed (trial ended without payment, or paused): no new bookings until she renews.
  // Her client sees how to reach her directly, and nothing about billing (app/BookingClosed.tsx).
  if (closed) {
    const closedBrand = initialSettings ? resolveBranding(initialSettings) : null;
    return <><DocumentLang lang={closedBrand?.language || 'he'} /><BookingClosed brand={closedBrand} fallbackName={tenant.name} /></>;
  }

  // v2: the landing page. It needs her settings and services from the server (it has no browser fallback); when a read
  // failed, the old page is rendered instead, since that one loads its data in the browser.
  // schema.org for Google (lib/localBusinessJsonLd.ts). Never allowed to fail the page.
  let jsonLd: string | null = null;
  if (initialSettings) {
    try {
      const brand = resolveBranding(initialSettings);
      const data = localBusinessJsonLd({
        brand,
        settings: initialSettings,
        services: initialServices,
        url: `${APP_URL}/${encodeURIComponent(slug)}`,
        image: `${APP_URL}/og/${encodeURIComponent(slug)}?v=${ogVersion(brand, brand.businessName || tenant.name)}`,
        fallbackName: tenant.name,
      });
      jsonLd = data ? jsonLdString(data) : null;
    } catch { jsonLd = null; }
  }
  const ld = jsonLd ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} /> : null;
  // Her business's language (lib/i18n): every word of the page, its direction, and <html lang>. Hebrew when unset or unread.
  // Development only (never on production): ?lang=ar|en shows the page as a business in that language would see it.
  const devLang = process.env.VERCEL_ENV !== 'production' ? (await searchParams)?.lang : undefined;
  const lang = typeof devLang === 'string' ? normalizeLang(devLang) : langOfSettings(initialSettings);

  if (!useOld && initialSettings && initialServices) {
    return (
      <LangProvider lang={lang}>
      <DocumentLang lang={lang} />
      {ld}
      <TenantPixels tenantId={tenant.id} lang={lang} />
      <PublicLandingPage
        tenantId={tenant.id}
        settings={initialSettings}
        services={initialServices}
        reviews={reviews}
        results={results}
      />
      </LangProvider>
    );
  }

  return (
    <LangProvider lang={lang}>
    <DocumentLang lang={lang} />
    {ld}
    <TenantPixels tenantId={tenant.id} lang={lang} />
    <BookingPage
      tenantId={tenant.id}
      initialSettings={initialSettings && initialServices ? initialSettings : null}
      initialServices={initialSettings && initialServices ? initialServices : null}
    />
    </LangProvider>
  );
}
