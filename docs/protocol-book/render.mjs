// docs/protocol-book/render.mjs
//
// Renders every protocol JSON in protocols/ into a phone-width HTML page (out/<id>.html) and, with --png, a PNG.
// Layout and rules: STYLE.md. Validation fails loudly on the safety and style rules so 500 protocols stay consistent.
//
//   node docs/protocol-book/render.mjs [--png] [id...]
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
// training videos by protocol number (videos.json); nothing is shown for a protocol without one
import { illFor } from './illmap.mjs';
const VIDEOS = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'videos.json'), 'utf8')).videos || {};

const DIR = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(DIR, 'out');
mkdirSync(OUT, { recursive: true });
const args = process.argv.slice(2);
const png = args.includes('--png');
const only = args.filter((a) => !a.startsWith('--'));

const css = (readFileSync(path.join(DIR, 'book.css'), 'utf8') + readFileSync(path.join(DIR, 'forms.css'), 'utf8'))
  .replace('url(../../public/design-fonts/Heebo.ttf)', `url(file://${path.resolve(DIR, '../../public/design-fonts/Heebo.ttf')})`);
const ill = (f) => readFileSync(path.join(DIR, 'illustrations', f), 'utf8');

// [[term]] -> dotted, explained term
const FORMS = Object.fromEntries(readdirSync(path.join(DIR, 'forms')).filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(path.join(DIR, 'forms', f), 'utf8'))).sort((a, b) => a.order - b.order).map((f) => [f.id, f]));
const flink = (id) => { if (!FORMS[id]) throw new Error(`unknown form ${id}`); return `<a class="flink" href="forms.html#${id}">${FORMS[id].title}</a>`; };
const t = (s) => String(s).replace(/\[\[(.+?)\]\]/g, '<span class="t">$1</span>').replace(/\{\{form:([a-z-]+)\}\}/g, (_, id) => flink(id));
// Photos live in images/ (owner-supplied); pages in out/ reference them relatively. IMG lets the book build use absolute paths.
let IMG = '../images/';
const photo = (f, cap) => `<figure class="ph"><img src="${IMG}${f}" alt="${cap || ''}">${cap ? `<figcaption>${cap}</figcaption>` : ''}</figure>`;
const why = (s) => (s ? `<div class="why">${t(s)}</div>` : '');
const card = (title, body) => `<div class="card"><h2>${title}</h2>${body}</div>`;
const list = (items, cls = '') => `<div class="${cls}"><ul>${items.map((i) => `<li>${t(i)}</li>`).join('')}</ul></div>`;
const minis = (cards) => `<div class="grid2">${cards.map(([a, b]) => `<div class="mini"><b>${a}</b>${t(b)}</div>`).join('')}</div>`;

const LV = { s: 'מחמיר', m: 'רגיל', r: 'פחות מחמיר' };
const adjust = (a, risk) => `<p>${t(a.intro)}</p>${risk ? '' : ill('fitz-scale.html')}<div class="grp">${['s', 'm', 'r'].map((k) => `<div class="${k}"><b>${LV[k]}:</b> ${t(a.who[k])}</div>`).join('')}</div>`
  + `<table class="adj"><tr><th class="p"></th>${['s', 'm', 'r'].map((k) => `<th class="${k}">${LV[k]}</th>`).join('')}</tr>`
  + a.rows.map(([p, ...v]) => `<tr><td class="p">${p}</td>${v.map((x, i) => `<td class="${'smr'[i]}">${t(x)}</td>`).join('')}</tr>`).join('')
  + `</table>${why(a.why)}`;

// Safety and style checks (STYLE.md).
const DEVICE_NUMBERS = /\d+(\.\d+)?\s*(J\/cm|J\b|W\b|mW|kHz|MHz|Hz|nm\b|mm\b|ג׳ול|ג'ול|ואט|מ"מ|מ״מ|מילימטר|הרץ)/;
const AI_TELLS = [
  ['dash', /—|\s–|–\s/], ['emoji', /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u], ['ellipsis', /…|\.\.\./], ['exclamation', /!/], ['curly quotes', /[“”‘’]/],
  ['filler', /חשוב לציין|חשוב לזכור|לסיכום|ללא ספק|בהחלט(?![\u05D0-\u05EA])|עולם של|מסע |קסם|הבה |נצלול|מהפכני|פורץ דרך|אולטימטיבי|יתרה מזאת|זאת ועוד|ראוי לציין|לא רק .{1,40} אלא גם/],
];
function validate(p) {
  const errs = [];
  for (const k of ['id', 'number', 'title', 'subtitle', 'what', 'suits', 'contra', 'adjust', 'steps', 'after', 'doctor', 'glossary']) if (!p[k]) errs.push(`missing ${k}`);
  const text = JSON.stringify(p);
  if (DEVICE_NUMBERS.test(text)) errs.push('device power/energy/depth number found (STYLE: per manufacturer only)');
  const strings = [];
  const walk = (v) => { if (typeof v === 'string') strings.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  walk(p);
  const marked = strings.flatMap((s) => [...s.matchAll(/\[\[(.+?)\]\]/g)].map((m) => m[1]));
  const gl = (p.glossary || []).map(([a]) => a).join(' ');
  for (const m of marked) {
    const key = m.replace(/\s*\(.*\)\s*/g, ' ').split(' ').find((w) => w.length > 1);
    if (key && !gl.includes(key) && !gl.includes(m.match(/\(([^)]+)\)/)?.[1] ?? '@@')) errs.push(`term "${m}" not in page glossary`);
  }
  if ((p.glossary || []).length < 3) errs.push('page glossary too short');
  // No machine-writing tells in product text (owner's rule): dashes as punctuation, emoji, ellipsis, exclamation
  // marks, curly English quotes and stock filler phrases.
  const visible = strings.join('\n');
  for (const [name, re] of AI_TELLS) { const m = visible.match(re); if (m) errs.push(`AI tell (${name}): "${m[0]}"`); }
  return errs;
}

function page(p) { return wrap(p.title, pageBody(p)); }
const wrap = (title, body) => `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${css}</style></head><body>${body}</body></html>`;
function pageBody(p) {
  const IL = illFor(p);
  const steps = p.steps.map((s, i) => {
    const art = (IL[i] ? `<figure class="sill">${ill(IL[i])}</figure>` : '') + (s.photo ? photo(...s.photo) : '');
    const v = VIDEOS[p.number]?.steps?.[i + 1];
    return `<div class="step"><span class="n">${i + 1}</span><div><h3>${s.title}</h3><p>${t(s.text)}</p>${art}${v ? `<a class="vid" href="${v}">צפייה בסרטון של השלב</a>` : ''}${why(s.why)}</div></div>`;
  }).join('');
  const body = [
    `<div class="kick">פרק ${p.chapter} · ${p.chapterTitle} · פרוטוקול ${p.number}</div><h1>${p.title}</h1>`,
    `<div class="sub">${t(p.subtitle)}</div><div class="tags">${p.tags.map((x) => `<span>${x}</span>`).join('')}</div>`,
    p.prereq ? card('תנאים מוקדמים: בלי כל אלה לא מטפלים', list(p.prereq.items, 'no') + why(p.prereq.why)) : '',
    card('מה זה ולמה זה עובד', `<p>${t(p.what.text)}</p>${why(p.what.why)}`),
    card('למי זה מתאים', list(p.suits, 'yes')),
    card('מתי לא לטפל (התוויות נגד)', list(p.contra.items, 'no') + (p.contra.adapt ? `<h3 style="margin-top:8px">מטפלים, אבל בהתאמה</h3>${list(p.contra.adapt)}` : '') + why(p.contra.why)),
    card(p.chapter === 25 ? 'התאמה לפי רמת הסיכון: מחמיר או פחות מחמיר' : 'התאמה לפי סוג העור: מחמיר או פחות מחמיר', adjust(p.adjust, p.chapter === 25)),
    p.prep ? card('הכנה לפני הטיפול', minis(p.prep.cards) + why(p.prep.why)) : '',
    p.equipment ? card('ציוד', list(p.equipment)) : '',
    p.forms ? card('הטפסים לטיפול הזה', `<div class="formsbox">${p.forms.map(flink).join('')}</div><div class="why"><b>איך:</b> לוחצים על טופס, מוסיפים פעם אחת את הלוגו ושם העסק שלך, ומדפיסים או שולחים ללקוחה.</div>`) : '',
    card('שלבי הטיפול', (VIDEOS[p.number]?.all ? `<a class="vid" href="${VIDEOS[p.number].all}">צפייה בסרטון של כל הטיפול</a>` : '') + steps),
    card('הנחיות ללקוחה אחרי הטיפול', list(p.after.items) + why(p.after.why)),
    card('מתי לפנות לרופא', `<div class="warn">${t(p.doctor)}</div>`),
    p.series ? card('סדרה והתקדמות', minis(p.series.cards) + why(p.series.why)) : '',
    p.tip ? card('טיפ מקצועי', `<p>${t(p.tip)}</p>`) : '',
    `<div class="gl"><h2>מילון הדף: מה פירוש המונחים</h2><dl>${p.glossary.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl></div>`,
    p.status === 'draft-unverified' ? '<div class="foot">טיוטה לפני אימות מקורות · עוצמות וזמנים מדויקים תמיד לפי היצרן</div>'
      : '<div class="foot">עוצמות וזמנים מדויקים תמיד לפי היצרן</div>',
  ].join('');
  return bidi(body);
}
const bidi = (s) => s.replace(/(\d+%?)\s*–\s*(\d+%?)/g, '<span dir="ltr" style="unicode-bidi:isolate">$1–$2</span>');

// Foundations (chapter 1) sections: an explained, labelled image + short sections + page glossary.
// Image + markers (the muscles page) and a figures/<id>.json plate are both optional; sources list when present.
function sectionPage(f) {
  const markers = f.markers || [];
  const pins = markers.map((m) => `<span class="pin" style="left:${m.x}%;top:${m.y}%">${m.n}</span>`).join('');
  const legend = markers.map((m) => `<div class="mk"><span class="pin s">${m.n}</span><div><b>${m.name}</b> <small dir="ltr">${m.term}</small><p><b>מה הוא עושה:</b> ${t(m.does)}</p><p><b>הקמט:</b> ${t(m.line)}</p><p class="mt"><b>בעיסוי:</b> ${t(m.tip)}</p></div></div>`).join('');
  const fig = f.figure ? JSON.parse(readFileSync(path.join(DIR, 'figures', `${f.figure}.json`), 'utf8')) : null;
  const plate = fig ? `<figure class="anat"><div class="pins"><img src="${IMG}${fig.image}" alt="${fig.title}">${fig.labels.map((l, i) => `<span class="pin" style="left:${((l.x / fig.w) * 100).toFixed(1)}%;top:${((l.y / fig.h) * 100).toFixed(1)}%">${i + 1}</span>`).join('')}</div>`
    + `<figcaption>${fig.labels.map((l, i) => `${i + 1}. ${l.name}`).join(' · ')}<br>${f.figureNote || fig.note}</figcaption></figure>` : '';
  const kick = [`פרק ${f.chapter}`, f.chapterTitle, f.group, f.number].filter(Boolean).join(' · ');
  const body = [
    `<div class="kick">${kick}</div><h1>${f.title}</h1><div class="sub">${t(f.subtitle)}</div>`,
    f.intro ? card('איך זה בנוי', `<p>${t(f.intro)}</p>`) : '',
    f.image ? `<figure class="anat"><div class="pins"><img src="${IMG}${f.image}" alt="${f.title}">${pins}</div><figcaption>${f.imageNote}</figcaption></figure>` : '',
    plate,
    markers.length ? card('השרירים, אחד אחד', `<div class="mks">${legend}</div>`) : '',
    ...f.sections.map((x) => card(x.title, list(x.items) + why(x.why))),
    `<div class="gl"><h2>מילון הדף: מה פירוש המונחים</h2><dl>${f.glossary.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl></div>`,
    f.sources ? card('מקורות', list(f.sources)) : '',
  ].join('');
  return body;
}

function formsPage() {
  const opt = (o) => `<span>${o}</span>`;
  const q = (x, n) => {
    if (x.section) return `<div class="fsec">${x.section}</div>`;
    let a = '';
    if (x.type === 'yesno') a = `<div class="opts">${['כן', 'לא'].map(opt).join('')}</div>`;
    else if (x.type === 'choice' || x.type === 'multi') a = `<div class="opts">${x.options.map(opt).join('')}</div>`;
    else if (x.type === 'text') a = '<div class="line"></div>';
    else a = '<div class="lines"><div class="line"></div><div class="line"></div></div>';
    const g = x.ifYes ? `<div class="guide"><b>למטפלת, אם "כן":</b> ${x.ifYes}</div>` : x.rule ? `<div class="guide"><b>למטפלת:</b> ${x.rule}</div>` : '';
    return `<div class="fq">${n}. ${x.q}${a}${g}</div>`;
  };
  const head = '<div class="fhead"><img class="logo" alt="" hidden><div class="biz"><b class="bname"></b><br><span class="bphone"></span></div></div>';
  const one = (f) => { let n = 0; return `<section class="form" id="${f.id}">${head}<h2>${f.title}</h2><div class="fmeta">ממלאת: ${f.who} · מתי: ${f.when}</div>${f.intro ? `<p>${f.intro}</p>` : ''}${f.questions.map((x) => q(x, x.section ? 0 : ++n)).join('')}<div class="sign"><div>שם ${f.who === 'למטפלת' ? 'המטפלת' : 'הלקוחה'}</div><div>חתימה ותאריך</div></div><div class="noprint" style="margin-top:10px"><button class="btn p" onclick="printOne('${f.id}')">הדפסה / PDF</button> <a class="btn" href="#top">כל הטפסים</a></div></section>`; };
  const hub = `<div class="hub" id="top"><div class="kick">התנ״ך של הקוסמטיקאית · נספח</div><h1>טפסים להדפסה</h1><div class="sub">כל הטפסים במקום אחד. מוסיפים פעם אחת את הלוגו ושם העסק, והם מופיעים על כל טופס.</div>`
    + Object.values(FORMS).map((f) => `<a class="fl" href="#${f.id}"><span><b>${f.title}</b><small>${f.when}</small></span><span class="who">${f.who}</span></a>`).join('') + '</div>';
  const bar = `<div class="fbar"><div class="brand"><input type="text" id="bn" placeholder="שם העסק"><input type="text" id="bp" placeholder="טלפון / כתובת"><label class="btn">הלוגו שלך<input type="file" id="lg" accept="image/*" hidden></label><button class="btn" id="lgx" hidden>הסרת לוגו</button></div>
<label style="display:block;font-size:12px;margin-top:6px"><input type="checkbox" id="sg"> הציגי הנחיות למטפלת ("מה עושים אם התשובה כן")</label></div>`;
  const js = `<script>
const K='pb-brand';let st={};try{st=JSON.parse(localStorage.getItem(K)||'{}')}catch(e){}
const save=()=>{try{localStorage.setItem(K,JSON.stringify(st))}catch(e){}};
const apply=()=>{document.querySelectorAll('.logo').forEach(i=>{if(st.logo){i.src=st.logo;i.hidden=false}else{i.hidden=true}});
document.querySelectorAll('.bname').forEach(e=>e.textContent=st.name||'');document.querySelectorAll('.bphone').forEach(e=>e.textContent=st.phone||'');
bn.value=st.name||'';bp.value=st.phone||'';lgx.hidden=!st.logo;};
bn.oninput=()=>{st.name=bn.value;save();apply()};bp.oninput=()=>{st.phone=bp.value;save();apply()};
lg.onchange=()=>{const f=lg.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{const c=document.createElement('canvas');const s=Math.min(1,400/Math.max(im.width,im.height));c.width=im.width*s;c.height=im.height*s;c.getContext('2d').drawImage(im,0,0,c.width,c.height);st.logo=c.toDataURL('image/png');save();apply()};im.src=r.result};r.readAsDataURL(f)};
lgx.onclick=()=>{delete st.logo;save();apply()};
sg.onchange=()=>document.body.classList.toggle('showguide',sg.checked);
function printOne(id){document.querySelectorAll('.form').forEach(f=>f.style.display=f.id===id?'':'none');window.print();document.querySelectorAll('.form').forEach(f=>f.style.display='')}
apply();
<\/script>`;
  return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>טפסים להדפסה</title><style>${css}</style></head><body>${bar}${hub}${Object.values(FORMS).map(one).join('')}${js}</body></html>`;
}
export { pageBody, sectionPage, validate, bidi, css, FORMS };
export const setImg = (x) => { IMG = x; };
if (process.env.PB_LIB) { /* imported by build_book.mjs: skip the CLI run */ } else {
writeFileSync(path.join(OUT, 'forms.html'), formsPage());
for (const f of readdirSync(path.join(DIR, 'foundations')).filter((x) => x.endsWith('.json'))) {
  const s = JSON.parse(readFileSync(path.join(DIR, 'foundations', f), 'utf8'));
  writeFileSync(path.join(OUT, `${s.id}.html`), wrap(s.title, bidi(sectionPage(s))));
}

const files = readdirSync(path.join(DIR, 'protocols')).filter((f) => f.endsWith('.json')).sort();
const done = [];
let bad = 0;
for (const f of files) {
  const p = JSON.parse(readFileSync(path.join(DIR, 'protocols', f), 'utf8'));
  if (only.length && !only.includes(p.id)) continue;
  const errs = validate(p);
  if (errs.length) { bad++; console.error(`✗ ${p.id}: ${errs.join('; ')}`); continue; }
  writeFileSync(path.join(OUT, `${p.id}.html`), page(p));
  done.push(p.id);
}
console.log(`rendered ${done.length} protocol(s)${bad ? `, ${bad} failed validation` : ''}`);
if (png && done.length) {
  const { chromium } = (await import('node:module')).createRequire(import.meta.url)('playwright');
  const b = await chromium.launch();
  const pg = await b.newPage({ viewport: { width: 390, height: 800 }, deviceScaleFactor: 2 });
  for (const id of done) {
    await pg.goto(`file://${path.join(OUT, `${id}.html`)}`);
    await pg.waitForTimeout(250);
    await pg.screenshot({ path: path.join(OUT, `${id}.png`), fullPage: true });
  }
  await b.close();
}
if (bad) process.exit(1);
}
