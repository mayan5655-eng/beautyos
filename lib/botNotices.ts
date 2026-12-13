// lib/botNotices.ts
//
// What Kalmea tells HER (the business owner, never a client) about her bot add-on, and when (owner 2026-12-13: "כן" to "הודעה
// לקוסמטיקאית"). Sent by the daily billing run (app/api/billing/charge-due) through lib/ownerNotify.js: an in-app notification and push
// always, and the WhatsApp copy only if she turned on owner alerts by WhatsApp herself (Settings, off by default).
//   renew_tomorrow  the day before each monthly renewal of an active add-on
//   lapsed          the renewal was declined and the bot stopped
//   release_soon    two days before an unpaid connection Kalmea opened is released (lib/botRelease.ts)
//   released        the connection was released
// Pure: the words and the choice of who is due are tested without a database (test-bot-addon.ts). Each one at most once a day per
// business (the cron checks owner_notifications before sending).
import { addDays, releaseDateOf } from './botRelease.ts';
import { botAddonPaid, dateHe, type BotAddonRow } from './botAddon.ts';
import { priceHe } from './pricing.ts';

export type BotNoticeKey = 'renew_tomorrow' | 'lapsed' | 'release_soon' | 'released';
export const BOT_NOTICE_KIND = 'bot_billing' as const;
export const RELEASE_WARN_DAYS = 2;

export type NoticeLang = 'he' | 'ar' | 'en';

/** In HER language (the business's, settings.branding.language): Hebrew, Arabic or English. */
export function botNotice(key: BotNoticeKey, row: Pick<BotAddonRow, 'price' | 'current_period_end'>, lang: NoticeLang = 'he'): { title: string; body: string } {
  const price = priceHe(Number(row.price) || 149);
  const date = dateHe(releaseDateOf(row));
  const T: Record<NoticeLang, Record<BotNoticeKey, { title: string; body: string }>> = {
    he: {
      renew_tomorrow: { title: 'מחר יתחדש המנוי לבוט', body: `מחר יחויבו ${price} על בוט הווטסאפ לחודש נוסף. אם תרצי לבטל, אפשר לעשות את זה בהגדרות עד אז.` },
      lapsed: { title: 'הבוט הפסיק לענות ללקוחות', body: `החיוב החודשי של ${price} על בוט הווטסאפ לא עבר. אפשר להפעיל אותו מחדש בהגדרות, בחלק המתקדם.` },
      release_soon: { title: 'החיבור לווטסאפ יוסר בעוד יומיים', body: `הבוט כבוי כבר כמה ימים. אם לא תפעילי אותו מחדש עד ${date}, החיבור של מספר הווטסאפ יוסר.` },
      released: { title: 'החיבור לווטסאפ הוסר', body: 'הבוט לא היה פעיל שבוע, ולכן הסרנו את החיבור של מספר הווטסאפ. אפשר להפעיל את הבוט ולחבר מחדש בכל רגע, בהגדרות.' },
    },
    ar: {
      renew_tomorrow: { title: 'غداً يتجدد اشتراك البوت', body: `غداً سيتم خصم ${price} مقابل بوت واتساب لشهر إضافي. إذا أردتِ الإلغاء، يمكنك ذلك في الإعدادات حتى ذلك الحين.` },
      lapsed: { title: 'توقف البوت عن الرد على الزبونات', body: `لم تنجح الدفعة الشهرية ${price} لبوت واتساب. يمكنك إعادة تفعيله في الإعدادات، في القسم المتقدم.` },
      release_soon: { title: 'سيُزال ربط واتساب بعد يومين', body: `البوت متوقف منذ عدة أيام. إذا لم تُعيدي تفعيله حتى ${date}، سيُزال ربط رقم واتساب.` },
      released: { title: 'تمت إزالة ربط واتساب', body: 'لم يكن البوت فعّالاً لمدة أسبوع، لذلك أزلنا ربط رقم واتساب. يمكنك تفعيل البوت والربط من جديد في أي وقت، في الإعدادات.' },
    },
    en: {
      renew_tomorrow: { title: 'Your bot subscription renews tomorrow', body: `Tomorrow ${price} will be charged for the WhatsApp bot for another month. To cancel, go to Settings before then.` },
      lapsed: { title: 'The bot stopped answering clients', body: `The monthly ${price} charge for the WhatsApp bot didn't go through. You can turn it back on in Settings, under Advanced.` },
      release_soon: { title: 'The WhatsApp connection is removed in two days', body: `The bot has been off for a few days. If you don't turn it back on by ${date}, the WhatsApp number's connection is removed.` },
      released: { title: 'The WhatsApp connection was removed', body: "The bot was off for a week, so we removed the WhatsApp number's connection. You can turn the bot on and connect again anytime, in Settings." },
    },
  };
  return (T[lang] || T.he)[key];
}

/** Active and renewing tomorrow. */
export const renewsTomorrow = (row: BotAddonRow, today: string): boolean =>
  row.status === 'active' && String(row.current_period_end).slice(0, 10) === addDays(today, 1);

/** Stopped (not paid today, not renewing) and released in exactly RELEASE_WARN_DAYS days. */
export const releaseSoon = (row: BotAddonRow, today: string): boolean =>
  row.status !== 'active' && !botAddonPaid(row, today) && releaseDateOf(row) === addDays(today, RELEASE_WARN_DAYS);
