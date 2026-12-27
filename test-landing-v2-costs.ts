// The new homepage's cost table (owner, 2026-12-27: bring it back with lower ranges). The totals are summed in code, and
// the rows add up to what the test expects, so a changed row is a deliberate change here too.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const v2 = readFileSync('app/landing/LandingV2.jsx', 'utf8');
const block = v2.slice(v2.indexOf('const COST_ROWS_V2'), v2.indexOf('const COST_LOW_V2'));
const rows = [...block.matchAll(/low: (\d+), high: (\d+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
assert.equal(rows.length, 5, 'five rows');
assert.equal(rows.reduce((t, r) => t + r[0], 0), 1231, 'lows add up to 1,231');
assert.equal(rows.reduce((t, r) => t + r[1], 0), 2739, 'highs add up to 2,739');
assert.match(v2, /totalLow=\{COST_LOW_V2\} totalHigh=\{COST_HIGH_V2\}/, 'the table gets the summed totals, not typed numbers');
assert.match(v2, /הסכומים הם הערכה לפי מחירי שוק/, 'says the sums are an estimate');
console.log('5 checks passed');
