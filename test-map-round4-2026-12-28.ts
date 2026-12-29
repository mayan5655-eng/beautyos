// Map 2026-12-28, round 4: an ACTION colour inside the dashboard only; green/cream stay the identity.
// Updated 2026-12-29 (classic look, test-classic-theme.ts): the action colour is the deep green again, not plum. Plum stays
// defined in the palette, unused by --action. The intent is unchanged: one action family, dashboard only, AA contrast.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const rd = (p: string) => readFileSync(p, { encoding: 'utf8', raw: true } as never) as unknown as string;
let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };

const css = rd('app/globals.css');
const token = (name: string): string => {
  const m = css.match(new RegExp(`--${name}:\\s*([^;]+);`));
  assert.ok(m, `--${name} is defined`);
  const v = m![1].trim();
  const ref = v.match(/^var\(--([a-z0-9-]+)\)$/);
  return ref ? token(ref[1]) : v;
};
const lum = (hex: string) => {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

ok('tokens: the semantic --action-* names derive from the --k-* palette (green since the classic look; plum kept, unused)', () => {
  assert.equal(token('k-plum'), '#6B3A5B');
  assert.match(css, /--action: var\(--k-green\);/);
  assert.match(css, /--focus-ring: var\(--k-green\);/);
  assert.equal(token('k-green'), '#1F3A30', 'green stays the identity');
  assert.equal(token('k-cream'), '#FBF8F1');
});

ok('contrast: every action pairing passes WCAG AA (4.5:1 text), the focus ring passes 3:1', () => {
  const white = '#FFFFFF', cream = token('k-cream');
  assert.ok(ratio(token('action'), token('action-contrast')) >= 4.5);
  assert.ok(ratio(token('action-hover'), white) >= 4.5);
  assert.ok(ratio(token('action-text'), cream) >= 4.5);
  assert.ok(ratio(token('action-text'), white) >= 4.5);
  assert.ok(ratio(token('action-text'), token('action-tint')) >= 4.5);
  assert.ok(ratio(token('action-text'), token('action-tint-2')) >= 4.5);
  assert.ok(ratio(token('focus-ring'), cream) >= 3);
});

ok('dashboard: main buttons, the active tab and the focus ring use the action colour', () => {
  const app = rd('app/beautyos.jsx');
  assert.match(app, /const actionBg = "var\(--action\)";/);
  assert.match(app, /outline:3px solid var\(--focus-ring\)!important/);
  assert.match(app, /\.nav-item\.active\{background:var\(--action-tint-2\);color:var\(--action-text\)/);
  assert.match(app, /background:activeTab===id\?actionBg:"transparent"/);
  assert.ok(!/className="[^"]*primary-btn[^"]*" style=\{\{[^}]*background:pcGrad/.test(app), 'no primary button left on the identity green');
  assert.ok((app.match(/pcGrad=\{actionBg\}/g) || []).length >= 10, 'dashboard components get the action colour for their buttons');
});

ok('public pages never read the action colour: they wear HER palette (--pc-*)', () => {
  const pub = ['app/PublicLandingPage.tsx', 'app/BookingPage.jsx', 'app/PublicChrome.tsx', 'app/WaitlistJoin.jsx', 'app/BookingClosed.tsx'];
  const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.(t|j)sx?$/.test(p) ? [p] : []; });
  for (const d of ['app/[slug]', 'app/book', 'app/pay', 'app/review', 'app/skin-scan', 'app/c', 'app/confirm', 'app/v', 'app/claim']) pub.push(...walk(d));
  for (const f of pub) assert.ok(!/--action|--k-plum|--focus-ring|actionBg/.test(rd(f)), `${f} must not use the dashboard action colour`);
});

ok('"Real results": one name on both sides, an empty state, a real main button, one translatable caption', () => {
  const m = rd('app/ResultsManager.jsx');
  assert.match(m, /tr\("תוצאות אמיתיות"\)/);
  assert.match(m, /data-testid="results-empty"/);
  assert.match(m, /background: "var\(--action\)", color: "var\(--action-contrast\)"/);
  assert.ok(!/var\(--pc-deep\)/.test(m), 'no tenant accent in the dashboard manager');
  const lp = rd('app/PublicLandingPage.tsx');
  assert.match(lp, /<bdi>\{tr\("לפני ואחרי"\)\}<\/bdi>/);
  assert.ok(!lp.includes('tr("לפני") + " · " + tr("אחרי")'));
});

console.log(`map round 4: ${n} passed`);
