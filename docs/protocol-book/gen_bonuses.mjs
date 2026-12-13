// Bonus booklets generated from the protocol data (no new clinical content).
// 1) bonus-say: what to tell the client, before / during / after, by chapter.
// 2) bonus-stop: when to stop, every step's stop sign, by chapter.
// 3) bonus-dictionary: every term in the book, one definition, and the protocols that use it.
// Usage: node gen_bonuses.mjs  -> out/bonus-*.html + .pdf
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const DIR = path.dirname(new URL(import.meta.url).pathname);
const OUT = path.join(DIR, 'out'); mkdirSync(OUT, { recursive: true });
const P = readdirSync(path.join(DIR, 'protocols')).filter(f => f.endsWith('.json')).sort()
  .map(f => JSON.parse(readFileSync(path.join(DIR, 'protocols', f), 'utf8')));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const plain = s => esc(String(s).replace(/<[^>]+>/g, '').replace(/\[\[(.+?)\]\]/g, '$1').replace(/\{\{form:[a-z-]+\}\}/g, 'הטופס'));
const font = `file://${path.resolve(DIR, '../../public/design-fonts/Heebo.ttf')}`;
const logo = `file://${path.resolve(DIR, 'images/logo-kalmea.png')}`;
const CSS = `@font-face{font-family:Heebo;src:url(${font});font-weight:100 900}
@page{size:A4;margin:16mm 15mm}
body{font-family:Heebo,sans-serif;color:#1F3A30;background:#FBF8F1;direction:rtl;font-size:10.5pt;line-height:1.55;margin:0}
.cover{height:250mm;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;page-break-after:always}
.cover img{width:62mm}.cover h1{font-size:30pt;margin:10mm 0 3mm}.cover p{font-size:13pt;max-width:130mm;color:#3d564b}
.cover .tag{background:#E9A9A1;color:#1F3A30;border-radius:20px;padding:2mm 6mm;font-weight:700;margin-top:6mm}
h2{font-size:16pt;border-bottom:2px solid #E9A9A1;padding-bottom:1.5mm;margin:9mm 0 3mm;page-break-after:avoid}
h3{font-size:11.5pt;margin:4mm 0 1.5mm;page-break-after:avoid}
.ref{font-size:8.5pt;color:#6b7f76;font-weight:500}
.item{background:#fff;border:1px solid #DCE4D5;border-radius:3mm;padding:2.2mm 3.5mm;margin:1.5mm 0;page-break-inside:avoid}
.ph{display:inline-block;min-width:13mm;font-weight:700;font-size:9pt;color:#fff;background:#1F3A30;border-radius:2mm;text-align:center;margin-left:2mm}
.ph.b{background:#DCE4D5;color:#1F3A30}.ph.a{background:#E9A9A1;color:#1F3A30}
.stop{border-right:3mm solid #C0574B}
.term{font-weight:700}.intro{background:#DCE4D5;border-radius:3mm;padding:3mm 4mm;margin:4mm 0}
.n{display:inline-block;direction:ltr;unicode-bidi:isolate;margin-left:1.6mm;background:#FBF8F1;border-radius:1.5mm;padding:0 1.2mm}
.foot{font-size:8.5pt;color:#6b7f76;margin-top:8mm}
.mo{page-break-before:always}.mo:first-of-type{page-break-before:auto}.mo h2{margin-top:0}
.scene{font-style:italic;color:#3d564b;margin:0 0 3mm}
.dec{display:inline-block;font-weight:700;border-radius:2mm;padding:1mm 4mm;margin:1mm 0 3mm}
.dec.go{background:#DCE4D5}.dec.adapt{background:#FBEDE9}.dec.delay{background:#E9A9A1}.dec.stop{background:#C0574B;color:#fff}
.cols{display:grid;grid-template-columns:1fr 1fr;gap:3mm}.box{background:#fff;border:1px solid #DCE4D5;border-radius:3mm;padding:2mm 4mm;margin:1.5mm 0;page-break-inside:avoid}
.box h3{margin:0 0 1mm}.box ul{margin:0;padding-inline-start:5mm}.box.no{border-right:3mm solid #C0574B}.box.yes{border-right:3mm solid #1F3A30}.box.say{background:#FBEDE9;border:0}
.cnd{page-break-before:always}.cnd:first-of-type{page-break-before:auto}`;
const page = (title, sub, intro, body) => `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>
<div class="cover"><img src="${logo}" alt="kalmea"><h1>${esc(title)}</h1><p>${esc(sub)}</p><div class="tag">מתנה לרוכשות התנ״ך של הקוסמטיקאית</div></div>
<div class="intro">${intro}</div>${body}
<p class="foot">כל פריט מפנה לפרוטוקול בספר. ההסבר המלא, מתי לא לטפל וההתאמה לסוג העור נמצאים שם. חומר לימוד מקצועי, לא תחליף לאבחון או לטיפול רפואי.</p></body></html>`;
const byChapter = () => { const m = new Map(); for (const p of P) { if (!m.has(p.chapter)) m.set(p.chapter, { title: p.chapterTitle, list: [] }); m.get(p.chapter).list.push(p); } return m; };
const ref = p => `<span class="ref">פרוטוקול ${esc(p.number)}</span>`;

// 1) what to say
const phaseCls = { 'לפני': 'b', 'בזמן': '', 'אחרי': 'a' };
let say = '';
for (const [, ch] of byChapter()) {
  say += `<h2>${esc(ch.title)}</h2>`;
  for (const p of ch.list) {
    if (!p.say?.length) continue;
    say += `<h3>${esc(p.title)} ${ref(p)}</h3>`;
    for (const [ph, q] of p.say) say += `<div class="item"><span class="ph ${phaseCls[ph] ?? ''}">${esc(ph)}</span>${plain(q)}</div>`;
  }
}
// 2) when to stop
let stop = '';
for (const [, ch] of byChapter()) {
  stop += `<h2>${esc(ch.title)}</h2>`;
  for (const p of ch.list) {
    const s = (p.steps || []).filter(x => x.stop);
    if (!s.length) continue;
    stop += `<h3>${esc(p.title)} ${ref(p)}</h3>`;
    for (const x of s) stop += `<div class="item stop"><b>${plain(x.title)}:</b> ${plain(x.stop)}</div>`;
  }
}
// 3) dictionary: merge spelling variants by the part before "(" and keep the first definition seen
const dict = new Map();
for (const p of P) for (const g of p.glossary || []) {
  const [term, def] = Array.isArray(g) ? g : [g.term, g.def];
  if (!term || !def) continue;
  const key = term.replace(/\s*\(.*\)\s*/, '').trim();
  if (!dict.has(key)) dict.set(key, { term, def, refs: new Set() });
  dict.get(key).refs.add(p.number);
}
const keys = [...dict.keys()].sort((a, b) => a.localeCompare(b, 'he'));
let dic = '', letter = '';
for (const k of keys) {
  const d = dict.get(k), L = k[0].toUpperCase();
  if (L !== letter) { letter = L; dic += `<h2>${esc(L)}</h2>`; }
  const refs = [...d.refs].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  dic += `<div class="item"><span class="term">${esc(d.term)}</span>: ${plain(d.def)}<br><span class="ref">מופיע בפרוטוקולים ${refs.slice(0, 12).map(r => `<span class="n">${r}</span>`).join(' ')}${refs.length > 12 ? ` ועוד ${refs.length - 12}` : ''}</span></div>`;
}
// 4) in-the-room moments (moments.json): one page per situation, built from what the book already says
const M = JSON.parse(readFileSync(path.join(DIR, 'moments.json'), 'utf8'));
const NUMS = new Set([...P.map(p => p.number), ...readdirSync(path.join(DIR, 'foundations')).filter(f => /^01-\d\d/.test(f)).map(f => '1.' + Number(f.slice(3, 5)))]);
const TELL = /—|\s–|–\s|…|\.\.\.|!|[“”‘’]|חשוב לציין|חשוב לזכור|לסיכום|ללא ספק/;
const errs = [];
const li = a => `<ul>${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
let mom = '';
for (const m of M.moments) {
  for (const r of m.see) if (!NUMS.has(r)) errs.push(`moment ${m.id}: unknown ref ${r}`);
  const t = JSON.stringify(m); const bad = t.match(TELL); if (bad) errs.push(`moment ${m.id}: writing tell "${bad[0]}"`);
  if (!M.decisions[m.decision]) errs.push(`moment ${m.id}: bad decision`);
  mom += `<section class="mo"><h2>${esc(m.title)}</h2><p class="scene">${esc(m.scene)}</p>
<div class="box"><h3>מה שואלים</h3>${li(m.ask)}</div>
<div class="dec ${m.decision}">ההחלטה: ${esc(M.decisions[m.decision])}</div>
<div class="cols"><div class="box yes"><h3>מה עושים היום</h3>${li(m.today)}</div><div class="box no"><h3>מה לא עושים היום</h3>${li(m.not)}</div></div>
<div class="box say"><h3>מה אומרים לה</h3><p>${esc(m.say)}</p></div>
<div class="box"><h3>מתי היא חוזרת</h3><p>${esc(m.next)}</p></div>
<p class="ref">הפירוט המלא בספר: ${m.see.map(r => `<span class="n">${r}</span>`).join(' ')}</p></section>`;
}
// 5) "can I treat her today?": every contraindication line in the book, grouped by condition, identical lines merged
const COND = [
  ['רואקוטן (איזוטרטינואין)', /רואקוטן|איזוטרטינו/], ['רטינואידים ורטינול', /רטינו|טרטינו/], ['תרופות שמגבירות רגישות לשמש', /אנטיביוטיק|רגישות לשמש|רגישים לשמש/],
  ['סטרואידים על העור', /סטרואיד/], ['מדללי דם', /מדלל|נוגדי קרישה/], ['כוויית שמש ושיזוף טרי', /כוויית שמש|שיזוף טרי/], ['הרפס', /הרפס/],
  ['הזרקות', /הזרק|בוטוקס|חומר מילוי/], ['לייזר', /לייזר/], ['אקזמה ופסוריאזיס', /אקזמה|פסוריאזיס/], ['סוכרת', /סוכרת/],
  ['קוצב לב ומכשיר מושתל', /קוצב|מושתל/], ['אפילפסיה', /אפילפס|פרכוס/], ['טיפול אונקולוגי', /כימותרפ|אונקולוג|הקרנות/], ['נטייה לצלקות בולטות', /קלואיד|צלקות בולטות/], ['קטינות', /קטינ|מתחת לגיל 18/],
];
let cnd = '';
for (const [name, rx] of COND) {
  const rows = { no: new Map(), ad: new Map() };
  for (const p of P) for (const [k, arr] of [['no', p.contra?.items || []], ['ad', p.contra?.adapt || []]]) for (const l of arr) if (rx.test(l)) {
    const key = plain(l); if (!rows[k].has(key)) rows[k].set(key, []); rows[k].get(key).push(p.number);
  }
  const block = (m, cls, h) => m.size ? `<h3>${h}</h3>${[...m].map(([l, ns]) => `<div class="item ${cls}">${l}<br><span class="ref">${ns.map(n => `<span class="n">${n}</span>`).join(' ')}</span></div>`).join('')}` : '';
  cnd += `<section class="cnd"><h2>${esc(name)}</h2>${block(rows.no, 'stop', 'לא מטפלים, דוחים או מפנים')}${block(rows.ad, '', 'מטפלים, בהתאמה')}</section>`;
}
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
const books = [
  ['bonus-say', 'מה אומרים ללקוחה', 'משפטים מוכנים לפני הטיפול, בזמן הטיפול ואחריו, לכל פרוטוקול בספר.',
    'כל משפט כאן נכתב לטיפול מסוים. <b>לפני</b>: מה מסבירים כדי שהלקוחה תדע למה לצפות. <b>בזמן</b>: מה אומרים כדי שתהיה רגועה ותגיד אם משהו לא נעים. <b>אחרי</b>: מה עושים בבית בימים הקרובים.', say],
  ['bonus-stop', 'מתי עוצרים', 'כל סימני העצירה של הספר, שלב אחרי שלב, מסודרים לפי טיפול.',
    'בכל שלב בכל פרוטוקול יש סימן שאומר לעצור. כאן הם מרוכזים, כדי שתוכלי לעבור עליהם לפני טיפול שאת עושה פחות. כשעוצרים, חוזרים לפרוטוקול ובודקים מה עושים במקום.', stop],
  ['bonus-dictionary', 'המילון של הספר', `${keys.length} מונחים במילים פשוטות, וליד כל מונח הפרוטוקולים שבהם הוא מופיע.`,
    'כל מונח מוסבר במילים פשוטות, כמו בעמודים של הספר. מתחת להסבר מופיעים מספרי הפרוטוקולים שבהם המונח מופיע, כך שאפשר לעבור ממנו ישר לטיפול.', dic],
  ['bonus-moments', M.title, `${M.moments.length} מצבים שקורים בחדר הטיפולים, כל אחד בעמוד אחד.`, esc(M.intro), mom],
  ['bonus-can-i', 'אפשר לטפל בה היום?', 'כל מה שהספר אומר על תרופות ומצבים רפואיים, מרוכז לפי המצב.',
    'בחרי את המצב של הלקוחה וראי מה הספר אומר עליו בכל טיפול. בראש כל כרטיס: מתי לא מטפלים, דוחים או מפנים. אחריו: מתי מטפלים בהתאמה. ליד כל שורה מספרי הפרוטוקולים, ושם ההסבר המלא. הריון והנקה מרוכזים בטבלת ההריון שבסוף הספר. ההסבר למה כל מצב משנה את הטיפול נמצא ב-1.14.', cnd],
];
const { chromium } = createRequire(import.meta.url)('playwright');
const br = await chromium.launch();
for (const [id, title, sub, intro, body] of books) {
  const f = path.join(OUT, `${id}.html`);
  writeFileSync(f, page(title, sub, intro, body));
  const pg = await br.newPage(); await pg.goto('file://' + f); await pg.waitForTimeout(300);
  await pg.pdf({ path: path.join(OUT, `${id}.pdf`), format: 'A4', printBackground: true, margin: { top: '16mm', bottom: '16mm', left: '15mm', right: '15mm' } });
  const n = (await pg.evaluate(() => document.body.scrollHeight)); await pg.close();
  console.log(`${id}: ${title} -> out/${id}.pdf`);
}
await br.close();
console.log(`protocols ${P.length}, terms ${keys.length}`);
