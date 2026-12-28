// Map 2026-12-28, round 2: privacy, money and server-side flags.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkScanConsent } from './lib/skinScanGuard.ts';
import { settingsToggleTabs } from './lib/featureFlags.ts';
import { suppressedPhoneKeys } from './lib/suppressedPhones.ts';
import { suppressionHash } from './lib/clientData.ts';

const rd = (p: string) => readFileSync(p, { encoding: 'utf8', raw: true } as never) as unknown as string;
let n = 0;
const ok = async (name: string, fn: () => void | Promise<void>) => { await fn(); n++; console.log('ok -', name); };

await ok('skin scan: consent and 18+ are required by the server; the public page and the app send them', () => {
  assert.equal(checkScanConsent({}).ok, false);
  assert.equal(checkScanConsent({ consent: true }).ok, false);
  assert.equal(checkScanConsent({ consent: 'true', adult: true }).ok, false, 'only a real true counts');
  assert.equal(checkScanConsent({ consent: true, adult: true }).ok, true);
  const route = rd('app/api/skin-scan/route.js');
  assert.match(route, /checkScanConsent\(/);
  assert.match(route, /skinScanVisible\(st\)/, 'a business whose scanner is off is refused');
  assert.match(route, /"skin-scan\/retry"/, 'the retry does not use a second scan from her quota');
  assert.match(rd('app/skin-scan/page.jsx'), /consent: photoConsent === true, adult: isAdult === true/);
  assert.match(rd('app/api/skin-scan/link/route.js'), /skinScanVisible\(st\)/);
});

await ok('skin scan in the app: a consent step first; the photo is uploaded only when she ticks "keep"', () => {
  const app = rd('app/beautyos.jsx');
  assert.match(app, /data-testid="skin-scan-consent"/);
  assert.match(app, /disabled=\{!scanAgree\|\|scanLoading\}/, 'no photo can be chosen before the required tick');
  assert.match(app, /if \(tid && keepPhoto\) \{/);
  assert.match(app, /consent: \{ at: new Date\(\)\.toISOString\(\), scan: true, adult: true, photo_kept: !!imageUrl \}/);
  assert.match(app, /consent: true, adult: true \}\)/);
});

await ok('auto-publish: un-approving always cancels; the runner re-checks her switch per job', () => {
  const items = rd('app/api/content/items/route.ts');
  assert.match(items, /else if \(patch\.status === 'planned' \|\| patch\.status === 'skipped' \|\| patch\.status === 'posted'\) \{\n\s+await cancelJobs/);
  const pub = rd('lib/content/publisher.ts');
  assert.match(pub, /contentPublishVisible\(st\.data as never\)/);
  assert.match(pub, /error_text: 'publishing switched off'/);
});

await ok('server-side flags: Facebook connect, voice, groups without a tenant, community toggle', () => {
  const start = rd('app/api/facebook/oauth/start/route.ts');
  assert.match(start, /connectAllowed\(supabase/);
  assert.match(start, /fbConnectVisible\(settings as never\) \|\| \(publish && contentPublishVisible/);
  assert.match(rd('app/api/voice-intent/route.ts'), /!voiceBookingVisible\(st as never\)/);
  assert.match(rd('app/api/marketing/groups/route.ts'), /if \(!tenantId\) return NextResponse\.json\(\{ success: false, error: 'לא זוהה עסק' \}, \{ status: 403 \}\)/);
  assert.match(rd('app/api/marketing/reel/route.ts'), /callSite: correction \? 'marketing\/reel\/retry' : 'marketing\/reel'/);
  assert.ok(!settingsToggleTabs({}).includes('community'));
});

await ok('a marketing "הסר" does not stop reminders; it does stop bulk messages and slot offers (hashed record too)', async () => {
  const auto = rd('lib/waCloud/auto.ts');
  assert.ok(!/marketing_suppressions/.test(auto.split('export async function isAutoOptedOut')[1].split('export async function recordAutoOptOut')[0].replace(/\/\/.*$/gm, '')));
  assert.match(rd('app/api/leads/send-bulk/route.js'), /readAllRows\(admin, "marketing_suppressions"/);
  assert.match(rd('lib/waitlistOffers.js'), /suppressedPhoneKeys\(db, tenantId/);
  assert.match(rd('app/api/slots/offer/route.js'), /suppressedPhoneKeys\(admin, tenantId/);

  const T = 't1';
  const rows = [{ tenant_id: T, phone_hash: suppressionHash(T, '972521234567') }];
  const fake = (err: unknown = null) => ({ from: () => { const q: any = { select: () => q, eq: () => q, in: () => Promise.resolve({ data: rows, error: err }), limit: () => Promise.resolve({ data: rows, error: err }) }; return q; } });
  const got = await suppressedPhoneKeys(fake(), T, ['052-1234567', '0547654321']);
  assert.deepEqual([...(got || [])], ['521234567']);
  assert.equal(await suppressedPhoneKeys(fake({ message: 'boom' }), T, ['0521234567']), null, 'unreadable = send nothing');
  assert.deepEqual([...(await suppressedPhoneKeys(fake({ code: '42P01', message: 'relation "marketing_suppressions" does not exist' }), T, ['0521234567']))!], [], 'no table yet = nobody');
});

await ok('the accountant file name says which period it is', () => {
  assert.match(rd('app/beautyos.jsx'), /"-annual":taxPeriodMode==="monthly"\?"-month-"/);
});

console.log(`map round 2: ${n} passed`);
