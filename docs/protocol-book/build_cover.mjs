// docs/protocol-book/build_cover.mjs — the book cover with live Hebrew text (never text inside the AI image).
//   node docs/protocol-book/build_cover.mjs  → out/cover-<n>.png (+ out/cover.pdf for the chosen title, COVERS[0])
import { writeFileSync, mkdirSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
// LANG_ED=en: the UK English cover (LTR, English text) -> out/en/cover-1.png
const EN = process.env.LANG_ED === 'en';
const DIR = path.dirname(fileURLToPath(import.meta.url)), OUT = path.join(DIR, 'out', EN ? 'en' : ''); mkdirSync(OUT, { recursive: true });
const IMG = EN ? `${pathToFileURL(path.join(DIR, 'images')).href}/` :`file://${path.join(DIR, 'images')}/`, FONT = EN ? pathToFileURL(path.resolve(DIR, '../../public/design-fonts/Heebo.ttf')).href : `file://${path.resolve(DIR, '../../public/design-fonts/Heebo.ttf')}`;
// the protocol count on the cover is the book's own count (same rule as the title page in build_book.mjs), never typed in
const PFILES = new Set(readdirSync(path.join(DIR, 'protocols')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, 5)));
const NP = EN ? readdirSync(path.join(DIR, 'protocols-en')).filter((f) => f.endsWith('.json') && existsSync(path.join(OUT, f.replace(/\.json$/, '.html')))).length
  : JSON.parse(readFileSync(path.join(DIR, 'chapters.json'), 'utf8')).filter((c) => c.chapter !== 1).flatMap((c) => c.protocols || []).filter((x) => PFILES.has(x.id)).length;
// [kicker, title, subtitle]; first = recommended
// owner's own face-anatomy picture on the cover (Dec 2026); empty string brings back the earlier illustration
const COVER_FACE = 'cover-face-owner.jpg';
export const COVERS = EN ? [['The Beauty Therapist’s Protocol Book', 'The full protocol book, from assessment to results', `UK edition for England: ${NP} step-by-step treatment protocols for beauty therapists, with skin assessment, adjustments for every skin type, safety and forms`]] : [
  // chosen by the owner: the book name is the main title
  ['התנ״ך של הקוסמטיקאית', 'ספר הפרוטוקולים המלא, מהאבחון ועד התוצאה', `${NP} פרוטוקולי טיפול לקוסמטיקאית, צעד אחר צעד: אבחון עור, התאמה לכל סוג עור, בטיחות וטפסים`],
  ['המדריך המקצועי לקוסמטיקאית', 'לטפל נכון, בביטחון', '500 פרוטוקולים מוסברים בשפה פשוטה, מהטיפול הראשון ועד הטיפול המתקדם'],
  ['אטלס הטיפולים', 'לקוסמטיקאית המקצועית', 'פנים, פילינג, מכשירים, שעווה, ריסים, ציפורניים וגוף: 500 פרוטוקולים, צעד אחר צעד'],
];
const page = ([k, t, s], main) => `<!doctype html><html lang="${EN ? 'en-GB' : 'he'}" dir="${EN ? 'ltr' : 'rtl'}"><head><meta charset="utf-8"><style>
@font-face{font-family:Heebo;src:url(${FONT});font-weight:100 900}@page{size:A4;margin:0}*{margin:0;box-sizing:border-box}
body{width:210mm;height:297mm;background:#FBF8F1;font-family:Heebo;color:#1F3A30;position:relative;overflow:hidden}
.fr{position:absolute;inset:7mm;border:1.2px solid #1F3A30}
.top{position:absolute;top:15mm;left:0;right:0;text-align:center}.logo{height:19mm}
.k{font-size:14pt;font-weight:600;letter-spacing:.18em;margin-top:5mm;color:#4d6358}
h1{font-size:40pt;font-weight:800;line-height:1.1;margin-top:1.5mm}
.s{font-size:12.5pt;line-height:1.5;margin:3.5mm auto 0;max-width:150mm;color:#2f463c}
.big{font-size:42pt;margin-top:5mm;letter-spacing:-.01em}.tl{font-size:19pt;font-weight:600;color:#3f574c;margin-top:1.5mm}
.rule{width:22mm;height:2.5px;background:#E9A9A1;margin:4.5mm auto 0;border-radius:2px}
.img.own{width:auto;height:172mm;mix-blend-mode:multiply;-webkit-mask-image:linear-gradient(to bottom,transparent,#000 6%,#000 90%,transparent),linear-gradient(to right,transparent,#000 8%,#000 92%,transparent);-webkit-mask-composite:source-in;mask-image:linear-gradient(to bottom,transparent,#000 6%,#000 90%,transparent),linear-gradient(to right,transparent,#000 8%,#000 92%,transparent);mask-composite:intersect}
.img{position:absolute;bottom:20mm;left:50%;transform:translateX(-50%);width:162mm;-webkit-mask-image:linear-gradient(to bottom,transparent,#000 9%,#000 94%,transparent);mask-image:linear-gradient(to bottom,transparent,#000 9%,#000 94%,transparent)}
.ft{position:absolute;bottom:11mm;left:18mm;right:18mm;border-top:1px solid #1F3A30;padding-top:2mm;display:flex;justify-content:space-between;font-size:9pt;color:#4d6358}
${EN ? '.big{font-size:31pt;line-height:1.12;padding:0 16mm}.tl{font-size:14.5pt;margin-top:3mm}.s{font-size:12pt}' : ''}</style></head><body><div class="fr"></div><div class="top"><img class="logo" src="${IMG}logo-kalmea.png" alt="kalmea">
${main ? `<h1 class="big">${k}</h1><div class="tl">${t}</div>` : `<div class="k">${k}</div><h1>${t}</h1>`}<div class="rule"></div><div class="s">${s}</div></div>
<img class="img${COVER_FACE ? ' own' : ''}" src="${IMG}${COVER_FACE || 'cover-anatomy.jpg'}" alt=""><div class="ft"><span>${EN ? 'Face · Peels · Devices · Waxing · Lashes · Nails · Body' : 'פנים · פילינג · מכשירים · שעווה · ריסים · ציפורניים · גוף'}</span><span>kalmea.app</span></div></body></html>`;
const { chromium } = createRequire(import.meta.url)('playwright');
// PB_CHROME: use an installed Chrome instead of Playwright's own
const b = await chromium.launch(process.env.PB_CHROME ? { executablePath: process.env.PB_CHROME } : undefined); const pg = await b.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 1.5 });
for (const [i, c] of COVERS.entries()) {
  const f = path.join(OUT, `cover-${i + 1}.html`); writeFileSync(f, page(c, i === 0));
  await pg.goto(EN ? pathToFileURL(f).href : `file://${f}`); await pg.waitForTimeout(300); await pg.screenshot({ path: path.join(OUT, `cover-${i + 1}.png`) });
  if (i === 0) await pg.pdf({ path: path.join(OUT, 'cover.pdf'), format: 'A4', printBackground: true });
}
await b.close(); console.log('covers', COVERS.length);
