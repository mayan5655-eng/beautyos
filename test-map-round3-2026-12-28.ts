// Map 2026-12-28, round 3: demo, client pay page, onboarding, admin, copy.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { clientDetails } from './lib/demoWeek.ts';

const rd = (p: string) => readFileSync(p, { encoding: 'utf8', raw: true } as never) as unknown as string;
let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };

ok('nails demo: services from every group, nail reviews, no skin type, nail notes on cards', () => {
  const seed = rd('lib/demoSeed.ts');
  assert.match(seed, /for \(const g of groups\) if \(g\.items\[k\] && items\.length < count\) items\.push\(g\.items\[k\]\)/);
  assert.match(seed, /skinType: field === 'nails' \? null :/);
  assert.match(seed, /reviewBodies\(field\)/);
  const nailCards = Array.from({ length: 14 }, (_, i) => clientDetails(i, 'nails'));
  const text = JSON.stringify(nailCards);
  assert.ok(!/חומצ|עור רגיש|לנולין/.test(text), 'no skin-care notes on a nails card');
  assert.ok(/אלמונד|מילוי|אקריל/.test(text));
  assert.deepEqual(clientDetails(3), clientDetails(3, 'cosmetics'), 'cosmetics cards unchanged');
});

ok('demo: a signed-in business owner is not swapped into the demo; wipe leftovers are raised', () => {
  const route = rd('app/demo/[field]/route.ts');
  assert.match(route, /\/demo\?error=signed_in/);
  assert.ok(route.indexOf('error=signed_in') < route.indexOf('admin.auth.admin.generateLink('), 'checked before any session is minted');
  assert.match(rd('app/demo/page.tsx'), /signed_in: 'את מחוברת עכשיו לעסק שלך/);
  assert.match(rd('app/api/demo/reset/route.ts'), /raiseOpsAlert\(\{ db, source: 'demo-reset'/);
});

ok('pay page: payments off is "not open online right now", not "invalid link"', () => {
  const r = rd('app/api/grow/wallet/route.ts');
  assert.match(r, /state: 'closed', note: PAYMENTS_OFF_HE/);
  assert.match(r, /from\('grow_accounts'\)\.select\('enabled'\)/);
  assert.match(rd('lib/publicErrors.ts'), /התשלום אונליין לא פתוח כרגע אצל העסק/);
});

ok('onboarding reads HER settings row; admin shows failed charges and only blames the migration for a missing table', () => {
  assert.match(rd('app/onboarding/page.tsx'), /\.select\("id"\)\n\s+\.eq\("tenant_id", rpcTenant\)/);
  const b = rd('app/dashboard/admin/BillingAdmin.tsx');
  assert.match(b, /data-testid="billing-failing"/);
  assert.match(b, /isMissingTableError\(error\) \?/);
});

ok('copy: whole translatable sentences, ₪ next to the till amounts', () => {
  const card = rd('app/MyDayCard.jsx');
  assert.ok(!card.includes('{tr("ועוד")} {model.more}'));
  assert.match(card, /tr\("\{0\} תורים כבר הסתיימו", \[done\.length\]\)/);
  const app = rd('app/beautyos.jsx');
  assert.match(app, /<bdi>\{trv\(m\.method\)\} ₪\{m\.total\.toLocaleString\("en-US"\)\}<\/bdi>/);
  assert.ok(!app.includes('tr("כרגע רשום \\"")'));
});

console.log(`map round 3: ${n} passed`);
