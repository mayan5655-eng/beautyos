// lib/publicErrors.ts
//
// Every refusal a few public routes can send her CLIENT, in one list, so the page the client is on can show it in the business's
// language (settings.branding.language), the same way lib/bookingErrors.ts does for the booking route: the route keeps answering
// in Hebrew (a Hebrew business sees exactly what it saw), and the page passes the text through tr(), whose Arabic and English
// tables (lib/i18n/strings/public.*.json) hold each line. This file is in the extractor's public lookups
// (scripts/i18n-extract.mjs), so test-i18n.ts refuses a line here without both translations, and test-client-lang-rest.ts checks
// that every Hebrew error literal the routes return is listed here.
//
//   app/api/waitlist/join           -> app/WaitlistJoin.jsx
//   app/api/vouchers/buy            -> app/[slug]/gift/GiftPurchase.tsx
//   app/api/reviews(+/feedback)     -> app/review/page.jsx (lib/reviewVisit.js too)
//   app/api/grow/deposit/pay        -> app/BookingPage.jsx (lib/grow/cancelFees.ts freshDepositLink / freshCardLink)
//   app/api/grow/wallet             -> app/pay/[token]/PayClient.jsx (lib/grow/wallet.ts startWalletSession)
//   app/api/confirm(+/reschedule)   -> app/confirm (these also translate on the server once the business is known)
//
// Not here: the rate-limit answers (lib/rateLimit.ts), which carry a time in the sentence and stay Hebrew for now.

export const PUBLIC_ERRORS_HE: readonly string[] = [
  // waitlist/join
  'משהו נתקע אצלנו, אפשר לנסות שוב בעוד רגע או לשלוח הודעה לעסק',
  'הקישור אינו תקין',
  'חסרים שם וטיפול',
  'הטיפול הזה לא זמין כרגע להרשמה',
  'אי אפשר להירשם כרגע. אפשר לשלוח הודעה לעסק.',
  // vouchers/buy
  'רכישת שובר אונליין לא זמינה כרגע. אפשר לרכוש שובר ישירות בעסק.',
  'כתבי את השם שלך',
  'כתבי למי השובר',
  'מספר הטלפון לא תקין',
  'האפשרות שבחרת כבר לא זמינה. רענני את הדף ובחרי שוב.',
  'מספר הטלפון לא מתאים לתשלום באשראי.',
  // reviews, reviews/feedback, lib/reviewVisit.js
  'לא הצלחנו לטעון את הפרטים',
  'התור לא נמצא',
  'כמה כוכבים? אפשר לבחור דירוג',
  'התור הזה בוטל, אז אי אפשר להשאיר עליו ביקורת',
  'לא הצלחנו לשמור את הביקורת',
  'התור הזה לא התקיים, אז אין עליו מה לספר',
  'ההודעה ארוכה מדי',
  'איך היה? אפשר לבחור תשובה',
  'לא הצלחנו לשמור, אפשר לנסות שוב',
  // grow/deposit/pay and lib/grow/cancelFees.ts (the client's side)
  'התשלום באשראי לא זמין כרגע. העסק ייצור איתך קשר.',
  'משהו נתקע, נסי שוב בעוד רגע',
  'לא נמצאה מקדמה לתור הזה',
  'המקדמה כבר שולמה. התור שלך מאושר.',
  'הזמן לתשלום המקדמה עבר והתור שוחרר. אפשר לקבוע תור חדש.',
  'התשלום לא זמין כרגע',
  'לא הצלחנו לפתוח את דף התשלום, נסי שוב',
  'לא נמצאה שמירת כרטיס לתור הזה',
  'הכרטיס כבר נשמר. התור שלך קבוע.',
  'שמירת הכרטיס לא זמינה כרגע',
  'לא הצלחנו לפתוח את הדף המאובטח, נסי שוב',
  // grow/wallet and lib/grow/wallet.ts
  'התשלום אונליין לא פתוח כרגע אצל העסק. אפשר לפנות לעסק ישירות כדי לשלם.',
  'כדי להמשיך לתשלום צריך לסמן את האישור.',
  'התשלום הזה עוד לא זמין.',
  'הקישור הזה לא תקין',
  'התשלום הזה כבר התקבל. תודה!',
  'הקישור הזה כבר לא פעיל',
  'תוקף הקישור הסתיים. אפשר לבקש קישור חדש.',
  'התשלום הזה עוד לא זמין. אפשר לפנות לעסק.',
  'לא הצלחנו לפתוח את התשלום. אפשר לפנות לעסק.',
  'Grow לא פתחה את התשלום. נסי שוב בעוד רגע.',
  'לא הצלחנו להגיע ל-Grow. לא חויבת, אפשר לנסות שוב.',
  // confirm, confirm/reschedule
  'הקישור אינו תקין או שפג תוקפו',
  'הגדרות שרת חסרות',
  'משהו נתקע אצלנו, אפשר לנסות שוב בעוד רגע?',
  'לא הצלחנו לעדכן את התור',
  'שגיאה בשרת',
];
