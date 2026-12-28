// A business still on the signup trigger's address (email handle + id) is nudged to choose one with her business name:
// in Settings > הדף שלי (a hint, and the editor opens on a name-based suggestion) and once when she copies her link.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isPlaceholderSlug } from './lib/autoSlug.ts';

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };
const src = readFileSync('app/beautyos.jsx', { encoding: 'utf8', raw: true } as never) as unknown as string;

ok('the placeholder test reads her user id and the tenant id', () => {
  assert.ok(isPlaceholderSlug('dana1987-1a2b3c4d', ['1a2b3c4d-0000-0000-0000-000000000000', 'ffffffff-0000']));
  assert.ok(!isPlaceholderSlug('dana-beauty', ['1a2b3c4d-0000-0000-0000-000000000000']));
  assert.match(src, /const slugIsPlaceholder = !!mySlug && isPlaceholderSlug\(mySlug, \[planRow\?\.owner_id, planRow\?\.id\]\)/);
});

ok('copying the link on a placeholder address says once that a short one exists', () => {
  assert.match(src, /kind === "book" && \(!mySlug \|\| slugIsPlaceholder\)\) setTimeout/);
});

ok('Settings shows the hint and opens the editor on a name-based address, never on the email handle', () => {
  assert.match(src, /data-testid="placeholder-slug-hint"/);
  assert.match(src, /!slugIsPlaceholder\?mySlug:\(latinSlugFromName\(settings\.business_name\|\|""\)\|\|\(slugIsPlaceholder\?"":mySlug\)/);
});

console.log(`\n${n} checks passed`);
