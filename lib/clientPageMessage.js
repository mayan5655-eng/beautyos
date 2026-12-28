// lib/clientPageMessage.js
//
// The WhatsApp text that goes with the personal results page. Written like the cosmetician writing to her own client, in the
// feminine; the app opens it in HER WhatsApp from a tap (lib/whatsappLink) - it is never sent automatically.
// In the business's language (settings.branding.language): Hebrew (the default, unchanged), Arabic (to her, feminine), English.

const TEXT = {
  he: {
    hi: (first) => (first ? `היי ${first}!` : 'היי!'),
    photos: 'הכנתי לך דף אישי: התמונות מהטיפולים שלך, מה עשינו, והמלצות לשמירה על התוצאה.',
    plain: 'הכנתי לך דף אישי: מה עשינו, והמלצות לשמירה על התוצאה.',
    next: 'ומשם אפשר לקבוע גם את הטיפול הבא בלחיצה אחת.',
  },
  ar: {
    hi: (first) => (first ? `مرحبًا ${first}!` : 'مرحبًا!'),
    photos: 'جهّزت لكِ صفحة شخصية: صور علاجاتكِ، وما قمنا به، ونصائح للحفاظ على النتيجة.',
    plain: 'جهّزت لكِ صفحة شخصية: ما قمنا به، ونصائح للحفاظ على النتيجة.',
    next: 'ومن هناك يمكنكِ أيضًا حجز العلاج القادم بضغطة واحدة.',
  },
  en: {
    hi: (first) => (first ? `Hi ${first}!` : 'Hi!'),
    photos: 'I made you a personal page: the photos from your treatments, what we did, and tips to keep the result.',
    plain: 'I made you a personal page: what we did, and tips to keep the result.',
    next: 'You can also book your next treatment from there in one tap.',
  },
};

/** @param {{name?: string, businessName?: string, url: string, hasPhotos?: boolean, signoff?: string, lang?: 'he'|'ar'|'en'}} p */
export function clientPageMessage({ name, businessName, url, hasPhotos = false, signoff = '', lang = 'he' } = {}) {
  const T = TEXT[lang] || TEXT.he;
  const first = String(name || '').trim().split(/\s+/)[0];
  const lines = [T.hi(first), hasPhotos ? T.photos : T.plain, T.next, '', String(url || '').trim()];
  const sign = String(signoff || '').trim() || String(businessName || '').trim();
  if (sign) lines.push('', sign);
  return lines.join('\n');
}
