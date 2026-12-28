// The beautyos.jsx side of the 2026-12-15 audit fixes (fix-queue-bot, fix-money-server, fix-public-i18n, fix-owner-i18n hand-overs).
// Source-shape checks on the real (wrapped) source: the behaviour lives in a 14k-line client component with no harness.
import assert from 'node:assert/strict';
import fs from 'node:fs';

const raw = (p: string) => (fs.readFileSync as any)(p, { encoding: 'utf8', raw: true }).replace(/\r\n/g, '\n') as string;
const app = raw('app/beautyos.jsx');
const panel = raw('app/GrowChargePanel.jsx');
const bot = raw('app/BotAddon.jsx');
let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log('ok -', name); };

ok('a moved / deleted / phoneless-cancelled appointment leaves the queue through /api/messages/supersede, then the queue reloads', () => {
  const s = app.slice(app.indexOf('const supersedeQueued = '), app.indexOf('const supersedeQueued = ') + 1400);
  assert.match(s, /fetch\("\/api\/messages\/supersede"/);
  assert.match(s, /before: \{ date: prev\.date, start_minute: prev\.start_minute \?\? null, hour: prev\.hour \?\? null, duration: prev\.duration \?\? null, client_phone: phone \}/);
  assert.match(s, /fetch\("\/api\/messages\?status=pending_manual"/);
  assert.match(app, /if\(moved&&prevAppt\)\{\s*supersedeQueued\(prevAppt,"moved"\);/);
  assert.match(app, /supersedeQueued\(rows, "deleted"\)/);
  // after the undo window only: a restored cancel keeps its reminder
  assert.match(app, /cancelSteps\.push\(async \(\) => \{ if \(!restored\) supersedeQueued\(appt, "cancelled"\); return null; \}\)/);
});

ok('credit and deposit travel with the Grow link; the till skips marking what the server consumes', () => {
  assert.match(panel, /credit: Number\(creditUsed\) > 0 \? Number\(creditUsed\) : null, deposit: Number\(depositUsed\) > 0 \? \{ used: Number\(depositUsed\) \} : null/);
  assert.match(panel, /onPaid\?\.\(p\.receipt_id, serverConsumesRef\.current\)/);
  assert.match(app, /creditUsed=\{growCreditUsed\} depositUsed=\{growDepositUsed\}/);
  assert.match(app, /onPaid=\{async\(receiptId,sc\)=>\{await applyCashierAdjustments\(String\(receiptId\),\{serverConsumes:sc\|\|null,/);
  assert.match(app, /snap\.depositUsed > 0 && snap\.appt\?\.id && !snap\.serverConsumes\?\.deposit\) growMark\("\/api\/grow\/deposit"/);
  assert.match(app, /snap\.creditUsed > 0 && snap\.client\?\.id && !snap\.serverConsumes\?\.credit\) growMark\("\/api\/grow\/credit"/);
  // "רשמי תשלום" passes no serverConsumes: both calls stay for cash
  assert.ok(!/applyCashierAdjustments\(String\(data\[0\]\.id\), \{ serverConsumes/.test(app));
});

ok('every void asks /api/grow/void-restore; a failure offers a retry', () => {
  const v = app.slice(app.indexOf('const handleVoidReceipt = async'), app.indexOf('const handleVoidReceipt = async') + 9000);
  assert.match(v, /if \(data && data\[0\]\) runVoidRestore\(receipt\.id\);/);
  const r = app.slice(app.indexOf('const runVoidRestore = '), app.indexOf('const runVoidRestore = ') + 1400);
  assert.match(r, /fetch\("\/api\/grow\/void-restore"/);
  assert.match(r, /onClick: \(\) => runVoidRestore\(receiptId\)/);
});

ok('an open Grow link (waiting or stale) makes "רשמי תשלום" ask first', () => {
  assert.match(panel, /const linkOpen = !!link && \(state === 'waiting' \|\| state === 'stale'\);/);
  assert.match(app, /if\(growLinkOpen && !growLinkOk\.current\)\{\s*askConfirm\(/);
});

ok('resuming the bot shows the amount and asks before the POST', () => {
  const b = bot.slice(bot.indexOf('async function buyResume()'));
  assert.ok(b.indexOf('window.confirm(') > -1 && b.indexOf('window.confirm(') < b.indexOf("call('POST'"));
  assert.match(b, /priceHe\(price\)/);
});

ok('Facebook campaigns, connect and events buttons are behind fbConnectEnabled()', () => {
  assert.match(app, /const FB_ON_FOR_ALL = fbConnectEnabled\(\);/);
  assert.match(app, /const FB_ON = FB_ON_FOR_ALL \|\| fbConnectVisible\(settings\);/);
  assert.match(app, /const marketingView = FB_ON \? marketingViewRaw : "posts";/);
  assert.match(app, /\{FB_ON&&\(\s*<div[^\n]*\n <p[^\n]*\{tr\("פייסבוק ואינסטגרם"\)\}/);
  assert.match(app, /\{FB_ON&&<button className="primary-btn" onClick=\{\(\)=>\{window\.location\.href="\/dashboard\/leads\/webhook-events";/);
});

ok('i18n: tour anchors, help through trv, plan copy helpers, reminder fallback in her language, no browser-locale digits', () => {
  assert.equal((app.match(/data-tour=\{item\.id==="campaigns"\?"content":item\.id\}/g) || []).length, 2);
  assert.match(app, /\{trv\(HELP_TITLE\)\}/);
  assert.match(app, /const line=String\(trv\(raw\)\);/);
  assert.ok(!/WRITE_BLOCKED_TOAST_HE|READ_ONLY_BADGE_HE|DISABLED_REASON_HE/.test(app));
  assert.match(app, /if \(getActiveLang\(\) !== "he"\) \{\s*return reminderTextFor\(/);
  assert.ok(!app.includes('.toLocaleString()'), 'no locale-less toLocaleString');
  assert.ok(!app.includes('borderRight:`3px solid ${getApptColor(a)}`'));
});

console.log(`test-beautyos-audit1215: ${n} ok`);
