// Landing and sales page of the book (owner, Dec 2026: "a separate page, linked from Kalmea", "prepare a landing page").
// Built into the site only when the personal codes and the price are set (PB_PERSONAL_CODES=1 and PB_PRICE at build time):
// until then nothing about buying is shown anywhere. The button goes to /api/buy (Grow), see README.md.
// img(name) maps a picture name (book-3d, sample-1..3) to its URL, so the same page can be previewed with inlined pictures.
export function salesPage({ price, was = 0, protocols, foundations, chapters, videos, docs, pages = 0, chapterList = [], img = n => `img/${n}.webp`, buy = '/api/buy' }) {
  const row = (t, s) => `<li><b>${t}</b><span>${s}</span></li>`;
  const priceLine = was > price ? `<s>${was} ₪</s> <b>${price} ₪</b> במחיר השקה` : `<b>${price} ₪</b>`;
  const cta = `<a class="buy" href="${buy}">לרכישת הספר</a><p class="price">${priceLine} · תשלום אחד, גישה מיידית</p>`;
  const q = (t, a) => `<details><summary>${t}</summary><p>${a}</p></details>`;
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>התנ״ך של הקוסמטיקאית</title><meta name="description" content="ספר הפרוטוקולים המלא לקוסמטיקאית, מהאבחון ועד התוצאה">
<meta property="og:title" content="התנ״ך של הקוסמטיקאית"><meta property="og:description" content="ספר הפרוטוקולים המלא לקוסמטיקאית, מהאבחון ועד התוצאה"><meta property="og:image" content="og-book.jpg">
<link rel="icon" type="image/png" href="icon-192.png"><link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Heebo:wght@400;500;700;800&display=swap" rel="stylesheet"><style>
:root{--g:#1F3A30;--p:#E9A9A1;--s:#DCE4D5;--c:#FBF8F1;--m:#4d6358}*{box-sizing:border-box}
body{margin:0;font-family:Heebo,sans-serif;background:var(--c);color:var(--g);line-height:1.6}
.wrap{max-width:920px;margin:0 auto;padding:0 18px}
section{padding:44px 0 8px}
.hero{background:var(--g);color:#fff;padding:40px 0 48px}.hero .wrap{display:grid;grid-template-columns:1fr 1fr;gap:28px;align-items:center}
.hero img{width:100%;max-width:360px;height:auto;display:block;margin:0 auto;filter:drop-shadow(0 24px 30px rgba(0,0,0,.35))}
.kick{display:inline-block;background:var(--p);color:var(--g);font-weight:700;font-size:14px;border-radius:999px;padding:3px 14px;margin-bottom:10px}
h1{font-size:clamp(32px,6vw,50px);margin:0 0 6px;line-height:1.12;font-weight:800}.sub{font-size:19px;opacity:.9;margin:0 0 22px}
.buy{display:inline-block;background:var(--p);color:var(--g);text-decoration:none;font-weight:800;font-size:19px;padding:15px 36px;border-radius:999px;box-shadow:0 8px 20px rgba(0,0,0,.18)}
.price{font-size:16px;margin:10px 0 0;opacity:.92}.price s{opacity:.7}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:-26px}
.stats div{background:#fff;border:1px solid #E6E0D2;border-radius:16px;padding:14px 8px;text-align:center;box-shadow:0 6px 18px rgba(31,58,48,.07)}
.stats b{display:block;font-size:28px;font-weight:800;line-height:1.1}.stats span{font-size:14px;color:var(--m)}
h2{font-size:clamp(24px,4.4vw,32px);margin:0 0 6px;line-height:1.25}.lead{font-size:17px;color:var(--m);margin:0 0 20px}
ul.in{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:1fr 1fr;gap:12px}ul.in li{background:#fff;border:1px solid #E6E0D2;border-radius:16px;padding:14px 16px}
ul.in b{display:block;font-size:17px}ul.in span{font-size:15px;color:var(--m)}
.pages{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}.pages figure{margin:0}.pages img{width:100%;height:auto;display:block;border-radius:6px;box-shadow:0 10px 28px rgba(31,58,48,.18);background:#fff}
.pages figcaption{font-size:14px;color:var(--m);text-align:center;margin-top:8px}
.chips{display:flex;flex-wrap:wrap;gap:8px}.chips span{background:var(--s);border-radius:999px;padding:5px 13px;font-size:15px;font-weight:500}
ol.how{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(3,1fr);gap:12px;counter-reset:h}
ol.how li{background:#fff;border:1px solid #E6E0D2;border-radius:16px;padding:16px;counter-increment:h}
ol.how li:before{content:counter(h);display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:var(--g);color:#fff;font-weight:800;margin-bottom:8px}
ol.how b{display:block;font-size:17px}ol.how span{font-size:15px;color:var(--m)}
.who{background:var(--s);border-radius:20px;padding:22px 22px 14px}.who ul{margin:0;padding:0 20px 0 0}.who li{margin:0 0 8px;font-size:16.5px}
details{background:#fff;border:1px solid #E6E0D2;border-radius:14px;padding:4px 16px;margin:0 0 10px}summary{font-weight:700;font-size:17px;cursor:pointer;min-height:44px;display:flex;align-items:center}details p{margin:0 0 12px;font-size:16px;color:var(--m)}
.end{background:var(--g);color:#fff;border-radius:24px;text-align:center;padding:34px 20px;margin:44px 0 20px}.end h2{color:#fff}
.note{font-size:14px;color:var(--m);text-align:center;margin:0 0 36px}
@media (max-width:720px){.hero .wrap{grid-template-columns:1fr;text-align:center}.hero img{max-width:250px}.stats{grid-template-columns:repeat(2,1fr)}ul.in,ol.how{grid-template-columns:1fr}.pages{grid-template-columns:1fr 1fr}.pages figure:last-child{display:none}}
</style></head><body>
<header class="hero"><div class="wrap"><div><span class="kick">ספר הפרוטוקולים המקצועי בעברית</span>
<h1>התנ״ך של הקוסמטיקאית</h1><p class="sub">כל טיפול, צעד אחר צעד, מהאבחון ועד התוצאה. בטלפון, במחשב ובלי אינטרנט.</p>${cta}</div>
<img src="${img('book-3d')}" alt="כריכת התנ״ך של הקוסמטיקאית" width="1094" height="1495"></div></header>
<div class="wrap"><div class="stats"><div><b>${protocols}</b><span>פרוטוקולי טיפול</span></div><div><b>${chapters}</b><span>פרקים</span></div>${pages ? `<div><b>${pages.toLocaleString('en-US')}</b><span>עמודים</span></div>` : `<div><b>${foundations}</b><span>פרקי יסודות</span></div>`}<div><b>${docs.toLocaleString('en-US')}</b><span>מסמכים להדפסה</span></div></div>

<section><h2>כל מה שצריך מול הלקוחה, במקום אחד</h2><p class="lead">לא עוד חיפוש בקבוצות ובסרטונים. פותחים את הפרוטוקול, ויודעים בדיוק מה עושים, באיזה סדר, ומתי עוצרים.</p>
<ul class="in">
${row(`${protocols} פרוטוקולי טיפול`, 'צעד אחר צעד: מה בודקים, מה מכינים, כמה זמן, ואיך מתאימים לכל סוג עור')}
${row(`${foundations} פרקי יסודות`, 'עור, אנטומיה של הפנים, בטיחות, היגיינה ותיעוד, בשפה פשוטה')}
${row('מתי לא עושים', 'התוויות נגד, סימני אזהרה ומה אומרים ללקוחה, בכל פרוטוקול')}
${videos ? row('סרטון קצר לכל פרוטוקול', 'רואים את השלבים בסרטון, ישר מהטלפון') : row('סדר עבודה ברור', 'שלבים ממוספרים, זמנים וחומרים לכל שלב')}
${row('חיפוש חכם', 'כותבים את השאלה כמו שהלקוחה שאלה, והספר מראה איפה התשובה')}
${row(`${docs.toLocaleString('en-US')} מסמכים להדפסה`, 'טפסי הסכמה, דפי הנחיות ללקוחה, כרטיסי פרוטוקול וטופסי מעקב')}
</ul></section>

<section><h2>ככה נראה הספר מבפנים</h2><p class="lead">עמודים אמיתיים מהספר. מדפדפים בו כמו בספר, ובלחיצה כפולה העמוד נפתח במסך מלא.</p>
<div class="pages"><figure><img src="${img('sample-1')}" alt="עמוד פתיחה של פרק" loading="lazy"><figcaption>פתיחת פרק</figcaption></figure><figure><img src="${img('sample-2')}" alt="כרטיס פרוטוקול" loading="lazy"><figcaption>כרטיס פרוטוקול</figcaption></figure><figure><img src="${img('sample-3')}" alt="עמוד פירוט של פרוטוקול" loading="lazy"><figcaption>הפירוט המלא</figcaption></figure></div></section>

${chapterList.length ? `<section><h2>${chapterList.length} פרקים, מהפנים ועד הגוף</h2><p class="lead">כל התחומים של חדר הטיפולים, מסודרים לפי נושא.</p><div class="chips">${chapterList.map(t => `<span>${t}</span>`).join('')}</div></section>` : ''}

<section><h2>איך זה עובד</h2><ol class="how">
<li><b>רוכשות</b><span>תשלום אחד מאובטח, בלי מנוי ובלי חיובים נוספים</span></li>
<li><b>מקבלות קוד אישי</b><span>מיד אחרי התשלום, יחד עם הקישור לספר</span></li>
<li><b>פותחות ועובדות</b><span>בטלפון או במחשב, ואפשר גם להוריד הכול לטלפון ולעבוד בלי אינטרנט</span></li>
</ol></section>

<section><div class="who"><h2>למי הספר מתאים</h2><ul>
<li>לקוסמטיקאית בתחילת הדרך, שרוצה ביטחון בכל טיפול</li>
<li>לקוסמטיקאית מנוסה, שרוצה סדר, סטנדרט אחיד ותשובות מהירות</li>
<li>לבעלת קליניקה, שרוצה שכל מי שעובדת אצלה תעבוד באותה שיטה</li>
</ul></div></section>

<section><h2>שאלות נפוצות</h2>
${q('איך מקבלים את הספר?', 'מיד אחרי התשלום מקבלים קוד אישי וקישור. פותחים את הקישור בטלפון או במחשב, מקלידים את הקוד, והספר פתוח.')}
${q('אפשר לעבוד בלי אינטרנט?', 'כן. בלחיצה אחת מורידים את הספר לטלפון, ומאז כל פרוטוקול, החיפוש והטפסים נפתחים גם בלי קליטה.')}
${q('יש גם קובץ PDF?', 'כן. אפשר להוריד את כל הספר כקובץ PDF אחד, וגם להדפיס כל מסמך בנפרד.')}
${q('זה תשלום חודשי?', 'לא. משלמים פעם אחת והספר שלך.')}
${q('הספר מחליף קורס או הכשרה?', 'לא. הספר הוא מדריך עבודה לקוסמטיקאיות, ומשלים הכשרה מעשית. הוא אינו מחליף ייעוץ רפואי.')}
</section>

<div class="end"><h2>הספר שיהיה פתוח אצלך בכל טיפול</h2><p class="sub">${protocols} פרוטוקולים, ${chapters} פרקים ויותר מ${docs >= 1000 ? 'אלף' : docs} מסמכים, בטלפון שלך.</p>${cta}</div>
<p class="note">הספר הוא מדריך מקצועי לקוסמטיקאיות ואינו מחליף הכשרה מעשית או ייעוץ רפואי.</p>
</div></body></html>`;
}
