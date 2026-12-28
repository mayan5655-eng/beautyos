// Kalmea's Arabic and English pages get lang/dir from the page-lang script in app/layout.tsx while the page is parsed (2026-12-16).
// Its LANG_PAGES list must name every page that has an app/<page>/ar or app/<page>/en folder, or that page would read as Hebrew
// to a screen reader until hydration. Also runs the script's pattern against real paths.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

const layout = readFileSync(new URL('./app/layout.tsx', import.meta.url), 'utf8');
const list = layout.match(/const LANG_PAGES = \[([^\]]*)\]/);
assert.ok(list, 'LANG_PAGES is in app/layout.tsx');
const pages = [...list[1].matchAll(/"([a-z-]+)"/g)].map((m) => m[1]);

const appDir = new URL('./app/', import.meta.url);
for (const d of readdirSync(appDir, { withFileTypes: true })) {
  if (!d.isDirectory() || d.name === 'ar' || d.name === 'en') continue;
  for (const lang of ['ar', 'en']) {
    if (existsSync(new URL(`./app/${d.name}/${lang}/page.tsx`, import.meta.url))) assert.ok(pages.includes(d.name), `app/${d.name}/${lang} exists, so "${d.name}" must be in LANG_PAGES`);
  }
}
assert.ok(layout.includes('id="page-lang"') && layout.includes('suppressHydrationWarning'), 'the script runs, and React does not warn about the attribute');

// The pattern exactly as the browser receives it.
const re = new RegExp(`^\\/(?:(?:${pages.join('|')})(?:\\/[a-z-]+)?\\/)?(ar|en)\\/?$`);
assert.ok(layout.includes('(?:\\\\/[a-z-]+)?'), 'the layout allows the same one sub-page');
const lang = (p: string) => p.match(re)?.[1] ?? null;
assert.equal(lang('/ar'), 'ar');
assert.equal(lang('/en/'), 'en');
assert.equal(lang('/signup/ar'), 'ar');
assert.equal(lang('/terms/en'), 'en');
assert.equal(lang('/accessibility/ar'), 'ar');
assert.equal(lang('/'), null);
assert.equal(lang('/terms'), null);
assert.equal(lang('/protocols/ar'), 'ar');
assert.equal(lang('/protocols/welcome/en'), 'en');
assert.equal(lang('/protocols/read/ar'), 'ar');
assert.equal(lang('/protocols/read'), null);
assert.equal(lang('/book/ar'), null, 'a business page decides its own language');
assert.equal(lang('/dashboard/en'), null);
assert.equal(lang('/arabic'), null);

console.log('site i18n lang: ok');
