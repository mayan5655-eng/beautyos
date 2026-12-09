// Bonus: treatment tracking forms ("טופסי מעקב טיפול"), printable A4 forms the cosmetician fills by hand or on screen.
// Data: tracking/*.json (one form per file). No new clinical content: every rule on the forms comes from 1.17, 1.21,
// 2.14, 25.10, 25.17, 25.18 and chapter 24.
// Output:
//   out/bonus-tracking.pdf    cover + guide page + all forms
//   out/tracking/<id>.pdf     one PDF per form
//   out/tracking.html         all forms, fillable on screen, with her logo and business name (same brand storage as forms.html)
// Usage: node gen_tracking.mjs   (needs playwright and pdfunite)
import { readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { createRequire } from 'node:module';

const DIR = path.dirname(new URL(import.meta.url).pathname);
const OUT = path.join(DIR, 'out'), TD = path.join(OUT, 'tracking'), TMP = path.join(TD, '.tmp');
rmSync(TD, { recursive: true, force: true }); mkdirSync(TMP, { recursive: true });
const FORMS = readdirSync(path.join(DIR, 'tracking')).filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(path.join(DIR, 'tracking', f), 'utf8'))).sort((a, b) => a.order - b.order);
const FONT_PATH = path.resolve(DIR, '../../public/design-fonts/Heebo.ttf');
const font = `file://${FONT_PATH}`;
const logo = `file://${path.resolve(DIR, 'images/logo-kalmea.png')}`;

// ---- checks: refs exist, writing rules of the book
const NUMS = new Set([
  ...readdirSync(path.join(DIR, 'protocols')).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(path.join(DIR, 'protocols', f), 'utf8')).number),
  ...readdirSync(path.join(DIR, 'foundations')).filter((f) => /^01-\d\d/.test(f)).map((f) => '1.' + Number(f.slice(3, 5))),
]);
const TELL = /—|\s–|–\s|…|\.\.\.|!|[“”‘’]|באישור רופא|חשוב לציין|חשוב לזכור|לסיכום|ללא ספק|תוצאה מובטחת|מבטיח(ה)? תוצאה|\p{Extended_Pictographic}/u;
const errs = [];
for (const f of FORMS) {
  for (const r of f.refs || []) if (!NUMS.has(r)) errs.push(`${f.id}: unknown ref ${r}`);
  const txt = JSON.stringify(f); const bad = txt.match(TELL); if (bad) errs.push(`${f.id}: writing rule "${bad[0]}"`);
  for (const m of txt.matchAll(/(?:ראי|פרק|\()\s*(\d{1,2}\.\d{1,2})/g)) if (!NUMS.has(m[1])) errs.push(`${f.id}: unknown ref in text ${m[1]}`);
}
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }

// ---- rendering
const esc0 = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
// section numbers like 1.21 or 25.10 are isolated so "ו-25.10" or "(1.21, 25.10)" keep their order in RTL
const esc = (s) => esc0(s).replace(/\d+(?:\.\d+)+/g, '<bdi>$&</bdi>');
const cb = (label = '') => `<label class="cb"><input type="checkbox"><span>${label}</span></label>`;
// inline tokens: "__" -> a short writing line, "[]" -> a checkbox. <b> is allowed in notes.
const inl = (s) => esc(s).replace(/&lt;(\/?b)>/g, '<$1>').replace(/__/g, '<span class="il" contenteditable></span>').replace(/\[\]\s*/g, () => '<span class="cbx"><input type="checkbox"></span>');
const col = (c) => (Array.isArray(c) ? { h: c[0], w: c[1], ...(c[2] || {}) } : c);
const cell = (c) => {
  if (c.box) return `<td class="cc">${cb()}</td>`;
  if (c.opts) return `<td class="co${c.stack ? ' stack' : ''}">${c.opts.map(cb).join('')}</td>`;
  return '<td contenteditable></td>';
};
function table(t) {
  const cols = t.cols.map(col), num = !!t.num, sum = cols.reduce((a, c) => a + c.w, 0) + (num ? 0.35 : 0);
  const cg = `<colgroup>${num ? `<col style="width:${(0.35 / sum) * 100}%">` : ''}${cols.map((c) => `<col style="width:${(c.w / sum) * 100}%">`).join('')}</colgroup>`;
  const th = `<thead><tr>${num ? '<th></th>' : ''}${cols.map((c) => `<th>${inl(c.h)}</th>`).join('')}</tr></thead>`;
  let rows = '';
  if (t.rowLabels) {
    for (const r0 of t.rowLabels) {
      const r = typeof r0 === 'string' ? { l: r0 } : r0;
      rows += `<tr style="height:${r.h || t.rowh || 9}mm"><td class="rl">${inl(r.l)}</td>${cols.slice(1).map((c) => (r.plain ? '<td contenteditable></td>' : cell(c))).join('')}</tr>`;
    }
  } else {
    for (let i = 1; i <= t.rows; i++) rows += `<tr style="height:${t.rowh || 9}mm">${num ? `<td class="nm">${i}</td>` : ''}${cols.map(cell).join('')}</tr>`;
  }
  return `<table class="tb">${cg}${th}<tbody>${rows}</tbody></table>`;
}
const field = (l) => `<div class="f"><span class="lb">${inl(l)}</span><span class="ln" contenteditable></span></div>`;
function block(b) {
  if (b.h) return `<div class="sec">${esc(b.h)}</div>`;
  if (b.fields) return `<div class="fields c${b.cols || 2}">${b.fields.map((l) => (l.includes('__') ? `<div class="f"><span class="lb">${inl(l)}</span></div>` : field(l))).join('')}</div>`;
  if (b.check) return `<div class="ck"><span class="lb">${esc(b.check)}</span>${b.options.map((o) => cb(inl(o))).join('')}${b.after ? `<span class="aft">${inl(b.after)}</span>` : ''}${b.hint ? `<span class="hint">${esc(b.hint)}</span>` : ''}</div>`;
  if (b.checks) return `<div class="cks c${b.cols || 2}">${b.checks.map((o) => cb(inl(o))).join('')}</div>`;
  if (b.lines) return `<div class="lines"><span class="lb">${esc(b.lines)}</span>${'<div class="ln2" contenteditable></div>'.repeat(b.n || 2)}</div>`;
  if (b.note) return `<div class="note ${b.kind || ''}">${inl(b.note)}</div>`;
  if (b.text) return `<p class="txt">${inl(b.text)}</p>`;
  if (b.table) return table(b.table);
  if (b.row) return `<div class="row2">${b.row.map((x) => `<div>${block(x)}</div>`).join('')}</div>`;
  if (b.sign) return `<div class="sign">${b.sign.map((s) => `<div><span class="sl" contenteditable></span>${esc(s)}</div>`).join('')}</div>`;
  throw new Error('unknown block ' + JSON.stringify(b));
}
const PRIV = 'מידע רגיש. שומרים במקום נעול או במערכת עם סיסמה, רק מי שמטפלת בה רואה, ורק כל עוד צריך. ראי 1.21 ו-25.10.';
const PRIV_LONG = 'הטפסים מכילים מידע רגיש: בריאות, תרופות ותמונות. שומרים אותם במקום נעול או במערכת עם סיסמה, רק את ומי שמטפלת בלקוחה רואות אותם, ושומרים רק כל עוד צריך לטיפול, למעקב או להתגוננות מתביעה. ראי 1.21 ו-25.10.';
const PRIV_CLIENT = 'הדף הזה שלך. כשתביאי אותו, הוא יישמר בתיק שלך במקום מוגן, ורק אני אראה אותו.';
const privacy = (f) => (f.client ? PRIV_CLIENT : PRIV);
// owner's request (Dec 2026): one gentle line about Kalmea, only on the forms the cosmetician fills, never on client-facing ones
const KALMEA = 'רוצה בלי נייר? Kalmea מנהלת את כל זה בשבילך בטלפון · kalmea.app';
const promo = (f) => (f.client ? '' : KALMEA);
const head = (f) => `<header class="fh"><div class="logo"><img class="logoimg" alt="" hidden><span class="ph">מקום ללוגו או לחותמת</span></div>
<div class="biz"><div class="f"><span class="lb">שם העסק</span><span class="ln bname"></span></div><div class="f"><span class="lb">טלפון</span><span class="ln bphone"></span></div></div></header>
<h1>${esc(f.title)}</h1><div class="meta">ממלאת: ${esc(f.who)} · מתי: ${esc(f.when)}${f.client ? '' : ` · בספר: ${f.refs.map((r) => `<span class="n">${r}</span>`).join(' ')}`}</div>
${f.intro ? `<p class="intro">${esc(f.intro)}</p>` : ''}`;
const formHtml = (f, footInline) => `<section class="form" id="${f.id}">${head(f)}${f.blocks.map(block).join('\n')}
${footInline ? `<p class="pfoot">${esc(privacy(f))}${promo(f) ? `<br><span class="kal">${esc(promo(f))}</span>` : ''}</p>` : ''}<div class="noprint act"><button class="btn p" onclick="printOne('${f.id}')">הדפסה / PDF</button> <a class="btn" href="#top">כל הטפסים</a></div></section>`;

const CSS = `@font-face{font-family:Heebo;src:url(${font});font-weight:100 900}
@page{size:A4;margin:11mm 12mm 14mm}
*{box-sizing:border-box}[hidden]{display:none!important}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:Heebo,sans-serif;color:#1F3A30;background:#fff;direction:rtl;font-size:9.6pt;line-height:1.4;margin:0}
.form{page-break-before:always}.form:first-of-type{page-break-before:auto}
.fh{display:flex;justify-content:space-between;align-items:center;gap:6mm;border-bottom:2px solid #1F3A30;padding-bottom:2.5mm}
.logo{width:42mm;height:15mm;border:1.2px dashed #B9C8B0;border-radius:2.5mm;display:flex;align-items:center;justify-content:center;overflow:hidden}
.logo img{max-width:100%;max-height:100%;object-fit:contain}.logo .ph{font-size:7.5pt;color:#9AAA9F}
.logo.has{border-color:transparent}.logo.has .ph{display:none}
.biz{flex:1;max-width:95mm;display:grid;gap:1.2mm}
h1{font-size:17pt;margin:3mm 0 0.5mm;line-height:1.2}
h1::after{content:"";display:block;width:24mm;height:1.2mm;background:#E9A9A1;border-radius:1mm;margin-top:1.2mm}
.meta{font-size:8.3pt;color:#4a6157;margin-bottom:2mm}
.n{display:inline-block;direction:ltr;unicode-bidi:isolate;background:#F4F7F1;border-radius:1.5mm;padding:0 1.2mm}
.intro{margin:1mm 0 2mm;background:#FBEDE9;border-radius:2.5mm;padding:2mm 3mm}
.sec{font-size:10pt;font-weight:800;background:#DCE4D5;border-radius:2mm;padding:0.8mm 3mm;margin:2.4mm 0 1mm;page-break-after:avoid}
.f{display:flex;align-items:flex-end;gap:2mm;min-height:7mm}
.lb{white-space:nowrap;font-weight:600;font-size:9pt}
.ln{flex:1;border-bottom:1px solid #1F3A30;min-height:6mm;padding:0 1mm;outline:none}
.fields{display:grid;gap:0.6mm 7mm;margin:0.5mm 0}.fields.c1{grid-template-columns:1fr}.fields.c2{grid-template-columns:1fr 1fr}.fields.c3{grid-template-columns:1.3fr 1fr 1fr}
.il{display:inline-block;min-width:24mm;border-bottom:1px solid #1F3A30;height:4.5mm;vertical-align:-1mm;outline:none}
.ck{display:flex;flex-wrap:wrap;align-items:center;gap:1mm 5mm;padding:1.25mm 0;border-bottom:1px dashed #DCE4D5}
.ck .lb{margin-left:1mm}
.hint,.aft{font-size:8.2pt;color:#4a6157}
.aft{display:inline-flex;align-items:flex-end;gap:1.5mm;flex:1 1 45mm}.aft .il{flex:1}
.cb{display:inline-flex;align-items:center;gap:1.4mm;white-space:nowrap;cursor:pointer}
.cb input,.cbx input{appearance:none;-webkit-appearance:none;width:3.4mm;height:3.4mm;border:1.2px solid #1F3A30;border-radius:0.7mm;margin:0;flex:none;background:#fff;cursor:pointer}
.cb input:checked,.cbx input:checked{background:#1F3A30;box-shadow:inset 0 0 0 0.6mm #fff}
.cbx{display:inline-flex;vertical-align:-0.6mm;margin:0 0.5mm 0 1mm}
.cks{display:grid;gap:1.4mm 6mm;margin:1mm 0 1.5mm}.cks.c2{grid-template-columns:1fr 1fr}.cks.c1{grid-template-columns:1fr}
.cks .cb{white-space:normal}
.lines{margin:1.2mm 0}.lines .lb{display:block;white-space:normal}
.ln2{border-bottom:1px solid #1F3A30;height:6.6mm;outline:none;padding:1.5mm 1mm 0}
.row2{display:grid;grid-template-columns:1fr 1fr;gap:6mm}.row2 .ck{border-bottom:0}
.note{font-size:8.6pt;background:#F4F7F1;border-right:1.2mm solid #B9C8B0;border-radius:1.5mm;padding:1.4mm 3mm;margin:1.5mm 0;page-break-inside:avoid}
.note.stop{background:#FBEDE9;border-right-color:#C0574B}.note.guide{background:#FBF8F1;border-right-color:#E9A9A1}
.txt{margin:1.5mm 0}
.tb{width:100%;border-collapse:collapse;table-layout:fixed;margin:1.5mm 0;page-break-inside:auto}
.tb th{background:#1F3A30;color:#fff;font-size:7.8pt;font-weight:700;line-height:1.2;padding:1.2mm 1mm;border:1px solid #1F3A30;vertical-align:middle}
.tb td{border:1px solid #9FB39A;padding:0.6mm 1.2mm;vertical-align:middle;font-size:8.6pt;outline:none}
.tb tr{page-break-inside:avoid}
.tb tbody tr:nth-child(even) td{background:#FBFCFA}
.tb td.rl{font-weight:600;font-size:8.4pt;line-height:1.25;background:#F4F7F1}
.tb td.nm{text-align:center;font-weight:700;color:#4a6157}
.tb td.cc{text-align:center}
.tb td.co{font-size:7.6pt}.tb td.co .cb{margin-left:2mm}.tb td.co.stack .cb{display:flex;margin:0.4mm 0}
.tb th .il{min-width:12mm;border-color:#fff}
.sign{display:grid;grid-template-columns:1fr 1fr;gap:12mm;margin-top:3mm;font-size:8.6pt;color:#4a6157}
.sign div{display:flex;flex-direction:column}.sl{border-bottom:1px solid #1F3A30;height:7mm;outline:none}
.kal{color:#2B4A3E}.pfoot{font-size:7.6pt;color:#4a6157;border-top:1px solid #DCE4D5;padding-top:1.5mm;margin-top:4mm}
[contenteditable]:focus{background:#FBEDE9}
.noprint{display:none}`;

// screen page: brand bar + list + fillable forms. Nothing typed is stored (health data stays off the browser).
const SCREEN_CSS = `@media screen{body{background:#FBF8F1;max-width:820px;margin:0 auto;padding:0 12px 40px;font-size:13px}
.form{background:#fff;border-radius:14px;padding:18px;margin:16px 0;box-shadow:0 4px 14px rgba(31,58,48,.06)}
.noprint{display:block}.act{margin-top:12px}
.bar{position:sticky;top:0;z-index:5;background:#FBF8F1;padding:10px 0 8px;border-bottom:1px solid #DCE4D5;display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.bar input[type=text]{flex:1;min-width:120px;font:inherit;padding:7px 10px;border:1px solid #CBD6C4;border-radius:10px;background:#fff}
.btn{font:inherit;font-size:12.5px;font-weight:700;padding:7px 12px;border-radius:99px;border:1.5px solid #1F3A30;background:#fff;color:#1F3A30;cursor:pointer;text-decoration:none;display:inline-block}.btn.p{background:#1F3A30;color:#fff}
.hub h2{font-size:24px;margin:16px 0 4px}.hub p{color:#3d564b;margin:0 0 10px}
.hub a{display:flex;justify-content:space-between;gap:10px;background:#fff;border-radius:12px;padding:10px 13px;margin-bottom:7px;text-decoration:none;color:#1F3A30}
.hub small{display:block;color:#5d7268}.hub .who{font-size:11px;font-weight:700;border-radius:99px;padding:2px 8px;background:#F4F7F1;white-space:nowrap;align-self:center}}
@media screen and (max-width:640px){.lb{white-space:normal}.ck .lb{flex-basis:100%}.fields.c2,.fields.c3,.row2,.cks.c2{grid-template-columns:1fr}.tb{display:block;overflow-x:auto}.fh{flex-wrap:wrap}}
@media print{.bar,.hub,.noprint{display:none!important}}`;
const screenHtml = () => `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>טופסי מעקב טיפול</title><style>${CSS}${SCREEN_CSS}</style></head><body>
<div class="bar noprint"><input type="text" id="bn" placeholder="שם העסק"><input type="text" id="bp" placeholder="טלפון"><label class="btn">הלוגו שלך<input type="file" id="lg" accept="image/*" hidden></label><button class="btn" id="lgx" hidden>הסרת לוגו</button></div>
<div class="hub noprint" id="top"><h2>טופסי מעקב טיפול</h2><p>מוסיפים פעם אחת את הלוגו, שם העסק והטלפון, והם מופיעים על כל טופס. אפשר להדפיס ריק ולמלא ביד, או למלא כאן ולהדפיס. מה שכותבים כאן לא נשמר בדפדפן, אז מדפיסים או שומרים כ-PDF לפני שסוגרים.</p>
${FORMS.map((f) => `<a href="#${f.id}"><span><b>${esc(f.title)}</b><small>${esc(f.when)}</small></span><span class="who">${esc(f.who)}</span></a>`).join('')}</div>
${FORMS.map((f) => formHtml(f, true)).join('\n')}
<script>
const K='pb-brand';let st={};try{st=JSON.parse(localStorage.getItem(K)||'{}')}catch(e){}
const save=()=>{try{localStorage.setItem(K,JSON.stringify(st))}catch(e){}};
const apply=()=>{document.querySelectorAll('.logo').forEach(b=>{const i=b.querySelector('img');if(st.logo){i.src=st.logo;i.hidden=false;b.classList.add('has')}else{i.hidden=true;b.classList.remove('has')}});
document.querySelectorAll('.bname').forEach(e=>e.textContent=st.name||'');document.querySelectorAll('.bphone').forEach(e=>e.textContent=st.phone||'');
bn.value=st.name||'';bp.value=st.phone||'';lgx.hidden=!st.logo;};
bn.oninput=()=>{st.name=bn.value;save();apply()};bp.oninput=()=>{st.phone=bp.value;save();apply()};
lg.onchange=()=>{const f=lg.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{const c=document.createElement('canvas');const s=Math.min(1,400/Math.max(im.width,im.height));c.width=im.width*s;c.height=im.height*s;c.getContext('2d').drawImage(im,0,0,c.width,c.height);st.logo=c.toDataURL('image/png');save();apply()};im.src=r.result};r.readAsDataURL(f)};
lgx.onclick=()=>{delete st.logo;save();apply()};
function printOne(id){document.querySelectorAll('.form').forEach(f=>f.style.display=f.id===id?'':'none');window.print();document.querySelectorAll('.form').forEach(f=>f.style.display='')}
apply();
<\/script></body></html>`;

// PDF cover + guide page (same look as the other bonus booklets)
const coverHtml = () => `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><style>@font-face{font-family:Heebo;src:url(${font});font-weight:100 900}
@page{size:A4;margin:0}*{box-sizing:border-box}
body{font-family:Heebo,sans-serif;color:#1F3A30;background:#FBF8F1;direction:rtl;font-size:10.5pt;line-height:1.55;margin:0}
.pg{height:297mm;padding:16mm 15mm;overflow:hidden}.cover{height:297mm;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;page-break-after:always}
.cover img{width:62mm}.cover h1{font-size:30pt;margin:10mm 0 3mm}.cover p{font-size:13pt;max-width:130mm;color:#3d564b}
.cover .tag{background:#E9A9A1;color:#1F3A30;border-radius:20px;padding:2mm 6mm;font-weight:700;margin-top:6mm}
h2{font-size:16pt;border-bottom:2px solid #E9A9A1;padding-bottom:1.5mm;margin:0 0 3mm}
.intro{background:#DCE4D5;border-radius:3mm;padding:3mm 4mm;margin:0 0 4mm}
.item{background:#fff;border:1px solid #DCE4D5;border-radius:3mm;padding:1.8mm 3.5mm;margin:1.4mm 0;display:flex;gap:3mm;align-items:baseline}
.item b{min-width:58mm}.item span{color:#3d564b;font-size:9.5pt}.who{margin-right:auto;font-size:8.5pt;font-weight:700;background:#F4F7F1;border-radius:99px;padding:0 2.5mm;white-space:nowrap}
ul{margin:2mm 0;padding-inline-start:5mm}.foot{font-size:8.5pt;color:#6b7f76;margin-top:5mm}</style></head><body>
<div class="cover"><img src="${logo}" alt="kalmea"><h1>טופסי מעקב טיפול</h1><p>${FORMS.length} טפסים להדפסה: כרטיס לקוחה, רישום טיפול, מעקב סדרה, בדיקת רגישות, תמונות, תגובה חריגה ושגרה ביתית.</p><div class="tag">מתנה לרוכשות התנ״ך של הקוסמטיקאית</div></div>
<div class="pg"><h2>מה יש כאן ואיך משתמשים</h2>
<div class="intro">${esc('הספר אומר מה רושמים בכל ביקור (1.21 ו-25.10). הטפסים האלה הם המקום לרשום את זה. הצהרת הבריאות וההסכמות נמצאות בעמוד הטפסים. כאן נמצא מה שאת ממלאת אחריהן, ביקור אחרי ביקור.')}</div>
${FORMS.map((f) => `<div class="item"><b>${esc(f.title)}</b><span>${esc(f.when)}</span><span class="who">${esc(f.who)}</span></div>`).join('')}
<ul><li>מדפיסים על A4 בגודל מלא (100%), בלי התאמה לעמוד.</li><li>בראש כל טופס יש מקום ללוגו או לחותמת, לשם העסק ולטלפון. בקובץ tracking.html אפשר להוסיף אותם פעם אחת, למלא על המסך ולהדפיס.</li><li>כל לקוחה מקבלת תיק אחד: כרטיס לקוחה בראש, ואחריו הטפסים שמולאו לפי הסדר.</li><li>מה שכותבים הוא מה שנעשה. לא כותבים מראש, ולא משנים אחר כך. תיקון: קו על הטעות, ותאריך וראשי תיבות לידו.</li></ul>
<p class="foot">${esc(PRIV_LONG)} חומר לימוד מקצועי, לא תחליף לאבחון או לטיפול רפואי. את הטפסים מומלץ לבדוק פעם אחת עם עורך דין.</p></div></body></html>`;

const pageHtml = (f) => `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>${esc(f.title)}</title><style>${CSS}</style></head><body>${formHtml(f, false)}</body></html>`;
const FONT64 = readFileSync(FONT_PATH).toString('base64');
const footer = (f) => `<style>@font-face{font-family:HeeboF;src:url(data:font/ttf;base64,${FONT64})}</style><div style="font-family:HeeboF,sans-serif;direction:rtl;width:100%;font-size:6.8pt;color:#4a6157;padding:0 12mm;display:flex;justify-content:space-between;gap:6mm"><span>${esc(privacy(f))}${promo(f) ? `<br><span style="color:#2B4A3E">${esc(promo(f))}</span>` : ''}</span><span style="white-space:nowrap">${esc(f.title)} · <span class="pageNumber"></span>/<span class="totalPages"></span></span></div>`;

const { chromium } = createRequire(import.meta.url)('playwright');
const br = await chromium.launch();
const pdf = async (htmlFile, out, opts = {}) => {
  const pg = await br.newPage(); await pg.goto('file://' + htmlFile); await pg.evaluate(() => document.fonts.ready); await pg.waitForTimeout(150);
  await pg.pdf({ path: out, format: 'A4', printBackground: true, preferCSSPageSize: true, ...opts });
  await pg.close();
};
const parts = [];
const cf = path.join(TMP, 'cover.html'); writeFileSync(cf, coverHtml());
await pdf(cf, path.join(TMP, '00-cover.pdf')); parts.push(path.join(TMP, '00-cover.pdf'));
for (const f of FORMS) {
  const hf = path.join(TMP, `${f.id}.html`); writeFileSync(hf, pageHtml(f));
  const o = path.join(TD, `${String(f.order).padStart(2, '0')}-${f.id}.pdf`);
  await pdf(hf, o, { displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: footer(f) });
  parts.push(o);
}
await br.close();
execFileSync('pdfunite', [...parts, path.join(OUT, 'bonus-tracking.pdf')]);
writeFileSync(path.join(OUT, 'tracking.html'), screenHtml());
rmSync(TMP, { recursive: true, force: true });
const pages = (p) => Number(execFileSync('pdfinfo', [p]).toString().match(/Pages:\s+(\d+)/)[1]);
for (const f of FORMS) { const o = path.join(TD, `${String(f.order).padStart(2, '0')}-${f.id}.pdf`); console.log(`${f.id}: ${pages(o)} page(s)`); }
const all = path.join(OUT, 'bonus-tracking.pdf');
console.log(`bonus-tracking: ${FORMS.length} forms, ${pages(all)} pages, ${(statSync(all).size / 1024).toFixed(0)} KB -> out/bonus-tracking.pdf, out/tracking/*.pdf, out/tracking.html`);
