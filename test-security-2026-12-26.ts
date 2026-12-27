// The skin-scan report token is bound to the browser that ran the scan.
//
// Found 2026-12-26 (security audit): the token /api/skin-scan hands back with a report was bound to the tenant and to
// the report, but not to the client it was issued to. Anyone holding a report + token (a log line, a forwarded request
// body, a shared screenshot of the network tab) could have the Kalmea WhatsApp number send that report, from any
// machine, for six hours. Now the scan route sets a random HttpOnly cookie scoped to /api/skin-scan and folds it into
// the token's MAC; /send reads the cookie and the token verifies only with it.
//
// These tests run the real signing (lib/scanToken.ts) and the real rule (lib/skinScanGuard.ts checkSendPayload), and
// read the two routes to make sure they are wired to them.
import assert from 'node:assert/strict';
import fs from 'node:fs';

process.env.SCAN_LINK_SECRET = 'test-scan-secret-not-used-anywhere-else';
const {
  signScanReport, verifyScanReport, newScanBinding, isScanBinding, bindingFromCookieHeader, scanBindingSetCookie,
  SCAN_BIND_COOKIE, REPORT_TOKEN_TTL_MS,
} = await import('./lib/scanToken.ts');
const { checkSendPayload, REPORT_OTHER_BROWSER_HE } = await import('./lib/skinScanGuard.ts');

const T1 = '11111111-1111-1111-1111-111111111111';
const report = { score: 72, skin_type: 'מעורב', concerns: ['נקבוביות במצח'], clinical_treatment: 'פילינג' };

// ── the binding itself ────────────────────────────────────────────────────────────────────────
const a = newScanBinding();
const b = newScanBinding();
assert.ok(isScanBinding(a) && isScanBinding(b), 'a fresh binding has the shape the guard accepts');
assert.notEqual(a, b, 'every browser gets its own');
for (const bad of ['', 'short', 'x'.repeat(65), 'has space in it 1234567890123', 'semi;colon1234567890123456', null, undefined, 42]) {
  assert.equal(isScanBinding(bad), false, `${JSON.stringify(bad)} is not a binding`);
}

// ── the cookie: read back exactly, and set safely ─────────────────────────────────────────────
assert.equal(bindingFromCookieHeader(`foo=1; ${SCAN_BIND_COOKIE}=${a}; bar=2`), a, 'found among other cookies');
assert.equal(bindingFromCookieHeader(`${SCAN_BIND_COOKIE}=${a}`), a);
assert.equal(bindingFromCookieHeader(''), null); assert.equal(bindingFromCookieHeader(null), null); assert.equal(bindingFromCookieHeader(undefined), null);
assert.equal(bindingFromCookieHeader(`x${SCAN_BIND_COOKIE}=${a}`), null, 'a cookie with a longer name is not ours');
assert.equal(bindingFromCookieHeader(`${SCAN_BIND_COOKIE}=bad value`), null, 'a malformed value is no binding');
{
  const c = scanBindingSetCookie(a);
  assert.ok(c.startsWith(`${SCAN_BIND_COOKIE}=${a};`));
  assert.match(c, /; HttpOnly/, 'page script (and anything injected into it) cannot read the binding');
  assert.match(c, /; Secure/); assert.match(c, /; SameSite=Strict/, 'another site cannot make the browser present it');
  assert.match(c, /; Path=\/api\/skin-scan(;|$)/, 'sent only to the scanner routes, nowhere else on the site');
  assert.match(c, new RegExp(`; Max-Age=${REPORT_TOKEN_TTL_MS / 1000}(;|$)`), 'alive exactly as long as a report token');
}

// ── the token verifies only with the browser it was issued to ─────────────────────────────────
const now = Date.now();
const token = signScanReport(T1, report, now, a);
assert.equal(verifyScanReport(T1, report, token, now, a), true, 'the issuing browser can send it');
assert.equal(verifyScanReport(T1, report, token, now, b), false, 'THE FIX: another browser cannot');
assert.equal(verifyScanReport(T1, report, token, now, ''), false, 'and neither can a request with no cookie');
assert.equal(verifyScanReport(T1, report, token, now, 'not a binding!'), false);
assert.equal(verifyScanReport(T1, report, signScanReport(T1, report, now), now, a), false,
  'an old-style unbound token is not accepted as bound (in-flight ones die within the 6h TTL; the page says to scan again)');

// ── /send's rule, end to end ──────────────────────────────────────────────────────────────────
const verify = (t: string, r: unknown, tok: string, bb: string) => verifyScanReport(t, r, tok, Date.now(), bb);
const send = (over: Record<string, unknown> = {}) =>
  checkSendPayload({ report, clientPhone: '0501234567', tenantId: T1, reportToken: token, binding: a, ...over }, verify) as any;
assert.equal(send().ok, true, 'same browser: sent');
assert.equal(send().phone, '972501234567');
{
  const v = send({ binding: null });
  assert.equal(v.ok, false); assert.equal(v.status, 403); assert.equal(v.reason, 'not_bound', 'no cookie: refused');
  assert.equal(v.error, REPORT_OTHER_BROWSER_HE, 'with words she can act on');
}
assert.equal(send({ binding: b }).reason, 'report_not_signed', 'another browser\'s cookie: refused');
assert.equal(send({ reportToken: undefined }).reason, 'report_not_signed', 'no token at all: refused as before');
assert.equal(send({ report: { ...report, score: 99 } }).reason, 'report_not_signed', 'a changed report still fails');
assert.match(REPORT_OTHER_BROWSER_HE, /[֐-׿]/, 'Hebrew copy');
assert.doesNotMatch(REPORT_OTHER_BROWSER_HE, /שגיאה|error/i, 'no system-notice tone');

// ── the routes are wired to it ───────────────────────────────────────────────────────────────
const scanRoute = fs.readFileSync('app/api/skin-scan/route.js', 'utf8');
assert.match(scanRoute, /signScanReport\(tenantId, report, Date\.now\(\), binding\)/, 'the scan route signs with the binding');
assert.match(scanRoute, /"Set-Cookie": scanBindingSetCookie\(binding\)/, 'and hands the binding to the browser');
assert.doesNotMatch(scanRoute, /reportToken: signScanReport\(tenantId, report\)\s*}/, 'the unbound signing call is gone');
const sendRoute = fs.readFileSync('app/api/skin-scan/send/route.js', 'utf8');
assert.match(sendRoute, /binding: bindingFromCookieHeader\(request\.headers\.get\("cookie"\)\)/, '/send reads the binding from the cookie, never the body');
assert.doesNotMatch(sendRoute, /binding: body\./, 'a caller cannot name its own binding in the body');

// The translations exist for the new line (the public page shows it through tr()).
for (const lang of ['en', 'ar']) {
  const table = JSON.parse(fs.readFileSync(`lib/i18n/strings/public.${lang}.json`, 'utf8'));
  assert.ok(typeof table[REPORT_OTHER_BROWSER_HE] === 'string' && table[REPORT_OTHER_BROWSER_HE].length > 10, `${lang} translation present`);
}

console.log('test-security-2026-12-26: all passed');
