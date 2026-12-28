// The Kalmea landing page in its three languages: it loads, throws nothing, is in the right language and direction, and does
// not scroll sideways on a phone. Read-only: GETs only.
import { expect, expectEqual, gotoOk } from '../harness.mjs';

const PAGES = [
  { path: '/', lang: 'he', dir: 'rtl' },
  { path: '/ar', lang: 'ar', dir: 'rtl' },
  { path: '/en', lang: 'en', dir: 'ltr' },
];

export const tests = PAGES.map(({ path, lang, dir }) => ({
  name: `landing ${path} renders in ${lang}/${dir} with no page errors`,
  async run({ open, base }) {
    const t = await open();
    const status = await gotoOk(t.page, base + path);
    expectEqual(status, 200, `${path} status`);
    const info = await t.page.evaluate(() => ({
      lang: document.documentElement.lang,
      dir: document.documentElement.dir || getComputedStyle(document.documentElement).direction,
      h1: (document.querySelector('h1')?.innerText || '').trim(),
      title: document.title,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      internalLinks: [...document.querySelectorAll('a[href^="/"]')].length,
    }));
    expectEqual(info.lang, lang, `${path} <html lang>`);
    expectEqual(info.dir, dir, `${path} direction`);
    expect(info.h1.length > 5, `${path} has a headline (got ${JSON.stringify(info.h1)})`);
    expect(info.title.length > 5, `${path} has a <title>`);
    expect(info.overflow <= 1, `${path} scrolls sideways at 430px by ${info.overflow}px`);
    expect(info.internalLinks > 0, `${path} has links into the app`);
    return t;
  },
}));
