// Owner decisions of 2026-12-15 (the feature review of 2026-12-03, "Decisions for you" 1-11 and 13).
// Each one simplifies a screen without removing a capability. Source and logic checks, so a later edit cannot quietly undo them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { screenFromSearch } from './lib/screenLink.ts';
import { HOME_ORDER } from './lib/homeOrder.ts';
import { pickBanner, bannerBlocked, withWant, BANNER_PRIORITY } from './lib/accountBanner.ts';
import { cancelSummary } from './lib/cancelSummary.ts';
import { SERVICE_BUFFER_LABEL_HE, SERVICE_BUFFER_PENDING_HE } from './lib/serviceBuffer.ts';
import { importApp, renderApp, between, buttonsOf, textOf } from './testkit/render.mjs';
import { LEAD_STATUS_KEYS, LEAD_STATUS_LABELS, normalizeLeadStatus, storedStatusesFor, normalizeLeadRow } from './lib/leads/statuses.ts';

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

// ── 2. Home: one fixed order, one money card ──
ok('2. the home order is written once and runs question, next client, day, money, then the rest', () => {
  const o = HOME_ORDER;
  assert.ok(o.greeting < o.start && o.start < o.question && o.question < o.nextClient && o.nextClient < o.day && o.day < o.money);
  assert.ok(o.money < o.setup && o.setup < o.suggest && o.suggest < o.shortcuts && o.shortcuts < o.marketing && o.marketing < o.rest);
  const home = app.slice(app.indexOf('{!tillOnly&&activeTab==="dashboard"&&(<div className="today-stack"'), app.indexOf('{activeTab==="insights"&&!historyReady'));
  assert.doesNotMatch(home, /order:\d/, 'no card on the full home screen picks a number of its own');
});
ok('2. the four money cards are sections of one card', () => {
  const i = app.indexOf('data-testid="home-money"');
  const card = app.slice(i, app.indexOf('</section>', i));
  for (const part of ['data-testid="home-money-today"', '<MonthlyReportCard embedded ', '<GoalsCard embedded ', '<MonthValueCard embedded ']) assert.ok(card.includes(part), part);
  assert.equal(app.split('<GoalsCard ').length - 1, 1);
  assert.equal(app.split('<MonthValueCard ').length - 1, 1);
  assert.match(app, /\.home-money:empty\{display:none\}/);
  for (const f of ['app/GoalsCard.jsx', 'app/MonthValueCard.jsx', 'app/MonthlyReportCard.jsx']) assert.match(readFileSync(f, 'utf8'), /embedded = false/);
});

// ── 3. At most one account banner ──
ok('3. the most urgent banner wins; the others wait', () => {
  assert.equal(pickBanner({}), null);
  assert.equal(pickBanner(null), null);
  assert.equal(pickBanner({ trialLine: true, feedback: true, bookCountdown: true, trialNudge: true, billing: true }), 'billing');
  assert.equal(pickBanner({ trialLine: true, feedback: true, bookCountdown: true, trialNudge: true }), 'trialNudge');
  assert.equal(pickBanner({ trialLine: true, feedback: true, bookCountdown: true }), 'bookCountdown');
  assert.equal(pickBanner({ trialLine: true, feedback: true }), 'feedback');
  assert.equal(pickBanner({ trialLine: true }), 'trialLine');
  assert.equal(pickBanner({ billing: true, feedbackActive: true }), 'feedbackActive', 'a form she is filling is never pulled away');
  const w = { billing: true, trialNudge: true, feedback: true, trialLine: true };
  assert.equal(bannerBlocked(w, 'billing'), false);
  for (const k of ['trialNudge', 'bookCountdown', 'trialLine'] as const) assert.equal(bannerBlocked(w, k), true, k);
  assert.equal(bannerBlocked(w, 'feedback', 'feedbackActive'), true);
  assert.equal(bannerBlocked({ feedback: true }, 'feedback', 'feedbackActive'), false);
  assert.equal(bannerBlocked({}, 'trialLine'), false, 'nothing reported yet: nothing blocked');
  const a = { billing: true };
  assert.equal(withWant(a, 'billing', true), a, 'no change, same object');
  assert.deepEqual(withWant(a, 'feedback', true), { billing: true, feedback: true });
  assert.deepEqual([...BANNER_PRIORITY], ['feedbackActive', 'billing', 'trialNudge', 'bookCountdown', 'feedback', 'trialLine']);
});
ok('3. every account banner reports to the one slot and steps aside when blocked', () => {
  for (const [tag, props] of [
    ['BillingNotices', 'onWant={reportBanner} blockCard={bannerBlocked(bannerWants,"billing")} blockLine={bannerBlocked(bannerWants,"trialLine")}/>'],
    ['TrialNudge', 'onWant={reportBanner} blocked={bannerBlocked(bannerWants,"trialNudge")}/>'],
    ['BookCountdownCard', 'onWant={reportBanner} blocked={bannerBlocked(bannerWants,"bookCountdown")}/>'],
    ['FeedbackBanner', 'onWant={reportBanner} blocked={bannerBlocked(bannerWants,"feedback","feedbackActive")}/>'],
  ]) {
    const m = app.match(new RegExp(`<${tag} [^\\n]*/>`));
    assert.ok(m && m[0].endsWith(props), tag);
  }
  const src = (f: string) => readFileSync(f, 'utf8');
  assert.match(src('app/TrialNudge.jsx'), /onWant\?\.\("trialNudge", wants\)[\s\S]*if \(!wants \|\| blocked\) return null;/);
  assert.match(src('app/BookCountdownCard.jsx'), /onWant\?\.\("bookCountdown", wants\)[\s\S]*if \(!wants \|\| blocked\) return null;/);
  assert.match(src('app/FeedbackBanner.jsx'), /const suppress = suppressOwn \|\| blocked;/);
  assert.match(src('app/BillingNotices.jsx'), /onWant\?\.\('billing', wantsCard\); onWant\?\.\('trialLine', wantsLine\);/);
});

// ── 4. Appointment edit sheet: one main action + "עוד פעולות" ──
ok('4. the edit sheet shows one main action; the rest sit under "עוד פעולות"; nothing under Save', () => {
  const i = app.indexOf('data-testid="appt-edit-actions"');
  const top = app.slice(i, app.indexOf('data-testid="appt-more-actions"', i));
  const more = app.slice(app.indexOf('data-testid="appt-more-actions"', i), app.indexOf('{editingAppointmentId&&<HoldBadge', i));
  assert.match(top, /data-testid="appt-more" aria-expanded=\{moreOpen\} onClick=\{\(\)=>setApptMoreFor\(moreOpen\?null:cur\.id\)\}/);
  for (const s of ['sendReminderToClient(cur)', 'setSelectedClient(cl)', 'handleDelete(cur)', 'handleStartTreatment(cur)', 'markNoShow(cur)']) {
    assert.ok(!top.includes(s), `${s} not up front`);
    assert.ok(more.includes(s), `${s} under more`);
  }
  assert.ok(top.includes('handleFinishTreatment(cur)') && top.includes('handleOpenCashier(cur)'), 'the main action');
  assert.ok(more.includes('handleOpenCashier(cur)'), 'payment stays reachable while the timer runs');
  const sheetEnd = app.indexOf('</Sheet>', app.indexOf('<button onClick={handleSave}'));
  const underSave = app.slice(app.indexOf('<button onClick={handleSave}'), sheetEnd);
  assert.doesNotMatch(underSave, /handleStartTreatment|markNoShow/);
});

// ── 5. After a cancellation: one summary message ──
ok('5. the steps after a cancel are gathered into one message', () => {
  assert.equal(cancelSummary([]), null);
  assert.equal(cancelSummary([null, undefined, { text: '  ' }]), null, 'nothing to say: no message at all');
  assert.deepEqual(cancelSummary([{ text: 'הודעה על הביטול יצאה לדנה מהמספר המרכזי', kind: 'success' }]), { text: 'הודעה על הביטול יצאה לדנה מהמספר המרכזי.', kind: 'success' });
  const s = cancelSummary([
    { text: 'הודעה לדנה על הביטול מחכה ב"הודעות מוכנות לשליחה"', kind: 'info' },
    null,
    { text: 'הצענו את התור שהתפנה לשירה. הראשונה שתלחץ מקבלת אותו.', kind: 'success' },
  ])!;
  assert.equal(s.kind, 'info');
  assert.equal(s.text, 'הודעה לדנה על הביטול מחכה ב"הודעות מוכנות לשליחה". הצענו את התור שהתפנה לשירה. הראשונה שתלחץ מקבלת אותו.');
  assert.equal(cancelSummary([{ text: 'א', kind: 'success' }, { text: 'ב', kind: 'error' }])!.kind, 'error', 'a failure is never hidden by a success');
});
ok('5. handleDelete: the undo toast right away, then exactly one toast for every later step', () => {
  const i = app.indexOf('  const handleDelete = (appt) => {');
  const fn = app.slice(i, app.indexOf('  const handleSendConfirmation', i));
  assert.equal((fn.match(/\btoast\(/g) || []).length, 3, 'undo toast, the restored toast, and the one summary');
  assert.match(fn, /toast\("התור בוטל", "success", \{ label: "החזרה", onClick: restore \}\);/);
  assert.match(fn, /const lines = await Promise\.all\(cancelSteps\.map\(step => step\(\)\.catch\(\(\) => null\)\)\);\s*const summary = cancelSummary\(lines\);\s*if \(summary\) toast\(summary\.text, summary\.kind\);/);
  assert.equal((fn.match(/setTimeout\(/g) || []).length, 1, 'one timer after the undo window');
  const gf = app.slice(app.indexOf('  const triggerGapFill = async (appt) => {'), app.indexOf('// ── SOFT CANCEL'));
  assert.doesNotMatch(gf, /\btoast\(/);
});

// ── 6. The buffer is "זמן בין טיפולים"; "הפסקה" keeps only its other meanings ──
ok('6. the buffer between treatments is never called "הפסקה"; the lunch break and the business pause still are', () => {
  assert.equal(SERVICE_BUFFER_LABEL_HE, 'זמן בין טיפולים (דקות)');
  assert.doesNotMatch(SERVICE_BUFFER_PENDING_HE, /הפסקה/);
  assert.match(app, /data-testid="service-buffer"[^]*?<span style=\{\{flex:1,minWidth:0\}\}>זמן בין טיפולים \(דקות\)<\/span>/);
  assert.match(app, /<span>זמן בין טיפולים<\/span>\s*<select aria-label="זמן בין טיפולים" data-testid="business-buffer"/);
  assert.doesNotMatch(app, /זמן הפסקה אחרי|זמן ההפסקה הכללי/);
  assert.match(app, /"הפסקה שלי"|>הפסקה שלי</, 'her lunch break keeps its name');
});

// ── 7. One name for clients who stopped coming: "מזמן לא הגיעו" ──
ok('7. the owner screens call them "מזמן לא הגיעו" everywhere, and the pill follows her own winback days', () => {
  const owner = [app, readFileSync('app/dashboard/monthly/MonthlyScreen.tsx', 'utf8'), readFileSync('app/LapsedClientsModal.jsx', 'utf8')].join('\n');
  for (const old of ['רדומה ·', 'לקוחות רדומות', 'הלקוחות הרדומות', 'לא ביקרה {0}', 'לא ביקרה ${', 'לקוחות שלא חזרו', 'החזרת לקוחה שלא ביקרה', 'שלא ביקרו למעלה']) {
    assert.ok(!owner.includes(old), old);
  }
  assert.match(app, /\{days>winbackDays&&<span className="pill"[^>]*>מזמן לא הגיעה ·/);
  assert.match(app, /if\(days>winbackDays\)insights\.push\(\{icon:"",text:`מזמן לא הגיעה, \$\{days\} ימים\. שווה הודעת התחדשות`/);
  assert.match(app, /label="החזרת לקוחות שמזמן לא הגיעו"/);
  assert.match(readFileSync('app/dashboard/monthly/MonthlyScreen.tsx', 'utf8'), /<h2 style=\{h2\}>לקוחות שמזמן לא הגיעו<\/h2>/);
});

// ── 8. Leads: 10 statuses down to 5, mapped on read, nothing stored rewritten ──
ok('8. five statuses, feminine labels', () => {
  assert.deepEqual(LEAD_STATUS_KEYS, ['new', 'in_progress', 'follow_up_later', 'closed', 'irrelevant']);
  assert.deepEqual(LEAD_STATUS_KEYS.map((k) => LEAD_STATUS_LABELS[k]), ['חדשה', 'בטיפול', 'למעקב בהמשך', 'הפכה ללקוחה', 'לא רלוונטית']);
});
ok('8. every old stored value maps to one of the five; unknown values stay visible', () => {
  const expect: Record<string, string> = {
    new: 'new', no_answer: 'new', awaiting_reply: 'in_progress', in_progress: 'in_progress', quote_sent: 'in_progress',
    scheduled: 'closed', no_show: 'follow_up_later', follow_up_later: 'follow_up_later', closed: 'closed', irrelevant: 'irrelevant',
    contacted: 'in_progress', converted: 'closed', lost: 'irrelevant',
  };
  for (const [raw, now] of Object.entries(expect)) {
    assert.equal(normalizeLeadStatus(raw), now, raw);
    assert.ok((LEAD_STATUS_KEYS as string[]).includes(normalizeLeadStatus(raw)), raw);
  }
  assert.equal(normalizeLeadStatus(''), 'new');
  assert.equal(normalizeLeadStatus(null), 'new');
  assert.equal(normalizeLeadStatus(' no_show '), 'follow_up_later');
  assert.equal(normalizeLeadStatus('something_else'), 'something_else', 'never hidden');
});
ok('8. a server query asks for every stored value of the status', () => {
  assert.deepEqual(storedStatusesFor('new'), ['new', 'no_answer']);
  assert.deepEqual(storedStatusesFor('in_progress'), ['in_progress', 'awaiting_reply', 'quote_sent', 'contacted']);
  assert.deepEqual(storedStatusesFor('closed'), ['closed', 'scheduled', 'converted']);
  assert.deepEqual(storedStatusesFor('follow_up_later'), ['follow_up_later', 'no_show']);
  assert.deepEqual(storedStatusesFor('irrelevant'), ['irrelevant', 'lost']);
  assert.deepEqual(storedStatusesFor('quote_sent'), storedStatusesFor('in_progress'), 'an old value from an open page reaches its group');
});
ok('8. a row is mapped for the screen without touching anything else; the screen and the bulk send use it', () => {
  const row = { id: 'x', status: 'quote_sent', name: 'דנה' };
  const shown = normalizeLeadRow(row);
  assert.deepEqual(shown, { id: 'x', status: 'in_progress', name: 'דנה' });
  assert.equal(row.status, 'quote_sent', 'the original row is not changed');
  const same = { id: 'y', status: 'new' };
  assert.equal(normalizeLeadRow(same), same);
  assert.equal(normalizeLeadRow(null), null);
  assert.match(app, /setLeads\(prev => mergeById\(prev, ld\.data\.map\(normalizeLeadRow\)\)\);/);
  assert.match(app, /LEAD_STATUSES\[normalizeLeadStatus\(status\)\]/);
  const bulk = readFileSync('app/api/leads/send-bulk/route.js', 'utf8');
  assert.match(bulk, /\.in\("status", storedStatusesFor\(normalizeLeadStatus\(status\)\)\);/);
  assert.match(bulk, /const ALLOWED_STATUSES = \[\.\.\.LEAD_STATUS_KEYS, \.\.\.Object\.keys\(OLD_LEAD_STATUS_MAP\)\];/);
  assert.doesNotMatch(readFileSync('lib/demoSeed.ts', 'utf8'), /'no_answer'|'awaiting_reply'|'quote_sent'|'scheduled'/, 'the demo writes only the five');
});

// ── 9. Message center: no block that only repeats an existing button; plain lists ──
ok('9. no personal-message block and no cold block; the other three lists stay, plain', () => {
  const start = app.indexOf('{activeTab==="whatsapp"&&(()=>{');
  const wa = app.slice(start, app.indexOf('{waView==="log"&&(<>', start));
  assert.ok(start > 0);
  assert.doesNotMatch(wa, /<h3[^>]*>הודעה אישית ללקוחה<\/h3>/);
  assert.doesNotMatch(wa, /key:"cold"/);
  assert.doesNotMatch(app, /waFreeClient|waFreeSearch|waFreeMsg/);
  for (const k of ['reminders', 'birthdays', 'review']) assert.match(wa, new RegExp(`\\{key:"${k}",title:`));
  assert.doesNotMatch(wa, /g\.icon|g\.color|lighten\(g\./, 'no glyph or colour per group');
  assert.match(wa, /\{k:"cold",l:"להתחדשות"\}/, 'the group message can still go to clients who stopped coming');
  assert.match(app, /onOpenWinback=\{\(\)=>setShowLapsed\(true\)\}/, 'the win-back list stays');
});

// ── 10. Payment form: client, treatments, credits, method, extras ──
const cashierSheet = () => {
  const a = app.indexOf('title="תשלום חדש"');
  return app.slice(a, app.indexOf('</Sheet>', a));
};
ok('10. the payment form reads top to bottom: client, treatments, credits, method, extras', () => {
  const s = cashierSheet();
  const at = (re: RegExp, what: string) => { const m = re.exec(s); assert.ok(m, what); return m!.index; };
  const order = [
    at(/placeholder="חיפוש לקוחה\.\.\."/, 'client'),
    at(/data-testid="cashier-service-chips"/, 'treatments'),
    at(/data-testid="loyalty-till"/, 'loyalty'),
    at(/\{cashierPackage&&\(/, 'package'),
    at(/<MembershipTill /, 'membership'),
    at(/<VoucherRedeemTill /, 'voucher'),
    at(/>אמצעי תשלום<\/p>/, 'method'),
    at(/\{splitOn&&\(/, 'split'),
    at(/data-testid="cashier-extras"/, 'extras'),
    at(/<GrowChargePanel /, 'the Grow link, after the discount is set'),
    at(/onClick=\{handleSaveReceipt\}/, 'save'),
  ];
  assert.deepEqual([...order].sort((x, y) => x - y), order);
  assert.match(s, /aria-expanded=\{cashierExtrasOpen\}/, 'extras stay collapsed behind one line');
});

// ── 11. "רשמי תשלום" is off while a Grow link waits, and says why ──
ok('11. the Grow panel reports a waiting link; the till turns the save off and shows the reason', () => {
  const panel = readFileSync('app/GrowChargePanel.jsx', 'utf8');
  assert.match(panel, /onPaid, onWaiting, onLinkOpen \}\)/);
  assert.match(panel, /const waiting = state === 'waiting' && !!link;/, 'only while waiting: after ~4 minutes with no answer (stale) she can record again');
  assert.match(panel, /useEffect\(\(\) => \{ onWaiting\?\.\(waiting\); \}, \[waiting\]\);/);
  assert.match(panel, /useEffect\(\(\) => \(\) => onWaiting\?\.\(false\), \[\]\);/, 'closing the panel never leaves the till locked');
  assert.ok(panel.indexOf('onWaiting?.(waiting)') < panel.indexOf('if (!ready) return null;'), 'hooks before the early return');
  const s = cashierSheet();
  assert.match(s, /<GrowChargePanel onWaiting=\{setGrowWaiting\} /);
  assert.match(s, /data-testid="cashier-save" onClick=\{handleSaveReceipt\} disabled=\{isBusy\("saveReceipt"\)\|\|growWaiting\}/);
  assert.match(s, /\{growWaiting&&<p id="cashier-grow-waiting" data-testid="cashier-grow-waiting" role="status"[^>]*>דף התשלום של Grow מחכה ללקוחה\./);
  assert.match(app, /const handleSaveReceipt = async \(\) => \{\s+if \(guardWrite\(\)\) return;\s+if \(growWaiting\) return;/);
  assert.match(app, /setCashierExtrasOpen\(false\);setGrowWaiting\(false\);/, 'a fresh till starts unlocked');
});

// ── 13. Content tab: one clear start, two ways to a reel ──
const studio = (await importApp('app/design/DesignStudio.jsx')).default;
const sProps = { settings: { business_name: 'סטודיו בדיקה', primary_color: '#C2557A', branding: {}, business_fields: ['cosmetics'] }, readOnly: false, toast: () => {}, appointments: [], services: [] };
ok('13. the tab has no kicker or subtitle; "צילום אחרי טיפול" opens from the content tab, not the home screen', () => {
  assert.doesNotMatch(app, />פוסטים, רילסים וקמפיינים</);
  assert.doesNotMatch(app, />תבניות מוכנות בצבעים שלך, העיצובים שלך ופוסטים לשבוע</);
  assert.match(app, /onOpenScript=\{\(\)=>setAiPostsView\("reels"\)\} onPhotoPost=\{\(\)=>\{if\(guardWrite\(\)\)return;setPhotoPost\(\{clientName:""\}\);\}\}/);
  assert.match(app, /\{fbView!=="active"&&!viewAllowsTab\(settings,"campaigns"\)&&<button[\s\S]{0,120}data-testid="photo-to-post-home"/, 'on home only when there is no content tab');
  assert.match(app, /data-testid="photo-to-post-client"/, 'and still from a client card');
});
ok('13. השבוע starts with "מה מפרסמים השבוע"; the reel ways are the photo card and the AI card (which holds the script)', () => {
  const html = renderApp(studio, { ...sProps, onOpenScript: () => {}, onPhotoPost: () => {} });
  const week = html.indexOf('מה מפרסמים השבוע');
  const photo = html.indexOf('data-testid="photo-to-post-open"');
  assert.ok(week > 0 && photo > week, 'the week posts come first, the photo card after them');
  assert.ok(!html.includes('data-testid="studio-own-reel"'), 'no separate own-photos reel card (it opens from the photo sheet)');
  assert.ok(!html.includes('data-testid="studio-reel-templates"'), 'no separate reel templates card (also on the photo sheet)');
  const blk = between(html, 'data-ai-block');
  assert.ok(blk);
  assert.ok(blk!.html.includes('data-testid="generate-script"'), 'the shooting script lives in the AI card');
  assert.ok(buttonsOf(blk!.html).some((b) => b.includes('לכתוב תסריט')));
  assert.ok(!textOf(blk!.html).includes('תסריט לצילום'), 'no separate script card title');
  assert.ok(!html.slice(0, html.indexOf('data-ai-block')).includes('לכתוב תסריט'));
});
ok('13. the studio on its own (no photo sheet wired) keeps the own-photos reel card', () => {
  const html = renderApp(studio, sProps);
  assert.ok(html.includes('data-testid="studio-own-reel"'));
  assert.ok(!html.includes('data-testid="generate-script"'), 'no dead script button when nothing opens it');
});

console.log(`test-owner-decisions-1215: ${n} passed`);
