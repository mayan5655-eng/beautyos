// Client aftercare sheets: one printable page per treatment, with the cosmetician's logo, business name and phone.
// Built from each protocol's `after` (items + what to expect) and its "אחרי" line in `say`. No new clinical content.
// Offline single file, no server: logo is kept in the browser (localStorage) on the cosmetician's own computer.
// Usage: node gen_handouts.mjs -> out/handouts.html
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import path from 'node:path';
const DIR = path.dirname(new URL(import.meta.url).pathname);
const OUT = path.join(DIR, 'out'); mkdirSync(OUT, { recursive: true });
const clean = s => String(s ?? '').replace(/<[^>]+>/g, '').replace(/\[\[(.+?)\]\]/g, '$1').replace(/\{\{form:[a-z-]+\}\}/g, 'הטופס').trim();
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const SKIP = new Set([25]); // business / hygiene: no client aftercare
const P = readdirSync(path.join(DIR, 'protocols')).filter(f => f.endsWith('.json')).sort()
  .map(f => JSON.parse(readFileSync(path.join(DIR, 'protocols', f), 'utf8')))
  .filter(p => !SKIP.has(p.chapter) && p.after?.items?.length);

const sheet = p => {
  const expect = clean(p.after.why).replace(/^מה צפוי:\s*/, '');
  const said = (p.say || []).filter(s => s[0] === 'אחרי').map(s => clean(s[1]).replace(/^"|"$/g, ''));
  return `<section class="sheet" id="s${esc(p.number)}" data-ch="${p.chapter}" data-t="${esc(p.title + ' ' + p.number)}">
<div class="hd"><img class="logo" alt="" hidden><div class="biz"><b class="bname"></b><span class="bphone"></span></div></div>
<h2>אחרי הטיפול: ${esc(clean(p.title))}</h2>
<div class="meta">תאריך הטיפול: <span class="ln"></span> &nbsp; התור הבא: <span class="ln"></span></div>
${expect ? `<div class="box exp"><h3>מה צפוי בימים הקרובים</h3><p>${esc(expect)}</p></div>` : ''}
<div class="box"><h3>מה עושים בבית</h3><ul>${p.after.items.map(x => `<li>${esc(clean(x))}</li>`).join('')}</ul></div>
${said.length ? `<div class="box said"><h3>כמו שדיברנו</h3>${said.map(x => `<p>${esc(x)}</p>`).join('')}</div>` : ''}
<div class="box call"><h3>מתי להתקשר אליי</h3><p>אם משהו מדאיג אותך, או שהתחושה מתחזקת במקום להירגע, התקשרי אליי. עדיף לשאול מוקדם.</p></div>
<div class="note">הערות אישיות: <div class="ln wide"></div><div class="ln wide"></div></div>
<div class="np"><button onclick="printOne('s${esc(p.number)}')">הדפסה / PDF</button></div>
</section>`;
};
const chapters = [...new Map(P.map(p => [p.chapter, p.chapterTitle])).entries()];
const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>דפי הנחיות ללקוחה</title><style>
@font-face{font-family:Heebo;src:url(../../../public/design-fonts/Heebo.ttf);font-weight:100 900}
:root{--g:#1F3A30;--p:#E9A9A1;--pe:#FBEDE9;--s:#DCE4D5;--c:#FBF8F1}
*{box-sizing:border-box}body{font-family:Heebo,sans-serif;background:var(--c);color:var(--g);margin:0 auto;max-width:760px;padding:18px 16px 40px;font-size:16px;line-height:1.6}
h1{font-size:26px;margin:0}.sub{color:#3d564b;margin:4px 0 12px}
.bar{background:#fff;border:1px solid var(--s);border-radius:14px;padding:12px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;position:sticky;top:0;z-index:3}
input,select{font:inherit;padding:8px 10px;border:1px solid #b9c7b2;border-radius:10px;background:#fff;color:var(--g);flex:1;min-width:140px}
button,.btn{font:inherit;font-weight:700;border:0;border-radius:10px;background:var(--g);color:#fff;padding:8px 14px;cursor:pointer}
.btn.l{background:var(--s);color:var(--g)}
.sheet{background:#fff;border:1px solid var(--s);border-radius:16px;padding:22px 24px;margin:16px 0}
.hd{display:flex;align-items:center;gap:14px;border-bottom:2px solid var(--p);padding-bottom:10px;min-height:20px}
.logo{max-height:64px;max-width:160px}.biz{display:flex;flex-direction:column}.bname{font-size:18px}.bphone{font-size:14px;color:#3d564b}
h2{font-size:21px;margin:14px 0 4px}.meta{font-size:14px;color:#3d564b}
.ln{display:inline-block;min-width:110px;border-bottom:1px solid #9fb09a;height:1.2em;vertical-align:bottom}.ln.wide{display:block;width:100%;margin-top:14px}
.box{border-radius:12px;padding:8px 14px;margin:10px 0;background:var(--c)}.box h3{margin:0 0 2px;font-size:16px}.box p{margin:2px 0}
.box ul{margin:2px 0;padding-inline-start:20px}.exp{background:var(--s)}.call{background:var(--pe)}
.note{font-size:14px;margin-top:10px}.np{margin-top:12px}
@media print{body{background:#fff;max-width:none;padding:0}.bar,.top,.np{display:none!important}.sheet{border:0;border-radius:0;margin:0;padding:0;break-after:page;break-inside:avoid}body.one .sheet{break-after:auto}.box{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
@page{size:A4;margin:16mm}
</style></head><body>
<div class="top"><h1>דפי הנחיות ללקוחה</h1><p class="sub">דף אחד לכל טיפול, עם הלוגו שלך. מוסיפים פעם אחת את הלוגו, שם העסק והטלפון, בוחרים טיפול ומדפיסים או שומרים כ-PDF לשליחה בוואטסאפ.</p></div>
<div class="bar"><input id="bn" placeholder="שם העסק"><input id="bp" placeholder="טלפון"><label class="btn l">הלוגו שלך<input type="file" id="lg" accept="image/*" hidden></label><button class="btn l" id="lgx" hidden>הסרת לוגו</button>
<select id="ch"><option value="">כל הפרקים</option>${chapters.map(([n, t]) => `<option value="${n}">${n}. ${esc(t)}</option>`).join('')}</select><input id="fq" placeholder="חיפוש טיפול לפי שם או מספר"></div>
${P.map(sheet).join('\n')}
<script>
const K='pb-brand';let st={};try{st=JSON.parse(localStorage.getItem(K)||'{}')}catch(e){}
const save=()=>{try{localStorage.setItem(K,JSON.stringify(st))}catch(e){}};
const apply=()=>{document.querySelectorAll('.logo').forEach(i=>{if(st.logo){i.src=st.logo;i.hidden=false}else{i.hidden=true}});
document.querySelectorAll('.bname').forEach(e=>e.textContent=st.name||'');document.querySelectorAll('.bphone').forEach(e=>e.textContent=st.phone||'');
bn.value=st.name||'';bp.value=st.phone||'';lgx.hidden=!st.logo;};
bn.oninput=()=>{st.name=bn.value;save();apply()};bp.oninput=()=>{st.phone=bp.value;save();apply()};
lg.onchange=()=>{const f=lg.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{const im=new Image();im.onload=()=>{const c=document.createElement('canvas');const s=Math.min(1,400/Math.max(im.width,im.height));c.width=im.width*s;c.height=im.height*s;c.getContext('2d').drawImage(im,0,0,c.width,c.height);st.logo=c.toDataURL('image/png');save();apply()};im.src=r.result};r.readAsDataURL(f)};
lgx.onclick=()=>{delete st.logo;save();apply()};
const filt=()=>{const c=ch.value,q=fq.value.trim();document.querySelectorAll('.sheet').forEach(s=>{s.hidden=(c&&s.dataset.ch!==c)||(q&&!s.dataset.t.includes(q));});};
ch.onchange=filt;fq.oninput=filt;
function printOne(id){document.body.classList.add('one');document.querySelectorAll('.sheet').forEach(s=>s.style.display=s.id===id?'':'none');window.print();document.querySelectorAll('.sheet').forEach(s=>s.style.display='');document.body.classList.remove('one')}
apply();
<\/script></body></html>`;
writeFileSync(path.join(OUT, 'handouts.html'), html);
console.log(`handouts.html: ${P.length} client sheets`);
