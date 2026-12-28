// test-public-landing-polish.ts
//
// The public business page polish (2026-12-28): the chip layout, one price/duration format, the media filter, and that every
// contact and location value comes from the slug's own settings row only (lib/publicLanding.ts, app/PublicLandingPage.tsx).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  gridLayout, firstShown, servicePriceText, serviceDurationText, serviceMetaText, moneyText,
  isMediaUrl, cleanMedia, cleanResultMedia, publicContact,
} from './lib/publicLanding.ts';
import { demoCanonicalSettings } from './lib/demoSeed.ts';

const raw = (p: string) => fs.readFileSync(p, { encoding: 'utf8', raw: true } as any) as unknown as string;
const NB = '\u00a0';
let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('  ok -', name); };

// ── Chips: never one stranded on a broken last row ───────────────────────────────────────────────────────────────────────────
ok('chip layout: 2 columns, an odd last chip spans the row', () => {
  assert.deepEqual(gridLayout(0, 2), { columns: 1, spanLast: false });
  assert.deepEqual(gridLayout(1, 2), { columns: 1, spanLast: false });
  assert.deepEqual(gridLayout(2, 2), { columns: 2, spanLast: false });
  assert.deepEqual(gridLayout(3, 2), { columns: 2, spanLast: true });
  assert.deepEqual(gridLayout(4, 2), { columns: 2, spanLast: false });
  assert.deepEqual(gridLayout(5, 2), { columns: 2, spanLast: true });
  assert.deepEqual(gridLayout(6, 2), { columns: 2, spanLast: false });
  assert.deepEqual(gridLayout(7, 2), { columns: 2, spanLast: true });
  // For every count, the rows fill: full rows, plus at most one spanning item.
  for (let c = 2; c <= 12; c++) {
    const g = gridLayout(c, 2);
    const cells = c + (g.spanLast ? g.columns - 1 : 0);
    assert.equal(cells % g.columns, 0, `${c} chips fill their rows`);
  }
});
ok('gallery layout (up to 3 columns): even splits first, a lone last photo spans', () => {
  assert.deepEqual(gridLayout(3, 3), { columns: 3, spanLast: false });
  assert.deepEqual(gridLayout(4, 3), { columns: 2, spanLast: false });
  assert.deepEqual(gridLayout(6, 3), { columns: 3, spanLast: false });
  assert.deepEqual(gridLayout(7, 3), { columns: 3, spanLast: true });
  for (let c = 2; c <= 12; c++) {
    const g = gridLayout(c, 3);
    assert.ok(c % g.columns !== 1 || g.spanLast, `${c} photos: no lone last photo`);
  }
});
ok('the page uses the layout for the chips and no longer a free flex-wrap', () => {
  const src = raw('app/PublicLandingPage.tsx');
  assert.ok(src.includes('const grid = gridLayout(g.items.length, 2);'));
  assert.ok(src.includes('className="lp-chips" data-columns={grid.columns}'));
  assert.ok(/\.lp-chip \{[^}]*min-height: 44px/.test(src), 'chips are 44px tap targets');
});

// ── Top area: one booking CTA, one WhatsApp action; the picker only sends the selection ─────────────────────────────────────
ok('the picker has one action: send the selection, only once something is picked', () => {
  const src = raw('app/PublicLandingPage.tsx');
  const plan = src.slice(src.indexOf('{/* 3. PLAN YOUR TREATMENT'), src.indexOf('{/* 4. STATS'));
  assert.ok(plan.length > 100);
  assert.ok(!plan.includes('קביעת תור אונליין'), 'no second booking button in the picker');
  assert.ok(!plan.includes('שאלה בוואטסאפ'), 'no second plain WhatsApp button in the picker');
  assert.ok(plan.includes('{picked.length > 0 && planWa && ('), 'the send button waits for a selection');
  assert.ok(plan.includes('services.length > 0 && waBase &&'), 'no WhatsApp number: no picker (the menu books each treatment)');
  // The hero keeps exactly one of each, and the sticky bar stays.
  const hero = src.slice(src.indexOf('{/* 1. HERO */}'), src.indexOf('{/* 2. GOOGLE CARD'));
  assert.equal((hero.match(/קביעת תור אונליין/g) || []).length, 1);
  assert.equal((hero.match(/name="whatsapp"/g) || []).length, 1);
  assert.ok(src.includes('canBook && { key: "book", href: bookStart,'));
});

// ── Price and duration: one helper, one format ──────────────────────────────────────────────────────────────────────────
ok('price: number, no-break space, ₪; ranges, "from", missing', () => {
  assert.equal(servicePriceText(180), `180${NB}₪`);
  assert.equal(servicePriceText(1200), `1,200${NB}₪`);
  assert.equal(servicePriceText('180'), `180${NB}₪`);
  assert.equal(servicePriceText('1,200'), `1,200${NB}₪`);
  assert.equal(servicePriceText('150-250'), `150-250${NB}₪`);
  assert.equal(servicePriceText('150 – 250 ₪'), `150-250${NB}₪`);
  assert.equal(servicePriceText('מ-200'), `החל מ-200${NB}₪`);
  assert.equal(servicePriceText('החל מ 300 ש"ח'), `החל מ-300${NB}₪`);
  assert.equal(servicePriceText('200+'), `החל מ-200${NB}₪`);
  for (const v of [0, -5, null, undefined, '', 'לפי התאמה', NaN, '250-150']) assert.equal(servicePriceText(v as any), '', String(v));
  assert.equal(moneyText(80), `80${NB}₪`);
  // Translated "from" goes through the page's tr().
  assert.equal(servicePriceText('from 90', 'en', (he, a) => he === 'החל מ-{0}' ? `From ${a![0]}` : he), `From 90${NB}₪`);
  assert.ok(!servicePriceText(180).includes(' ₪'), 'never a plain space before ₪');
});
ok('duration: always minutes, also over an hour; missing -> nothing', () => {
  assert.equal(serviceDurationText(45), '45 דק׳');
  assert.equal(serviceDurationText(90), '90 דק׳');
  assert.equal(serviceDurationText('60'), '60 דק׳');
  for (const v of [0, null, undefined, '', 'abc', -10]) assert.equal(serviceDurationText(v as any), '');
});
ok('meta line: "45 דק׳ · 180 ₪", either half alone, or nothing', () => {
  assert.equal(serviceMetaText({ duration: 45, price: 180 }), `45 דק׳ · 180${NB}₪`);
  assert.equal(serviceMetaText({ duration: 45 }), '45 דק׳');
  assert.equal(serviceMetaText({ price: 180 }), `180${NB}₪`);
  assert.equal(serviceMetaText({}), '');
  assert.equal(serviceMetaText(null), '');
  const src = raw('app/PublicLandingPage.tsx');
  assert.equal((src.match(/serviceMetaText\(s, lang, tr\)/g) || []).length, 2, 'both menu layouts use the one helper');
  assert.ok(!/`₪\$\{/.test(src), 'no hand-built "₪180" left on the page');
});

// ── Media: only loadable pictures, no empty frames, no "one more" button ───────────────────────────────────────────────────
ok('media filter', () => {
  assert.ok(isMediaUrl('https://x.supabase.co/a.jpg'));
  assert.ok(isMediaUrl('/logo/abc?v=1'));
  for (const v of ['', '  ', null, undefined, 'null', 'http://x/a.jpg', 'data:image/png;base64,xx', '//evil/a.jpg', 'https://x/a b.jpg', 42]) {
    assert.equal(isMediaUrl(v), false, String(v));
  }
  assert.deepEqual(
    cleanMedia([' https://x/a.jpg ', 'https://x/a.jpg', '', null, 'https://x/logo.jpg', 'https://x/b.jpg'], ['https://x/logo.jpg']),
    ['https://x/a.jpg', 'https://x/b.jpg'],
  );
  assert.deepEqual(cleanMedia(null), []);
  const rows = cleanResultMedia([
    { id: '1', after: 'https://x/1.jpg', before: '' },
    { id: '2', after: '', before: 'https://x/b.jpg' },
    { id: '3', after: 'https://x/3.jpg', before: 'not a url' },
  ]);
  assert.deepEqual(rows.map((r) => [r.id, r.before]), [['1', ''], ['3', '']]);
});
ok('"more" button never hides exactly one', () => {
  assert.equal(firstShown(4, 4), 4);
  assert.equal(firstShown(5, 4), 5);
  assert.equal(firstShown(6, 4), 4);
  assert.equal(firstShown(0, 4), 0);
  const src = raw('app/PublicLandingPage.tsx');
  assert.ok(!src.includes('עוד תוצאה אחת') && !src.includes('עוד תמונה אחת'));
  assert.ok(src.includes('onFail={markBroken}'), 'a picture that fails to load removes its tile');
  assert.ok(src.includes('{results.length > 0 && ('), 'no results left: the block is not rendered');
  assert.ok(src.includes('{gallery.length > 0 && ('), 'no photos left: the block is not rendered');
});

// ── Contact data: hers only ─────────────────────────────────────────────────────────────────────────────────────────────
ok('a tenant with empty contact fields gets no contact values at all', () => {
  for (const s of [null, undefined, {}, { business_phone: '', branding: {} }, { business_phone: null, branding: { whatsapp_number: '', public_address: '', instagram: '', facebook: '' } }]) {
    const c = publicContact(s as any);
    assert.deepEqual(c, {
      waPhone: '', callPhone: '', phoneShown: null, tel: null, address: '', arrivalNote: '', mapsUrl: null, wazeUrl: null,
      navHref: '', igHandle: null, fbHref: null, google: null, hoursKnown: false,
    }, JSON.stringify(s));
  }
});
ok('no demo value can appear for a tenant that left the fields empty', () => {
  const demo = demoCanonicalSettings('cosmetics') as Record<string, any>;
  const demoStrings = [String(demo.business_phone), '0500000000', '972500000000', String(demo.business_name), String(demo.therapist_name)];
  const empty = JSON.stringify(publicContact({ business_name: 'סטודיו בדיקה', branding: {} }));
  for (const d of demoStrings) assert.ok(!empty.includes(d), `no ${d}`);
});
ok('contact values are hers, read through publicContact only', () => {
  const c = publicContact({
    business_phone: '052-111-2233',
    business_hours: { 0: { open: 9, close: 17 } },
    branding: {
      whatsapp_number: '0534445566', public_address: 'הרצל 1, חולון', arrival_note: 'קומה 2', instagram: '@her.studio',
      facebook: 'herstudio', google_rating: '4.9', google_place_url: 'https://maps.app.goo.gl/abc',
    },
  });
  assert.equal(c.waPhone, '0534445566');
  assert.equal(c.phoneShown, '052-111-2233');
  assert.equal(c.tel, 'tel:+972521112233');
  assert.equal(c.address, 'הרצל 1, חולון');
  assert.equal(c.arrivalNote, 'קומה 2');
  assert.ok(c.mapsUrl!.includes(encodeURIComponent('הרצל 1, חולון')));
  assert.ok(c.wazeUrl!.includes(encodeURIComponent('הרצל 1, חולון')));
  assert.equal(c.navHref, c.wazeUrl);
  assert.equal(c.igHandle, 'her.studio');
  assert.equal(c.fbHref, 'https://www.facebook.com/herstudio');
  assert.equal(c.google?.rating, 4.9);
  assert.equal(c.hoursKnown, true);
  // No address: navigation falls back to her own Google listing, never to anything else.
  assert.equal(publicContact({ branding: { google_rating: '5', google_place_url: 'https://maps.app.goo.gl/x' } }).navHref, 'https://maps.app.goo.gl/x');
  // An arrival note without an address is not shown (it would hang under nothing).
  assert.equal(publicContact({ branding: { arrival_note: 'קומה 2' } }).arrivalNote, '');

  const src = raw('app/PublicLandingPage.tsx');
  for (const direct of ['settings?.business_phone', 'brand.whatsappNumber', 'brand.address', 'brand.instagram', 'brand.facebook', 'arrival_note', 'mapsHref(', 'wazeHref(', 'googleInfo(']) {
    assert.ok(!src.includes(direct), `the page does not read ${direct} itself`);
  }
  for (const f of ['app/PublicLandingPage.tsx', 'app/[slug]/page.tsx', 'lib/publicLanding.ts', 'lib/publicPage.js', 'lib/branding.js']) {
    assert.ok(!/demoSeed|demoTenants|00000000-0000-0000-0000-00000000000[12]/.test(raw(f)), `${f} never reaches for demo data`);
  }
});

ok("Kalmea's homepage .lp-sec padding does not leak onto her page", () => {
  assert.ok(/\.lp-sec \{[^}]*padding: 52px/.test(raw('app/globals.css')), 'the clash this guards against still exists in globals.css');
  assert.ok(raw('app/PublicLandingPage.tsx').includes('.lp-sec { margin: 0 16px 36px; padding: 0; }'));
});

// ── Footer: spacing, separators, tap targets ───────────────────────────────────────────────────────────────────────────────
ok('legal links: 44px targets, dots between them hidden from screen readers', () => {
  const src = raw('app/PublicFooterLinks.tsx');
  assert.ok(/minHeight: 44/.test(src));
  assert.ok(src.includes('<span aria-hidden="true" style={dotStyle}>·</span>'));
  assert.equal((src.match(/\{dot\}/g) || []).length, 2);
  assert.ok(raw('app/PublicLandingPage.tsx').includes('<PoweredBy lang={lang} />'), '"powered by" speaks her language');
  assert.ok(!/\.pub-powered \{[^}]*opacity/.test(raw('app/globals.css')), '"powered by" at full colour (AA)');
});

console.log(`test-public-landing-polish: ${n} passed`);
