// Arabic pilot readiness (2026-12-13): a business that chose Arabic (settings.branding.language = 'ar') gets the bot, the
// opt-out, the promotional label and the client messages in Arabic. Two promises, as in test-client-messages-lang.ts:
//   1. a Hebrew business sees exactly what it saw before;
//   2. the Arabic versions contain no Hebrew words of ours (names and the law's own Hebrew lines aside).
import assert from 'node:assert/strict';
import { buildSystemPrompt } from './lib/botPrompt.ts';
import { sensitiveMessage } from './lib/botAuto.ts';
import { isOptOutReply, optOutAckText, withAdLabel, withMarketingFooter, MARKETING_FOOTER, MARKETING_FOOTER_AR, AD_LABEL } from './lib/marketingConsent.js';
import { offerMessage, takenMessage } from './lib/waitlistText.js';
import { cancelNoticeText } from './lib/cancelNotice.js';
import { rebookMessageText } from './lib/rebookMessage.js';
import { say } from './lib/clientMessages.ts';
import { birthdayMessage } from './lib/birthdayOffer.js';
import { rebookText } from './lib/reminders/rebookPlan.js';
import { buildGreeting } from './lib/greetings/greetings.js';
import { personaliseWinback } from './lib/winback.ts';
import { promo, sinceFor } from './lib/promoText.ts';

const HEB = /[֐-׿]/;

// The bot
const base = { services: [{ name: 'טיפול פנים', price: 300, duration: 60 }], tenantId: 't1', appUrl: 'https://kalmea.app' };
const he = buildSystemPrompt({ ...base, settings: { business_name: 'סטודיו' } as any });
const heExplicit = buildSystemPrompt({ ...base, settings: { business_name: 'סטודיו', branding: { language: 'he' } } as any });
assert.equal(heExplicit, he, 'a Hebrew business keeps the same prompt');
assert.ok(he.includes('1. דברי תמיד בעברית'));
const ar = buildSystemPrompt({ ...base, settings: { business_name: 'סטודיו', branding: { language: 'ar' } } as any });
assert.ok(ar.includes('ערבית או עברית') && ar.includes('אם לא ברור, עני בערבית'));
assert.ok(!ar.includes('דברי תמיד בעברית'));

// Sensitive Arabic messages never go out by themselves
for (const t of ['أنا حامل، هل يمكنني عمل تنظيف بشرة؟', 'بستعمل روكتان', 'عندي حساسية', 'بدي ألغي الموعد', 'عندي احمرار بعد العلاج', 'بدي استرجاع المصاري'])
  assert.equal(sensitiveMessage(t), true, t);
for (const t of ['كم سعر تنظيف البشرة؟', 'متى عندك موعد فاضي الأسبوع القادم؟', 'شو العنوان؟'])
  assert.equal(sensitiveMessage(t), false, t);

// Opt-out in Arabic; "cancel" alone is NOT an unsubscribe (it is about the appointment)
for (const t of ['إزالة', 'ازالة', 'إزالة من القائمة', 'شيلني', 'إلغاء الاشتراك', 'stop']) assert.equal(isOptOutReply(t), true, t);
for (const t of ['إلغاء', 'الغاء الموعد', 'بدي ألغي', 'إزالة الشعر بالليزر كم سعرها؟']) assert.equal(isOptOutReply(t), false, t);
assert.equal(isOptOutReply('הסר'), true);
assert.ok(!HEB.test(optOutAckText('إزالة')));
assert.equal(optOutAckText('הסר'), 'הוסרת מרשימת ההודעות. מעכשיו לא יישלחו אלייך הודעות שיווק. תזכורות לתורים ימשיכו להגיע.');

// The promotional label and removal line
const body = 'مرحبا\nعرض خاص';
const heProm = withMarketingFooter('שלום');
assert.equal(heProm, `${AD_LABEL}\nשלום\n\n${MARKETING_FOOTER}`, 'Hebrew unchanged');
assert.equal(withAdLabel(heProm), heProm, 'idempotent');
const arProm = withMarketingFooter(body, 'ar');
assert.ok(arProm.startsWith(`${AD_LABEL} | إعلان\n`));
assert.ok(arProm.includes(`${MARKETING_FOOTER_AR}\n${MARKETING_FOOTER}`));
assert.equal(withAdLabel(arProm, 'ar'), arProm, 'idempotent in Arabic');
assert.equal(withAdLabel(arProm), arProm, 'recognised as Arabic without lang');
assert.equal(withAdLabel('تذكير بموعدك', 'ar'), 'تذكير بموعدك', 'not promotional: untouched');

// Client messages: Hebrew default unchanged, Arabic has no Hebrew of ours
const slot = { name: 'سلمى', clinic: 'Studio', service: 'تنظيف بشرة', date: '2026-12-20', minute: 600, url: 'https://kalmea.app/claim/x' };
assert.equal(offerMessage({ ...slot }), offerMessage({ ...slot, lang: 'he' }));
const arOffer = offerMessage({ ...slot, lang: 'ar' }).replace(MARKETING_FOOTER, '');
assert.ok(!HEB.test(arOffer), arOffer);
assert.ok(!HEB.test(takenMessage({ ...slot, lang: 'ar' })));
const cn = { clientName: 'سلمى', service: 'تنظيف بشرة', date: '2026-12-20', time: '10:00', businessName: 'Studio', therapistName: 'Rana' };
assert.ok(cancelNoticeText(cn).includes('לצערי אני צריכה לבטל'));
assert.ok(!HEB.test(cancelNoticeText({ ...cn, lang: 'ar' })));
const rb = { name: 'سلمى', businessName: 'Studio', service: 'تنظيف بشرة', date: '2026-12-20', startMinute: 600, duration: 60, confirmUrl: 'https://a/c', cancelUrl: 'https://a/x' };
assert.ok(rebookMessageText(rb).includes('קבעתי לך את התור הבא'));
assert.ok(!HEB.test(rebookMessageText({ ...rb, lang: 'ar' })));
assert.ok(!HEB.test(say('reminderIsTomorrow', 'ar', { biz: 'Studio' })));
assert.equal(say('reminderIsTomorrow', 'he', { biz: 'סטודיו' }), 'תזכורת לתור שלך בסטודיו מחר.');

// Marketing messages (owner 2026-12-13: "תתחיל בהודעות השיווק בערבית")
const autos = { birthday_offer: '' };
assert.equal(birthdayMessage('דנה', 'סטודיו', undefined), birthdayMessage('דנה', 'סטודיו', undefined, 'he'), 'Hebrew birthday unchanged');
const arBday = birthdayMessage('سلمى', 'Studio', undefined, 'ar');
assert.ok(!HEB.test(arBday) && arBday.includes('خصم 15%'), arBday);
assert.ok(!birthdayMessage('سلمى', 'Studio', autos, 'ar').includes('بمناسبة'), 'no offer line when she cleared it');
assert.ok(!HEB.test(birthdayMessage('سلمى', 'העסק שלי', undefined, 'ar')), 'legacy placeholder name dropped');
const rbt = { name: 'سلمى', businessName: 'Studio', service: 'تنظيف بشرة', daysSince: 95, url: 'https://kalmea.app/book' };
assert.equal(rebookText({ ...rbt }), rebookText({ ...rbt, lang: 'he' }));
assert.ok(!HEB.test(rebookText({ ...rbt, lang: 'ar' }).replace(MARKETING_FOOTER, '')));
assert.ok(rebookText({ ...rbt, lang: 'ar' }).includes('3 أشهر'));
for (const occasion of ['birthday', 'anniversary', 'holiday']) {
  const g = { occasion, cfg: {}, name: 'سلمى', businessName: 'Studio', holidayKey: 'hanukkah' };
  assert.equal(buildGreeting(g as any), buildGreeting({ ...g, lang: 'he' } as any));
  const at = buildGreeting({ ...g, lang: 'ar' } as any);
  assert.ok(!HEB.test(at.replace(MARKETING_FOOTER, '')), `${occasion}: ${at}`);
}
assert.equal(personaliseWinback('שלום! 💗\nטקסט', 'דנה כהן'), 'שלום דנה! 💗\nטקסט');
assert.ok(personaliseWinback(promo.missYou('ar', ''), 'سلمى خوري').startsWith('مرحبا سلمى 💗'));
for (const t of [promo.missYou('ar', 'سلمى'), promo.comeback('ar', 'Studio'), promo.comebackBook('ar'), promo.slotOffer('ar', 'Studio', 'تنظيف', '20/12', '10:00'),
  promo.slotOfferTake('ar'), promo.hello('ar', 'سلمى'), ...promo.winback('ar', 'Studio'), ...promo.packageDone('ar', 'ليزر', 'Studio'),
  ...promo.packageExpiring('ar', 2, 'ليزر', 'Studio', '20/12', 'https://x'), ...promo.review('ar', 'Studio', 'https://x', true), ...promo.birthdayAuto('ar', 'Studio', 'هدية')])
  assert.ok(!t || !HEB.test(t), String(t));
assert.equal(sinceFor(95, 'ar'), '3 أشهر'); assert.equal(sinceFor(400, 'en'), 'over a year');

console.log('ok - Arabic pilot messages');
