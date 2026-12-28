// "המודעות שלי" (Content > Facebook campaigns, read only): what counts as an enquiry, how a blocked ad account and an
// expired token are told apart, the up-to-three tips, the log line that must never carry a token, and the disconnect
// that removes HER connections only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readInsightsRow, accountProblem, graphErrorKind, metaLogLine } from './lib/facebook/insights.js';
import { adviceFor, presetDays, MAX_TIPS, type AdviceCampaign } from './lib/facebook/adAdvice.ts';
import { disconnectTenantFacebook } from './lib/facebook/userData.ts';

let n = 0;
const ok = async (name: string, fn: () => void | Promise<void>) => { await fn(); n++; console.log('ok -', name); };
const src = (f: string) => fs.readFileSync(f, 'utf8');

await ok('a WhatsApp conversation counts as an enquiry, next to form leads, each type once', () => {
  const r = readInsightsRow({
    spend: '120.5', impressions: '4000', clicks: '80', reach: '1500', frequency: '2.666',
    actions: [
      { action_type: 'lead', value: '3' },
      { action_type: 'onsite_conversion.lead_grouped', value: '3' }, // the same leads again: not added twice
      { action_type: 'onsite_conversion.messaging_conversation_started_7d', value: '5' },
    ],
  });
  assert.deepEqual(r, { spend: 120.5, leads: 3, chats: 5, impressions: 4000, clicks: 80, reach: 1500, frequency: 2.7 });
  assert.deepEqual(readInsightsRow(null), { spend: 0, leads: 0, chats: 0, impressions: 0, clicks: 0, reach: 0, frequency: 0 });
});

await ok('the ad account status becomes one plain word, or null when it can run ads', () => {
  assert.equal(accountProblem({ account_status: 1 }), null);
  assert.equal(accountProblem({ account_status: 2 }), 'disabled');
  assert.equal(accountProblem({ account_status: 3 }), 'unpaid');
  assert.equal(accountProblem({ account_status: 7 }), 'review');
  assert.equal(accountProblem({ account_status: 101 }), 'closed');
  assert.equal(accountProblem({ account_status: 999 }), 'disabled', 'an unknown status is not shown as fine');
  assert.equal(accountProblem({}), null);
});

await ok('an expired token, a missing permission and a rate limit are told apart', () => {
  assert.equal(graphErrorKind({ fbError: { code: 190 } }), 'token_expired');
  assert.equal(graphErrorKind({ fbError: { code: 200 } }), 'no_permission');
  assert.equal(graphErrorKind({ fbError: { code: 10 } }), 'no_permission');
  assert.equal(graphErrorKind({ fbError: { code: 17 } }), 'rate_limited');
  assert.equal(graphErrorKind({ fbError: { code: 2 } }), 'other');
  assert.equal(graphErrorKind(new Error('network')), 'other');
});

await ok('the log line has the path, status and time, and never the token', () => {
  const line = metaLogLine('act_123/insights?access_token=EAAB-SECRET', 400, 87, { code: 190, error_subcode: 463, message: 'token EAAB-SECRET expired' });
  assert.equal(line, '[meta] GET act_123/insights 400 87ms code=190/463');
  assert.doesNotMatch(line, /SECRET|access_token/);
  // and fbGet itself logs through it, with the path it was given (the token goes in the query, never in the path)
  const s = src('lib/facebook/insights.js');
  assert.match(s, /console\.log\(metaLogLine\(path, res\.status/);
  assert.doesNotMatch(s, /console\.\w+\([^)]*url\.toString\(\)/, 'the full URL (with the token) is never logged');
});

const camp = (o: Partial<AdviceCampaign>): AdviceCampaign => ({ id: 'c', name: 'קמפיין', effectiveStatus: 'ACTIVE', spend: 0, contacts: 0, dailyBudget: null, frequency: 1, ...o });

await ok('a tip needs a week of data', () => {
  const c = [camp({ id: 'a', spend: 300, contacts: 0 })];
  assert.equal(adviceFor(c, 1).length, 0, 'not from one day');
  assert.equal(adviceFor(c, 7)[0].kind, 'no_contacts');
  assert.equal(presetDays('last_7d'), 7);
  assert.equal(presetDays('today'), 0);
  assert.equal(presetDays('last_month'), 28);
});

await ok('the tips: no enquiries, a tired audience, a budget that runs out with enquiries', () => {
  const tips = adviceFor([
    camp({ id: 'quiet', name: 'שקט', spend: 150, contacts: 0 }),
    camp({ id: 'tired', name: 'עייף', spend: 200, contacts: 4, frequency: 4.26 }),
    camp({ id: 'capped', name: 'מוגבל', spend: 279, contacts: 9, dailyBudget: 40 }),
    camp({ id: 'fine', name: 'בסדר', spend: 100, contacts: 5, dailyBudget: 40 }),
  ], 7);
  assert.deepEqual(tips.map((t) => [t.kind, t.campaignId, t.amount]), [
    ['no_contacts', 'quiet', 150],
    ['audience_tired', 'tired', 4.3],
    ['budget_capped', 'capped', 40],
  ]);
});

await ok('never more than three tips, one per campaign, and none for a paused campaign or a small spend', () => {
  const many = Array.from({ length: 6 }, (_, i) => camp({ id: `q${i}`, spend: 100 + i, contacts: 0, frequency: 5 }));
  const tips = adviceFor(many, 30);
  assert.equal(tips.length, MAX_TIPS);
  assert.equal(new Set(tips.map((t) => t.campaignId)).size, tips.length);
  assert.equal(adviceFor([camp({ spend: 500, contacts: 0, effectiveStatus: 'PAUSED' })], 7).length, 0);
  assert.equal(adviceFor([camp({ spend: 40, contacts: 0 })], 7).length, 0, 'a test spend is not a verdict');
});

await ok('disconnect removes only HER business rows', async () => {
  const rows = [{ id: 1, tenant_id: 'A' }, { id: 2, tenant_id: 'A' }, { id: 3, tenant_id: 'B' }];
  const db = {
    from: (t: string) => {
      assert.equal(t, 'facebook_pages');
      return { delete: () => ({ eq: (col: string, val: string) => ({ select: async () => {
        assert.equal(col, 'tenant_id');
        const gone = rows.filter((r) => r.tenant_id === val);
        for (const g of gone) rows.splice(rows.indexOf(g), 1);
        return { data: gone, error: null };
      } }) }) };
    },
  };
  assert.deepEqual(await disconnectTenantFacebook(db, 'A'), { removed: 2 });
  assert.deepEqual(rows, [{ id: 3, tenant_id: 'B' }]);
  await assert.rejects(() => disconnectTenantFacebook(db, ''), /no tenant/);
});

await ok('the route reads only: an ad account id is used only when it is one of hers, and no write call exists', () => {
  const r = src('app/api/marketing/campaigns/route.js');
  assert.match(r, /adAccounts\.find\(\(a\) => String\(a\.account_id\) === wanted\) \|\| adAccounts\[0\]/);
  assert.ok(r.includes('url.searchParams.get("datePreset") || "last_7d"'), 'seven days by default');
  assert.doesNotMatch(src('lib/facebook/insights.js'), /method:\s*["']POST|method:\s*["']DELETE/, 'insights never writes to Meta');
  const d = src('app/api/facebook/disconnect/route.ts');
  assert.match(d, /callerTenantId\(session\)/);
  assert.doesNotMatch(d, /request\.json\(\)/, 'the tenant never comes from the body');
});

await ok('the screen: a reconnect button for the errors that need one, and the disconnect only behind the flag', () => {
  const s = src('app/beautyos.jsx');
  assert.match(s, /\["token_expired","needs_permission","not_connected","no_ad_account"\]\.includes\(fbErrorCode\)/);
  assert.match(s, /data-testid="fb-disconnect"/);
  const box = s.slice(s.indexOf('{FB_ON&&(\n <div style={{border:"1px solid var(--line-2)"'), s.indexOf('data-testid="fb-disconnect"'));
  assert.ok(box.length > 0 && box.length < 6000, 'the disconnect button sits inside the FB_ON settings box');
});

console.log(`my ads: ${n} ok`);
