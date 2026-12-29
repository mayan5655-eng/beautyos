// scripts/i18n-extract.mjs
//
// Collects every Hebrew string a surface may look up with tr() (lib/i18n/tr.ts), so the Arabic and English tables can
// be checked for completeness (test-i18n.ts) and the missing ones translated.
//
//   node scripts/i18n-extract.mjs public            -> lib/i18n/strings/public.keys.json
//   node scripts/i18n-extract.mjs owner             -> lib/i18n/strings/owner.keys.json
//   node scripts/i18n-extract.mjs public --missing  -> prints the keys the ar/en tables still lack, as JSON
//
// A key is: the first argument of tr("...") when it is a plain string, and, in the files listed under `lookups`, every
// Hebrew string literal (labels in constant lists that a screen shows through tr(x) / trv(x)).
import fs from 'node:fs';
import { parse } from '@babel/parser';
import _traverse from '@babel/traverse';
const traverse = _traverse.default || _traverse;

const HEB = /[֐-׿]/;

// The owner's app: the main screen and every component it shows (wrapped by scripts/i18n-wrap.mjs --mode=global).
const OWNER_FILES = [
      'app/beautyos.jsx',
      'app/onboarding/page.tsx',
      'app/LeadImportModal.jsx',
      'app/ImportFromSystem.jsx',
      'app/CloseDaySheet.jsx',
      'app/GiftVouchersPanel.jsx',
      'app/GrowCard.jsx',
      'app/BillingCard.jsx',
      'app/LapsedClientsModal.jsx',
      'app/WhatsAppConnect.jsx',
      'app/FaqLibrary.jsx', 'app/BotAddon.jsx', 'app/BotResultsCard.jsx',
      'app/UpgradesStore.jsx',
      'app/ProductsPanel.jsx',
      'app/SourceReport.jsx',
      'app/ResultsManager.jsx',
      'app/GreetingsPanel.jsx',
      'app/RebookNextSheet.jsx',
      'app/GiftVoucherSettings.jsx',
      'app/ClientPageSheet.jsx',
      'app/dashboard/monthly/MonthlyScreen.tsx',
      'app/GrowPaymentRequests.jsx',
      'app/GrowRegistration.jsx',
      'app/CancelPolicyCard.jsx',
      'app/ClientPrivacyPanel.jsx',
      'app/HealthAccessLogPanel.jsx',
      'app/WeekGrid.jsx',
      'app/MarketingToday.jsx',

      'app/HomeShortcuts.jsx',
      'app/LoyaltySettings.jsx',
      'app/VisitFeedbackPanel.jsx',
      'app/MonthlyReportCard.jsx',
      'app/VoucherRedeemTill.jsx',
      'app/FormAnswersSheet.jsx',
      'app/FirstBookingCard.jsx',
      'app/dashboard/digest/DigestScreen.tsx',
      'app/GiftVoucherMarketingCard.jsx',
      'app/HelpChat.jsx',
      'app/ServiceTemplatePicker.tsx',
      'app/GrowChargePanel.jsx',
      'app/FeedbackBanner.jsx',
      'app/BusinessReferralCard.jsx',
      'app/RebookSetting.jsx',
      'app/CampaignTemplateWizard.jsx',
      'app/PaymentsSettings.jsx',
      'app/MyDayCard.jsx',
      'app/CalendarFeedCard.jsx',
      'app/LoyaltyClientCard.jsx',
      'app/FeeQuestions.jsx',
      'app/BookingButtonsCard.jsx',
      'app/GoalsEditor.jsx',
      'app/BookingSourceReport.jsx',
      'app/LeadSourcesEditor.jsx',
      'app/ServiceIntakeToggle.jsx',
      'app/GoalsCard.jsx',
      'app/WaitlistActivity.jsx',
      'app/CardLoadState.jsx',
      'app/ProductSettings.jsx',
      'app/DepositLinkSheet.jsx',
      'app/WaitlistOfferSetting.jsx',
      'app/MiniToast.tsx',
      'app/InstallBannerCard.tsx',
      'app/ImportChooser.tsx',
      'app/FieldPicker.tsx',
      'app/ClientReferral.jsx',
      'app/WaAutoMessagesSetting.jsx',
      'app/GrowCashierCredit.jsx',
      'app/GiftVoucherLink.tsx',
      'app/EmptyState.jsx',
      'app/AutomationSuggestCard.jsx',
      'app/dashboard/feedback/FeedbackScreen.tsx',
      'app/ServiceDepositToggle.jsx',
      'app/ProductsTill.jsx',
      'app/PlanBlockedScreen.jsx',
      'app/BillingNotices.jsx',
      'app/TrialBanner.jsx',
      'app/OnboardingTour.jsx',
      'app/MonthValueCard.jsx',
      'app/HoldBadge.jsx',
      'app/GrowCostNote.jsx',
      'app/ApptDepositToggle.jsx',
      'app/TrialNudge.jsx',
      'app/AdvisorActionCards.jsx',
      'app/ProtocolBook512.jsx', 'app/BookCountdownCard.jsx', 'app/bookContinue.js',
      'app/Sheet.tsx',
      // lib modules that only build words for her screens (wrapped with --mode=lib)
      'app/GoogleKitCard.jsx',
      'app/AcademyNavEntry.jsx',
      'app/TeamSettings.jsx',
      'app/TeamReport.jsx',
      // The Smart Gap Autopilot card (not wired into the dashboard yet; behind automations.feature_flags.gap_autopilot).
      'app/GapAutopilotCard.jsx',
      // "רשימת מעקב" (behind automations.feature_flags.followups): the card and the "תזכירי לי לחזור אליה" control.
      'app/FollowUpsCard.jsx',
      'lib/myDay.js',
      'lib/closingList.js',
      'lib/clientOverview.js',
      // 2026-12-15 (owner i18n fix): screens that had no tr() at all, and the standalone routes.
      'app/onboarding/page.tsx',
      'app/MembershipsPanel.jsx', 'app/MembershipClientCard.jsx', 'app/MembershipTill.jsx',
      'app/PhoneGate.tsx', 'app/PhoneVerifyForm.tsx',
      'app/dashboard/academy/AcademyViews.tsx', 'app/dashboard/academy/FinishButton.tsx', 'app/dashboard/academy/PrintButton.tsx',
      // 2026-12-28: the webm -> mp4 line under a finished reel.
      'app/design/ReelMp4Convert.jsx',
    ];

// lib modules that build her words with tr() (in her language on her screens, Hebrew on the server unless a route passes one):
// their tr("...") keys are collected, but they are NOT lookups (their other Hebrew literals are data, WhatsApp texts or comparisons).
const OWNER_TR_FILES = [
  'lib/planCopyOwner.ts', 'lib/trialNudges.ts', 'lib/waStatusLabel.js', 'lib/upgradesStore.ts', 'lib/academy.ts', 'lib/membershipText.ts',
  'lib/weeklyDigest.ts', 'lib/monthlyFull.ts',
  // 2026-12-27 (audit BL-01): her notification when a client answers a message from the central WhatsApp number.
  'lib/clientReplyNotice.ts',
  // 2026-12-29: her notification when a "רשימת מעקב" row is due (an unanswered client message, a callback she asked for).
  'lib/followUpsNotice.ts',
];

// Every Hebrew literal here is a text she sees, whatever its length (constants shown through trv()).
// lib/automationSuggest.js: the suggestion card's question and explanation (shown through trv), 2026-12-16.
const OWNER_LONG_LOOKUPS = ['lib/upgradesStore.ts', 'lib/grow/voidRestore.ts', 'lib/automationSuggest.js'];

// API routes whose refusals reach her toasts. The app's toast shows trv(message) (app/beautyos.jsx), and the screens in this list
// show setError(trv(j.error)), so a message is translated when it is a key word for word. Only the values of error / message
// properties and the argument of a bad()-style helper are collected: the rest of a route's Hebrew (WhatsApp texts to clients,
// AI prompts) is not her UI. Messages built with a name or a number inside stay Hebrew (listed in fix-owner-i18n.md).
const OWNER_API_DIRS = ['app/api/vouchers', 'app/api/billing', 'app/api/advisor', 'app/api/memberships', 'app/api/clients', 'app/api/settings',
  'app/api/team', 'app/api/reviews', 'app/api/leads', 'app/api/products', 'app/api/forms', 'app/api/import-file', 'app/api/slots',
  'app/api/grow', 'app/api/business', 'app/api/phone', 'app/api/help-chat', 'app/api/monthly-report', 'app/api/weekly-digest',
  'app/api/greetings', 'app/api/rebook', 'app/api/messages', 'app/api/waitlist', 'app/api/automations', 'app/api/referrals', 'app/api/followups'];
const OWNER_ERROR_LIBS = ['lib/memberships.ts', 'lib/planCopy.ts', 'lib/grow/tillAdjustments.ts'];
function filesUnder(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = `${dir}/${e.name}`;
    if (e.isDirectory()) out.push(...filesUnder(p));
    else if (/\.(ts|tsx|js|jsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

// Texts a module enumerates itself (every variant it can show): the help page with each gate on and off, the AI refusals.
async function enumerated() {
  const out = new Set();
  try {
    const help = await import('../lib/helpSections.ts');
    for (const t of help.allHelpTexts()) out.add(t);
    const caps = await import('../lib/ai/capMessages.ts');
    for (const t of caps.allCapTexts()) out.add(t);
  } catch (e) {
    // Older node without type stripping: say so loudly, the check must not pass silently on less.
    console.error('[i18n-extract] could not load the enumerated owner texts:', e.message);
    process.exitCode = 1;
  }
  return [...out];
}
const OWNER_ENUMERATED = await enumerated();

// Constant lists in app/beautyos.jsx whose long texts are shown through trv() (the onboarding tour's step texts).
const OWNER_CONST_ARRAYS = { 'app/beautyos.jsx': ['TOUR_STEPS'] };

export const SURFACES = {
  public: {
    files: [
      'app/PublicLandingPage.tsx', 'app/BookingPage.jsx', 'app/confirm/page.jsx', 'app/confirm/RescheduleFlow.jsx',
      'app/review/page.jsx', 'app/pay/[token]/PayClient.jsx', 'app/v/[token]/VoucherView.tsx', 'app/WaitlistJoin.jsx',
      'app/[slug]/gift/GiftPurchase.tsx', 'app/[slug]/gift/page.tsx', 'app/c/[token]/ClientPageView.tsx', 'app/PublicChrome.tsx',
      'app/BookingClosed.tsx', 'app/PublicFooterLinks.tsx', 'app/[slug]/page.tsx', 'app/book/page.jsx',
      'app/api/confirm/route.ts', 'app/api/confirm/reschedule/route.ts',
      'app/skin-scan/page.jsx',
      // Audit 2026-12-15: public surfaces that were not checked.
      'app/GiftVoucherLink.tsx', 'app/pay/membership/[token]/MembershipLinkClient.jsx', 'app/claim/[token]/page.tsx', 'app/v/[token]/page.tsx',
      // Her page's next free slot and treatment quiz (2026-12-28).
      'app/PublicWow.tsx',
    ],
    // Hebrew literals here are shown through tr(value): constant lists, defaults, refusal texts.
    lookups: [
      'app/PublicLandingPage.tsx', 'app/BookingPage.jsx', 'app/confirm/RescheduleFlow.jsx', 'app/pay/[token]/PayClient.jsx',
      'lib/branding.js', 'lib/planCopy.ts', 'lib/publicLanding.ts', 'lib/bookingPolicy.ts', 'app/WaitlistJoin.jsx', 'lib/bookingErrors.ts', 'lib/phone.ts', 'lib/holidayClosure.ts',
      // The skin scanner: its page's constant texts, the guard's refusals and the scan route's client-facing lines.
      'app/skin-scan/page.jsx', 'lib/skinScanGuard.ts', 'lib/skinScanRouteText.ts',
      // Refusals a few public routes send her client (waitlist, voucher purchase, reviews, deposit and wallet payment, confirm).
      'lib/publicErrors.ts',
      // The quiz's answer chips, built from the kinds of treatment on her menu.
      'lib/treatmentQuiz.ts', 'app/PublicWow.tsx',
      // Audit 2026-12-15: waiting-list time windows, the membership page and its route's client texts, the voucher card's words,
      // the link-preview titles, the gift shop's offline message.
      'lib/waitlistMatch.js', 'app/pay/membership/[token]/MembershipLinkClient.jsx', 'app/api/memberships/link/route.ts', 'app/VoucherArt.tsx', 'lib/voucherWords.ts',
      'lib/publicMeta.ts', 'app/[slug]/gift/GiftPurchase.tsx', 'lib/planMessage.ts',
    ],
  },
  // Kalmea's own public site in Arabic and English (lib/i18n/siteTr.ts): the homepage, sign-up, log-in, password reset.
  site: {
    files: ['app/LandingPage.jsx', 'app/landing/LandingV2.jsx', 'app/signup/SignupForm.tsx', 'app/landing/WaLeadForm.tsx', 'app/login/LoginForm.tsx', 'app/reset-password/page.tsx', 'app/KalmeaLegalFooter.tsx', 'app/MetaPixel.tsx'],
    // The homepage's constant lists (pains, steps, FAQ, price tiles) are shown through tr(x.h) and friends.
    lookups: ['app/LandingPage.jsx', 'app/landing/LandingV2.jsx'],
  },
  owner: {
    files: [...OWNER_FILES, ...OWNER_TR_FILES],
    // ...and the lib modules whose label maps a screen shows as {trv(MAP[k])}.
    lookups: [...OWNER_FILES, 'lib/featureFlags.ts', 'lib/giftVoucherDesign.ts', 'lib/giftVouchers.ts', 'lib/goals.ts',
      'lib/grow/refundFollowups.ts', 'lib/helpSections.ts', 'lib/leads/buildRows.ts', 'lib/leads/statuses.ts', 'lib/products.ts',
      'lib/viewMode.ts', 'lib/dashboardAccent.ts', 'lib/publicLanding.ts', 'lib/greetings/greetings.js',
      'lib/waStatusLabel.js', 'lib/memberships.ts', 'lib/monthlyFull.ts',
      // 2026-12-16 (booking walk in English): the status word on My day and the month-value lines on Today.
      'lib/apptStatus.js', 'lib/monthValue.ts'],
    // In the owner's app a lookup is a label from a constant list (shown through trv/tr(x)): short. Longer literals
    // there are WhatsApp texts to clients, which stay Hebrew for now.
    lookupMaxLen: 40,
  },
};

// A CSS selector is code, never a key (the tour's 'button[aria-label="היום"]' once landed in the tables as five junk keys).
const isSelector = (v) => /^[a-z]+\[|^\[data-/.test(v);

function keysOf(file, { lookup, maxLen = Infinity, errorsOnly = false, constArrays = [] }) {
  if (!fs.existsSync(file)) return [];
  // raw: the real source, not the Hebrew view the test runner gives tests (scripts/test-source-view.mjs).
  const src = fs.readFileSync(file, { encoding: 'utf8', raw: true }).replace(/\r\n/g, '\n');
  const ast = parse(src, { sourceType: 'module', plugins: ['jsx', 'typescript'] });
  const out = new Set();
  const add = (v) => { if (HEB.test(v) && !isSelector(v)) out.add(v); };
  if (errorsOnly) {
    traverse(ast, {
      StringLiteral(path) {
        const v = path.node.value;
        if (!HEB.test(v)) return;
        const p = path.parentPath.node;
        const key = p.type === 'ObjectProperty' && path.key === 'value' ? (p.key.name || p.key.value) : '';
        const callee = p.type === 'CallExpression' && p.callee.type === 'Identifier' ? p.callee.name : '';
        if (['error', 'message', 'msg'].includes(key) || /^(bad|fail|err|badRequest|refuse|deny|reject|tooMany|notAllowed)$/.test(callee)) add(v);
      },
    });
    return [...out];
  }
  if (constArrays.length) {
    traverse(ast, {
      VariableDeclarator(path) {
        if (path.node.id.type !== 'Identifier' || !constArrays.includes(path.node.id.name)) return;
        path.traverse({
          StringLiteral(p) {
            const k = p.parentPath.node.type === 'ObjectProperty' && p.key === 'value' ? (p.parentPath.node.key.name || '') : '';
            if (k !== 'selector') add(p.node.value);
          },
        });
      },
    });
  }
  traverse(ast, {
    CallExpression(path) {
      const c = path.node.callee;
      const name = c.type === 'Identifier' ? c.name : c.type === 'CallExpression' && c.callee.type === 'Identifier' ? c.callee.name : '';
      // tr("..."), and trFor(lang)("...")
      if (!['tr', 'T', 'trFor'].includes(name)) return;
      const a = path.node.arguments[0];
      if (a && a.type === 'StringLiteral' && HEB.test(a.value)) add(a.value);
    },
    StringLiteral(path) {
      if (!lookup || !HEB.test(path.node.value) || path.node.value.length > maxLen) return;
      add(path.node.value);
    },
    TemplateLiteral(path) {
      if (!lookup) return;
      const n = path.node;
      if (n.expressions.length === 0 && HEB.test(n.quasis[0].value.cooked || '') && n.quasis[0].value.cooked.length <= maxLen) add(n.quasis[0].value.cooked);
    },
  });
  return [...out];
}

export function collect(surface) {
  const cfg = SURFACES[surface];
  const all = new Set();
  for (const f of cfg.files) for (const k of keysOf(f, { lookup: false })) all.add(k);
  for (const f of cfg.lookups) for (const k of keysOf(f, { lookup: true, maxLen: cfg.lookupMaxLen })) all.add(k);
  if (surface === 'owner') {
    for (const f of OWNER_LONG_LOOKUPS) for (const k of keysOf(f, { lookup: true })) all.add(k);
    for (const f of [...OWNER_API_DIRS.flatMap(filesUnder), ...OWNER_ERROR_LIBS]) for (const k of keysOf(f, { lookup: false, errorsOnly: true })) all.add(k);
    for (const [f, names] of Object.entries(OWNER_CONST_ARRAYS)) for (const k of keysOf(f, { lookup: false, constArrays: names })) all.add(k);
    for (const k of OWNER_ENUMERATED) all.add(k);
  }
  return [...all].sort();
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('i18n-extract.mjs')) {
  const surface = process.argv[2];
  if (!SURFACES[surface]) { console.error('usage: node scripts/i18n-extract.mjs public|owner|site [--missing]'); process.exit(2); }
  const keys = collect(surface);
  if (process.argv.includes('--missing')) {
    const tables = ['ar', 'en'].map((l) => {
      const p = `lib/i18n/strings/${surface}.${l}.json`;
      return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};
    });
    const missing = keys.filter((k) => !tables[0][k] || !tables[1][k]);
    process.stdout.write(JSON.stringify(missing, null, 1));
  } else {
    fs.writeFileSync(`lib/i18n/strings/${surface}.keys.json`, JSON.stringify(keys, null, 1) + '\n');
    console.log(`${surface}: ${keys.length} keys`);
  }
}
