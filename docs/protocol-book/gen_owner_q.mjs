// The owner's decision list from the layer-2 review: Hebrew questions, each with a recommended answer.
// Technical items (print layout, build tools) are left out: those are fixed directly, not asked.
// Usage: node gen_owner_q.mjs -> out/owner-questions.pdf
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
const DIR = path.dirname(new URL(import.meta.url).pathname), OUT = path.join(DIR, 'out');
const TECH = new Set([3, 10, 12, 68, 73, 95]);
const Q = JSON.parse(readFileSync(path.join(DIR, 'owner-questions.json'), 'utf8')).filter((x) => !TECH.has(x.n));
const ORDER = ['בטיחות', 'משפטי', 'מקצועי', 'עקביות בין פרוטוקולים', 'ניסוח ושפה'];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
let k = 0;
const body = ORDER.map((t) => { const g = Q.filter((x) => x.topic === t); if (!g.length) return '';
  return `<h2>${t} <small>(${g.length})</small></h2>` + g.map((x) => `<div class="q"><div class="h"><b>${++k}</b> <span>${esc(x.ref)} · ${esc(x.title)}</span></div><p>${esc(x.q)}</p><p class="r">${esc(x.rec)}</p></div>`).join(''); }).join('');
const font = `file://${path.resolve(DIR, '../../public/design-fonts/Heebo.ttf')}`;
writeFileSync(path.join(OUT, 'owner-questions.html'), `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>שאלות לבעלת הספר</title><style>
@font-face{font-family:Heebo;src:url(${font});font-weight:100 900}@page{size:A5;margin:10mm}
body{font-family:Heebo,sans-serif;color:#1F3A30;font-size:10.5pt;line-height:1.55;background:#FBF8F1}h1{font-size:18pt;margin:0}h2{font-size:13pt;margin:6mm 0 2mm;border-bottom:2px solid #E9A9A1}h2 small{color:#6b7f76;font-weight:400}
.intro{background:#DCE4D5;border-radius:3mm;padding:3mm 4mm}.q{background:#fff;border:1px solid #DCE4D5;border-radius:3mm;padding:2.5mm 3.5mm;margin:2.5mm 0;page-break-inside:avoid}
.h span{color:#6b7f76;font-size:9pt}.q p{margin:1mm 0}.r{color:#2B4A3E;background:#F4F7F1;border-radius:2mm;padding:1mm 2mm;font-weight:500}
</style></head><body><h1>שאלות שרק את יכולה להחליט</h1>
<div class="intro">הבדיקה המקצועית עברה על כל הספר ותיקנה ${'1,070'} דברים. נשארו ${Q.length} שאלות שהן החלטה שלך. ליד כל שאלה יש המלצה שלי, ותמיד בצד הזהיר.<br><b>הדרך הקלה:</b> לכתוב לי "מאשרת את כל ההמלצות", ואם יש שאלה שאת רוצה אחרת, רק את המספר שלה ומה את רוצה.</div>
${body}</body></html>`);
const { chromium } = createRequire(import.meta.url)('playwright');
const br = await chromium.launch(); const pg = await br.newPage();
await pg.goto('file://' + path.join(OUT, 'owner-questions.html')); await pg.waitForTimeout(300);
await pg.pdf({ path: path.join(OUT, 'owner-questions.pdf'), format: 'A5', printBackground: true });
await br.close(); console.log(`owner questions: ${Q.length} -> out/owner-questions.pdf`);
