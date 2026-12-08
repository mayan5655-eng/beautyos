// Sales page of the book (owner, Dec 2026: "a separate page, linked from Kalmea").
// Built only when the personal codes and the price are set (PB_PERSONAL_CODES=1 and PB_PRICE at build time):
// until then nothing about buying is shown anywhere. The button goes to /api/buy (Grow), see README.md.
export function salesPage({ price, protocols, foundations, chapters, videos, docs }) {
  const row = (t, s) => `<li><b>${t}</b><span>${s}</span></li>`;
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>התנ״ך של הקוסמטיקאית</title><meta name="description" content="ספר הפרוטוקולים המלא לקוסמטיקאית, מהאבחון ועד התוצאה">
<meta property="og:title" content="התנ״ך של הקוסמטיקאית"><meta property="og:description" content="ספר הפרוטוקולים המלא לקוסמטיקאית, מהאבחון ועד התוצאה"><meta property="og:image" content="og-book.jpg">
<link rel="icon" type="image/png" href="icon-192.png"><style>
@font-face{font-family:Heebo;src:url(Heebo.ttf);font-weight:100 900}
:root{--g:#1F3A30;--p:#E9A9A1;--s:#DCE4D5;--c:#FBF8F1}*{box-sizing:border-box}
body{margin:0;font-family:Heebo,sans-serif;background:var(--c);color:var(--g);line-height:1.6}
.wrap{max-width:760px;margin:0 auto;padding:28px 18px 60px}
.hero{text-align:center}.hero img{width:min(280px,70vw);height:auto;display:block;margin:0 auto 10px}
h1{font-size:clamp(28px,6vw,40px);margin:6px 0 4px;line-height:1.2}.sub{font-size:18px;color:#3f574c;margin:0 0 18px}
.buy{display:inline-block;background:var(--g);color:#fff;text-decoration:none;font-weight:700;font-size:18px;padding:14px 30px;border-radius:999px}
.price{font-size:15px;color:#4d6358;margin-top:8px}
h2{font-size:22px;margin:34px 0 12px}
ul.in{list-style:none;padding:0;margin:0;display:grid;gap:10px}ul.in li{background:#fff;border:1px solid #E6E0D2;border-radius:14px;padding:12px 14px}
ul.in b{display:block;font-size:16.5px}ul.in span{font-size:15px;color:#3f574c}
.note{font-size:14px;color:#4d6358;margin-top:26px}
.end{text-align:center;margin-top:34px}
</style></head><body><div class="wrap">
<div class="hero"><img src="img/book-3d.webp" alt="כריכת התנ״ך של הקוסמטיקאית" width="1094" height="1495">
<h1>התנ״ך של הקוסמטיקאית</h1><p class="sub">ספר הפרוטוקולים המלא, מהאבחון ועד התוצאה</p>
<a class="buy" href="/api/buy">לרכישת הספר</a><p class="price">${price} ₪ · גישה מיידית אחרי התשלום</p></div>
<h2>מה יש בספר</h2><ul class="in">
${row(`${protocols} פרוטוקולי טיפול`, 'צעד אחר צעד: מה בודקים, מתי עוצרים, ואיך מתאימים לכל סוג עור')}
${row(`${foundations} פרקי יסודות`, 'עור, אנטומיה של הפנים, בטיחות, היגיינה ותיעוד')}
${row(`${chapters} פרקים`, 'פנים, פילינג, מכשירים, שעווה, ריסים, ציפורניים וגוף')}
${videos ? row('סרטון קצר לכל פרוטוקול', 'השלבים בסרטון, ישר מהטלפון') : ''}
${row('חיפוש חכם', 'כותבים את השאלה כמו שהלקוחה שאלה, והספר מראה איפה התשובה')}
${row(`${docs.toLocaleString("en-US")} מסמכים להדפסה`, 'טפסים, דפי הנחיות ללקוחה, כרטיסי פרוטוקול וטופסי מעקב')}
${row('ספר אמיתי בטלפון ובמחשב', 'מדפדפים בעמודי הספר, ואפשר גם להוריד את הכול לטלפון ולעבוד בלי אינטרנט')}
</ul>
<p class="note">הספר הוא מדריך מקצועי לקוסמטיקאיות ואינו מחליף הכשרה מעשית או ייעוץ רפואי.</p>
<div class="end"><a class="buy" href="/api/buy">לרכישת הספר</a></div>
</div></body></html>`;
}
