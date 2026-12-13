// lib/promoText.ts
//
// The automatic client messages (lib/reminders/smartReminders.js, rebookPlan.js, the review request) and the manual promotional
// ones (birthday, "we're back", a freed slot) for a business that chose Arabic or English (settings.branding.language; Arabic
// pilot, owner 2026-12-13). Hebrew is never built here: every caller keeps its own Hebrew lines exactly as they were and comes
// here only when the language is 'ar' or 'en'. The removal line (MARKETING_FOOTER) is added by the caller, in Hebrew, and the
// senders add the Arabic one beside it (lib/marketingConsent.js withAdLabel).

import { pick, type Lang } from './i18n/core.ts';

type L = Exclude<Lang, 'he'>;
const p = (lang: L, ar: string, en: string, vars?: Record<string, string | number>) => pick({ he: en, ar, en }, lang, vars);

/** "3 months" / "3 أشهر": the time since her last visit, rounded the way people say it. */
export function sinceFor(days: number, lang: L): string {
  const d = Math.max(1, Math.round(Number(days) || 0));
  if (d < 14) return lang === 'ar' ? (d === 1 ? 'يوم' : d === 2 ? 'يومان' : d <= 10 ? `${d} أيام` : `${d} يومًا`) : (d === 1 ? '1 day' : `${d} days`);
  if (d < 60) { const w = Math.round(d / 7); return lang === 'ar' ? (w === 2 ? 'أسبوعان' : w <= 10 ? `${w} أسابيع` : `${w} أسبوعًا`) : `${w} weeks`; }
  const m = Math.round(d / 30);
  if (m < 12) return lang === 'ar' ? (m === 2 ? 'شهران' : m <= 10 ? `${m} أشهر` : `${m} شهرًا`) : `${m} months`;
  return lang === 'ar' ? 'أكثر من سنة' : 'over a year';
}

export const promo = {
  winback: (lang: L, biz: string) => [
    p(lang, 'لم نرَك منذ مدة في {biz}.', 'It has been a while since we saw you at {biz}.', { biz }),
    '',
    p(lang, 'يسعدنا أن نراك مجددًا، اكتبي لنا ونجد موعدًا يناسبك.', 'We would love to see you again, message us and we will find a time that suits you.'),
  ],
  packageDone: (lang: L, service: string, biz: string) => [
    p(lang, 'أنهيتِ باقة {s} في {biz}.', 'You have finished your {s} package at {biz}.', { s: service, biz }),
    '',
    p(lang, 'تريدين الاستمرار؟ يسعدنا أن نجهّز لك باقة جديدة.', 'Want to keep going? We would be glad to set up a new package for you.'),
  ],
  packageExpiring: (lang: L, left: number, service: string, biz: string, until: string, url: string) => [
    lang === 'ar'
      ? `بقي لك ${left === 1 ? 'علاج واحد' : left === 2 ? 'علاجان' : `${left} علاجات`} في باقة ${service} في ${biz}، والباقة صالحة حتى ${until}.`
      : `You have ${left === 1 ? '1 treatment' : `${left} treatments`} left in your ${service} package at ${biz}, valid until ${until}.`,
    '',
    p(lang, 'من الأفضل أن تحجزي الآن حتى لا تفوتك. يمكنك اختيار موعد هنا:', 'Best to book now so you do not miss them. You can pick a time here:'),
    url,
  ],
  review: (lang: L, biz: string, link: string, twoStep: boolean) => twoStep && link
    ? [p(lang, 'شكرًا على زيارتك إلى {biz} 🌸', 'Thank you for coming to {biz} 🌸', { biz }), '', p(lang, 'كيف كانت التجربة؟ يمكنك الإجابة بنقرة واحدة:', 'How was it? You can answer in one tap:'), link]
    : [p(lang, 'شكرًا على زيارتك إلى {biz}.', 'Thank you for coming to {biz}.', { biz }), '', p(lang, 'كيف كانت التجربة؟ تقييم قصير يساعدنا كثيرًا ويأخذ أقل من دقيقة.', 'How was it? A short rating helps a lot and takes under a minute.'), link || null],
  birthdayAuto: (lang: L, biz: string, gift: string) => [
    p(lang, 'عيد ميلاد سعيد من {biz} 🎂', 'Happy birthday from {biz} 🎂', { biz }),
    '',
    p(lang, 'أتمنى لك يومًا حلوًا. يسعدنا أن ندللك بعلاج بهذه المناسبة.', 'Have a sweet day. We would love to pamper you with a treatment for it.'),
    gift ? p(lang, 'هدية مني: {g}', 'A gift from me: {g}', { g: gift }) : null,
  ],
  rebook: (lang: L, biz: string, service: string, daysSince: number, url: string) => [
    lang === 'ar'
      ? `آخر زيارة لك إلى ${biz}${service ? ` (${service})` : ''} كانت قبل ${sinceFor(daysSince, lang)}.`
      : `It has been ${sinceFor(daysSince, lang)} since your last visit to ${biz}${service ? ` (${service})` : ''}.`,
    p(lang, 'حان وقت العلاج القادم؟ يمكنك اختيار موعد يناسبك هنا:', 'Time for the next one? You can pick a time that suits you here:'),
    url,
  ],
  /** The manual birthday message (app, wa.me). offer = her own line, or the default in this language. */
  birthdayManual: (lang: L, name: string, biz: string, offer: string) => [
    p(lang, 'مرحبا {n}', 'Hi {n}', { n: name }),
    p(lang, 'عيد ميلاد سعيد', 'Happy birthday'),
    biz ? p(lang, 'نرسل لك من {biz} أطيب التمنيات.', 'Warm wishes from all of us at {biz}.', { biz }) : p(lang, 'نرسل لك أطيب التمنيات.', 'Sending you our warmest wishes.'),
    offer ? p(lang, 'بمناسبة يومك المميز: {o}', 'For your special day: {o}', { o: offer }) : null,
    p(lang, 'بانتظارك ✦', 'See you soon ✦'),
  ].filter((x) => x !== null).join('\n'),
  defaultBirthdayOffer: (lang: L) => p(lang, 'خصم 15% على علاجك القادم', '15% off your next treatment'),
  /** "We're back" after a break (api/clients/comeback, the lapsed-clients list). */
  comeback: (lang: L, clinic: string) => p(lang, 'هنا {c}. عدنا إلى العمل واشتقنا لك 💫', 'This is {c}. We are back and we missed you 💫', { c: clinic }),
  comebackBook: (lang: L) => p(lang, 'يمكنك حجز موعد هنا:', 'You can book here:'),
  missYou: (lang: L, name: string) => [
    name ? p(lang, 'مرحبا {n} 💗', 'Hi {n} 💗', { n: name }) : p(lang, 'مرحبا 💗', 'Hi 💗'),
    p(lang, 'لم نرَك منذ مدة، يسعدنا أن ندللك بعلاج.', 'We have not seen you in a while, we would love to pamper you.'),
    p(lang, 'تريدين حجز موعد؟ فقط اكتبي لنا.', 'Want to book? Just message us.'),
  ].join('\n'),
  /** A freed slot offered to clients (api/slots/offer, the gap-fill links). */
  slotOffer: (lang: L, clinic: string, service: string, when: string, hh: string) =>
    lang === 'ar'
      ? `هنا ${clinic}. تحرّر موعد${service ? ` لـ${service}` : ''} في ${when} الساعة ${hh}.`
      : `This is ${clinic}. A slot${service ? ` for ${service}` : ''} opened on ${when} at ${hh}.`,
  slotOfferTake: (lang: L) => p(lang, 'تريدينه؟ اضغطي هنا لحجزه، الأولى التي تضغط تحصل عليه:', 'Want it? Tap here to take it, first to tap gets it:'),
  hello: (lang: L, name: string) => (name ? p(lang, 'مرحبا {n} ✦', 'Hi {n} ✦', { n: name }) : p(lang, 'مرحبا ✦', 'Hi ✦')),
};
