// The documents center: one offline page (out/docs/index.html, "המסמכים להדפסה") that lists every printable document
// of the book by category, with search, a checkbox per document, "select all" per category and chapter, a PDF of each
// document, and "print selected", which prints only the chosen documents (each one on a new A4 page).
//
// Nothing is rewritten: the page reuses the output of the existing renderers.
//   forms        out/forms.html (render.mjs), one <section class="form"> per form
//   handouts     out/handouts.html (gen_handouts.mjs), one <section class="sheet"> per protocol
//   cards        cardHtml() from card_lib.mjs, the same card as out/cards.pdf
//   bonuses      out/bonus-*.html for printing and out/bonus-*.pdf as the single PDF (gen_bonuses.mjs)
//   tracking     out/tracking/*.pdf (gen_tracking.mjs), only when that folder exists; printed from page images
//
// Why the content sits in data/*.js files: a page opened from a folder (file://) may not fetch() its neighbours, but it
// may load <script src>. Each document prints inside its own shadow root, so the CSS of the different renderers never
// mixes. The single PDFs of forms, handouts and cards are made from that same print view, so a single PDF and a
// printed selection always look the same.
//
// Usage: node gen_docs.mjs   (after render.mjs, gen_handouts.mjs, gen_bonuses.mjs; optional gen_tracking.mjs)
//   -> out/docs/ (index.html, data/, img/, pdf/), and out/web/docs/ when out/web exists. make_bundle.mjs copies out/docs.
//   DOCS_ONLY=forms,cards   build only these categories' PDFs (quick checks; the page still lists everything)
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, existsSync, copyFileSync, cpSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { cardHtml, cardPhoto, CARD_CSS, FIT_JS } from './card_lib.mjs';

const DIR = path.dirname(new URL(import.meta.url).pathname);
const OUT = path.join(DIR, 'out'), D = path.join(OUT, 'docs');
const TRACK = process.env.DOCS_TRACKING_DIR || path.join(OUT, 'tracking');
const ONLY = process.env.DOCS_ONLY ? new Set(process.env.DOCS_ONLY.split(',')) : null;
const need = (f) => { const p = path.join(OUT, f); if (!existsSync(p)) throw new Error(`missing out/${f}: build it first`); return p; };
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const J = (f) => JSON.parse(readFileSync(path.join(DIR, f), 'utf8'));

rmSync(D, { recursive: true, force: true });
for (const d of ['data', 'img', 'pdf/forms', 'pdf/handouts', 'pdf/cards', 'pdf/bonuses']) mkdirSync(path.join(D, d), { recursive: true });

// CSS of a whole page, made safe for a shadow root: no @font-face / @page (the document carries them), and the
// page-level selectors (html, body, :root) point at the wrapper .docroot instead.
const shadowCss = (css) => css.replace(/@font-face\s*\{[^}]*\}/g, '').replace(/@page\s*\{[^}]*\}/g, '')
  .replace(/:root/g, ':host').replace(/(^|[\s,{}>])(html|body)(?=[\s.,{:#>[])/g, '$1.docroot');
const styleOf = (h) => [...h.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
const LOGO_URL = /file:\/\/[^)"']*images\/logo-kalmea\.png/g;

// ---- protocols, in book order (chapters.json), for cards and handouts
const PFILES = readdirSync(path.join(DIR, 'protocols')).filter((f) => f.endsWith('.json')).sort();
const PROTO = Object.fromEntries(PFILES.map((f) => { const p = J(`protocols/${f}`); return [p.number, { p, slug: f.replace(/\.json$/, '') }]; }));
const CH = Object.fromEntries(J('chapters.json').map((c, i) => [c.chapter ?? i + 1, c.title]));
const ORDER = J('chapters.json').flatMap((c) => c.protocols || []).map((x) => x.id)
  .map((id) => PFILES.find((f) => f.startsWith(id))).filter(Boolean).map((f) => J(`protocols/${f}`).number);

const ITEMS = []; // {k, cat, group, title, sub, num, pdf, data}
const DATA = {}; // data file -> {css, items}

// ---- 1) client forms
{
  const h = readFileSync(need('forms.html'), 'utf8');
  const FJ = Object.fromEntries(readdirSync(path.join(DIR, 'forms')).filter((f) => f.endsWith('.json')).map((f) => { const x = J(`forms/${f}`); return [x.id, x]; }));
  const items = {};
  for (const m of h.matchAll(/<section class="form" id="([^"]+)">([\s\S]*?)<\/section>/g)) {
    const [, id, body] = m, f = FJ[id];
    if (!f) throw new Error(`form ${id} has no forms/${id}.json`);
    items[id] = `<section class="form" id="${id}">${body.replace(/<div class="noprint"[\s\S]*?<\/div>/, '')}</section>`;
    ITEMS.push({ k: `forms/${id}`, cat: 'forms', title: f.title, sub: `${f.who} · ${f.when}`, order: f.order, pdf: `pdf/forms/${String(f.order).padStart(2, '0')}-${id}.pdf`, data: 'forms' });
  }
  ITEMS.sort((a, b) => a.order - b.order);
  if (!Object.keys(items).length) throw new Error('no forms found in out/forms.html');
  DATA.forms = { css: shadowCss(styleOf(h)) + '.docroot{max-width:none!important;margin:0!important;padding:0!important;background:#fff!important}.form{page-break-after:auto!important;break-after:auto!important;padding:0!important}', items };
}

// ---- 2) client handout sheets
{
  const h = readFileSync(need('handouts.html'), 'utf8');
  const items = {};
  for (const m of h.matchAll(/<section class="sheet" id="s([^"]+)"[^>]*>([\s\S]*?)<\/section>/g)) {
    const [, num, body] = m, x = PROTO[num];
    if (!x) throw new Error(`handout ${num} has no protocol`);
    items[num] = `<section class="sheet">${body.replace(/<div class="np">[\s\S]*?<\/div>/, '')}</section>`;
    ITEMS.push({ k: `handouts/${num}`, cat: 'handouts', group: x.p.chapter, title: x.p.title, num, pdf: `pdf/handouts/${x.slug}.pdf`, data: 'handouts' });
  }
  DATA.handouts = { css: shadowCss(styleOf(h)) + '.docroot{max-width:none!important;margin:0!important;padding:0!important;background:#fff!important}.sheet{border:0!important;margin:0!important;padding:0!important;break-after:auto!important}', items };
}

// ---- 3) at-a-glance cards (same renderer and order as out/cards.pdf)
const PHOTOS = new Set();
{
  const items = {};
  for (const num of ORDER) {
    const { p, slug } = PROTO[num];
    if (cardPhoto(p)) PHOTOS.add(cardPhoto(p));
    items[num] = `<div class="sheet">${cardHtml(p, { img: (f) => `img/${f}`, logo: 'img/logo-kalmea.jpg', foot: `הפרוטוקול המלא בתנ״ך של הקוסמטיקאית, פרוטוקול <bdi>${p.number}</bdi>`, fill: true })}</div>`;
    ITEMS.push({ k: `cards/${num}`, cat: 'cards', group: p.chapter, title: p.title, num, pdf: `pdf/cards/${slug}.pdf`, data: 'cards' });
  }
  DATA.cards = { css: CARD_CSS + '.sheet{width:182mm;height:268mm;display:flex;flex-direction:column;overflow:hidden;break-inside:avoid}', items };
}

// ---- 4) bonus booklets: printed from their HTML, the single PDF is the existing one
const BONUS = ['bonus-moments', 'bonus-can-i', 'bonus-say', 'bonus-stop', 'bonus-dictionary'];
for (const id of BONUS) {
  if (!existsSync(path.join(OUT, `${id}.html`)) || !existsSync(path.join(OUT, `${id}.pdf`))) { console.warn(`skip ${id}: not built`); continue; }
  const h = readFileSync(path.join(OUT, `${id}.html`), 'utf8');
  const title = (h.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || id;
  const sub = (h.match(/<div class="cover">[\s\S]*?<p>([\s\S]*?)<\/p>/) || [])[1] || '';
  const body = h.replace(/^[\s\S]*?<body[^>]*>/, '').replace(/<\/body>[\s\S]*$/, '').replace(LOGO_URL, 'img/logo-kalmea.jpg');
  if (/file:\/\//.test(body)) throw new Error(`${id}: a file:// link is left in the body`);
  DATA[id] = { css: shadowCss(styleOf(h)) + '.docroot{background:none}', items: { [id]: body } };
  copyFileSync(path.join(OUT, `${id}.pdf`), path.join(D, 'pdf/bonuses', `${id}.pdf`));
  ITEMS.push({ k: `bonuses/${id}`, cat: 'bonuses', title: title.replace(/<[^>]+>/g, '').trim(), sub: sub.replace(/<[^>]+>/g, '').trim(), pdf: `pdf/bonuses/${id}.pdf`, data: id });
}

// ---- 5) treatment tracking forms (gen_tracking.mjs), only when built: printed from page images
const TRACK_ON = existsSync(TRACK) && readdirSync(TRACK).some((f) => f.endsWith('.pdf'));
if (TRACK_ON) {
  mkdirSync(path.join(D, 'pdf/tracking'), { recursive: true }); mkdirSync(path.join(D, 'img/tracking'), { recursive: true });
  for (const f of readdirSync(TRACK).filter((x) => x.endsWith('.pdf')).sort()) {
    const id = f.replace(/\.pdf$/, ''), src = path.join(TRACK, f);
    const def = path.join(DIR, 'tracking', `${id}.json`);
    let title = id;
    try { title = JSON.parse(readFileSync(def, 'utf8')).title || id; } catch { /* no definition: file name */ }
    copyFileSync(src, path.join(D, 'pdf/tracking', f));
    execFileSync('pdftoppm', ['-r', '110', '-jpeg', '-jpegopt', 'quality=82', src, path.join(D, 'img/tracking', id)]);
    const pages = readdirSync(path.join(D, 'img/tracking')).filter((x) => x.startsWith(`${id}-`) && x.endsWith('.jpg')).sort();
    DATA[`tracking-${id}`] = { css: '.pg{width:182mm;height:268mm;display:flex;align-items:center;justify-content:center;break-after:page}.pg:last-child{break-after:auto}.pg img{max-width:100%;max-height:100%;display:block}',
      items: { [id]: pages.map((x) => `<div class="pg"><img src="img/tracking/${x}" alt=""></div>`).join('') } };
    ITEMS.push({ k: `tracking/${id}`, cat: 'tracking', title, pdf: `pdf/tracking/${f}`, data: `tracking-${id}` });
  }
}

// ---- pictures: smaller copies (a card prints its picture about 9 cm wide, the logo about 4 cm), and the logo flattened
// onto the cream page colour as a JPEG (a transparent PNG is stored twice in every PDF, picture and mask)
{
  const py = `import sys
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
logo = Image.open(f'{src}/logo-kalmea.png').convert('RGBA')
logo.thumbnail((420, 420))
bg = Image.new('RGB', logo.size, (0xFB, 0xF8, 0xF1)); bg.paste(logo, mask=logo.split()[3])
bg.save(f'{dst}/logo-kalmea.jpg', quality=88, optimize=True)
for f in sys.argv[3:]:
    im = Image.open(f'{src}/{f}').convert('RGB')
    im.thumbnail((720, 720))
    im.save(f'{dst}/{f}', quality=74, optimize=True, progressive=True)`;
  execFileSync('python3', ['-I', '-c', py, path.join(DIR, 'images'), path.join(D, 'img'), ...PHOTOS]);
}

// ---- data files (loaded with <script src>, see the top of the file)
for (const [k, v] of Object.entries(DATA)) writeFileSync(path.join(D, 'data', `${k}.js`), `(window.DD=window.DD||{})[${JSON.stringify(k)}]=${JSON.stringify(v)};\n`);

// ---- the page
const CATS = [
  ['forms', 'טפסים ללקוחה', 'הצהרת בריאות, הסכמה לטיפול ונספחים לכל סוג טיפול. ממלאים ביד וחותמים.'],
  ['tracking', 'טופסי מעקב טיפול', 'דפים לתיעוד הטיפולים של כל לקוחה, מפגש אחרי מפגש.'],
  ['handouts', 'דפי הנחיות ללקוחה לפי פרוטוקול', 'דף אחד לכל טיפול: מה צפוי, מה עושים בבית ומתי להתקשר.'],
  ['cards', 'כרטיסי עבודה', 'כל פרוטוקול בעמוד אחד, לתלייה בחדר הטיפולים.'],
  ['bonuses', 'בונוסים', 'החוברות שמגיעות עם הספר.'],
].filter(([c]) => ITEMS.some((i) => i.cat === c));
// Static Heebo cuts (400 / 500 / 700) instead of the variable Heebo.ttf: Chromium embeds a variable font as Type 3
// outlines in every PDF, which made each single card about 250 KB; static cuts are embedded as small subsets.
const FONTS = [['Heebo-400', '100 450'], ['Heebo-500', '451 550'], ['Heebo-700', '551 900']]
  .map(([f, w]) => `@font-face{font-family:Heebo;src:url(data:font/ttf;base64,${readFileSync(path.join(DIR, `../../public/design-fonts/${f}.ttf`)).toString('base64')});font-weight:${w}}`).join('\n');

function page(pages = {}) {
  const fmt = (n) => (n ? (n === 1 ? 'עמוד אחד' : `${n} עמודים`) : '');
  const row = (i) => `<li class="it" data-k="${esc(i.k)}" data-q="${esc([i.title, i.num, i.sub, i.group && CH[i.group]].filter(Boolean).join(' '))}">
<label><input type="checkbox" value="${esc(i.k)}"><span class="tt">${i.num ? `<bdi class="num">${esc(i.num)}</bdi>` : ''}<b>${esc(i.title)}</b>${i.sub ? `<small>${esc(i.sub)}</small>` : ''}</span></label>
<span class="pg">${fmt(pages[i.pdf])}</span><a class="ln" href="${esc(i.pdf)}" target="_blank" rel="noopener">פתיחה</a><a class="ln" href="${esc(i.pdf)}" download>הורדה</a></li>`;
  const cat = ([c, t, x]) => {
    const its = ITEMS.filter((i) => i.cat === c);
    const groups = its.some((i) => i.group) ? [...new Set(its.map((i) => i.group))] : null;
    const list = groups
      ? groups.map((g) => { const gi = its.filter((i) => i.group === g); return `<details class="grp" data-g="${g}"><summary><label class="all"><input type="checkbox" class="selg"><span>פרק ${g} · ${esc(CH[g] || '')}</span></label><span class="cnt">${gi.length}</span></summary><ul>${gi.map(row).join('')}</ul></details>`; }).join('')
      : `<ul>${its.map(row).join('')}</ul>`;
    return `<section class="cat" id="c-${c}"><div class="ch"><div><h2>${t}</h2><p>${x}</p></div><label class="all"><input type="checkbox" class="selc"><span>סמני הכול <span class="cnt">(${its.length})</span></span></label></div>${list}<p class="none" hidden>לא נמצאו מסמכים בקטגוריה הזאת.</p></section>`;
  };
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>המסמכים להדפסה</title><style>
${FONTS}
@page{size:A4;margin:14mm}
:root{--c:#FBF8F1;--g:#1F3A30;--p:#E9A9A1;--pe:#FBEDE9;--s:#DCE4D5;--i2:#3d564b}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}[hidden]{display:none!important}
body{font-family:Heebo,sans-serif;background:var(--c);color:var(--g);margin:0;font-size:16px;line-height:1.5}
#app{max-width:820px;margin:0 auto;padding:20px 16px 110px}
h1{font-size:28px;margin:0;line-height:1.2}.lead{color:var(--i2);margin:6px 0 14px}
.box{background:#fff;border:1px solid var(--s);border-radius:14px;padding:12px 14px;margin:0 0 12px}
.box h3{margin:0 0 4px;font-size:16px}.box p{margin:0 0 8px;font-size:14px;color:var(--i2)}
.brand{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
input[type=text],input[type=search]{font:inherit;font-size:16px;padding:8px 12px;border:1px solid #b9c7b2;border-radius:10px;background:#fff;color:var(--g);flex:1;min-width:140px}
.btn{font:inherit;font-weight:700;font-size:15px;border:1.5px solid var(--g);border-radius:99px;background:#fff;color:var(--g);padding:8px 16px;cursor:pointer;text-decoration:none;display:inline-block}
.btn.p{background:var(--g);color:#fff}.btn:disabled{opacity:.45;cursor:default}
.tools{position:sticky;top:0;z-index:5;background:var(--c);padding:10px 0;border-bottom:1px solid var(--s);margin-bottom:6px}
.tools input{width:100%}
.cat{margin:18px 0 6px}.ch{display:flex;justify-content:space-between;align-items:flex-end;gap:10px;flex-wrap:wrap;border-bottom:2px solid var(--p);padding-bottom:6px;margin-bottom:6px}
.ch h2{font-size:21px;margin:0}.ch p{margin:0;font-size:14px;color:var(--i2)}
label.all{display:inline-flex;gap:6px;align-items:center;font-size:14px;font-weight:700;cursor:pointer;white-space:nowrap}
.cnt{font-weight:400;color:var(--i2);font-size:13px}
ul{list-style:none;margin:0;padding:0}
.it{display:flex;align-items:center;gap:8px;background:#fff;border:1px solid #E6ECE1;border-radius:12px;padding:8px 10px;margin:6px 0}
.it label{flex:1;display:flex;gap:10px;align-items:flex-start;cursor:pointer;min-width:0}
input[type=checkbox]{width:20px;height:20px;accent-color:var(--g);flex:none;margin:2px 0 0}
.tt{min-width:0}.tt b{font-weight:600}.tt small{display:block;font-size:13px;color:var(--i2);line-height:1.35}
.num{display:inline-block;font-size:12px;font-weight:700;background:var(--s);border-radius:6px;padding:0 6px;margin-left:6px;direction:ltr}
.pg{font-size:12px;color:var(--i2);white-space:nowrap}
.ln{font-size:13px;font-weight:700;color:var(--g);text-decoration:none;border:1px solid var(--s);border-radius:99px;padding:3px 10px;white-space:nowrap}
.ln:hover{background:var(--s)}
details.grp{background:#F4F7F1;border-radius:12px;margin:6px 0;padding:2px 10px}
details.grp summary{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;cursor:pointer;list-style:none}
details.grp summary::-webkit-details-marker{display:none}
details.grp summary::after{content:"";width:8px;height:8px;border:solid var(--g);border-width:0 0 2px 2px;transform:rotate(-45deg);margin-inline-start:6px;transition:transform .15s}
details.grp[open] summary::after{transform:rotate(135deg)}
details.grp summary .cnt{margin-inline-start:auto}
details.grp summary label.all{white-space:normal;flex:1;min-width:0;align-items:flex-start}
.none{color:var(--i2);font-size:14px}
.bar{position:fixed;bottom:0;left:0;right:0;z-index:9;background:var(--g);color:#fff;padding:10px 16px calc(10px + env(safe-area-inset-bottom))}
.bar>div{max-width:820px;margin:0 auto;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.bar .sel{flex:1;font-size:15px;min-width:140px}.bar .btn{border-color:#fff}.bar .btn.p{background:var(--p);color:var(--g);border-color:var(--p)}.bar .btn.l{background:transparent;color:#fff}
.note{font-size:13px;color:var(--i2)}
@media (max-width:560px){h1{font-size:24px}.it{flex-wrap:wrap}.it label{flex-basis:100%}.pg{margin-inline-start:30px;margin-inline-end:auto}}
/* print view */
#pv{display:none}body.pv #app,body.pv .bar{display:none}body.pv #pv{display:block}
#pvbar{position:sticky;top:0;z-index:9;background:var(--g);color:#fff;padding:10px 16px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}
#pvbar span{flex:1;min-width:160px;font-size:15px}#pvbar .btn{border-color:#fff}#pvbar .btn.p{background:var(--p);color:var(--g);border-color:var(--p)}#pvbar .btn.l{background:transparent;color:#fff}
@media screen{body.pv{background:#E6E1D5}#pvdocs{zoom:var(--z,1);padding:16px 0}#pv .dh{width:210mm;min-height:60mm;margin:0 auto 18px;padding:14mm;background:#fff;box-shadow:0 6px 20px rgba(31,58,48,.15)}}
#pv .dh+.dh{break-before:page}
@media print{body{background:#fff}#app,.bar,#pvbar{display:none!important}#pvdocs{zoom:1!important;padding:0}#pv .dh{width:auto;margin:0;padding:0;box-shadow:none}
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body>
<div id="app">
<h1>המסמכים להדפסה</h1>
<p class="lead">כל הטפסים, הדפים ללקוחה, כרטיסי העבודה והבונוסים של הספר. מסמנים מה צריך ומדפיסים רק אותו. כל מסמך מתחיל בעמוד חדש. אפשר גם לפתוח או להוריד כל מסמך כקובץ PDF.</p>
<div class="box"><h3>הלוגו שלך על הטפסים והדפים ללקוחה</h3><p>מה שתכתבי כאן יופיע בראש הטפסים ודפי ההנחיות שתדפיסי מהעמוד הזה. הוא נשמר רק במחשב או בטלפון שלך. קובצי ה-PDF הבודדים נשארים בלי לוגו.</p>
<div class="brand"><input type="text" id="bn" placeholder="שם העסק"><input type="text" id="bp" placeholder="טלפון"><label class="btn">הוספת לוגו<input type="file" id="lg" accept="image/*" hidden></label><button class="btn" id="lgx" hidden>הסרת הלוגו</button></div></div>
<div class="tools"><input type="search" id="q" placeholder="חיפוש לפי שם, מספר פרוטוקול או נושא" aria-label="חיפוש מסמך"></div>
${CATS.map(cat).join('\n')}
<p class="note">ההדפסה עובדת הכי טוב בכרום או באדג׳ במחשב. בחלון ההדפסה בוחרים גודל דף A4, ואפשר גם לשמור כ-PDF.</p>
</div>
<div class="bar"><div><span class="sel" id="sel" aria-live="polite">לא נבחרו מסמכים</span><button class="btn l" id="clr" disabled>ניקוי הבחירה</button><button class="btn p" id="go" disabled>הדפסת המסומנים</button></div></div>
<div id="pv"><div id="pvbar"><span id="pvs"></span><button class="btn l" id="back">חזרה לרשימה</button><button class="btn p" id="pr" disabled>הדפסה</button></div><div id="pvdocs"></div></div>
<script>
const ITEMS=${JSON.stringify(Object.fromEntries(ITEMS.map((i) => [i.k, { d: i.data, t: i.title, p: pages[i.pdf] || 0 }])))};
${FIT_JS}
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
// brand (same storage key as forms.html and handouts.html, so it is set once for all three)
const K='pb-brand';let st={};try{st=JSON.parse(localStorage.getItem(K)||'{}')}catch(e){}
const save=()=>{try{localStorage.setItem(K,JSON.stringify(st))}catch(e){}};
const brandIn=root=>{root.querySelectorAll('.logo').forEach(i=>{if(st.logo){i.src=st.logo;i.hidden=false}else{i.removeAttribute('src');i.hidden=true}});
root.querySelectorAll('.bname').forEach(e=>e.textContent=st.name||'');root.querySelectorAll('.bphone').forEach(e=>e.textContent=st.phone||'')};
const applyBrand=()=>{bn.value=st.name||'';bp.value=st.phone||'';lgx.hidden=!st.logo;$$('#pvdocs .dh').forEach(h=>h.shadowRoot&&brandIn(h.shadowRoot))};
bn.oninput=()=>{st.name=bn.value;save();applyBrand()};bp.oninput=()=>{st.phone=bp.value;save();applyBrand()};
lg.onchange=()=>{const f=lg.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{const c=document.createElement('canvas');const s=Math.min(1,400/Math.max(im.width,im.height));c.width=im.width*s;c.height=im.height*s;c.getContext('2d').drawImage(im,0,0,c.width,c.height);st.logo=c.toDataURL('image/png');save();applyBrand()};im.src=r.result};r.readAsDataURL(f)};
lgx.onclick=()=>{delete st.logo;save();applyBrand()};
// search
// a protocol number (3.1, 3-1) matches that protocol only; every other word matches anywhere in the title or subject
const norm=s=>String(s||'').toLowerCase().replace(/[\\u0591-\\u05C7]/g,'').replace(/(\\d)\\s*[-–_]\\s*(\\d)/g,'$1.$2').replace(/\\s+/g,' ').trim();
const isNum=w=>/^\\d+\\.\\d+$/.test(w);
$$('.it').forEach(li=>{li.dataset.n=norm(li.dataset.q);li.dataset.num=(li.querySelector('.num')||{}).textContent||''});
const filt=()=>{const w=norm(q.value).split(' ').filter(Boolean);
$$('.it').forEach(li=>li.hidden=!w.every(x=>isNum(x)?li.dataset.num===x:li.dataset.n.includes(x)));
$$('details.grp').forEach(d=>{const any=d.querySelector('.it:not([hidden])');d.hidden=!any;if(w.length)d.open=!!any});
$$('.cat').forEach(c=>{c.querySelector('.none').hidden=!!c.querySelector('.it:not([hidden])')});sync()};
q.oninput=filt;
// selection
const boxes=root=>[...root.querySelectorAll('.it:not([hidden]) input[type=checkbox]')];
const mark=(cb,list)=>{const n=list.filter(b=>b.checked).length;cb.checked=list.length>0&&n===list.length;cb.indeterminate=n>0&&n<list.length};
const chosen=()=>$$('.it input:checked').map(b=>b.value);
function sync(){$$('.cat').forEach(c=>mark(c.querySelector('.selc'),boxes(c)));$$('details.grp').forEach(d=>mark(d.querySelector('.selg'),boxes(d)));
const k=chosen(),pg=k.reduce((a,x)=>a+(ITEMS[x].p||0),0);
sel.textContent=k.length?(k.length===1?'נבחר מסמך אחד':'נבחרו '+k.length+' מסמכים')+(pg?', '+(pg===1?'עמוד אחד':pg+' עמודים'):''):'לא נבחרו מסמכים';go.disabled=clr.disabled=!k.length}
document.addEventListener('change',e=>{const t=e.target;if(t.matches('.selc'))boxes(t.closest('.cat')).forEach(b=>b.checked=t.checked);
else if(t.matches('.selg'))boxes(t.closest('details')).forEach(b=>b.checked=t.checked);if(t.type==='checkbox')sync()});
$$('summary label.all').forEach(l=>l.addEventListener('click',e=>e.stopPropagation()));
clr.onclick=()=>{$$('.it input').forEach(b=>b.checked=false);sync()};
// print view
const loaded={};
const load=d=>loaded[d]||(loaded[d]=new Promise((ok,no)=>{if(window.DD&&DD[d])return ok();const s=document.createElement('script');s.src='data/'+d+'.js';s.onload=()=>ok();s.onerror=()=>{delete loaded[d];no(new Error(d))};document.head.appendChild(s)}));
async function render(keys){
  const box=$('#pvdocs');box.innerHTML='';box.style.setProperty('--z',1);document.body.classList.add('pv');
  await Promise.all([...new Set(keys.map(k=>ITEMS[k].d))].map(load));
  for(const k of keys){const it=ITEMS[k],d=DD[it.d],id=k.slice(k.indexOf('/')+1);const h=document.createElement('div');h.className='dh';h.dataset.k=k;
    const r=h.attachShadow({mode:'open'});r.innerHTML='<style>'+d.css+'</style><div class="docroot">'+d.items[id]+'</div>';brandIn(r);box.appendChild(h)}
  await document.fonts.ready;
  const imgs=$$('#pvdocs .dh').flatMap(h=>[...h.shadowRoot.querySelectorAll('img[src]')]);
  await Promise.all(imgs.map(i=>i.complete?0:new Promise(r=>{i.onload=i.onerror=r})));
  for(const h of $$('#pvdocs .dh'))for(const s of h.shadowRoot.querySelectorAll('.sheet')){const gc=s.querySelector('.gc');if(gc)fitCard(gc,s)}
  const n=keys.length;pvs.textContent=(n===1?'מסמך אחד':n+' מסמכים')+' מוכנים להדפסה';pr.disabled=false;zoomFit();
}
const zoomFit=()=>{const w=$('#pvdocs .dh');if(!w)return;const z=Math.min(1,(innerWidth-16)/(w.offsetWidth||1));$('#pvdocs').style.setProperty('--z',z.toFixed(3))};
addEventListener('resize',()=>{if(document.body.classList.contains('pv'))zoomFit()});
window.DOCS={render};
go.onclick=async()=>{const k=chosen();if(!k.length)return;pr.disabled=true;pvs.textContent='מכינה את המסמכים להדפסה';scrollTo(0,0);
  try{await render(k);setTimeout(()=>print(),300)}catch(e){pvs.textContent='לא הצלחתי לפתוח חלק מהמסמכים. כדאי לבדוק שכל התיקייה נשמרה יחד, ולנסות שוב.'}};
pr.onclick=()=>print();
back.onclick=()=>{document.body.classList.remove('pv');$('#pvdocs').innerHTML=''};
applyBrand();sync();
</script></body></html>`;
}
writeFileSync(path.join(D, 'index.html'), page());

// ---- single PDFs of forms, handouts and cards, printed from the page's own print view
const { chromium } = createRequire(import.meta.url)('playwright');
const br = await chromium.launch();
const pg = await br.newPage({ viewport: { width: 1000, height: 1300 } });
const errs = []; pg.on('pageerror', (e) => errs.push(e.message));
await pg.goto('file://' + path.join(D, 'index.html'));
await pg.emulateMedia({ media: 'print' });
const todo = ITEMS.filter((i) => ['forms', 'handouts', 'cards'].includes(i.cat) && (!ONLY || ONLY.has(i.cat)));
let done = 0; const t0 = Date.now();
for (const i of todo) {
  await pg.evaluate((k) => window.DOCS.render([k]), i.k);
  await pg.pdf({ path: path.join(D, i.pdf), printBackground: true, preferCSSPageSize: true });
  if (++done % 100 === 0) console.log(`  ${done}/${todo.length} PDFs, ${Math.round((Date.now() - t0) / 1000)}s`);
}
await br.close();
if (errs.length) throw new Error('page errors: ' + errs.join('; '));

// ---- page counts, written into the page
const pdfs = ITEMS.map((i) => i.pdf).filter((f) => existsSync(path.join(D, f)));
const counts = JSON.parse(execFileSync('python3', ['-I', '-c', `import sys,json
from pypdf import PdfReader
print(json.dumps({f: len(PdfReader(sys.argv[1] + '/' + f).pages) for f in sys.argv[2:]}))`, D, ...pdfs], { maxBuffer: 1 << 26 }).toString());
writeFileSync(path.join(D, 'index.html'), page(counts));
const bad = ITEMS.filter((i) => ['cards', 'handouts'].includes(i.cat) && counts[i.pdf] > 1).map((i) => `${i.cat} ${i.num}: ${counts[i.pdf]} pages`);
if (bad.length) console.warn(`more than one page:\n  ${bad.join('\n  ')}`);
const missing = ITEMS.filter((i) => !existsSync(path.join(D, i.pdf)));
if (missing.length && !ONLY) throw new Error(`missing PDFs: ${missing.map((i) => i.pdf).join(', ')}`);

// ---- web edition
// web copy: the per-item PDFs of cards and handouts (about 55 MB, regenerated with new bytes on every build) stay out of
// the site; there each one prints from the page itself. Forms, tracking and bonus PDFs stay downloadable.
const WEB_SKIP = ['pdf/cards', 'pdf/handouts'];
if (existsSync(path.join(OUT, 'web'))) {
  const W = path.join(OUT, 'web', 'docs');
  rmSync(W, { recursive: true, force: true });
  cpSync(D, W, { recursive: true, filter: (src) => !WEB_SKIP.some((d) => src.startsWith(path.join(D, d))) });
  const ix = path.join(W, 'index.html');
  writeFileSync(ix, readFileSync(ix, 'utf8').replace(new RegExp(`<a class="ln" href="(${WEB_SKIP.join('|')})/[^"]*"[^>]*>[^<]*</a>`, 'g'), ''));
}

const du = (p) => execFileSync('du', ['-sm', p]).toString().split('\t')[0];
const by = Object.fromEntries(CATS.map(([c]) => [c, ITEMS.filter((i) => i.cat === c).length]));
console.log(`docs: ${ITEMS.length} documents ${JSON.stringify(by)}${TRACK_ON ? '' : ' (no out/tracking yet: tracking forms skipped)'}, ${du(D)} MB -> out/docs${existsSync(path.join(OUT, 'web')) ? ' and out/web/docs' : ''}`);
