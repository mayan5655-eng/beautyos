// "שאלי את הספר": the cosmetician types the client's question, the page points to the exact place in the book.
// Pure static page, no server, no AI, no cost. Answers come only from the book text, always with the protocol number.
// Usage: node gen_ask.mjs  -> out/ask.html
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
const DIR = path.dirname(new URL(import.meta.url).pathname);
const OUT = path.join(DIR, 'out'); mkdirSync(OUT, { recursive: true });
const clean = s => String(s ?? '').replace(/<[^>]+>/g, '').replace(/\[\[(.+?)\]\]/g, '$1').replace(/\{\{form:[a-z-]+\}\}/g, 'הטופס').replace(/\s+/g, ' ').trim();
const P = readdirSync(path.join(DIR, 'protocols')).filter(f => f.endsWith('.json')).sort()
  .map(f => JSON.parse(readFileSync(path.join(DIR, 'protocols', f), 'utf8')));

// passages: [protocolIndex, label, text]
const docs = [], pas = [];
P.forEach((p, i) => {
  docs.push([p.id + '.html', 'פרוטוקול ' + p.number, clean(p.title), clean(p.chapterTitle)]);
  // 4th field: the section anchor on the web page (gen_web.mjs adds these ids), '' = top of the page
  const add = (label, text, at = '') => { text = clean(text); if (text.length > 3) pas.push(at ? [i, label, text, at] : [i, label, text]); };
  add('על הטיפול', `${p.title}. ${p.subtitle ?? ''} ${p.purpose?.what ?? p.purpose ?? ''}`);
  for (const [k, v] of p.glance ?? []) add('במבט אחד', `${k}: ${v}`);
  for (const x of p.contra?.items ?? []) add('מתי לא מטפלים', x, 'contra');
  for (const x of p.contra?.adapt ?? []) add('מטפלים בהתאמה', x, 'contra');
  for (const x of p.suits ?? []) add('למי מתאים', x, 'suits');
  (p.steps ?? []).forEach((s, k) => {
    add(`שלב: ${clean(s.title)}`, s.text, `step-${k + 1}`);
    if (s.stop) add(`עוצרים אם (${clean(s.title)})`, s.stop, `stop-${k + 1}`);
  });
  for (const m of p.mistakes ?? []) add('טעות נפוצה', Array.isArray(m) ? `${m[0]}. מה עושים: ${m[1]}` : m, 'mistakes');
  for (const s of p.say ?? []) add(`מה אומרים ללקוחה (${s[0]})`, s[1], 'say');
  const flat = v => v == null ? [] : typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(flat) : Object.values(v).flatMap(flat);
  for (const x of flat(p.after)) add('אחרי הטיפול', x, 'after');
  for (const x of flat(p.doctor)) add('מתי מפנים לרופא', x, 'doctor');
  if (p.tip) add('טיפ מהקליניקה', p.tip, 'tip');
  for (const g of p.glossary ?? []) add('מילון', Array.isArray(g) ? `${g[0]}: ${g[1]}` : `${g.term}: ${g.def}`, 'gl');
});
// foundations (chapter 1 sections)
readdirSync(path.join(DIR, 'foundations')).filter(f => /^01-\d\d.*\.json$/.test(f)).sort().forEach(f => {
  const p = JSON.parse(readFileSync(path.join(DIR, 'foundations', f), 'utf8'));
  const i = docs.length;
  docs.push([p.id + '.html', 'יסודות ' + p.number, clean(p.title), clean(p.chapterTitle)]);
  const add = (label, text, at = '') => { text = clean(text); if (text.length > 3) pas.push(at ? [i, label, text, at] : [i, label, text]); };
  add('על הנושא', `${p.title}. ${p.subtitle ?? ''} ${p.intro ?? ''}`);
  (p.sections ?? []).forEach((sec, k) => { for (const x of sec.items ?? []) add(clean(sec.title), x, `sec-${k + 1}`); if (sec.why) add(clean(sec.title), sec.why, `sec-${k + 1}`); });
  for (const g of p.glossary ?? []) add('מילון', Array.isArray(g) ? `${g[0]}: ${g[1]}` : `${g.term}: ${g.def}`, 'gl');
});
// in-the-room moments (moments.json) are searchable too and open the bonus at their page
const MOM = JSON.parse(readFileSync(path.join(DIR, 'moments.json'), 'utf8'));
MOM.moments.forEach((m, k) => {
  const i = docs.length;
  docs.push([`bonus-moments.pdf#page=${k + 2}`, 'מה עושים כשזה קורה', clean(m.title), `${MOM.decisions[m.decision]} · ${m.see.join(', ')}`]);
  const add = (label, text) => { text = clean(text); if (text.length > 3) pas.push([i, label, text]); };
  add('המצב', `${m.title}. ${m.scene}`);
  add('ההחלטה', MOM.decisions[m.decision]);
  for (const x of m.ask) add('מה שואלים', x);
  for (const x of m.today) add('מה עושים היום', x);
  for (const x of m.not) add('מה לא עושים היום', x);
  add('מה אומרים לה', m.say); add('מתי היא חוזרת', m.next);
});

// word families: any word in a group also searches the others
const SYN = [
  ['רואקוטן', 'איזוטרטינואין', 'רוקוטן'], ['הריון', 'בהריון', 'הרה', 'הריונית', 'היריון', 'בהיריון'], ['הנקה', 'מניקה', 'מיניקה', 'מניקות'],
  ['רטינול', 'רטינואיד', 'רטינואידים', 'רטינואל'], ['פילינג', 'קילוף', 'פילינגים'], ['אקנה', 'פצעונים', 'חצקונים', 'פצעים'],
  ['כתמים', 'פיגמנטציה', 'כתם', 'PIH', 'מלזמה'], ['אדמומיות', 'אודם', 'רוזציאה', 'אדום'], ['שמש', 'SPF', 'קרם הגנה', 'SPF50'],
  ['שעווה', 'ווקס', 'שעוות'], ['סוכר', 'שוגרינג'], ['בוטוקס', 'רעלן', 'בוטולינום', 'הזרקה', 'זריקות'], ['פילר', 'חומרי מילוי', 'מילוי'],
  ['לייזר', 'IPL'], ['ריסים', 'ריס'], ['גבות', 'גבה'], ['ציפורן', 'ציפורניים', 'ציפורנים'], ['ג׳ל', "ג'ל", 'גל', 'לק ג׳ל'],
  ['ויטמין C', 'חומצה אסקורבית'], ['חומצה', 'חומצות', 'AHA', 'BHA'], ['סליצילית', 'BHA'], ['גליקולית', 'AHA'],
  ['הרפס', 'פצע קור'], ['סוכרת', 'סכרת'], ['מדלל דם', 'מדללי דם', 'קומדין', 'אספירין'], ['רגיש', 'רגישות', 'רגישה'],
  ['שילוב', 'לשלב', 'משלבים', 'ביחד', 'יחד'], ['גירוד', 'מגרד', 'עקצוץ'], ['צריבה', 'שורף', 'בוער'], ['נפיחות', 'נפוח', 'בצקת'],
  ['כוויה', 'נכווה', 'נכוותה'], ['פטרייה', 'פטריה'], ['יבלת', 'יבלות'], ['שערה חודרנית', 'שערות חודרניות', 'שיער חודרני'],
  ['מיקרונידלינג', 'דרמפן', 'מחטים'], ['פלזמה', 'פלזמה פן'], ['קורונה', 'חיסון'], ['כימותרפיה', 'אונקולוגי', 'סרטן', 'הקרנות'],
  ['נער', 'נערה', 'נוער', 'מתבגרת', 'קטינה'], ['שומה', 'שומות', 'נקודת חן', 'נגע', 'נגעים', 'ABCDE'], ['השתנתה', 'שינתה', 'שינוי', 'משתנה'], ['גבר', 'גברים'], ['מעשנת', 'מעשנות', 'עישון', 'מעשנים'], ['מתנתקת', 'מורמת', 'מתרוממת', 'נפרדת'], ['בדיקת רגישות', 'מבחן רגישות'], ['בדיקת', 'מבחן'], ['ממפים', 'מיפוי', 'למפות'], ['מפנים', 'הפניה', 'להפנות'], ['מיטה', 'מצעים'], ['מבוגרת', 'גיל המעבר', 'מנופאוזה'],
];
const STOP = new Set('אפשר מה איך אם את עם של זה זו היא הוא לי לה לו אני יש האם כן גם או על אחרי לפני כמה מתי למה מותר צריך צריכה רוצה שאלה שואלת אומרת לקוחה הלקוחה שלי שלה כל עוד רק כבר אז כי אבל אחד אחת עושים לעשות'.split(' '));

const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>שאלי את הספר</title><style>
@font-face{font-family:Heebo;src:url(../../../public/design-fonts/Heebo.ttf);font-weight:100 900}
:root{--g:#1F3A30;--p:#E9A9A1;--pe:#FBEDE9;--s:#DCE4D5;--c:#FBF8F1;--r:#C0574B}
*{box-sizing:border-box}body{font-family:Heebo,sans-serif;background:var(--c);color:var(--g);margin:0 auto;max-width:640px;padding:20px 16px 40px;font-size:17px;line-height:1.6}
h1{font-size:26px;margin:4px 0}.sub{margin:0 0 14px;color:#3d564b}
.box{display:flex;gap:8px;position:sticky;top:0;background:var(--c);padding:8px 0;z-index:2}
input{flex:1;font:inherit;font-size:18px;padding:12px 14px;border:2px solid var(--g);border-radius:14px;background:#fff;color:var(--g)}
button{font:inherit;font-weight:700;border:0;border-radius:14px;background:var(--g);color:#fff;padding:0 18px;cursor:pointer}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 16px}.chip{background:var(--s);color:var(--g);font-weight:500;font-size:15px;padding:6px 12px}
.card{background:#fff;border:1px solid var(--s);border-radius:16px;padding:14px 16px;margin:12px 0}
.card h2{font-size:18px;margin:0}.card h2 a{color:var(--g)}.num{font-size:14px;color:#6b7f76;font-weight:500}
.hit{border-right:4px solid var(--p);padding:4px 10px 4px 0;margin:10px 0 0}.lab{font-size:13px;font-weight:700;color:#6b7f76}
.hit.stop{border-color:var(--r)}mark{background:var(--pe);color:inherit;border-radius:4px;padding:0 2px}
.none{background:var(--s);border-radius:14px;padding:14px}.note{font-size:14px;color:#6b7f76;margin-top:20px}
</style></head><body>
<h1>שאלי את הספר</h1>
<p class="sub">כתבי את השאלה כמו שהלקוחה שאלה אותך. הספר יראה לך באיזה פרוטוקול ובאיזה סעיף נמצאת התשובה.</p>
<form class="box" id="f"><input id="q" placeholder="למשל: אפשר שעווה אחרי רואקוטן?" autocomplete="off" aria-label="השאלה"><button>חפשי</button></form>
<div class="chips" id="ex"></div><div id="res"></div>
<p class="note">התשובות לקוחות רק מתוך הספר, עם מספר הפרוטוקול. לפני טיפול תמיד פותחים את הפרוטוקול המלא ובודקים את "מתי לא לטפל".</p>
<script>
const BOOST=0.6,TW1=0.5,TW2=0.15,TF=4,GL=1,CB=1,DT=2;const D=${JSON.stringify(docs)},A=${JSON.stringify(pas)},SYN=${JSON.stringify(SYN)},STOP=new Set(${JSON.stringify([...STOP])});
const EX=['אפשר שעווה אחרי רואקוטן?','לקוחה בהריון רוצה פילינג','רטינול מדקק את העור?','מה עושים אם העור נשרף בפילינג','מתי מפנים לרופא עם כתם','ג׳ל על ציפורן עם פטרייה'];
const fin={'ך':'כ','ם':'מ','ן':'נ','ף':'פ','ץ':'צ'};
const norm=s=>s.toLowerCase().replace(/[\\u0591-\\u05C7]/g,'').replace(/[׳'"״]/g,'').replace(/[ךםןףץ]/g,c=>fin[c]);
const words=s=>norm(s).split(/[^a-z0-9\\u05D0-\\u05EA]+/).filter(Boolean);
const PRE=['וכש','שכש','וה','וב','ול','ומ','וש','שה','שב','של','כש','מה','ה','ו','ב','ל','מ','ש','כ'];
const stems=w=>{const o=new Set([w]);for(const p of PRE)if(w.startsWith(p)&&w.length-p.length>=2)o.add(w.slice(p.length));
 for(const x of [...o]){for(const s of ['ות','ים','ית','ה'])if(x.endsWith(s)&&x.length-s.length>=3)o.add(x.slice(0,-s.length));}return o;};
const SYNN=SYN.map(g=>g.map(norm));
const IDX=A.map(a=>{const ws=words(a[2]+' '+a[1]),set=new Set();for(const w of ws)for(const s of stems(w))set.add(s);return set;});
const TI=D.map(d=>{const set=new Set();for(const w of words(d[2]))for(const s of stems(w))set.add(s);return set;});
const DF=new Map();IDX.forEach(s=>s.forEach(w=>DF.set(w,(DF.get(w)||0)+1)));
const idf=w=>Math.log(1+A.length/(1+(DF.get(w)||0)));
function terms(q){const out=[];const nq=norm(q);
 for(const w of words(q)){if(STOP.has(w)||w.length<2)continue;const alt=new Set(stems(w));
  for(const g of SYNN)if(g.some(x=>alt.has(x)||x===w))for(const x of g)for(const s of stems(x.split(' ')[0]))alt.add(s);
  out.push({w,alt:[...alt]});}
 for(const g of SYNN)for(const x of g)if(x.includes(' ')&&nq.includes(x)&&!out.some(t=>t.alt.includes(x.split(' ')[0])))out.push({w:x,alt:g.map(y=>y.split(' ')[0])});
 return out;}
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
function hl(text,T){const al=T.flatMap(t=>t.alt).filter(x=>x.length>=2);let h=esc(text);
 if(!al.length)return h;const re=new RegExp('([\\u05D0-\\u05EAA-Za-z0-9]*('+al.map(x=>x.replace(/[.*+?^\${}()|[\\]\\\\]/g,'\\\\$&').replace(/[כמנפצ]/g,c=>'['+c+{'כ':'ך','מ':'ם','נ':'ן','פ':'ף','צ':'ץ'}[c]+']')).join('|')+')[\\u05D0-\\u05EAA-Za-z0-9]*)','gi');
 return h.replace(re,'<mark>$1</mark>');}
const CONDQ=/הריונ|היריונ|הנקה|מניקה|קוצב|סוכרת|אפילפס|מדלל|קומדינ|אספירינ|איזוטרטינואינ|רואקוטנ|הרפס|שתל|לחצ דמ|סרטנ|כימותרפ|לב|כליות|כבד|דליות/;
function search(q){const T=terms(q);if(!T.length)return[];const by=new Map();const cq=CONDQ.test(norm(q));
 A.forEach((a,i)=>{let sc=0,hit=0;for(const t of T){let b=0;for(const x of t.alt)if(IDX[i].has(x))b=Math.max(b,idf(x));if(b){sc+=b;hit++;}}
  if(!hit)return;sc*=hit/T.length;if(a[1]==='מילון')sc*=GL;if(cq&&/לא מטפלים|בהתאמה|עוצרים/.test(a[1]))sc*=CB;if(/עוצרים|לא מטפלים|רופא/.test(a[1])&&/(אפשר|מותר|מתי|אם)/.test(q))sc*=1.15;
  const d=a[0];if(!by.has(d))by.set(d,{d,sc:0,hits:[],cover:new Set()});const o=by.get(d);o.hits.push([sc,i]);
  T.forEach((t,k)=>{if(t.alt.some(x=>IDX[i].has(x)))o.cover.add(k);});});
 for(const o of by.values()){o.hits.sort((x,y)=>y[0]-x[0]);let ts=0,tw=0,td=0;T.forEach(t=>{let b=0;for(const x of t.alt)if(TI[o.d].has(x))b=Math.max(b,idf(x));if(b){ts+=1;tw+=b;if(cq&&!CONDQ.test(t.w))td+=1;}});
  o.sc=o.hits[0][0]+0.35*(o.hits[1]?.[0]||0)+TW1*ts+TW2*tw+(T.length>1&&ts===T.length?TF:0)+DT*td+1.5*(o.cover.size/T.length)+(/^פרוטוקול/.test(D[o.d][1])?0:BOOST);}
 return{T,list:[...by.values()].sort((x,y)=>y.sc-x.sc).slice(0,8)};}
function show(q){const r=search(q),el=document.getElementById('res');
 if(!r.list||!r.list.length){el.innerHTML='<div class="none">לא מצאתי בספר. נסי מילה אחרת, למשל שם הטיפול או שם החומר.</div>';return;}
 el.innerHTML=r.list.map(o=>{const d=D[o.d];return '<div class="card"><h2><a href="'+d[0]+'">'+esc(d[2])+'</a></h2><div class="num">'+d[1]+' · '+esc(d[3])+'</div>'+
  o.hits.slice(0,3).map(([s,i])=>'<div class="hit'+(/עוצרים|לא מטפלים|לא עושים/.test(A[i][1])?' stop':'')+'"><div class="lab">'+esc(A[i][1])+'</div>'+hl(A[i][2],r.T)+'</div>').join('')+'</div>';}).join('');}
document.getElementById('f').onsubmit=e=>{e.preventDefault();const q=document.getElementById('q').value.trim();if(q){show(q);history.replaceState(null,'','#'+encodeURIComponent(q));}};
document.getElementById('ex').innerHTML=EX.map(x=>'<button type="button" class="chip">'+x+'</button>').join('');
document.querySelectorAll('.chip').forEach(b=>b.onclick=()=>{document.getElementById('q').value=b.textContent;show(b.textContent);});
if(location.hash){const q=decodeURIComponent(location.hash.slice(1));document.getElementById('q').value=q;show(q);}
</script></body></html>`;
writeFileSync(path.join(OUT, 'ask.html'), html);
// search.html: the same search, but every result opens the full book PDF at its page (book.pdf next to this file).
// Needs out/book-pages.json, written by book_pdf.py when the full book is built. Font embedded so the file works anywhere.
const PAGES = path.join(OUT, 'book-pages.json');
if (existsSync(PAGES)) {
  const map = JSON.parse(readFileSync(PAGES, 'utf8'));
  const bd = docs.map(d => {
    if (d[0].startsWith('bonus-')) return d;
    const pg = map[d[0].slice(0, 5)];
    return pg ? [`book.pdf#page=${pg}`, `${d[1]} · עמוד ${pg}`, d[2], d[3]] : d;
  });
  const miss = bd.filter(d => d[0].endsWith('.html')).map(d => d[1]);
  if (miss.length) console.warn('search.html: no book page for', miss.join(', '));
  const font = 'data:font/ttf;base64,' + readFileSync(path.join(DIR, '../../public/design-fonts/Heebo.ttf')).toString('base64');
  const sh = html.replace(JSON.stringify(docs), JSON.stringify(bd)).replace('url(../../../public/design-fonts/Heebo.ttf)', `url(${font})`)
    .replace('<title>שאלי את הספר</title>', '<title>חיפוש בספר הפרוטוקולים</title>').replace('<h1>שאלי את הספר</h1>', '<h1>חיפוש בספר</h1>')
    .replace('הספר יראה לך באיזה פרוטוקול ובאיזה סעיף נמצאת התשובה.', 'לוחצים על התוצאה, והספר נפתח בעמוד שבו נמצאת התשובה. הקובץ הזה צריך להיות באותה תיקייה עם קובץ הספר.');
  writeFileSync(path.join(OUT, 'search.html'), sh);
  console.log(`search.html: links to book.pdf pages (${bd.length - miss.length}/${bd.length})`);
}
console.log(`ask.html: ${P.length} protocols, ${pas.length} passages, ${(html.length / 1024 / 1024).toFixed(1)} MB`);
