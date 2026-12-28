#!/usr/bin/env node
// e2e/run.mjs - real browser tests of the public side of Kalmea, the way a client uses it.
//
//   node e2e/run.mjs [baseUrl]            default http://localhost:3123  (npm run e2e -- <baseUrl>)
//   E2E_ONLY=<substring>                  run only tests whose name contains it
//   E2E_RETRIES=<n>                       retries per test (default 1; a pass on retry is printed as such, never hidden)
//   E2E_FULL_ASSETS=1                     also load images/fonts/media (aborted by default, see e2e/harness.mjs)
//   E2E_HEADED=1                          show the browser
//
// Exit code 1 when any test fails. A failing test leaves a full-page screenshot in e2e/out/ (gitignored).
//
// What this is NOT: part of `npm test`. It needs a running server (a local `next start`, a Vercel preview, or production) and
// a Chromium; the root test-*.ts files stay the fast, offline gate.
//
// SAFETY (details in e2e/harness.mjs and e2e/mocks.mjs): only the demo cosmetics tenant is opened; every write the page makes is
// either answered by a mock in the test or refused by the network guard, which fails the test. No booking, cancel, move,
// WhatsApp, SMS or push can come out of a run, so it is safe against production.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlaywright, openPage } from './harness.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(here, 'out');
const SPECS = ['landing', 'business-page', 'booking-flow', 'manage-link'];

const base = (process.argv[2] || process.env.E2E_BASE || 'http://localhost:3123').replace(/\/+$/, '');
const only = process.env.E2E_ONLY || '';
const retries = Number.isFinite(Number(process.env.E2E_RETRIES)) ? Number(process.env.E2E_RETRIES) : 1;
const slug = (s) => s.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 80).toLowerCase();

const { chromium } = loadPlaywright();
fs.mkdirSync(OUT, { recursive: true });

const all = [];
for (const s of SPECS) {
  const mod = await import(`./specs/${s}.mjs`);
  for (const t of mod.tests) all.push({ ...t, spec: s });
}
const selected = all.filter((t) => !only || t.name.includes(only));

console.log(`e2e: ${selected.length} tests against ${base}`);
const browser = await chromium.launch({ headless: process.env.E2E_HEADED !== '1' });
const results = [];

for (const test of selected) {
  let attempt = 0;
  let outcome;
  while (attempt <= retries) {
    const opened = [];
    const open = async (opts) => { const t = await openPage(browser, base, opts); opened.push(t); return t; };
    const t0 = Date.now();
    let error = null;
    try {
      await test.run({ open, base });
      for (const t of opened) {
        if (t.unsafe.length) throw new Error(`network guard refused:\n      ${t.unsafe.join('\n      ')}`);
        if (t.problems.length) throw new Error(`page problems:\n      ${t.problems.join('\n      ')}`);
      }
    } catch (e) {
      error = e;
      for (const [i, t] of opened.entries()) {
        const file = path.join(OUT, `${slug(test.spec + ' ' + test.name)}${opened.length > 1 ? '-' + i : ''}-try${attempt}.png`);
        await t.page.screenshot({ path: file, fullPage: true }).catch(() => {});
        error.shots = [...(error.shots || []), path.relative(process.cwd(), file)];
        if (t.unsafe.length && !String(e.message).includes('network guard')) error.message += `\n      network guard refused: ${t.unsafe.join('; ')}`;
        if (t.problems.length && !String(e.message).includes('page problems')) error.message += `\n      page problems: ${t.problems.join('; ')}`;
      }
    }
    const warnings = opened.flatMap((t) => t.warnings);
    for (const t of opened) await t.close().catch(() => {});
    outcome = { name: test.name, ms: Date.now() - t0, error, attempt, warnings };
    if (!error) break;
    attempt++;
    if (attempt <= retries) console.log(`  retry  ${test.name}: ${String(error.message).split('\n')[0]}`);
  }
  results.push(outcome);
  const tag = outcome.error ? 'FAIL' : outcome.attempt ? 'PASS (on retry)' : 'PASS';
  console.log(`${tag.padEnd(16)}${test.name}  (${outcome.ms}ms)`);
  if (outcome.error) {
    console.log(`      ${String(outcome.error.message)}`);
    for (const s of outcome.error.shots || []) console.log(`      screenshot: ${s}`);
  }
  for (const w of [...new Set(outcome.warnings)]) console.log(`      warn: ${w}`);
}

await browser.close();
const failed = results.filter((r) => r.error);
const flaky = results.filter((r) => !r.error && r.attempt);
console.log(`\ne2e: ${results.length - failed.length} passed, ${failed.length} failed${flaky.length ? `, ${flaky.length} passed only on retry` : ''} (${base})`);
process.exit(failed.length ? 1 : 0);
