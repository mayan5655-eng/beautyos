// docs/protocol-book/spread_lib.mjs
//
// Shared by build_spread.mjs (one protocol as A4 spreads) and build_book.mjs (the full book): the A4 page CSS, the
// face/skin plates and the HTML blocks of one protocol. Extracted from build_spread.mjs without changing its output.
import { readFileSync } from 'node:fs';
import { REVIEW_LINE } from './author.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

export const DIR = path.dirname(fileURLToPath(import.meta.url));
export const J = (f) => JSON.parse(readFileSync(path.join(DIR, f), 'utf8'));
let plan_;
const PLAN = () => (plan_ ||= J('chapters.json').flatMap((c) => c.protocols || []));
export const muscles = J('foundations/01-05-muscles.json');
export const skin = J('figures/skin-cross-section.json');
export const FORMS = Object.fromEntries(['general', 'skin-assessment', 'treatment-consent', 'pregnancy', 'peel', 'devices', 'needles', 'plasma', 'hair-removal', 'brows-lashes', 'nails', 'body', 'self-tan', 'minor-consent', 'photo-consent']
  .map((f) => { try { const x = J(`forms/${f}.json`); return [x.id, x]; } catch { return null; } }).filter(Boolean));
export const IMG = `file://${path.join(DIR, 'images')}/`;
export const FONT = `file://${path.resolve(DIR, '../../public/design-fonts/Heebo.ttf')}`;

// training videos (videos.json): QR code in the printed book, nothing shown when a protocol has no video
import { illFor, illSvg } from './illmap.mjs';
export const VIDEOS = J('videos.json').videos || {};
const QR = createRequire(import.meta.url)('qrcode');
export const qrSvg = (url) => { const m = QR.create(url, { errorCorrectionLevel: 'M' }).modules; let d = '';
  for (let y = 0; y < m.size; y++) for (let x = 0; x < m.size; x++) if (m.data[y * m.size + x]) d += `M${x + 2} ${y + 2}h1v1h-1z`;
  return `<svg viewBox="0 0 ${m.size + 4} ${m.size + 4}" class="qr" aria-hidden="true"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#1F3A30"/></svg>`; };
export const videoBox = (url, label) => `<a class="vq" href="${esc(url)}">${qrSvg(url)}<span><b>${label}</b><small>סורקים עם המצלמה של הטלפון</small></span></a>`;
export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
export const tBase = (s) => String(s ?? '').replace(/\[\[(.+?)\]\]/g, '<span class="t">$1</span>')
  .replace(/\{\{form:([a-z-]+)\}\}/g, (_, f) => `<a class="fl" href="forms.html#${f}">${FORMS[f]?.title || f}</a>`)
  .replace(/(\d+%?)\s*–\s*(\d+%?)/g, '<span dir="ltr" style="unicode-bidi:isolate">$1–$2</span>');

// Vector label layer: image in the middle, labels in the side columns, leader lines to exact points.
export function plate({ image, w, h, labels }, { width = 1000, imgW = 520, gap = 26, size = 19 } = {}) {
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
export const muscleFig = { image: 'anatomy-muscles-plate.jpg', w: 1024, h: 1536 - CROP, labels: muscles.markers.map((m) => ({ x: (m.x / 100) * 1024, y: (m.y / 100) * 1536 - CROP, name: m.name })) };

// The page glossary as a row of blocks (two terms each, one grid row), so a long glossary flows across pages instead
// of jumping whole to a new page and leaving a half-empty page behind it. gl-a opens the box, gl-z closes it.
export function glBlocks(gl) {
  const rows = []; for (let i = 0; i < gl.length; i += 2) rows.push(gl.slice(i, i + 2));
  return rows.map((r, i) => `<div class="gl${i === 0 ? ' gl-a' : ''}${i === rows.length - 1 ? ' gl-z' : ''}">${i === 0 ? '<h3>מילון הדף</h3>' : ''}<dl>${r.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}</dl></div>`);
}

// One protocol's book blocks: fixed pages (opener, face plate) and the flowing blocks the paginator lays out.
//   opts.t      text filter (default tBase); the full book adds cross-reference links
//   opts.head   page header (default: logo + chapter running head)
//   opts.start  page number of the opener
export function protocolBlocks(p, { t = tBase, head: headOpt, start: START = 41, plate: withPlate = true } = {}) {
  const ul = (a, cls = '') => `<ul class="${cls}">${a.map((x) => `<li>${t(x)}</li>`).join('')}</ul>`;
  const head = (side, n) => `<header><img class="logo" src="${IMG}logo-kalmea.png" alt="kalmea"><div class="rh">פרק ${p.chapter} · ${p.chapterTitle}</div></header>`;
  const hd = headOpt || head;
  const foot = (n) => `<footer><span>התנ״ך של הקוסמטיקאית</span><b>${n}</b></footer>`;
  const pageWrap = (n, inner, cls = '') => `<section class="page ${n % 2 ? 'r' : 'l'} ${cls}">${hd(n % 2 ? 'r' : 'l', n)}<div class="body">${inner}</div>${foot(n)}</section>`;
  const wy = (x) => (x ? `<p class="why">${t(x)}</p>` : '');
  const box = (title, inner, cls = '') => `<div class="box ${cls}"><h3>${title}</h3>${inner}</div>`;

  // Shapes + words, never colour alone (colour-blind safe): ✓ suits / ✕ do not treat / ! treat with adjustment.
  const glance = p.glance ? `<div class="glance">${p.glance.map(([k, v]) => `<div><small>${k}</small><b>${t(v)}</b></div>`).join('')}</div>` : `<div class="tags">${p.tags.map((x) => `<span>${t(x)}</span>`).join('')}</div>`;
  const opener = `<div class="kick">פרוטוקול ${p.number}</div><h1>${p.title}</h1><p class="lead">${t(p.subtitle)}</p>${glance}
${p.prereq ? box('<i class="ic ad">!</i>תנאים מוקדמים: בלי כל אלה לא מטפלים', ul(p.prereq.items, 'ad') + (p.prereq.why ? `<p class="why">${t(p.prereq.why)}</p>` : ''), 'amber') : ''}
${box('מטרה ואיך זה עובד', `<p><b>${t(p.purpose || '')}</b></p><p>${t(p.what.text)}</p><p class="why">${t(p.what.why)}</p>`, 'sage')}
${box('<i class="ic ok">✓</i>למי מתאים', ul(p.suits, 'yes'))}
<div class="contra">${p.contra.adapt ? `<div class="cols">${box('<i class="ic no">✕</i>לא מטפלים', ul(p.contra.items, 'no'), 'red')}${box('<i class="ic ad">!</i>מטפלים, אבל בהתאמה', ul(p.contra.adapt, 'ad'), 'amber')}</div>` : box('<i class="ic no">✕</i>לא מטפלים', ul(p.contra.items, 'no'), 'red')}
<p class="why">${t(p.contra.why)}</p></div>`;
  const before = `<div class="cols">${box('ציוד ותכשירים', ul(p.equipment || []))}${box('הכנת המטופלת', (p.prep?.cards || []).map(([a, b]) => `<p><b>${a}:</b> ${t(b)}</p>`).join('') + wy(p.prep?.why) + `<p class="forms">טפסים: ${(p.forms || []).map((f) => `<a class="fl" href="forms.html#${f}">${FORMS[f]?.title || f}</a>`).join(' · ')}</p>`, 'sage')}</div>`;
  const mistakes = p.mistakes ? box('טעויות נפוצות ואיך נמנעים מהן', `<div class="mist">${p.mistakes.map(([a, b]) => `<div><p class="x"><i class="ic no">✕</i>${t(a)}</p><p class="v"><i class="ic ok">✓</i>${t(b)}</p></div>`).join('')}</div>`) : '';
  const say = p.say ? box('מה אומרים ללקוחה', p.say.map(([a, b]) => `<p class="say"><b>${a}</b>${t(b)}</p>`).join(''), 'sage') : '';
  // One-page quick card for the treatment room: print, laminate, tick.
  const quick = `<div class="newpage quick"><h2 class="ph">כרטיס עבודה מהיר · <bdi>${p.number}</bdi> ${p.title}</h2>
<p class="sm">לתלות ליד מיטת הטיפול. הפרטים המלאים בעמודים הקודמים.</p>
<div class="qgrid"><div>${box('<i class="ic no">✕</i>עוצרים לפני שמתחילים', ul(p.contra.items.map((x) => x.split(':')[0]), 'no'), 'red')}
${box('<i class="ic ok">✓</i>אחרי הטיפול, ללקוחה', ul(p.after.items))}</div>
<ol class="qsteps">${p.steps.map((x) => `<li><span class="cb"></span><div><b>${x.title}</b>${x.stop ? `<small><i class="ic no">✕</i>${t(x.stop.split(':')[0])}</small>` : ''}</div></li>`).join('')}</ol></div></div>`;

  const platePage = `<h2 class="ph">על מה עובדים: מבנה הפנים והעור</h2>
<figure>${plate(muscleFig, { imgW: 470, gap: 27, size: 17 })}<figcaption>שרירי ההבעה. ${muscles.imageNote} פירוט מלא: סעיף 1.5.</figcaption></figure>
<figure>${plate(skin, { imgW: 500, gap: 27, size: 17 })}<figcaption>${skin.note}</figcaption></figure>`;

  const IL = illFor(p);
  const step = (s, i) => `<div class="st ${s.photo ? 'hasph' : ''} ${i % 2 ? 'pk' : 'sg'}">
${s.photo ? `<img src="${IMG}${s.photo[0]}" alt="${esc(s.photo[1])}">` : ''}
<div class="sc"><h4><span class="n">${i + 1}</span>${s.title}</h4><p>${t(s.text)}</p>
${wy(s.why)}${s.check ? `<p class="ck"><i class="ic ok">✓</i><b>בודקים:</b> ${t(s.check)}</p>` : ''}${s.stop ? `<p class="sp"><i class="ic no">✕</i><b>עוצרים אם:</b> ${t(s.stop)}</p>` : ''}${IL[i] ? `<figure class="sill">${illSvg(IL[i])}</figure>` : ''}${VIDEOS[p.number]?.steps?.[i + 1] ? videoBox(VIDEOS[p.number].steps[i + 1], 'סרטון לשלב הזה') : ''}</div></div>`;

  const LV = { s: 'מחמיר', m: 'רגיל', r: 'פחות מחמיר' };
  const adj = `<table class="adj"><tr><th></th>${['s', 'm', 'r'].map((k) => `<th class="${k}">${LV[k]}</th>`).join('')}</tr>${p.adjust.rows.map(([a, ...v]) => `<tr><td class="p">${t(a)}</td>${v.map((x, i) => `<td class="${'smr'[i]}">${t(x)}</td>`).join('')}</tr>`).join('')}</table>`;
  const closing = [`${box(p.chapter === 25 ? 'התאמה לפי רמת הסיכון' : 'התאמה לפי סוג העור', `<p class="sm">${t(p.adjust.intro)}</p><div class="who">${['s', 'm', 'r'].map((k) => `<p class="${k}"><b>${LV[k]}:</b> ${t(p.adjust.who[k])}</p>`).join('')}</div>${adj}${wy(p.adjust.why)}`)}`,
`<div class="cols">${box('הנחיות סיום ומעקב', ul(p.after.items) + wy(p.after.why) + (p.series ? p.series.cards.map(([a, b]) => `<p><b>${a}:</b> ${t(b)}</p>`).join('') + wy(p.series.why) : ''), 'sage')}${box('מתי מפנים לרופא', `<p>${t(p.doctor)}</p>`, 'pink')}</div>`,
`${p.tip ? `<div class="tip"><b>טיפ מקצועי.</b> ${t(p.tip)}</div>` : ''}`,
...glBlocks(p.glossary),
`<div class="src"><b>מקורות:</b> ${(p.sources || []).map((x) => (typeof x === 'string' ? x : x.url ? `<a href="${x.url}">${x.title}</a>` : x.title)).join(' · ')}<br><b>בדיקה מקצועית:</b> ${p.reviewed || (REVIEW_LINE ? `${REVIEW_LINE} זמנים, עוצמות ולחצים מדויקים: לפי היצרן וההכשרה שלך.` : '<span class="pend">ממתין לבדיקה מקצועית. זמנים, עוצמות ולחצים מדויקים: לפי היצרן וההכשרה שלך.</span>')}</div>`].filter((x) => x.trim());
  // The face/skin plate belongs to face treatments only (nails, waxing, body get no face plate).
  const planned = PLAN().find((x) => x.number === p.number);
  const facePlate = p.chapter !== 25 && p.facePlate !== false && (!planned || (planned.area || []).some((a) => /face|eye|lip|neck/.test(a)));
  const fixed = [pageWrap(START, opener, 'opener'), ...(facePlate && withPlate ? [pageWrap(START + 1, platePage, 'plate')] : [])];
  const plateRef = facePlate && !withPlate ? `<p class="sm">על מה עובדים: שרירי הפנים ב-${t('(1.5)')}, שכבות העור ב-${t('(1.3)')}.</p>` : '';
  const flow = ['<h2 class="ph">לפני שמתחילים</h2>', plateRef, before, '<h2 class="ph">שלבי הטיפול, לפי הסדר</h2>', VIDEOS[p.number]?.all ? videoBox(VIDEOS[p.number].all, 'סרטון של כל הטיפול') : '', ...p.steps.map(step), mistakes, say, ...closing, quick].filter(Boolean);
  const shell = pageWrap(0, '').replace('<b>0</b>', '<b class="pn"></b>');
  return { fixed, flow, shell };
}

export const css = `@font-face{font-family:Heebo;src:url(${FONT});font-weight:100 900}
:root{--c:#FBF8F1;--g:#1F3A30;--p:#E9A9A1;--pp:#F6E1DD;--s:#DCE4D5;--ss:#EDF1E9}
*{box-sizing:border-box;margin:0;padding:0}
html{background:#ECE7DC}body{font-family:Heebo,sans-serif;color:var(--g);padding:28px 12px}
.spread{display:flex;justify-content:center;margin:0 auto 34px;width:max-content;max-width:100%;box-shadow:0 18px 40px rgba(31,58,48,.22);border-radius:3px}
.page{width:210mm;height:297mm;background:var(--c);position:relative;padding:12mm 14mm 16mm;display:flex;flex-direction:column;overflow:hidden}
.page.r{border-right:5px solid var(--g);background:linear-gradient(to left,var(--c) 96%,#efe9dc)}
.page.l{border-left:5px solid var(--g);background:linear-gradient(to right,var(--c) 96%,#efe9dc)}
.page.r::before{content:"";position:absolute;top:0;right:9mm;width:7mm;height:20mm;background:var(--g)}
header{text-align:center;border-bottom:1px solid var(--g);padding-bottom:3mm;margin-bottom:5mm;position:relative}
header .logo{height:13mm}.rh{position:absolute;bottom:3mm;font-size:8pt;letter-spacing:.06em;color:#5f766b;max-width:60mm;line-height:1.3}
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
figure.sill{margin:2mm 0 0;background:#fff;padding:2mm;width:fit-content;margin-inline-start:auto;margin-inline-end:auto}figure.sill svg{width:auto;height:44mm;max-width:100%}.st{display:flex;gap:3mm;border-radius:4mm;padding:2.6mm 3mm;align-items:flex-start}.st.sg{background:var(--ss)}.st.pk{background:#fff;box-shadow:inset 0 0 0 1px var(--s)}
.st img{width:31mm;height:34mm;object-fit:cover;border-radius:3mm;flex:none}
.sc{flex:1}.sc h4{font-size:10.2pt;font-weight:800;display:flex;gap:2mm;align-items:center;margin-bottom:.6mm}
.n{width:5.6mm;height:5.6mm;border-radius:50%;background:var(--g);color:#fff;font-size:8pt;display:grid;place-items:center;flex:none}
.ck,.sp{font-size:9.2pt;margin-top:.8mm;padding:.6mm 2.2mm;border-radius:2mm;border-start-start-radius:0;border-end-start-radius:0}.ck{background:rgba(255,255,255,.85);box-shadow:inset 0 0 0 1px #C9D4C1;border-inline-start:3px solid var(--g)}.ck b{color:#2B4A3E}.sp{background:#FBE6E2;box-shadow:inset 0 0 0 1px #EDC3BC;border-inline-start:3px solid #B4483D}.sp b{color:#8E3329}
.who p{font-size:9pt;margin-bottom:.6mm;padding:.5mm 2mm;border-radius:2mm}.who .s{background:var(--pp)}.who .m{background:var(--ss)}.who .r{background:#E4EBDF}
.sm{font-size:9pt;margin-bottom:1mm}
table.adj{width:100%;border-collapse:separate;border-spacing:0;font-size:8.8pt;margin-top:1.5mm}table.adj td,table.adj th{padding:1mm 1.6mm;border-bottom:1px solid #E7ECE3;vertical-align:top}
table.adj th{font-size:8.3pt}th.s{background:var(--pp)}th.m{background:var(--ss)}th.r{background:#E4EBDF}td.p{font-weight:700;width:22%}
.tip{background:var(--g);color:#fff;border-radius:4mm;padding:3mm 4mm;font-size:9pt}
.gl{border:1.3px dashed #C9D4C1;border-radius:4mm;padding:2.5mm 4mm}.gl h3{font-size:10pt;margin-bottom:1mm}.gl:not(.gl-z){border-bottom-color:transparent;border-bottom-left-radius:0;border-bottom-right-radius:0;padding-bottom:.2mm}.gl:not(.gl-a){border-top-color:transparent;border-top-left-radius:0;border-top-right-radius:0;padding-top:.5mm;margin-top:-3.2mm}.body>.gl:not(.gl-a):first-child{margin-top:0;border-top-color:#C9D4C1;border-top-left-radius:4mm;border-top-right-radius:4mm}.body>.gl:not(.gl-z):last-child{border-bottom-color:#C9D4C1;border-bottom-left-radius:4mm;border-bottom-right-radius:4mm}.gl dl{display:grid;grid-template-columns:1fr 1fr;gap:1mm 5mm}
.gl dt{font-weight:800;font-size:9.4pt}.gl dd{font-size:9pt;color:#2f463c}
.src{font-size:8.6pt;color:#2f463c;border-top:1px solid var(--s);padding-top:1.5mm}.src a{color:inherit;text-decoration:none;border-bottom:1px solid #C9D4C1}.pend{color:#C0574B;font-weight:600}
@media screen and (max-width:900px){.spread{flex-direction:column;width:100%;box-shadow:none}.page{width:100%;height:auto;min-height:0;padding:16px 16px 52px}.page.r::before{display:none}.cols,.gl dl{grid-template-columns:1fr}}
.opener .body{gap:2.8mm}
.glance{display:grid;grid-template-columns:repeat(6,1fr);gap:1.6mm}.glance div{background:#fff;border:1px solid var(--s);border-radius:3mm;padding:1.4mm 2mm;text-align:center}
.glance small{display:block;font-size:8pt;color:#4d6358}.glance b{font-size:9.2pt;line-height:1.3;display:block}
.ic{font-style:normal;display:inline-grid;place-items:center;width:4.6mm;height:4.6mm;border-radius:50%;font-size:7.5pt;font-weight:800;color:#fff;margin-inline-end:1.5mm;flex:none;vertical-align:middle}
.ic.ok{background:var(--g)}.ic.no{background:#B4483D}.ic.ad{background:#B7791F}.box h3:has(.ic)::before{display:none}
.box.red{background:#F8E3E0;border-inline-start:4px solid #B4483D}.box.amber{background:#FBF0DC;border-inline-start:4px solid #B7791F}.box.red,.box.amber{border-start-start-radius:1mm;border-end-start-radius:1mm}.ad li::marker{color:#B7791F}
.mist{display:grid;grid-template-columns:1fr 1fr;gap:2mm 4mm}.mist p{font-size:9.2pt;display:flex;align-items:flex-start;gap:.5mm}.mist .x{font-weight:700}.mist .v{color:#2f463c;margin-bottom:1mm}
.say{margin-bottom:1.2mm}.say b{display:inline-block;min-width:12mm;color:#4d6358}
.qgrid{display:grid;grid-template-columns:1fr 1.15fr;gap:4mm}.qgrid>div{display:flex;flex-direction:column;gap:3mm}
.vq{display:flex;align-items:center;gap:3mm;margin:2mm 0;padding:2mm 3mm;background:#fff;border:1px solid var(--s);border-radius:3mm;color:inherit;text-decoration:none;break-inside:avoid}.vq .qr{width:16mm;height:16mm;flex:none}.vq b{display:block;font-size:10pt}.vq small{font-size:8.5pt;color:#6b7f76}
.qsteps{list-style:none;padding:0;background:#fff;border-radius:4mm;padding:2mm 4mm}.qsteps li{display:flex;gap:3mm;align-items:flex-start;padding:2mm 0;border-bottom:1px dashed var(--s);font-size:10.5pt}
.qsteps li:last-child{border:0}.qsteps small{display:flex;align-items:center;font-size:8.8pt;color:#8a3a31;margin-top:.5mm}
.cb{width:5mm;height:5mm;border:1.6px solid var(--g);border-radius:1.2mm;flex:none;margin-top:.8mm}
.quick{display:flex;flex-direction:column;gap:3mm}
.size{position:fixed;bottom:14px;left:14px;z-index:9;display:flex;gap:6px}.size button{font:700 15px Heebo;border:1.5px solid var(--g);background:#fff;color:var(--g);border-radius:99px;width:42px;height:42px;cursor:pointer}
@media print{.size{display:none}}
@page{size:A4;margin:0}
@media print{html,body{background:none;padding:0}.spread{display:block;box-shadow:none;margin:0;width:auto}.page{break-after:page;border:0!important;background:var(--c)!important}}`;
