// The home screen's one-tap shortcuts to leads and to her booking page (app/HomeShortcuts.jsx, 2026-11-29).
// Source-level, like the other home screen tests: access only, under the same switches as the navigation.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rd = (p: string) => readFileSync(p, 'utf8').split('\r\n').join('\n');
const card = rd('app/HomeShortcuts.jsx');
const app = rd('app/beautyos.jsx');
let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };

const start = app.indexOf('<HomeShortcuts ');
const use = app.slice(start, app.indexOf('/>', app.indexOf('onCopyBooking={', start)) + 2);

ok('on the full home screen, once, beside the other cards (not in the till-only home, not behind "more")', () => {
  assert.equal(app.split('<HomeShortcuts ').length - 1, 1);
  const home = app.indexOf('{!tillOnly&&activeTab==="dashboard"&&(<div className="today-stack"');
  // The home photo card follows it, only when the content tab is not offered ("צילום אחרי טיפול" moved there, owner decision 13).
  assert.ok(home > 0 && start > home && start < app.indexOf('data-testid="photo-to-post-home"'));
  assert.match(use, /style=\{\{order:HOME_ORDER\.shortcuts\}\}/);
});

ok('leads: one tap to the leads tab, only when the navigation would offer it', () => {
  assert.match(use, /showLeads=\{viewAllowsTab\(settings,"leads"\)&&isTabVisible\(settings,"leads"\)\}/);
  assert.match(use, /onOpenLeads=\{\(\)=>setActiveTab\("leads"\)\}/);
  assert.match(use, /newLeads=\{newLeadsCount\}/);
});

ok('booking page: the app\'s own copy of her link, and her page; not doubled while the 3-step card is on', () => {
  assert.match(use, /onCopyBooking=\{\(\)=>copyPublicLink\("book"\)\}/);
  assert.match(use, /showBooking=\{!!settings\?\.tenant_id&&fbView!=="active"\}/);
  assert.match(use, /pageUrl=\{mySlug\?`\/\$\{encodeURIComponent\(mySlug\)\}`:`\/book\?t=/);
});

ok('access only: the component fetches, saves and sends nothing', () => {
  assert.doesNotMatch(card, /fetch\(|supabase|wa\.me|waLink|localStorage|sendWhatsApp/);
  assert.match(card, /if \(!showLeads && !showBooking\) return null;/);
  assert.match(card, /target="_blank" rel="noreferrer"/);
  assert.equal((card.match(/data-testid="home-shortcut-/g) || []).length, 3);
});

ok('nothing was removed: the other ways to leads and to the booking link are still there', () => {
  assert.match(app, /data-testid="header-leads-badge"/);
  assert.match(app, /const PEOPLE_TABS = \["clients","leads","whatsapp"\];/);
  assert.match(app, /<BookingButtonsCard/);
  assert.match(app, /data-tour="booking-link"/);
});

console.log(`${n} passed`);
