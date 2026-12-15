// Owner decisions of 2026-12-15 (the feature review of 2026-12-03, "Decisions for you" 1-11 and 13).
// Each one simplifies a screen without removing a capability. Source and logic checks, so a later edit cannot quietly undo them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { screenFromSearch } from './lib/screenLink.ts';

const app = readFileSync('app/beautyos.jsx', 'utf8');
let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };

// ── 1. Settings: 6 groups + "חשבון" ──
ok('1. settings has six groups plus account, nothing named connections/advanced', () => {
  assert.match(app, /\{k:"business",l:"העסק שלי"\},\{k:"page",l:"הדף שלי"\},\{k:"booking",l:"יומן ושירותים"\},\{k:"payments",l:"תשלומים וקבלות"\},\{k:"messages",l:"הודעות והתראות"\},\{k:"clients",l:"לקוחות ופניות"\},\{k:"account",l:"חשבון"\}\]/);
  assert.doesNotMatch(app, /inG\([^)]*"(connections|advanced)"/);
  assert.doesNotMatch(app, /setSettingsGroup\("(connections|advanced)"\)/);
});
ok('1. every moved block landed in its new group', () => {
  assert.match(app, /\{inG\("account"\)&&\(<BillingCard /);
  assert.match(app, /\{inG\("account"\)&&\(<BusinessReferralCard /);
  assert.match(app, /\{inG\("payments"\)&&\(<GrowCard /);
  assert.match(app, /\{inG\("booking"\)&&\(<CalendarFeedCard /);
  assert.match(app, /\{inG\("account"\)&&\(\s*<button type="button" data-testid="settings-logout"/);
  assert.match(app, /\{inG\("account"\)&&\(\s*<div className="glass-card"[^>]*data-testid="account-deletion"/);
  assert.match(app, /\{inGT\("page","business"\)&&\(<>\s*<div><p[^>]*>צבע מותג/);
  assert.match(app, /\{inGT\("messages","account"\)&&\(<>\s*<div[^>]*>\s*<p[^>]*>התראות דפדפן/);
  assert.match(app, /onOpenBilling=\{\(\)=>\{setSettingsGroup\("account"\);openSettings\(\);\}\}/);
});
ok('1. old addresses to removed groups still open the right place', () => {
  assert.equal(screenFromSearch('?tab=settings&section=connections').section, 'payments');
  assert.equal(screenFromSearch('?tab=settings&section=advanced').section, 'account');
  assert.equal(screenFromSearch('?tab=settings&section=account').section, 'account');
});

console.log(`test-owner-decisions-1215: ${n} passed`);
