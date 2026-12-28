// The demo cosmetician's public pages, read-only: /demo-cosmetics (her shop window), its buttons into /book, a treatment deep
// link, and the top menu of /book scrolling to its sections on a desktop screen (the menu links are hidden under 900px).
import { DEMO_SLUG, DEMO_TENANT, expect, expectEqual, waitText, gotoOk } from '../harness.mjs';

const inView = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return { found: false };
  const r = el.getBoundingClientRect();
  return { found: true, top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight, y: Math.round(scrollY) };
}, sel);

export const tests = [
  {
    name: `/${DEMO_SLUG} shows the business, its treatments, and links into booking`,
    async run({ open, base }) {
      const t = await open();
      const status = await gotoOk(t.page, `${base}/${DEMO_SLUG}`);
      expectEqual(status, 200, 'status');
      await waitText(t.page, 'קליניקת דמו');
      const treatments = await t.page.locator(`a[href*="/book?t=${DEMO_TENANT}&service="]`).count();
      expect(treatments >= 3, `treatment links to booking: ${treatments}`);
      // "קביעת תור אונליין" opens /book on the list of treatments (?go=services).
      const cta = t.page.locator(`a[href="/book?t=${DEMO_TENANT}&go=services"]`).first();
      expect(await cta.count(), 'the online-booking button exists');
      await cta.click();
      await t.page.waitForURL(/\/book\?t=.*go=services/, { timeout: 20000 });
      await t.page.locator('#bk-services').waitFor({ timeout: 20000 });
      await t.page.waitForFunction(() => { const r = document.querySelector('#bk-services')?.getBoundingClientRect(); return r && r.top < innerHeight && r.bottom > 0 && scrollY > 50; }, null, { timeout: 10000 });
      return t;
    },
  },
  {
    name: 'a treatment link (?service=) opens straight on choosing a day for that treatment',
    async run({ open, base }) {
      const t = await open();
      await gotoOk(t.page, `${base}/${DEMO_SLUG}`);
      const link = t.page.locator(`a[href*="/book?t=${DEMO_TENANT}&service="]`).nth(1);
      const href = await link.getAttribute('href');
      const service = new URL(href, base).searchParams.get('service');
      await link.click();
      await waitText(t.page, 'בחרי יום', 20000);
      const card = (await t.page.locator('.bk-card').first().innerText()).replace(/\s+/g, ' ');
      expect(card.includes(service), `step 2 is for "${service}" (card: ${card.slice(0, 120)})`);
      return t;
    },
  },
  {
    name: '/book top menu links scroll to their sections (desktop 1280px)',
    async run({ open, base }) {
      const t = await open({ viewport: { width: 1280, height: 800 } });
      await gotoOk(t.page, `${base}/book?t=${DEMO_TENANT}`);
      const links = t.page.locator('nav.bk-nav .bk-nav-links a');
      const n = await links.count();
      expect(n >= 3, `menu links: ${n}`);
      for (let i = 0; i < n; i++) {
        const a = links.nth(i);
        const href = await a.getAttribute('href');
        const label = (await a.innerText()).trim();
        expect(await a.isVisible(), `menu link "${label}" visible at 1280px`);
        await t.page.evaluate(() => window.scrollTo(0, 0));
        await t.page.waitForTimeout(150);
        await a.click();
        // Smooth scrolling or not, the section has to end up on screen and the page must have moved.
        await t.page.waitForFunction((s) => {
          const r = document.querySelector(s)?.getBoundingClientRect();
          return !!r && r.top < innerHeight * 0.6 && r.bottom > 0 && scrollY > 0;
        }, href, { timeout: 8000 }).catch(() => {});
        const v = await inView(t.page, href);
        expect(v.found, `menu link "${label}" -> ${href}: no such section`);
        expect(v.top < v.vh * 0.6 && v.bottom > 0 && v.y > 0, `menu link "${label}" -> ${href} did not scroll to it (top=${v.top}, scrollY=${v.y}, vh=${v.vh})`);
      }
      // The business name goes back to the top.
      await t.page.locator('nav.bk-nav .bk-nav-name').click();
      await t.page.waitForFunction(() => scrollY < 5, null, { timeout: 8000 });
      // The "קביעת תור" button in the menu lands on the treatments.
      await t.page.locator('nav.bk-nav [data-testid="nav-book"]').click();
      await t.page.waitForFunction(() => { const r = document.querySelector('#bk-services')?.getBoundingClientRect(); return r && r.top < innerHeight * 0.6 && scrollY > 0; }, null, { timeout: 8000 });
      return t;
    },
  },
];
