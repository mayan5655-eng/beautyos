// The buyer's download: one folder and one zip with everything that works offline.
// Book PDF, search file (opens the book at the page), bonus booklets, forms and client sheets with her logo,
// and a "start here" page. Fonts are embedded so the HTML files look right on any computer.
// Usage: node make_bundle.mjs  (after build_book.mjs, gen_bonuses.mjs, gen_handouts.mjs, render.mjs, gen_docs.mjs)
import { readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, existsSync, statSync, readdirSync, cpSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
const DIR = path.dirname(new URL(import.meta.url).pathname);
const OUT = path.join(DIR, 'out'), B = path.join(OUT, 'bundle', 'kalmea-protocol-book');
rmSync(path.join(OUT, 'bundle'), { recursive: true, force: true }); mkdirSync(B, { recursive: true });
const FONT = 'data:font/ttf;base64,' + readFileSync(path.join(DIR, '../../public/design-fonts/Heebo.ttf')).toString('base64');
const embed = h => h.replace(/url\([^)]*Heebo\.ttf\)/g, `url(${FONT})`);
const BOOK = 'protocol-book.pdf';
const need = f => { const p = path.join(OUT, f); if (!existsSync(p)) throw new Error(`missing out/${f}: build it first`); return p; };

copyFileSync(need('book.pdf'), path.join(B, BOOK));
const search = readFileSync(need('search.html'), 'utf8').replace(/book\.pdf#page=/g, `${BOOK}#page=`);
if (!search.includes(`${BOOK}#page=`)) throw new Error('search links not rewritten');
writeFileSync(path.join(B, 'search.html'), search);
const BONUS = [['bonus-moments.pdf', 'מה עושים כשזה קורה', '18 מצבים שקורים בחדר הטיפולים, כל אחד בעמוד אחד: מה שואלים, מה ההחלטה, מה אומרים לה.'],
  ['bonus-can-i.pdf', 'אפשר לטפל בה היום?', 'כל מה שהספר אומר על תרופות ומצבים רפואיים, מרוכז לפי המצב.'],
  ['bonus-say.pdf', 'מה אומרים ללקוחה', 'משפטים מוכנים לפני הטיפול, בזמן הטיפול ואחריו.'],
  ['bonus-stop.pdf', 'מתי עוצרים', 'כל סימני העצירה של הספר, לפי טיפול.'],
  ['bonus-dictionary.pdf', 'המילון של הספר', 'כל מונח במילים פשוטות, עם הפרוטוקולים שבהם הוא מופיע.'],
  ['bonus-tracking.pdf', 'טופסי מעקב טיפול', 'כרטיס לקוחה, רישום טיפול, מעקב סדרה, בדיקת רגישות, תמונות, תגובה חריגה ושגרה ביתית. להדפסה ולמילוי ביד.']]; // gen_tracking.mjs
for (const [f] of BONUS) copyFileSync(need(f), path.join(B, f));
const CARDS = 'protocol-cards.pdf'; // one "at a glance" card per A4 page (gen_cards.mjs --pdf, run by build_book.mjs)
copyFileSync(need('cards.pdf'), path.join(B, CARDS));
for (const f of ['forms.html', 'handouts.html']) writeFileSync(path.join(B, f), embed(readFileSync(need(f), 'utf8')));
writeFileSync(path.join(B, 'tracking.html'), embed(readFileSync(need('tracking.html'), 'utf8'))); // tracking forms, fillable on screen (gen_tracking.mjs)
// the documents center (gen_docs.mjs): every printable document, pick and print. Latin folder name, safe in any unzip.
const DOCS = 'documents';
cpSync(path.dirname(need('docs/index.html')), path.join(B, DOCS), { recursive: true });

const row = (href, title, text) => `<a class="row" href="${href}"><b>${title}</b><span>${text}</span></a>`;
writeFileSync(path.join(B, '0-start-here.html'), `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>פתחי אותי קודם</title><style>
@font-face{font-family:Heebo;src:url(${FONT});font-weight:100 900}
*{box-sizing:border-box}body{font-family:Heebo,sans-serif;background:#FBF8F1;color:#1F3A30;margin:0 auto;max-width:680px;padding:24px 16px 40px;font-size:17px;line-height:1.6}
h1{font-size:28px;margin:0}h2{font-size:19px;margin:24px 0 6px}.sub{color:#3d564b;margin:4px 0 16px}
.row{display:block;background:#fff;border:1px solid #DCE4D5;border-radius:14px;padding:12px 16px;margin:8px 0;color:#1F3A30;text-decoration:none}.row b{display:block;font-size:18px}.row span{color:#3d564b;font-size:15px}
.main{border:2px solid #1F3A30}.tip{background:#DCE4D5;border-radius:14px;padding:12px 16px}ol{padding-inline-start:22px}
</style></head><body>
<h1>התנ״ך של הקוסמטיקאית</h1><p class="sub">ברוכה הבאה. כל הקבצים שבתיקייה הזאת שלך, ועובדים גם בלי אינטרנט. כדאי להשאיר את כולם יחד באותה תיקייה.</p>
<h2>מתחילים כאן</h2>
${row(BOOK, 'הספר המלא', 'כל הפרוטוקולים, היסודות, תוכן העניינים, מפתח שאלות, מפתח לפי מה שרואים על העור וטבלת הריון. כל מספר בספר הוא קישור.')}
${row('search.html', 'חיפוש בספר', 'כותבים שאלה כמו שהלקוחה שאלה, לוחצים על התוצאה, והספר נפתח בעמוד הנכון. עובד הכי טוב במחשב.')}
<h2>מתנות שמגיעות עם הספר</h2>
${BONUS.map(([f, t, x]) => row(f, t, x)).join('\n')}
<h2>לעבודה עם לקוחות</h2>
${row(`${DOCS}/index.html`, 'המסמכים להדפסה', 'כל הטפסים, הדפים ללקוחה, כרטיסי העבודה והבונוסים במקום אחד. מסמנים מה צריך ומדפיסים רק אותו, או מורידים כל מסמך כקובץ PDF.')}
${row(CARDS, 'כרטיסי מבט אחד', 'כל פרוטוקול בעמוד אחד: השלבים, הנתונים החשובים, למי מתאים ומתי לא מטפלים היום. להדפסה ולתלייה בחדר הטיפולים.')}
${row('forms.html', 'טפסים עם הלוגו שלך', 'הצהרת בריאות, הסכמה לטיפול ונספחים לכל סוג טיפול. מוסיפים לוגו פעם אחת ומדפיסים.')}
${row('handouts.html', 'דפי הנחיות ללקוחה', 'דף אחד לכל טיפול: מה צפוי, מה עושים בבית ומתי להתקשר. עם הלוגו, השם והטלפון שלך.')}
${row('tracking.html', 'טופסי מעקב עם הלוגו שלך', 'אותם טופסי מעקב, למילוי על המסך או להדפסה, עם הלוגו, השם והטלפון שלך.')}
<h2>בטלפון</h2>
<div class="tip"><ol><li>מעבירים את קובץ הספר לטלפון.</li><li>פותחים אותו באפליקציה החינמית Adobe Acrobat Reader. החיפוש בה מהיר, והקישורים שבתוך הספר עובדים.</li><li>מחפשים מילה עם סמל הזכוכית המגדלת, או פותחים את עמוד "מאיפה מתחילים" בתחילת הספר.</li></ol></div>
<p class="sub" style="margin-top:20px">הספר הוא חומר לימוד מקצועי ולא תחליף לאבחון או לטיפול רפואי. בחירום רפואי מתקשרים קודם למד"א 101.</p>
</body></html>`);

const zip = path.join(OUT, 'bundle', 'kalmea-protocol-book.zip');
execFileSync('zip', ['-qr', '-9', zip, 'kalmea-protocol-book'], { cwd: path.join(OUT, 'bundle') });
console.log(`bundle: out/bundle/kalmea-protocol-book (${readdirSync(B).length} files), zip ${(statSync(zip).size / 1024 / 1024).toFixed(0)} MB`);
