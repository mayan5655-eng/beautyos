// lib/skinScanRouteText.ts
//
// Every Hebrew line the skin-scan route (app/api/skin-scan/route.js) can put in front of a client, in one list, so the public
// scanner page (app/skin-scan/page.jsx) can show it in the business's language (Arab-sector pilot, Dec 2026). The route still
// answers in Hebrew; the page passes each message through tr(). The route itself is not a public lookup because its Claude
// prompt is Hebrew text that is not UI; this file is (scripts/i18n-extract.mjs), so the extractor asks for each translation.
// test-skin-scan-i18n.ts checks that every Hebrew error the route returns is listed here.
//
// The rest of the scanner's refusals (invalid link, image shape, /send) live in lib/skinScanGuard.ts, also a public lookup.

export const SKIN_SCAN_ROUTE_HE: readonly string[] = [
  // The fixed closing line the route writes into report.summary.
  'זו הערכה ראשונית, האבחון המלא בפגישה',
  'הסורק לא זמין כרגע. אפשר לפנות לעסק ישירות בוואטסאפ או בטלפון.',
  'סורק העור לא זמין כרגע. אפשר לנסות שוב בעוד כמה דקות, או לפנות ישירות לקוסמטיקאית והיא תשמח לעזור.',
  'סורק העור הגיע למכסת הסריקות החודשית של העסק. אפשר לפנות ישירות לקוסמטיקאית והיא תשמח לעזור.',
  'הניתוח לא הושלם הפעם. נסי שוב בעוד רגע.',
  'לא הצלחנו לנתח את התמונה. נסי תמונה ברורה יותר.',
  'לא זוהו פנים ברורות בתמונה. נסי סלפי באור טוב, בלי איפור כבד.',
  'משהו השתבש בסריקה. נסי שוב בעוד רגע.',
  // app/api/skin-scan/send/route.js
  'הדוח לא נשלח. בדקי שמספר הטלפון תקין.',
  'משהו נתקע אצלנו. אפשר לנסות שוב בעוד רגע.',
];
