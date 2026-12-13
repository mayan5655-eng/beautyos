// Shot list for the owner: what to film for the nail chapters (18 manicure, 19 gel/builder/acrylic, 20 pedicure).
// One short clip per step, built from the protocol steps. Once a clip is uploaded (unlisted), its link goes into
// videos.json and the book shows a QR code at that step; the phone pages and the web edition show a button.
// Usage: node gen_shotlist.mjs [chapters, default 18,19,20] -> out/shotlist.html + .pdf
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
const DIR = path.dirname(new URL(import.meta.url).pathname), OUT = path.join(DIR, 'out');
const CH = (process.argv[2] || '18,19,20').split(',').map(Number);
const clean = s => String(s ?? '').replace(/<[^>]+>/g, '').replace(/\[\[(.+?)\]\]/g, '$1').replace(/\{\{form:[a-z-]+\}\}/g, 'הטופס').trim();
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const P = readdirSync(path.join(DIR, 'protocols')).filter(f => f.endsWith('.json')).sort()
  .map(f => JSON.parse(readFileSync(path.join(DIR, 'protocols', f), 'utf8'))).filter(p => CH.includes(p.chapter));
// steps that are talk or paperwork only are not worth a clip
const TALK = /שיחה|טפסים|תיעוד|רישום|הסבר ללקוחה|הנחיות לבית|תשלום/;
let clips = 0;
const body = P.map(p => {
  const rows = p.steps.map((s, i) => {
    const film = !TALK.test(s.title);
    if (film) clips++;
    return `<tr class="${film ? '' : 'skip'}"><td class="n">${i + 1}</td><td><b>${esc(clean(s.title))}</b><div>${esc(clean(s.text))}</div>${s.stop ? `<div class="st">להראות גם: ${esc(clean(s.stop).split(':')[0])}</div>` : ''}</td><td>${film ? '30 עד 60 שניות' : 'בלי סרטון'}</td><td class="box"></td></tr>`;
  }).join('');
  return `<section><h2>${esc(p.number)} ${esc(clean(p.title))}</h2><table><tr><th>שלב</th><th>מה מצלמים</th><th>אורך</th><th>צולם</th></tr>${rows}</table></section>`;
}).join('');
const font = `file://${path.resolve(DIR, '../../public/design-fonts/Heebo.ttf')}`;
const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>רשימת צילומים: ציפורניים</title><style>
@font-face{font-family:Heebo;src:url(${font});font-weight:100 900}@page{size:A4;margin:14mm}
body{font-family:Heebo,sans-serif;color:#1F3A30;font-size:10pt;line-height:1.5}h1{font-size:22pt;margin:0}h2{font-size:13pt;margin:7mm 0 2mm;border-bottom:2px solid #E9A9A1;page-break-after:avoid}
.intro{background:#DCE4D5;border-radius:3mm;padding:3mm 5mm;margin:4mm 0}.intro li{margin:1mm 0}
table{width:100%;border-collapse:collapse}th,td{border-bottom:1px solid #DCE4D5;padding:1.5mm 2mm;text-align:right;vertical-align:top}th{font-size:9pt;color:#6b7f76}
td.n{font-weight:700;width:8mm}td div{color:#3d564b;font-size:9pt}td .st{color:#8a3a31}tr.skip{color:#9aa8a0}tr.skip td div{display:none}td.box{width:12mm;border:1px solid #9fb09a}tr{page-break-inside:avoid}
</style></head><body><h1>רשימת צילומים: ציפורניים</h1>
<div class="intro"><b>${clips} סרטונים קצרים, אחד לכל שלב שכדאי לראות.</b><ul>
<li>מצלמים בטלפון, לרוחב, מלמעלה על הידיים, באור יום או מנורת שולחן לבנה. בלי פנים של הלקוחה.</li>
<li>סרטון לכל שלב, 30 עד 60 שניות, בלי מוזיקה. אפשר לדבר תוך כדי, או להוסיף כתוביות.</li>
<li>שמות מוצרים ומותגים לא מראים במצלמה, כמו בספר.</li>
<li>מעלים ליוטיוב כ"לא רשום" (Unlisted): חינם, ורק מי שיש לה הקישור רואה. שולחים לי את הקישורים, ואני מכניס אותם לספר.</li>
<li>שלבים באפור הם שיחה או ניירת, ולא צריך לצלם אותם.</li></ul></div>${body}</body></html>`;
writeFileSync(path.join(OUT, 'shotlist.html'), html);
const { chromium } = createRequire(import.meta.url)('playwright');
const br = await chromium.launch(); const pg = await br.newPage();
await pg.goto('file://' + path.join(OUT, 'shotlist.html')); await pg.waitForTimeout(300);
await pg.pdf({ path: path.join(OUT, 'shotlist.pdf'), format: 'A4', printBackground: true });
await br.close();
console.log(`shotlist: ${P.length} protocols, ${clips} clips -> out/shotlist.pdf`);
