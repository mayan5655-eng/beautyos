// Stage 1 (2026-12-28): one source of truth for counts, money and server-side gates.
//   * lib/apptCounts.ts: the one rule for "how many appointments" (Today, Insights, goals, the six-month chart).
//   * Every AI call goes through the metered, capped wrappers (lib/ai/usage.ts trackedCreate/trackedStream, or
//     checkAiAllowance for images): a route cannot spend outside the monthly ceiling by calling the SDK directly.
//   * Feature switches are enforced by the routes, not only by the screen (content plan items, the skin scanner).
//   * Money: a voucher redemption is never income twice (the till subtracts it; the export sums the receipts once).
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { isBookedVisit, countBooked, bookedInMonth, ymOf } from './lib/apptCounts.ts';
import { accountantSheets } from './lib/accountantPack.js';
import { incomeTotals } from './lib/incomePeriod.js';
import { monthSummary } from './lib/till.ts';
import { vatRateForYear } from './lib/monthlyFullLoad.ts';
import { skinScanVisible, contentPlanVisible } from './lib/featureFlags.ts';

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };
// The raw source (scripts/test-source-view.mjs would otherwise give the Hebrew view of app/ files).
const read = (p: string) => readFileSync(p, { encoding: 'utf8', raw: true } as never) as unknown as string;

// ── counts ─────────────────────────────────────────────────────────────────
ok('a booked visit is a client appointment that was not cancelled', () => {
  assert.equal(isBookedVisit({ confirmation_status: 'confirmed' }), true);
  assert.equal(isBookedVisit({ confirmation_status: null }), true, 'pending counts');
  assert.equal(isBookedVisit({ confirmation_status: 'no_show' }), true, 'a no-show held the slot');
  assert.equal(isBookedVisit({ confirmation_status: 'cancelled' }), false);
  assert.equal(isBookedVisit({ kind: 'personal', confirmation_status: 'confirmed' }), false, 'her accountant is not a client');
  assert.equal(isBookedVisit(null), false);
});

ok('countBooked over a mixed day', () => {
  const day = [{}, { confirmation_status: 'cancelled' }, { kind: 'personal' }, { confirmation_status: 'confirmed' }, null];
  assert.equal(countBooked(day), 2);
  assert.equal(countBooked([]), 0);
  assert.equal(countBooked(null), 0);
});

ok('the month is read from the date digits, never through a UTC Date', () => {
  assert.deepEqual(ymOf('2026-12-01'), { year: 2026, month: 11 });
  assert.equal(ymOf(''), null);
  assert.equal(ymOf('01/12/2026'), null);
  const list = [{ date: '2026-12-01' }, { date: '2026-11-30' }, { date: '2026-12-31', confirmation_status: 'cancelled' }, { date: '2026-12-15', kind: 'personal' }];
  assert.deepEqual(bookedInMonth(list, 11, 2026).map((a) => a.date), ['2026-12-01']);
});

ok('the dashboard counts through the one rule (no raw .length on the counted lists)', () => {
  const src = read('app/beautyos.jsx');
  assert.match(src, /const thisMonthAppts = useMemo\(\(\) => bookedInMonth\(clientAppts/);
  assert.match(src, /label:tr\("תורים השבוע"\),value:weekBooked/);
  assert.match(src, /\{tr\("היום \("\)\}\{todayBooked\}\)/);
  assert.match(src, /\{tr\("מחר \("\)\}\{tomorrowBooked\}\)/);
  assert.match(src, /const appts=bookedInMonth\(appointments,m,y\);/);
  assert.doesNotMatch(src, /thisMonthAppts\.filter\(a=>a\.confirmation_status!=="cancelled"\)/);
});

// ── money ──────────────────────────────────────────────────────────────────
ok('VAT: 18% from 2025, 17% before; exempt carves out nothing', () => {
  assert.equal(vatRateForYear(2026), 0.18);
  assert.equal(vatRateForYear(2024), 0.17);
  const t = incomeTotals([1180], 'licensed', 0.18);
  assert.equal(Math.round(t.net * 100) / 100, 1000);
  assert.equal(Math.round(t.vatDue * 100) / 100, 180);
  assert.deepEqual(incomeTotals([1180], 'exempt', 0.18), { gross: 1180, net: 1180, vatDue: 0, count: 1 });
});

ok('a voucher sold then redeemed is income once, in the screen and in the accountant file', () => {
  // Sale: 300 in advance. Visit: 400 treatment, 300 paid by the voucher, 100 in cash -> the visit's receipt is 100.
  const receipts = [
    { id: 'a', created_at: '2026-12-02T09:00:00Z', amount: 300, service: 'שובר מתנה', payment_method: 'אשראי' },
    { id: 'b', created_at: '2026-12-10T09:00:00Z', amount: 100, service: 'טיפול פנים', payment_method: 'מזומן', note: 'שובר K7M4-X9Q2: 300 ₪' },
  ];
  const month = monthSummary(receipts, 11, 2026);
  assert.equal(month.total, 400, 'what she actually took: 300 + 100, not 700');
  const sheets = accountantSheets({ businessName: 'x', statusLabel: 'פטור', rangeLabel: 'דצמבר', status: 'exempt', totals: incomeTotals(receipts.map((r) => r.amount), 'exempt', 0.18), expensesTotal: 0, inputVat: 0, receipts, expenses: [] });
  const rows = sheets.receipts.slice(1);
  assert.equal(rows.length, 2);
  assert.equal(rows.reduce((s, r) => s + Number(r[4]), 0), 400);
  assert.equal(sheets.summary.find((r) => String(r[0]).startsWith('מחזור'))?.[1], 400);
});

ok('the till takes the voucher off what the client pays (so the receipt is never the full price)', () => {
  const src = read('app/beautyos.jsx');
  assert.match(src, /const cashierTotal = Math\.max\(0, Math\.round\(\(cashierSubtotal - cashierDiscountIls - packageCredit - growDepositUsed - growCreditUsed - voucherUsed\) \* 100\) \/ 100\);/);
});

// ── AI spend: only through the capped wrappers ─────────────────────────────
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|js|jsx|mjs)$/.test(name)) out.push(p);
  }
  return out;
}
const SERVER_FILES = [...walk('app'), ...walk('lib')];

ok('no direct model call outside lib/ai/usage.ts (every call is metered and capped)', () => {
  const offenders = SERVER_FILES.filter((p) => p !== join('lib', 'ai', 'usage.ts') && /\.messages\.(create|stream)\(/.test(read(p)));
  assert.deepEqual(offenders, []);
});

ok('the image endpoint is only called behind checkAiAllowance', () => {
  const callers = SERVER_FILES.filter((p) => read(p).includes('api.openai.com'));
  assert.ok(callers.length >= 1);
  for (const p of callers) assert.match(read(p), /checkAiAllowance\(/, p);
});

// ── feature switches, enforced by the routes ──────────────────────────────
ok('content plan items refuse when content_plan is off', () => {
  const src = read('app/api/content/items/route.ts');
  assert.match(src, /contentPlanVisible\(settings as never\)/);
  assert.equal((src.match(/const off = await contentPlanOff\(/g) || []).length, 2, 'PATCH and POST');
  assert.equal(contentPlanVisible({ automations: {} }, ''), false); // env passed: Vercel builds with CONTENT_PLAN_ENABLED=1
  assert.equal(contentPlanVisible({ automations: { feature_flags: { content_plan: true } } }), true);
});

ok('the skin scanner and its link refuse when the scanner is off', () => {
  assert.match(read('app/api/skin-scan/route.js'), /if \(ok && !skinScanVisible\(settings\)\)/);
  assert.match(read('app/api/skin-scan/link/route.js'), /if \(flags\.ok && !skinScanVisible\(flags\.settings\)\)/);
  assert.equal(skinScanVisible({ automations: { feature_flags: { skin_scan: false } }, business_fields: ['cosmetics'] }), false);
  assert.equal(skinScanVisible({ business_fields: ['nails'] }), false);
  assert.equal(skinScanVisible({ business_fields: ['cosmetics'] }), true);
});

console.log(`\n${n} passed`);
