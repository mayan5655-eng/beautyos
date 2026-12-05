// docs/protocol-book/build_spread.mjs
//
// Book layout (A4 pages, RTL, shown as two-page spreads): renders one protocol as a sequence of book pages
//   page 1: opener (title, purpose, who it suits, contraindications, equipment, preparation)
//   page 2: anatomy plate (face muscles + skin cross-section, vector Hebrew labels with leader lines)
//   page 3+: numbered steps (photo when there is one, "what to check", "when to stop")
//   last:   aftercare, when to refer, adjust table, sources + professional-review date, page glossary
// Outputs out/book-<id>.html, out/book-<id>.pdf and out/book-<id>-spread-N.png (preview of each spread).
//
//   node docs/protocol-book/build_spread.mjs [protocol-id]   (default: 03-01-classic-deep-cleansing)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(DIR, 'out');
mkdirSync(OUT, { recursive: true });
const id = process.argv[2] || '03-01-classic-deep-cleansing';
const J = (f) => JSON.parse(readFileSync(path.join(DIR, f), 'utf8'));
const p = J(`protocols/${id}.json`);
const muscles = J('foundations/01-05-muscles.json');
const skin = J('figures/skin-cross-section.json');
const FORMS = Object.fromEntries(['general', 'skin-assessment', 'treatment-consent', 'pregnancy', 'peel', 'devices', 'needles', 'plasma', 'hair-removal', 'brows-lashes', 'nails', 'body', 'self-tan', 'minor-consent', 'photo-consent']
  .map((f) => { try { const x = J(`forms/${f}.json`); return [x.id, x]; } catch { return null; } }).filter(Boolean));
const IMG = `file://${path.join(DIR, 'images')}/`;
const FONT = `file://${path.resolve(DIR, '../../public/design-fonts/Heebo.ttf')}`;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const t = (s) => String(s ?? '').replace(/\[\[(.+?)\]\]/g, '<span class="t">$1</span>')
  .replace(/\{\{form:([a-z-]+)\}\}/g, (_, f) => `<a class="fl" href="forms.html#${f}">${FORMS[f]?.title || f}</a>`)
  .replace(/(\d+%?)\s*–\s*(\d+%?)/g, '<span dir="ltr" style="unicode-bidi:isolate">$1–$2</span>');
const ul = (a, cls = '') => `<ul class="${cls}">${a.map((x) => `<li>${t(x)}</li>`).join('')}</ul>`;

// Vector label layer: image in the middle, labels in the side columns, leader lines to exact points.
function plate({ image, w, h, labels }, { width = 1000, imgW = 520, gap = 26, size = 19 } = {}) {
  const scale = imgW / w, H = Math.round(h * scale), x0 = (width - imgW) / 2;
  const pts = labels.map((l) => ({ ...l, px: x0 + l.x * scale, py: l.y * scale, side: l.x < w / 2 ? 'L' : 'R' }));
  const place = (side) => {
    const a = pts.filter((q) => q.side === side).sort((m, n) => m.py - n.py);
    let last = -Infinity;
    for (const q of a) { q.ly = Math.max(q.py, last + gap); last = q.ly; }
    const over = last - (H - 6);
    if (over > 0) for (const q of a) q.ly -= over; // keep inside the plate
    return a;
  };
  const all = [...place('L'), ...place('R')];
  const svg = all.map((q) => {
    const lx = q.side === 'L' ? x0 - 10 : x0 + imgW + 10;
    const tx = q.side === 'L' ? x0 - 16 : x0 + imgW + 16;
    const anchor = q.side === 'L' ? 'start' : 'end'; // RTL text: start = right edge
    return `<polyline points="${tx - (q.side === 'L' ? -4 : 4)},${q.ly} ${lx},${q.ly} ${q.px},${q.py}" fill="none" stroke="#1F3A30" stroke-width="1.3"/>`
      + `<circle cx="${q.px}" cy="${q.py}" r="4.2" fill="#fff" stroke="#1F3A30" stroke-width="1.6"/>`
      + `<text x="${tx}" y="${q.ly + size * 0.34}" text-anchor="${anchor}" direction="rtl" font-size="${size}" font-weight="600" fill="#1F3A30">${esc(q.name)}</text>`;
  }).join('');
  return `<svg class="plate" viewBox="0 0 ${width} ${H}" xmlns="http://www.w3.org/2000/svg"><image href="${IMG}${image}" x="${x0}" y="0" width="${imgW}" height="${H}"/>${svg}</svg>`;
}
// plate uses the image without its top logo strip (the page header already carries the logo)
const CROP = 215;
const muscleFig = { image: 'anatomy-muscles-plate.jpg', w: 1024, h: 1536 - CROP, labels: muscles.markers.map((m) => ({ x: (m.x / 100) * 1024, y: (m.y / 100) * 1536 - CROP, name: m.name })) };

const head = (side, n) => `<header><img class="logo" src="${IMG}logo-kalmea.png" alt="kalmea"><div class="rh">פרק ${p.chapter} · ${p.chapterTitle}</div></header>`;
const foot = (n) => `<footer><span>ספר הפרוטוקולים</span><b>${n}</b></footer>`;
const pageWrap = (n, inner, cls = '') => `<section class="page ${n % 2 ? 'r' : 'l'} ${cls}">${head(n % 2 ? 'r' : 'l', n)}<div class="body">${inner}</div>${foot(n)}</section>`;
const box = (title, inner, cls = '') => `<div class="box ${cls}"><h3>${title}</h3>${inner}</div>`;

// Shapes + words, never colour alone (colour-blind safe): ✓ suits / ✕ do not treat / ! treat with adjustment.
const glance = p.glance ? `<div class="glance">${p.glance.map(([k, v]) => `<div><small>${k}</small><b>${t(v)}</b></div>`).join('')}</div>` : `<div class="tags">${p.tags.map((x) => `<span>${t(x)}</span>`).join('')}</div>`;
const opener = `<div class="kick">פרוטוקול ${p.number}</div><h1>${p.title}</h1><p class="lead">${t(p.subtitle)}</p>${glance}
${p.prereq ? box('<i class="ic ad">!</i>תנאים מוקדמים: בלי כל אלה לא מטפלים', ul(p.prereq.items, 'ad') + (p.prereq.why ? `<p class="why">${t(p.prereq.why)}</p>` : ''), 'amber') : ''}
${box('מטרה ואיך זה עובד', `<p><b>${t(p.purpose || '')}</b></p><p>${t(p.what.text)}</p><p class="why">${t(p.what.why)}</p>`, 'sage')}
${box('<i class="ic ok">✓</i>למי מתאים', ul(p.suits, 'yes'))}
${p.contra.adapt ? `<div class="cols">${box('<i class="ic no">✕</i>לא מטפלים', ul(p.contra.items, 'no'), 'red')}${box('<i class="ic ad">!</i>מטפלים, אבל בהתאמה', ul(p.contra.adapt, 'ad'), 'amber')}</div>` : box('<i class="ic no">✕</i>לא מטפלים', ul(p.contra.items, 'no'), 'red')}
<p class="why">${t(p.contra.why)}</p>`;
const before = `<div class="cols">${box('ציוד ותכשירים', ul(p.equipment || []))}${box('הכנת המטופלת', (p.prep?.cards || []).map(([a, b]) => `<p><b>${a}:</b> ${t(b)}</p>`).join('') + `<p class="forms">טפסים: ${(p.forms || []).map((f) => `<a class="fl" href="forms.html#${f}">${FORMS[f]?.title || f}</a>`).join(' · ')}</p>`, 'sage')}</div>`;
const mistakes = p.mistakes ? box('טעויות נפוצות ואיך נמנעים מהן', `<div class="mist">${p.mistakes.map(([a, b]) => `<div><p class="x"><i class="ic no">✕</i>${t(a)}</p><p class="v"><i class="ic ok">✓</i>${t(b)}</p></div>`).join('')}</div>`) : '';
const say = p.say ? box('מה אומרים ללקוחה', p.say.map(([a, b]) => `<p class="say"><b>${a}</b>${t(b)}</p>`).join(''), 'sage') : '';
// One-page quick card for the treatment room: print, laminate, tick.
const quick = `<div class="newpage quick"><h2 class="ph">כרטיס עבודה מהיר · ${p.number} ${p.title}</h2>
<p class="sm">לתלות ליד מיטת הטיפול. הפרטים המלאים בעמודים הקודמים.</p>
<div class="qgrid"><div>${box('<i class="ic no">✕</i>עוצרים לפני שמתחילים', ul(p.contra.items.map((x) => x.split(':')[0]), 'no'), 'red')}
${box('<i class="ic ok">✓</i>אחרי הטיפול, ללקוחה', ul(p.after.items))}</div>
<ol class="qsteps">${p.steps.map((x) => `<li><span class="cb"></span><div><b>${x.title}</b>${x.stop ? `<small><i class="ic no">✕</i>${t(x.stop.split(':')[0])}</small>` : ''}</div></li>`).join('')}</ol></div></div>`;

const platePage = `<h2 class="ph">על מה עובדים: מבנה הפנים והעור</h2>
<figure>${plate(muscleFig, { imgW: 470, gap: 27, size: 17 })}<figcaption>שרירי ההבעה. ${muscles.imageNote} פירוט מלא: סעיף 1.5.</figcaption></figure>
<figure>${plate(skin, { imgW: 500, gap: 27, size: 17 })}<figcaption>${skin.note}</figcaption></figure>`;

const step = (s, i) => `<div class="st ${s.photo ? 'hasph' : ''} ${i % 2 ? 'pk' : 'sg'}">
${s.photo ? `<img src="${IMG}${s.photo[0]}" alt="${esc(s.photo[1])}">` : ''}
<div class="sc"><h4><span class="n">${i + 1}</span>${s.title}</h4><p>${t(s.text)}</p>
${s.check ? `<p class="ck"><i class="ic ok">✓</i><b>בודקים:</b> ${t(s.check)}</p>` : ''}${s.stop ? `<p class="sp"><i class="ic no">✕</i><b>עוצרים אם:</b> ${t(s.stop)}</p>` : ''}</div></div>`;

const LV = { s: 'מחמיר', m: 'רגיל', r: 'פחות מחמיר' };
const adj = `<table class="adj"><tr><th></th>${['s', 'm', 'r'].map((k) => `<th class="${k}">${LV[k]}</th>`).join('')}</tr>${p.adjust.rows.map(([a, ...v]) => `<tr><td class="p">${t(a)}</td>${v.map((x, i) => `<td class="${'smr'[i]}">${t(x)}</td>`).join('')}</tr>`).join('')}</table>`;
const closing = [`${box(p.chapter === 25 ? 'התאמה לפי רמת הסיכון' : 'התאמה לפי סוג העור', `<p class="sm">${t(p.adjust.intro)}</p><div class="who">${['s', 'm', 'r'].map((k) => `<p class="${k}"><b>${LV[k]}:</b> ${t(p.adjust.who[k])}</p>`).join('')}</div>${adj}`)}`,
`<div class="cols">${box('הנחיות סיום ומעקב', ul(p.after.items) + (p.series ? p.series.cards.map(([a, b]) => `<p><b>${a}:</b> ${t(b)}</p>`).join('') : ''), 'sage')}${box('מתי מפנים לרופא', `<p>${t(p.doctor)}</p>`, 'pink')}</div>`,
`${p.tip ? `<div class="tip"><b>טיפ מקצועי.</b> ${t(p.tip)}</div>` : ''}`,
`<div class="gl"><h3>מילון הדף</h3><dl>${p.glossary.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl></div>`,
`<div class="src"><b>מקורות:</b> ${(p.sources || []).map((x) => (typeof x === 'string' ? x : x.url ? `<a href="${x.url}">${x.title}</a>` : x.title)).join(' · ')}<br><b>בדיקה מקצועית:</b> ${p.reviewed ? p.reviewed : '<span class="pend">ממתין לבדיקה מקצועית. זמנים, עוצמות ולחצים מדויקים: לפי היצרן וההכשרה שלך.</span>'}</div>`].filter((x) => x.trim());

// Fixed pages first (opener, anatomy plate); then the steps and closing blocks flow into as many pages as they
// need. The paginator runs in the page itself (so the HTML, the PDF and every one of the 500 protocols paginate the
// same way): it fills a page block by block and opens a new page when the next block would overflow.
const START = 41; // sample page number; the full-book build assigns real numbers
// The face/skin plate belongs to face treatments only (nails, waxing, body get no face plate).
const planned = J('chapters.json').flatMap((c) => c.protocols || []).find((x) => x.number === p.number);
const facePlate = p.chapter !== 25 && (!planned || (planned.area || []).some((a) => /face|eye|lip|neck/.test(a)));
const fixed = [pageWrap(START, opener, 'opener'), ...(facePlate ? [pageWrap(START + 1, platePage, 'plate')] : [])];
const flow = ['<h2 class="ph">לפני שמתחילים</h2>', before, '<h2 class="ph">שלבי הטיפול, לפי הסדר</h2>', ...p.steps.map(step), mistakes, say, ...closing, quick].filter(Boolean);
const shell = pageWrap(0, '').replace('<b>0</b>', '<b class="pn"></b>');
const paginate = `<script>
(() => {
  const book = document.getElementById('book'), blocks = [...document.getElementById('flow').content.children];
  // a long opener never gets clipped: blocks that do not fit move to the start of the flow
  for (const fx of book.querySelectorAll('.page')) { const b = fx.querySelector('.body');
    while (b.scrollHeight > b.clientHeight + 1 && b.children.length > 1) blocks.unshift(b.removeChild(b.lastElementChild)); }
  const pages = [...book.querySelectorAll('.page')];
  let n = ${START} + pages.length, page = null;
  const open = () => { const d = document.createElement('div'); d.innerHTML = ${JSON.stringify(shell)}; page = d.firstElementChild;
    page.className = 'page ' + (n % 2 ? 'r' : 'l'); page.querySelector('.pn').textContent = n++; book.appendChild(page); pages.push(page); };
  open();
  for (const bl of blocks) {
    if (bl.classList.contains('newpage') && page.querySelector('.body').children.length) open();
    const body = page.querySelector('.body'); body.appendChild(bl);
    if (body.scrollHeight > body.clientHeight + 1 && body.children.length > 1) { body.removeChild(bl); open(); page.querySelector('.body').appendChild(bl); }
  }
  // a heading never ends a page
  for (const pg of pages) { const b = pg.querySelector('.body'), last = b.lastElementChild; const nx = pages[pages.indexOf(pg) + 1];
    if (last && last.matches('h2') && nx) nx.querySelector('.body').prepend(last); }
  book.innerHTML = '';
  for (let i = 0; i < pages.length; i += 2) { const s = document.createElement('div'); s.className = 'spread'; s.append(...pages.slice(i, i + 2)); book.appendChild(s); }
  document.body.dataset.ready = '1';
})();
<\/script>`;

const css = `@font-face{font-family:Heebo;src:url(${FONT});font-weight:100 900}
:root{--c:#FBF8F1;--g:#1F3A30;--p:#E9A9A1;--pp:#F6E1DD;--s:#DCE4D5;--ss:#EDF1E9}
*{box-sizing:border-box;margin:0;padding:0}
html{background:#ECE7DC}body{font-family:Heebo,sans-serif;color:var(--g);padding:28px 12px}
.spread{display:flex;justify-content:center;margin:0 auto 34px;width:max-content;max-width:100%;box-shadow:0 18px 40px rgba(31,58,48,.22);border-radius:3px}
.page{width:210mm;height:297mm;background:var(--c);position:relative;padding:12mm 14mm 16mm;display:flex;flex-direction:column;overflow:hidden}
.page.r{border-right:5px solid var(--g);background:linear-gradient(to left,var(--c) 96%,#efe9dc)}
.page.l{border-left:5px solid var(--g);background:linear-gradient(to right,var(--c) 96%,#efe9dc)}
.page.r::before{content:"";position:absolute;top:0;right:9mm;width:7mm;height:20mm;background:var(--g)}
header{text-align:center;border-bottom:1px solid var(--g);padding-bottom:3mm;margin-bottom:5mm;position:relative}
header .logo{height:13mm}.rh{position:absolute;bottom:3mm;font-size:8pt;letter-spacing:.06em;color:#5f766b}
.page.r .rh{left:0}.page.l .rh{right:0}
footer{position:absolute;bottom:6mm;left:14mm;right:14mm;height:6mm;border-radius:3mm;background:var(--g);color:#fff;display:flex;justify-content:space-between;align-items:center;padding:0 5mm;font-size:7.5pt}
footer b{font-size:9pt}
.body{flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column;gap:3.2mm;font-size:10pt;line-height:1.55}
.kick{font-size:9pt;font-weight:700;color:#4d6358;letter-spacing:.08em}h1{font-size:22pt;line-height:1.15;font-weight:800}
.lead{font-size:10.5pt;color:#3f574c}.tags{display:flex;gap:2mm;flex-wrap:wrap}.tags span{font-size:8pt;font-weight:600;border:1px solid var(--s);background:#fff;border-radius:99px;padding:.6mm 3mm}
.box{background:#fff;border-radius:4mm;padding:3mm 4mm}.box.sage{background:var(--ss)}.box.pink{background:var(--pp)}
.box h3{font-size:10.5pt;font-weight:800;margin-bottom:1.2mm;display:flex;gap:2mm;align-items:center}.box h3::before{content:"";width:3mm;height:3mm;border-radius:50%;background:var(--p)}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:3.2mm}
ul{padding-inline-start:4.5mm}li{margin-bottom:.6mm}.no li::marker{color:#C0574B}
.why{font-size:9pt;color:#2f463c;margin-top:1.2mm;border-top:1px dashed #C9D4C1;padding-top:1.2mm}
.t{border-bottom:1.2px dotted #8FA597}a.fl{color:var(--g);font-weight:700;text-decoration:none;border-bottom:1.5px solid var(--p)}
.forms{font-size:8.4pt;margin-top:1.5mm}
h2.ph{font-size:13pt;font-weight:800;border-inline-start:4px solid var(--p);padding-inline-start:3mm}
figure{background:#fff;border-radius:4mm;padding:2mm 2mm 2.5mm}figure svg{display:block;width:100%;height:auto;font-family:Heebo}
figcaption{font-size:8.3pt;color:#3d5449;padding:0 3mm;line-height:1.4}
.st{display:flex;gap:3mm;border-radius:4mm;padding:2.6mm 3mm;align-items:flex-start}.st.sg{background:var(--ss)}.st.pk{background:var(--pp)}
.st img{width:31mm;height:34mm;object-fit:cover;border-radius:3mm;flex:none}
.sc{flex:1}.sc h4{font-size:10.2pt;font-weight:800;display:flex;gap:2mm;align-items:center;margin-bottom:.6mm}
.n{width:5.6mm;height:5.6mm;border-radius:50%;background:var(--g);color:#fff;font-size:8pt;display:grid;place-items:center;flex:none}
.ck,.sp{font-size:9.2pt;margin-top:.8mm;padding:.6mm 2.2mm;border-radius:2mm;background:rgba(255,255,255,.7)}.sp{border-inline-start:3px solid #C0574B}
.who p{font-size:9pt;margin-bottom:.6mm;padding:.5mm 2mm;border-radius:2mm}.who .s{background:var(--pp)}.who .m{background:var(--ss)}.who .r{background:#E4EBDF}
.sm{font-size:9pt;margin-bottom:1mm}
table.adj{width:100%;border-collapse:separate;border-spacing:0;font-size:8.8pt;margin-top:1.5mm}table.adj td,table.adj th{padding:1mm 1.6mm;border-bottom:1px solid #E7ECE3;vertical-align:top}
table.adj th{font-size:8.3pt}th.s{background:var(--pp)}th.m{background:var(--ss)}th.r{background:#E4EBDF}td.p{font-weight:700;width:22%}
.tip{background:var(--g);color:#fff;border-radius:4mm;padding:3mm 4mm;font-size:9pt}
.gl{border:1.3px dashed #C9D4C1;border-radius:4mm;padding:2.5mm 4mm}.gl h3{font-size:10pt;margin-bottom:1mm}.gl dl{display:grid;grid-template-columns:1fr 1fr;gap:1mm 5mm}
.gl dt{font-weight:800;font-size:9.4pt}.gl dd{font-size:9pt;color:#2f463c}
.src{font-size:8.6pt;color:#2f463c;border-top:1px solid var(--s);padding-top:1.5mm}.pend{color:#C0574B;font-weight:600}
@media (max-width:900px){.spread{flex-direction:column;width:100%;box-shadow:none}.page{width:100%;height:auto;min-height:0;padding:16px 16px 52px}.page.r::before{display:none}.cols,.gl dl{grid-template-columns:1fr}}
.opener .body{gap:2.8mm}
.glance{display:grid;grid-template-columns:repeat(6,1fr);gap:1.6mm}.glance div{background:#fff;border:1px solid var(--s);border-radius:3mm;padding:1.4mm 2mm;text-align:center}
.glance small{display:block;font-size:8pt;color:#4d6358}.glance b{font-size:9.2pt;line-height:1.3;display:block}
.ic{font-style:normal;display:inline-grid;place-items:center;width:4.6mm;height:4.6mm;border-radius:50%;font-size:7.5pt;font-weight:800;color:#fff;margin-inline-end:1.5mm;flex:none;vertical-align:middle}
.ic.ok{background:var(--g)}.ic.no{background:#B4483D}.ic.ad{background:#B7791F}.box h3:has(.ic)::before{display:none}
.box.red{background:#F8E3E0;border-inline-start:4px solid #B4483D}.box.amber{background:#FBF0DC;border-inline-start:4px solid #B7791F}.ad li::marker{color:#B7791F}
.mist{display:grid;grid-template-columns:1fr 1fr;gap:2mm 4mm}.mist p{font-size:9.2pt;display:flex;align-items:flex-start;gap:.5mm}.mist .x{font-weight:700}.mist .v{color:#2f463c;margin-bottom:1mm}
.say{margin-bottom:1.2mm}.say b{display:inline-block;min-width:12mm;color:#4d6358}
.qgrid{display:grid;grid-template-columns:1fr 1.15fr;gap:4mm}.qgrid>div{display:flex;flex-direction:column;gap:3mm}
.qsteps{list-style:none;padding:0;background:#fff;border-radius:4mm;padding:2mm 4mm}.qsteps li{display:flex;gap:3mm;align-items:flex-start;padding:2mm 0;border-bottom:1px dashed var(--s);font-size:10.5pt}
.qsteps li:last-child{border:0}.qsteps small{display:flex;align-items:center;font-size:8.8pt;color:#8a3a31;margin-top:.5mm}
.cb{width:5mm;height:5mm;border:1.6px solid var(--g);border-radius:1.2mm;flex:none;margin-top:.8mm}
.quick{display:flex;flex-direction:column;gap:3mm}
.size{position:fixed;bottom:14px;left:14px;z-index:9;display:flex;gap:6px}.size button{font:700 15px Heebo;border:1.5px solid var(--g);background:#fff;color:var(--g);border-radius:99px;width:42px;height:42px;cursor:pointer}
@media print{.size{display:none}}
@page{size:A4;margin:0}
@media print{html,body{background:none;padding:0}.spread{display:block;box-shadow:none;margin:0;width:auto}.page{break-after:page;border:0!important;background:var(--c)!important}}`;

const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${p.title} · ספר הפרוטוקולים</title><style>${css}</style></head><body><div id="book">${fixed.join('')}</div><template id="flow">${flow.join('')}</template>${paginate}<div class="size" aria-label="גודל טקסט"><button onclick="z(1)" aria-label="הגדלת טקסט">א+</button><button onclick="z(-1)" aria-label="הקטנת טקסט">א-</button></div><script>let Z=1;try{Z=+localStorage.getItem('pb-zoom')||1}catch(e){}const zz=()=>{document.getElementById('book').style.zoom=Z};function z(d){Z=Math.min(1.8,Math.max(.8,Z+d*.15));try{localStorage.setItem('pb-zoom',Z)}catch(e){}zz()}zz()<\/script></body></html>`;
const file = path.join(OUT, `book-${id}.html`);
writeFileSync(file, html);

const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch();
const pg = await b.newPage({ viewport: { width: 1640, height: 1200 }, deviceScaleFactor: 1 });
await pg.goto(`file://${file}`);
await pg.waitForSelector('body[data-ready]');
await pg.waitForTimeout(300);
// overflow check: every page's content must fit inside the page
const over = await pg.$$eval('.page', (ps) => ps.map((x, i) => { const b = x.querySelector('.body'); return b.scrollHeight > b.clientHeight + 2 ? i + 1 : 0; }).filter(Boolean));
if (over.length) console.error(`overflowing page(s): ${over.join(', ')}`);
await pg.addStyleTag({ content: '.size{display:none}' });
const els = await pg.$$('.spread');
for (let i = 0; i < els.length; i++) await els[i].screenshot({ path: path.join(OUT, `book-${id}-spread-${i + 1}.png`) });
await pg.pdf({ path: path.join(OUT, `book-${id}.pdf`), format: 'A4', printBackground: true, preferCSSPageSize: true });
const np = await pg.$$eval('.page', (x) => x.length);
await b.close();
console.log(`${np} pages, ${els.length} spreads → out/book-${id}.{html,pdf}`);
