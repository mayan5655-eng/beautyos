// The classic dashboard (owner, 2026-12-29: "looks childish", "the purple buttons are shouting", "this is the style, and the
// colour can also be changed"). Cream page, white hairline cards, one solid deep-green action, sage selected state, no
// gradients or glow in the dashboard chrome, and "צבע המערכת" in Settings to pick one of five classic action colours.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  DASHBOARD_ACCENTS, DASHBOARD_ACCENT_KEY, DEFAULT_DASHBOARD_ACCENT, cleanDashboardAccent, dashboardAccentOf, dashboardAccentTokens,
} from './lib/dashboardAccent.ts';
import { pickSettingsPayload, mergeStoredBags } from './lib/settingsColumns.ts';
import { contrastRatio } from './lib/theme.ts';

const rd = (p: string) => readFileSync(p, { encoding: 'utf8', raw: true } as never) as unknown as string;
let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };

const css = rd('app/globals.css');
const app = rd('app/beautyos.jsx');
const rootBlock = css.slice(css.indexOf(':root {'), css.indexOf('@theme inline'));
const token = (name: string): string => {
  const m = rootBlock.match(new RegExp(`--${name}:\\s*([^;]+);`));
  assert.ok(m, `--${name} is defined in :root`);
  const v = m![1].trim();
  const ref = v.match(/^var\(--([a-z0-9-]+)\)$/);
  return ref ? token(ref[1]) : v;
};
const decl = (name: string) => (rootBlock.match(new RegExp(`--${name}:\\s*([^;]+);`)) || [])[1]?.trim();

ok('--action tokens resolve to the green family, and none of them reads k-plum', () => {
  assert.equal(token('action'), '#1F3A30');
  assert.equal(token('action-hover'), '#14261F');
  assert.equal(token('action-text'), '#1F3A30');
  assert.equal(token('focus-ring'), '#1F3A30');
  assert.equal(token('action-tint').toUpperCase(), '#E6ECE3');
  assert.equal(token('action-tint-2').toUpperCase(), '#DCE4D5');
  assert.equal(token('action-contrast').toUpperCase(), '#FBF8F1', 'cream text on the green button');
  for (const k of ['action', 'action-hover', 'action-contrast', 'action-tint', 'action-tint-2', 'action-text', 'focus-ring']) {
    assert.ok(!/k-plum/.test(decl(k) || ''), `--${k} must not use plum`);
  }
  assert.equal(token('k-plum'), '#6B3A5B', 'plum stays defined (nothing gets deleted), just unused by default');
});

ok('contrast: text on and around the action colour holds 4.5:1', () => {
  const cream = token('k-cream');
  assert.ok(contrastRatio(token('action'), token('action-contrast')) >= 4.5);
  assert.ok(contrastRatio(token('action-text'), cream) >= 4.5);
  assert.ok(contrastRatio(token('action-text'), token('action-tint')) >= 4.5);
  assert.ok(contrastRatio(token('action-text'), token('action-tint-2')) >= 4.5);
});

ok('no gradient on the active nav item or on the primary buttons; no glow under them in the dashboard', () => {
  const active = app.match(/\.nav-item\.active\{[^}]*\}/);
  assert.ok(active, 'the active nav rule exists');
  assert.ok(!/gradient/.test(active![0]), active![0]);
  assert.match(active![0], /background:var\(--action-tint-2\)/);
  assert.match(app, /const actionBg = "var\(--action\)";/);
  assert.ok(!/\.primary-btn\{[^}]*gradient/.test(app), 'the .primary-btn class carries no gradient');
  // every inline primary button is the flat action colour (or the danger red), never a gradient
  const prim = app.match(/className="[^"]*primary-btn[^"]*"[^>]*style=\{\{[^}]*\}\}/g) || [];
  assert.ok(prim.length > 10);
  for (const b of prim) assert.ok(!/gradient/.test(b), b.slice(0, 160));
  // the glow token is switched off for the dashboard root only
  const classic = css.slice(css.indexOf('.k-classic {'));
  assert.match(classic, /--shadow-accent: none;/);
  assert.match(classic, /--shadow-glow: none;/);
  assert.match(app, /className=\{DASH_CLASSIC\?"k-classic":undefined\}/);
  assert.match(app, /const DASH_CLASSIC = true;/);
});

ok('the listed chrome gradients and purple tones are gone from the dashboard', () => {
  assert.ok(!/#EFE7F3|#F8F2FB/.test(app), 'no purple skeleton in the dashboard');
  assert.ok(!/#EFE7F3|#F8F2FB/.test(css), 'no purple skeleton in globals');
  assert.ok(!/rgba\(252,250,254/.test(app.replace(/\/\*[\s\S]*?\*\//g, '')), 'no lilac sidebars or bottom bar');
  assert.ok(!/linear-gradient\(90deg,var\(--lavender-50\)/.test(app), 'appointment rows are flat');
  assert.ok(!/linear-gradient\(180deg,\$\{pc2\}/.test(app), 'chart bars are flat');
  assert.ok(!/linear-gradient\(135deg,\$\{lighten\((statusColor|pmColor)/.test(app), 'icon tiles are flat');
  assert.ok(!/rgba\(122,90,136/.test(app), 'no purple in the voice pulse');
  // the mobile glass, tinted header/bar, hero wash and pill sheen are overridden by the classic block, which comes after them
  const classicAt = app.indexOf('.k-classic .glass-card{');
  assert.ok(classicAt > app.indexOf('.pill{background-image:linear-gradient'), 'classic block comes after the sheen');
  for (const r of ['.k-classic .hero-card{background:var(--surface)!important', '.k-classic .app-header{background:var(--k-cream)!important',
    '.k-classic .app-bottombar{background:var(--k-cream)!important', '.k-classic .pill{background-image:none!important']) assert.ok(app.includes(r), r);
  assert.match(app, /background:DASH_CLASSIC\?"var\(--k-cream\)":BRAND_WASH/);
});

ok('swatches: five classic colours, forest green first and default', () => {
  assert.deepEqual(DASHBOARD_ACCENTS.map((a) => [a.label, a.hex]), [
    ['ירוק יער', '#1F3A30'], ['שחור פחם', '#1C1B19'], ['כחול לילה', '#1E2A44'], ['בורדו', '#5A1E2A'], ['מוקה', '#4A3A2E'],
  ]);
  assert.equal(DEFAULT_DASHBOARD_ACCENT, 'forest');
  assert.equal(DASHBOARD_ACCENT_KEY, 'dashboard_accent');
  for (const a of DASHBOARD_ACCENTS) {
    const t = dashboardAccentTokens(a);
    assert.equal(t['--action'], a.hex);
    assert.ok(contrastRatio(t['--action'], t['--action-contrast']) >= 4.5, `${a.id}: text on the button`);
    assert.ok(contrastRatio(t['--action-text'], t['--action-tint']) >= 4.5, `${a.id}: text on tint`);
    assert.ok(contrastRatio(t['--action-text'], t['--action-tint-2']) >= 4.5, `${a.id}: text on tint-2`);
    assert.ok(contrastRatio(t['--action-text'], '#FBF8F1') >= 4.5, `${a.id}: text on cream`);
    assert.ok(contrastRatio(t['--action-tint'], '#FFFFFF') < 1.25 && contrastRatio(t['--action-tint-2'], '#FFFFFF') < 1.4, `${a.id}: the tints are very light washes`);
  }
});

ok('fallback: missing or unknown is green, and green at runtime equals the CSS defaults exactly', () => {
  for (const s of [null, undefined, {}, { automations: null }, { automations: [] }, { automations: { dashboard_accent: 'purple' } }, { automations: { dashboard_accent: 7 } }]) {
    assert.equal(dashboardAccentOf(s as never).id, 'forest');
  }
  assert.equal(dashboardAccentOf({ automations: { dashboard_accent: 'bordeaux' } }).hex, '#5A1E2A');
  assert.equal(cleanDashboardAccent('mocha'), 'mocha');
  assert.equal(cleanDashboardAccent('#5A1E2A'), null);
  const t = dashboardAccentTokens(dashboardAccentOf(null));
  for (const [k, v] of Object.entries(t)) assert.equal(v.toUpperCase(), token(k.slice(2)).toUpperCase(), `${k} matches globals.css`);
});

ok('save path: dashboard_accent survives pick + merge, junk is dropped, primary_color is not touched', () => {
  const { payload, dropped } = pickSettingsPayload({ automations: { dashboard_accent: 'midnight', view_mode: 'all' } });
  assert.equal((payload.automations as Record<string, unknown>).dashboard_accent, 'midnight');
  assert.ok(!('primary_color' in payload), 'choosing the dashboard colour sends no primary_color');
  assert.deepEqual(dropped, []);
  const merged = mergeStoredBags(payload, { automations: { loyalty: { on: true }, dashboard_accent: 'forest' } });
  assert.equal((merged.automations as Record<string, unknown>).dashboard_accent, 'midnight');
  assert.deepEqual((merged.automations as Record<string, unknown>).loyalty, { on: true });
  const bad = pickSettingsPayload({ automations: { dashboard_accent: 'hotpink' } });
  assert.ok(!('dashboard_accent' in (bad.payload.automations as Record<string, unknown>)));
  assert.ok(bad.dropped.includes('automations.dashboard_accent'));
  // the Settings control writes automations.dashboard_accent and never primary_color
  const ui = app.slice(app.indexOf('data-testid="dashboard-accent-setting"'), app.indexOf('data-testid="settings-logout"'));
  assert.match(ui, /\[DASHBOARD_ACCENT_KEY\]:acc\.id/);
  assert.ok(!/primary_color/.test(ui));
  assert.match(ui, /tr\("הצבע של המערכת שלך בלבד\. הצבע של עמוד ההזמנות נקבע בנפרד"\)/);
  assert.match(app, /const dashAccentChoice = dashboardAccentOf\(editSettings\|\|settings\);/);
});

ok('--pc-* (her public accent) is unchanged', () => {
  const expected: Record<string, string> = {
    pc: '#E9A9A1', 'pc-2': '#EEBCB6', 'pc-deep': '#C48E87', 'pc-text': '#A75C52', 'pc-tint': '#FDF6F6', 'pc-tint-2': '#FBF0EE',
    'pc-soft': 'rgba(233, 169, 161, 0.10)', 'pc-chrome': 'rgba(233, 169, 161, 0.045)', 'pc-shadow': 'rgba(233, 169, 161, 0.28)',
    'pc-grad': 'linear-gradient(135deg, #EEBCB6 0%, #C48E87 100%)', 'pc-contrast': 'var(--k-green-deep)',
  };
  for (const [k, v] of Object.entries(expected)) assert.equal(decl(k), v, `--${k}`);
  assert.ok(!/--pc[a-z0-9-]*\s*:/.test(css.slice(css.indexOf('.k-classic {'))), 'the classic scope does not redefine --pc-*');
  assert.ok(!/['"]--pc/.test(rd('lib/dashboardAccent.ts')), 'the dashboard colour never writes --pc-*');
});

ok('buttons: pills and soft corners become 10px under .k-classic; chips, segments and round icons stay', () => {
  const rule = app.match(/\.k-classic :is\(button,a\):is\(([^)]*)\)((?::not\([^)]*\))+)\{border-radius:10px!important\}/);
  assert.ok(rule, 'the classic button-corner rule exists');
  for (const r of ['--r-full', '999px', '--r-sm', '--r-md', '--r-lg', '--r-xl', '--r-2xl']) assert.ok(rule![1].includes(`[style*="${r}"]`), `catches ${r}`);
  for (const keep of ['.k-chip', '.k-round', '.icon-btn', '.fab-help', '.fab-voice', '[aria-pressed]', '[role="radio"]', '[role="tab"]', '[role="switch"]', '[role="checkbox"]']) {
    assert.ok(rule![2].includes(`:not(${keep})`), `keeps ${keep} as it is`);
  }
  assert.match(app, /\.k-classic :is\(\.wa-btn,\.call-btn,\.secondary-btn,\.empty-cta\)[^{]*\{border-radius:10px!important\}/);
  assert.ok(app.indexOf('.k-classic :is(button,a)') > app.indexOf('.wa-btn{'), 'comes after the base button rules');
  // the old inline pill values are still there (behind the flag, nothing deleted)
  assert.match(rd('app/MyDayCard.jsx'), /data-testid="my-day-close-day"[^>]*borderRadius: "var\(--r-full\)"/);
  // selection chips and segments say they are selected, so the rule leaves them round
  for (const re of [/aria-pressed=\{calView==="day"\} onClick=\{\(\)=>setCalView\("day"\)\}/, /aria-pressed=\{reelDuration===v\}/, /aria-pressed=\{reelVibe===v\}/, /aria-pressed=\{activeTab===id\} className="primary-btn"/, /aria-pressed=\{paymentMethod===pm\.key\}/]) assert.match(app, re);
  assert.match(rd('app/design/ImagePicker.jsx'), /aria-pressed=\{tab === s\}/);
  assert.match(rd('app/HelpChat.jsx'), /className="hc-chip k-chip"/);
  for (const f of ['app/ProtocolBook512.jsx', 'app/design/DesignStudio.jsx', 'app/design/Generate.jsx']) assert.match(rd(f), /className="k-chip"/);
  // the selected payment method is the action colour, not white on gold (2.4:1)
  assert.match(app, /background:paymentMethod===pm\.key\?\(DASH_CLASSIC\?actionBg:pm\.color\)/);
  // public pages are outside the dashboard root and keep their pills
  assert.match(css, /\.pub-pill \{[\s\S]*?border-radius: var\(--r-full\)/);
  assert.match(css, /\.brand-pill-btn \{[\s\S]*?border-radius: var\(--r-full\)/);
});

console.log(`classic theme: ${n} passed`);
