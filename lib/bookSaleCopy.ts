// lib/bookSaleCopy.ts
//
// The words of the "512 פרוטוקולים" sale, welcome and reading pages (app/protocols/*), in Hebrew, Arabic and English.
// Owner decisions 2026-12-16: 179 ₪, launch price 149 ₪, one payment; no credit toward a later plan, so nothing here promises one.
// "מצטרפת ל-Kalmea עכשיו? הספר כלול" is the only line about joining instead (a Kalmea plan includes the book).
import type { Dict } from './i18n/core.ts';
import { BOOK_PRICE, BOOK_LIST_PRICE } from './bookSale.ts';

export const BOOK_COPY: Dict = {
  title: { he: '512 פרוטוקולים', ar: '512 بروتوكول', en: '512 Protocols' },
  kicker: { he: 'ספר הפרוטוקולים של Kalmea', ar: 'كتاب البروتوكولات من Kalmea', en: 'The Kalmea protocol book' },
  lead: {
    he: 'לא רק מה יש בקרם, אלא מה עושים בטיפול. שלב אחרי שלב, מהאבחון ועד התוצאה.',
    ar: 'مش بس شو في بالكريم، كمان شو تعملي بالعلاج. خطوة بخطوة، من التشخيص للنتيجة.',
    en: 'Not just what is in the cream: what to do in the treatment. Step by step, from assessment to result.',
  },
  b1: { he: 'טיפולי פנים, פילינג, מכשירים, שעווה, ריסים, ציפורניים וגוף', ar: 'علاجات وجه، تقشير، أجهزة، شمع، رموش، أظافر وجسم', en: 'Facials, peels, devices, waxing, lashes, nails and body' },
  b2: { he: 'למי הטיפול מתאים, מתי לא לטפל, ומה אומרים ללקוחה', ar: 'لمين العلاج مناسب، إمتى ما بنعالج، وشو بنحكي للزبونة', en: 'Who each treatment suits, when not to treat, and what to tell your client' },
  b3: { he: 'בעברית, בערבית ובאנגלית, עם חיפוש לפי שם הטיפול', ar: 'بالعربي، بالعبري وبالإنجليزي، مع بحث حسب اسم العلاج', en: 'In English, Hebrew and Arabic, with search by treatment name' },
  b4: { he: 'גישה באפליקציה בכניסה אישית, וגם קובץ PDF אישי להורדה', ar: 'دخول بالتطبيق بحساب شخصي، وكمان ملف PDF شخصي للتنزيل', en: 'App access with your own login, plus a personal PDF to download' },
  price: { he: `${BOOK_PRICE} ₪`, ar: `${BOOK_PRICE} ₪`, en: `₪${BOOK_PRICE}` },
  listPrice: { he: `במקום ${BOOK_LIST_PRICE} ₪`, ar: `بدل ${BOOK_LIST_PRICE} ₪`, en: `instead of ₪${BOOK_LIST_PRICE}` },
  priceNote: { he: 'תשלום אחד, בלי מנוי', ar: 'دفعة وحدة، بدون اشتراك', en: 'One payment, no subscription' },
  name: { he: 'שם מלא', ar: 'الاسم الكامل', en: 'Full name' },
  email: { he: 'אימייל', ar: 'الإيميل', en: 'Email' },
  emailNote: { he: 'הכניסה לספר תהיה עם האימייל הזה.', ar: 'الدخول للكتاب بيكون بهاد الإيميل.', en: 'You will sign in to the book with this email.' },
  phone: { he: 'טלפון נייד', ar: 'رقم الجوال', en: 'Mobile number' },
  consent: { he: 'קראתי ואני מסכימה ל', ar: 'قرأت وبوافق على ', en: 'I have read and agree to the ' },
  consentAnd: { he: ' ול', ar: ' و', en: ' and the ' },
  terms: { he: 'תנאי השימוש', ar: 'شروط الاستخدام', en: 'terms of use' },
  privacy: { he: 'מדיניות הפרטיות', ar: 'سياسة الخصوصية', en: 'privacy policy' },
  pay: { he: 'לתשלום מאובטח', ar: 'للدفع الآمن', en: 'Continue to secure payment' },
  paying: { he: 'פותחת את עמוד התשלום…', ar: 'عم نفتح صفحة الدفع…', en: 'Opening the payment page…' },
  payNote: {
    he: 'התשלום בעמוד המאובטח של Grow, והאישור על התשלום נשלח ממנו. מיד אחרי התשלום בוחרים סיסמה ומתחילים לקרוא.',
    ar: 'الدفع بصفحة Grow الآمنة، ومنها بيوصلك تأكيد الدفع. بعد الدفع دغري بتختاري كلمة سر وبتبلشي تقري.',
    en: 'You pay on Grow\'s secure page, which also sends your payment confirmation. Right after paying you choose a password and start reading.',
  },
  join: { he: 'מצטרפת ל-Kalmea עכשיו? הספר כלול.', ar: 'عم تنضمي لـ Kalmea هلأ؟ الكتاب مشمول.', en: 'Joining Kalmea now? The book is included.' },
  joinLink: { he: 'להצטרפות', ar: 'للانضمام', en: 'Join Kalmea' },
  bought: { he: 'כבר קנית?', ar: 'اشتريتي قبل؟', en: 'Already bought it?' },
  login: { he: 'כניסה לספר', ar: 'الدخول للكتاب', en: 'Sign in to the book' },
  cancelled: { he: 'התשלום לא הושלם. אפשר לנסות שוב.', ar: 'الدفع ما كمل. فيكي تجربي كمان مرة.', en: 'The payment was not completed. You can try again.' },
  errEmail: { he: 'כדאי לבדוק את כתובת האימייל.', ar: 'تأكدي من الإيميل.', en: 'Please check the email address.' },
  errName: { he: 'צריך שם מלא.', ar: 'لازم الاسم الكامل.', en: 'Please enter your full name.' },
  errPhone: { he: 'צריך מספר נייד ישראלי, למשל 050-1234567.', ar: 'لازم رقم جوال إسرائيلي، مثلاً 050-1234567.', en: 'Please enter an Israeli mobile number, e.g. 050-1234567.' },
  errConsent: { he: 'צריך לאשר את התנאים.', ar: 'لازم توافقي على الشروط.', en: 'Please agree to the terms.' },
  errBusy: { he: 'יותר מדי ניסיונות. אפשר לנסות שוב בעוד כמה דקות.', ar: 'محاولات كتير. جربي كمان كم دقيقة.', en: 'Too many tries. Please try again in a few minutes.' },
  errPay: { he: 'עמוד התשלום לא נפתח כרגע. אפשר לנסות שוב, או לקנות בוואטסאפ.', ar: 'صفحة الدفع ما انفتحت هلأ. جربي كمان مرة، أو اشتري بالواتساب.', en: 'The payment page did not open. Try again, or buy on WhatsApp.' },
  whatsapp: { he: 'לקנייה בוואטסאפ', ar: 'للشراء بالواتساب', en: 'Buy on WhatsApp' },
  waText: { he: 'היי, אני רוצה את ספר הפרוטוקולים', ar: 'مرحبا، بدي كتاب البروتوكولات', en: "Hi, I'd like the protocol book" },
  // Welcome (after Grow)
  wWaiting: { he: 'התשלום מתעדכן אצלנו, עוד רגע…', ar: 'عم نستلم الدفع، لحظة…', en: 'We are receiving your payment, one moment…' },
  wSlow: { he: 'זה לוקח יותר מהרגיל. אפשר לרענן בעוד דקה, או לכתוב לנו בוואטסאפ.', ar: 'هاد آخذ وقت أكتر من العادة. حدّثي الصفحة كمان دقيقة، أو احكيلنا بالواتساب.', en: 'This is taking longer than usual. Refresh in a minute, or message us on WhatsApp.' },
  wThanks: { he: 'התשלום התקבל, תודה!', ar: 'وصل الدفع، شكراً!', en: 'Payment received, thank you!' },
  wChoose: { he: 'בחרי סיסמה, וזהו: הספר נפתח.', ar: 'اختاري كلمة سر، وخلص: الكتاب بينفتح.', en: 'Choose a password and the book opens.' },
  wEmail: { he: 'האימייל שלך לכניסה', ar: 'الإيميل للدخول', en: 'Your sign-in email' },
  wPassword: { he: 'סיסמה (8 תווים לפחות)', ar: 'كلمة السر (8 أحرف على الأقل)', en: 'Password (at least 8 characters)' },
  wOpen: { he: 'לפתוח את הספר', ar: 'افتحي الكتاب', en: 'Open the book' },
  wLoginTitle: { he: 'הספר פתוח לך.', ar: 'الكتاب مفتوحلك.', en: 'The book is yours.' },
  wLoginBody: { he: 'כבר יש לך חשבון Kalmea עם האימייל הזה: נכנסים עם הסיסמה שלו.', ar: 'عندك حساب Kalmea بهاد الإيميل: ادخلي بكلمة السر تبعه.', en: 'You already have a Kalmea account with this email: sign in with its password.' },
  wReview: { he: 'התשלום התקבל. אנחנו מסדרים את הגישה שלך ונחזור אלייך בהקדם.', ar: 'وصل الدفع. عم نرتب الدخول تبعك ومنرجعلك بأقرب وقت.', en: 'Payment received. We are setting up your access and will get back to you shortly.' },
  wFailed: { he: 'התשלום לא עבר, ולא חויבת. אפשר לנסות שוב.', ar: 'الدفع ما زبط، وما انخصم منك إشي. فيكي تجربي كمان مرة.', en: 'The payment did not go through and you were not charged. You can try again.' },
  wInvalid: { he: 'הקישור הזה לא תקין. אם שילמת, כתבי לנו בוואטסאפ ונסדר.', ar: 'هاد الرابط مش صحيح. إذا دفعتي، احكيلنا بالواتساب ومنرتبها.', en: 'This link is not valid. If you paid, message us on WhatsApp and we will sort it out.' },
  wTryAgain: { he: 'לנסות שוב', ar: 'جربي كمان مرة', en: 'Try again' },
  wErrPassword: { he: 'הסיסמה צריכה להיות באורך 8 תווים לפחות.', ar: 'كلمة السر لازم تكون 8 أحرف على الأقل.', en: 'The password needs at least 8 characters.' },
  wErrUsed: { he: 'הסיסמה כבר נבחרה. אפשר להיכנס, או לאפס אותה בעמוד הכניסה.', ar: 'كلمة السر انختارت قبل. ادخلي، أو غيريها من صفحة الدخول.', en: 'A password was already chosen. Sign in, or reset it on the sign-in page.' },
  wErr: { he: 'משהו נתקע אצלנו, לא אצלך. נסי שוב בעוד רגע.', ar: 'في إشي علق عنا، مش عندك. جربي كمان شوي.', en: 'Something got stuck on our side. Please try again in a moment.' },
  // Reader
  rTry: {
    he: 'רוצה גם יומן תורים, תזכורות ללקוחות ודוח הכנסות? אפשר לנסות את Kalmea חודש חינם.',
    ar: 'بدك كمان أجندة مواعيد، تذكيرات للزبونات وتقرير مدخولات؟ فيكي تجربي Kalmea شهر ببلاش.',
    en: 'Want a booking calendar, client reminders and an income report too? Try Kalmea free for a month.',
  },
  rTryBtn: { he: 'לנסות את Kalmea', ar: 'جربي Kalmea', en: 'Try Kalmea' },
  rSignOut: { he: 'יציאה', ar: 'خروج', en: 'Sign out' },
  rToApp: { he: 'חזרה ל-Kalmea', ar: 'رجوع لـ Kalmea', en: 'Back to Kalmea' },
};
