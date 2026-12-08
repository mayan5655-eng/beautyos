// docs/protocol-book/build_book.mjs
//
// The full book as one A4 PDF (Hebrew, RTL), in the same page design as build_spread.mjs:
//   cover · title page · edition · how to use · where to start · disclaimer · table of contents
//   chapter by chapter: chapter opener, then every foundation section / protocol on a new page
//   end matter: index by what you see on the skin · questions clients ask · pregnancy table · A–Z index
// Internal links (TOC, indexes, chapter tabs, running heads, cross references such as "(3.1)") and PDF bookmarks are
// added after Chromium prints, by book_pdf.py (pypdf), because Chromium cannot link between separately printed parts.
//
//   node docs/protocol-book/build_book.mjs [--only 3,4]   -> out/book.pdf   (--only: those chapters, for a quick check)
//   BOOK_TMP=<dir> keeps the intermediate part PDFs there (default out/book-parts)
// Needs out/cover.pdf (node build_cover.mjs). Runs gen_ask.mjs to score the client questions with the "ask the book" logic.
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import { REVIEW_LINE } from './author.mjs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { DIR, J, IMG, css as spreadCss, esc, plate, muscleFig, skin, muscles, protocolBlocks, glBlocks, KHEAD, LOTUS } from './spread_lib.mjs';
import { PHOTO } from './photos.mjs';
import { cardHtml, CARD_CSS, FIT_JS } from './card_lib.mjs';

const OUT = path.join(DIR, 'out');
const TMP = process.env.BOOK_TMP || path.join(OUT, 'book-parts');
mkdirSync(TMP, { recursive: true });
const argOnly = process.argv.indexOf('--only');
const ONLY = argOnly > 0 ? new Set(process.argv[argOnly + 1].split(',').map(Number)) : null;
const T0 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - T0) / 1000).toFixed(0)}s]`, ...a);

// ---------- data ----------
const CH = J('chapters.json').filter((c) => !ONLY || ONLY.has(c.chapter));
const byPrefix = (dir) => Object.fromEntries(readdirSync(path.join(DIR, dir)).filter((f) => f.endsWith('.json')).map((f) => [f.slice(0, 5), f]));
const PFILES = byPrefix('protocols'), FFILES = byPrefix('foundations');
const missing = [];
const DOC = {}; // short id ("03-01") -> { kind, data, number, title, chapter }
for (const c of CH) {
  for (const it of c.sections || c.protocols || []) {
    const isF = c.chapter === 1, f = (isF ? FFILES : PFILES)[it.id];
    if (!f) { missing.push(`${it.number} ${it.title}`); continue; }
    const d = J(`${isF ? 'foundations' : 'protocols'}/${f}`);
    DOC[it.id] = { kind: isF ? 'section' : 'protocol', data: d, number: d.number, title: d.title, chapter: c.chapter, plan: it };
  }
}
const NUM = new Map(Object.entries(DOC).map(([k, v]) => [v.number, k])); // "3.1" -> "03-01"
const ALL = Object.values(DOC);
const PROTOS = ALL.filter((x) => x.kind === 'protocol');
const plain = (s) => String(s ?? '').replace(/<[^>]+>/g, '').replace(/\[\[(.+?)\]\]/g, '$1').replace(/\{\{form:[a-z-]+\}\}/g, 'טופס');
const FORMS = Object.fromEntries(readdirSync(path.join(DIR, 'forms')).filter((f) => f.endsWith('.json')).map((f) => { const x = J(`forms/${f}`); return [x.id, x]; }));

// ---------- text: terms, forms, cross references ----------
const ISO = (s) => `<span dir="ltr" style="unicode-bidi:isolate">${s}</span>`;
const xr = (n) => (NUM.has(n) ? `<span class="xr" data-goto="${NUM.get(n)}">${n}</span>` : n);
const XRE = /(?<![\d.])(\d{1,2}\.\d{1,2})(?:\s*–\s*(\d{1,2}\.\d{1,2}))?(?![\d.%א-ת])/g;
function xrefs(html) {
  if (/OpenStax/.test(html)) return html; // anatomy textbook chapters, not book protocols
  return html.split(/(<[^>]+>)/).map((part) => (part.startsWith('<') ? part : part.replace(XRE, (m, a, b, off, s) => {
    const before = s.slice(Math.max(0, off - 8), off);
    if (/pH\s*$|פרק(ים)?\s*$/.test(before)) return m;
    if (b) return NUM.has(a) || NUM.has(b) ? ISO(`${xr(a)}–${xr(b)}`) : m;
    return xr(a);
  }))).join('');
}
const t = (s) => xrefs(String(s ?? '').replace(/\[\[(.+?)\]\]/g, '<span class="t">$1</span>')
  .replace(/\{\{form:([a-z-]+)\}\}/g, (_, f) => `<span class="fl">${FORMS[f]?.title || f}</span>`))
  .replace(/(\d+%?)\s*–\s*(\d+%?)/g, '<span dir="ltr" style="unicode-bidi:isolate">$1–$2</span>');
const noFormLinks = (h) => h.replace(/<a class="fl" href="forms\.html#[a-z-]+">(.*?)<\/a>/g, '<span class="fl">$1</span>');
const ul = (a, cls = '') => `<ul class="${cls}">${a.map((x) => `<li>${t(x)}</li>`).join('')}</ul>`;
const box = (title, inner, cls = '') => `<div class="box ${cls}"><h3>${title}</h3>${inner}</div>`;

// house rules for the copy this script writes (same list render.mjs enforces on protocols)
const TELLS = [['dash', /—|\s–\s|\s–|–\s/], ['emoji', /[\u{1F300}-\u{1FAFF}]/u], ['ellipsis', /…|\.\.\./], ['exclamation', /!/], ['curly quotes', /[“”‘’]/],
  ['filler', /חשוב לציין|חשוב לזכור|לסיכום|ללא ספק|בהחלט(?![א-ת])|עולם של|מסע |קסם|הבה |נצלול|מהפכני|פורץ דרך|אולטימטיבי|יתרה מזאת|זאת ועוד|ראוי לציין/]];
const tellErrors = [];
const checkCopy = (where, html) => { const s = plain(html.replace(/<i class="ic[^"]*">.<\/i>/g, '')); for (const [n, re] of TELLS) { const m = s.match(re); if (m) tellErrors.push(`${where}: ${n} "${m[0]}"`); } return html; };

// ---------- page chrome ----------
const TAB = (n) => `<span class="thumb t${n % 3}" data-goto="ch-${n}" style="top:${(34 + (n - 1) * 9.3).toFixed(1)}mm">${n}</span>`;
const header = ({ rc = '', rp = '', ch = null, rcKey = null, rpKey = null } = {}) => `<header>${KHEAD}`
  + `<div class="rh">${rp ? `<span class="rc"${rcKey ? ` data-goto="${rcKey}"` : ''}>${rc}</span><span class="rp"${rpKey ? ` data-goto="${rpKey}"` : ''}>${rp}</span>` : `<span${rcKey ? ` data-goto="${rcKey}"` : ''}>${rc}</span>`}</div>`
  + `<div class="nav"><span data-goto="toc">תוכן</span>${ch ? `<span data-goto="ch-${ch}">פרק ${ch}</span>` : ''}</div></header>${ch ? TAB(ch) : ''}`;
const FOOT = '<footer><span>התנ״ך של הקוסמטיקאית</span><b class="pn"></b></footer>';
const page = (inner, { cls = '', head = header(), anchor = '' } = {}) => `<section class="page ${cls}"${anchor ? ` data-anchor="${anchor}"` : ''}>${head}<div class="body">${inner}</div>${FOOT}</section>`;
const COLS = '<div class="c2"><div class="col"></div><div class="col"></div></div>';
// A unit = fixed pages + blocks that flow into pages cloned from its shell. mode "cols" fills two columns per page.
const unit = (key, { fixed = [], blocks = [], shell = '', mode = 'flow' }) => `<template class="u" data-key="${key}" data-mode="${mode}">${fixed.join('')}${shell ? shell.replace('<section class="page ', '<section class="page shell ') : ''}${blocks.join('')}</template>`;

// ---------- protocol and foundation units ----------
const chTitle = Object.fromEntries(J('chapters.json').map((c) => [c.chapter, c.title]));
function protocolUnit(k) {
  const { data: p } = DOC[k];
  const head = () => header({ rc: `פרק ${p.chapter} · ${p.chapterTitle}`, rcKey: `ch-${p.chapter}`, rp: `${p.number} · ${p.title}`, rpKey: k, ch: p.chapter });
  const { fixed, flow, shell } = protocolBlocks(p, { t, head, start: 1, plate: false });
  // the "at a glance" card is the protocol's first page: TOC, bookmarks, running heads and cross references land on it
  const card = page(cardHtml(p, { img: (f) => IMG + f, fill: true }), { head: head(), cls: 'cardp' });
  return unit(k, { fixed: [card, ...fixed.map(noFormLinks)], blocks: flow.map(noFormLinks), shell: noFormLinks(shell) });
}
function sectionUnit(k) {
  const { data: f } = DOC[k];
  const head = header({ rc: `פרק 1 · ${f.chapterTitle}`, rcKey: 'ch-1', rp: `${f.number} · ${f.title}`, rpKey: k, ch: 1 });
  const fig = f.figure ? J(`figures/${f.figure}.json`) : null;
  const blocks = [
    `<div class="kick">סעיף ${f.number}${f.group ? ` · ${f.group}` : ''}</div>`, `<h1>${f.title}</h1>`, `<p class="lead">${t(f.subtitle)}</p>`,
    f.intro ? box('איך זה בנוי', `<p>${t(f.intro)}</p>`, 'sage') : '',
    fig ? `<figure>${plate(fig, { imgW: 500, gap: 27, size: 17 })}<figcaption>${f.figureNote || fig.note}</figcaption></figure>` : '',
    f.markers ? `<figure>${plate(muscleFig, { imgW: 470, gap: 27, size: 17 })}<figcaption>${f.imageNote}</figcaption></figure>` : '',
    ...(f.markers || []).map((m) => `<div class="mk"><h4><span class="n">${m.n}</span>${m.name} <small dir="ltr">${m.term}</small></h4><p><b>מה הוא עושה:</b> ${t(m.does)}</p><p><b>הקמט:</b> ${t(m.line)}</p><p><b>בעיסוי:</b> ${t(m.tip)}</p></div>`),
    ...f.sections.map((x) => box(x.title, ul(x.items) + (x.why ? `<p class="why">${t(x.why)}</p>` : ''))),
    ...glBlocks(f.glossary),
    f.sources ? `<div class="src"><b>מקורות:</b> ${f.sources.map((x) => (typeof x === 'string' ? x : x.title)).join(' · ')}<br><b>בדיקה מקצועית:</b> ${f.reviewed || REVIEW_LINE || '<span class="pend">ממתין לבדיקה מקצועית.</span>'}</div>` : '',
  ].filter(Boolean);
  return unit(k, { blocks, shell: page('', { head }) });
}

// ---------- rows used by the TOC, chapter openers and indexes ----------
const prow = (k, cls = 'tr') => { const d = DOC[k]; return `<div class="${cls}" data-goto="${k}"><span class="no">${d.number}</span><span class="tt">${esc(d.title)}</span><span class="ld"></span><b class="pg" data-pageof="${k}"></b></div>`; };
const ref = (k) => `<span class="ref" data-goto="${k}"><b>${DOC[k].number}</b><small> עמ׳ <i data-pageof="${k}"></i></small></span>`;

function chapterOpener(c) {
  const items = (c.sections || c.protocols || []).filter((x) => DOC[x.id]);
  const n = items.length;
  const pic = PHOTO[c.chapter] && existsSync(path.join(DIR, 'images', PHOTO[c.chapter])) ? `<div class="chimg"><img src="${IMG}${PHOTO[c.chapter]}" alt=""></div>` : '';
  const top = `<div class="cho${pic ? ' haspic' : ''}"><div class="cht"><div class="chn"><small>פרק</small><b>${String(c.chapter).padStart(2, '0')}</b></div><h1>${esc(c.title)}</h1><p class="lead">${esc(c.description || '')}</p>
<p class="meta">${n} ${c.chapter === 1 ? 'סעיפים' : 'פרוטוקולים'} · עמודים <span data-range></span></p></div>${pic}</div><h2 class="ph">בפרק הזה</h2>`;
  const head = header({ rc: `פרק ${c.chapter} · ${esc(c.title)}`, ch: c.chapter });
  return unit(`ch-${c.chapter}`, { mode: 'cols', fixed: [page(top + COLS, { head, cls: `chopen${n <= 34 ? ' few' : ''}` })], shell: page(COLS, { head }), blocks: items.map((x) => prow(x.id)) });
}

// ---------- front matter ----------
const HM = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const now = new Date();
const EDITION = `מהדורה ראשונה, ${HM[now.getMonth()]} ${now.getFullYear()}`;
const nP = PROTOS.length, nS = ALL.length - nP, nCh = new Set(PROTOS.map((x) => x.chapter)).size;
const bare = (inner, cls = '') => `<section class="page bare ${cls}"><div class="body">${inner}</div>${FOOT}</section>`;

const titlePage = bare(`<div class="tp"><img class="tlogo" src="${IMG}logo-kalmea.png" alt="kalmea"><h1>התנ״ך של הקוסמטיקאית</h1><div class="tl">מהאבחון ועד התוצאה</div><div class="rule"></div>
<p>${nP} פרוטוקולי טיפול ו-${nS} סעיפי יסוד לקוסמטיקאית, צעד אחר צעד: אבחון עור, התאמה לכל סוג עור, בטיחות וטפסים</p></div>`, 'nonum');
const editionPage = bare(`<div class="ed"><p><b>התנ״ך של הקוסמטיקאית: מהאבחון ועד התוצאה</b></p><p>${EDITION}</p>
<p>בספר ${nP} פרוטוקולים ב-${nCh} פרקים, ולפניהם פרק יסודות עם ${nS} סעיפים.</p>
<p>${REVIEW_LINE ? `בסוף כל פרוטוקול מופיעים המקורות שעליהם הוא נשען. ${REVIEW_LINE}` : 'בסוף כל פרוטוקול מופיעים המקורות שעליהם הוא נשען ותאריך הבדיקה המקצועית. פרוטוקול שעוד לא נבדק מסומן "ממתין לבדיקה מקצועית".'}</p>
<p>Kalmea · kalmea.app</p></div>`, 'nonum');

const s31 = DOC['03-01']?.data;
const howBlocks = [
  '<div class="kick">לפני שמתחילים</div>', '<h1>איך להשתמש בספר</h1>',
  `<p class="lead">כל פרוטוקול בספר בנוי באותו סדר. אחרי שתכירי אחד, תמצאי את דרכך בכולם. כך נראים החלקים שחוזרים בכל פרוטוקול, ומה עושים עם כל אחד.</p>`,
  s31?.glance ? `<div class="how"><div class="hs"><div class="glance">${s31.glance.map(([k, v]) => `<div><small>${k}</small><b>${t(v)}</b></div>`).join('')}</div></div><p><b>רצועת המבט האחד.</b> שש משבצות בראש הפרוטוקול: כמה זמן הטיפול לוקח, לאיזה עומק הוא מגיע, לאילו סוגי עור, מה בהריון ובהנקה, באיזו תדירות ולאיזו רמה של מטפלת. מבט אחד ואת יודעת אם הטיפול מתאים לתור שקבעת.</p></div>` : '',
  `<div class="how"><div class="hs cols">${box('<i class="ic no">✕</i>לא מטפלים', '<ul class="no"><li>פצע הרפס פעיל בשפה</li></ul>', 'red')}${box('<i class="ic ad">!</i>מטפלים, אבל בהתאמה', '<ul class="ad"><li>לקוחה שלוקחת רואקוטן: טיפול עדין בלבד</li></ul>', 'amber')}</div>
<p><b>התיבה האדומה.</b> אם אחד הסעיפים בה נכון ללקוחה שלך, לא מתחילים את הטיפול היום. ברוב הסעיפים כתוב גם למי מפנים. <b>התיבה הכתומה</b> אומרת שאפשר לטפל, אבל בשינוי: בעוצמה נמוכה יותר, באזור קטן יותר או אחרי בדיקה. השינוי כתוב בתוך הסעיף.</p></div>`,
  `<div class="how"><div class="hs"><div class="st sg"><h4><span class="n">04</span>הסרה וטונר</h4><div class="stb"><div class="sc"><p class="ck"><i class="ic ok">✓</i><b>בודקים:</b> לא נשארו שאריות מנקה על הצדעים ובאף.</p><p class="sp"><i class="ic no">✕</i><b>עוצרים אם:</b> העור מסמיק מהשפשוף.</p></div></div></div></div>
<p><b>בודקים ועוצרים בכל שלב.</b> מתחת לכל שלב יש שתי שורות. "בודקים" אומרת מה צריך לראות לפני שממשיכים לשלב הבא. "עוצרים אם" היא הסימן שבו מפסיקים מיד, גם באמצע.</p></div>`,
  `<div class="how"><div class="hs"><table class="adj"><tr><th></th><th class="s">מחמיר</th><th class="m">רגיל</th><th class="r">פחות מחמיר</th></tr><tr><td class="p">הוצאות</td><td class="s">מעטות, בלי לחץ</td><td class="m">רק מה שיוצא בלחץ עדין</td><td class="r">יסודיות</td></tr></table></div>
<p><b>הטבלה: מחמיר, רגיל, פחות מחמיר.</b> בוחרים עמודה לפי סוג העור, לפי גוון העור (סולם פיצפטריק) ולפי מה שעלה בשאלון. בספק בוחרים את העמודה המחמירה. הטיפול הראשון מתחיל נמוך בכל עמודה.</p></div>`,
  `<div class="how${s31 ? ' hcardw' : ''}">${s31 ? `<div class="hs hcard">${cardHtml(s31, { img: (f) => IMG + f, foot: 'דוגמה: הכרטיס של פרוטוקול 3.1' })}</div>` : ''}<p><b>כרטיס במבט אחד.</b> העמוד הראשון של כל פרוטוקול מסכם אותו בעמוד אחד: השלבים לפי הסדר, זמן, עומק, תדירות והריון, למי הטיפול מתאים ומתי לא מטפלים היום, שלוש העוצמות והטעות שהכי כדאי להימנע ממנה. הפרוטוקול המלא מתחיל בעמוד שאחריו.</p>
<p><b>הטפסים.</b> בכל פרוטוקול כתוב אילו טפסים ממלאים לפני הטיפול, למשל שאלון בריאות והסכמה לטיפול. ממלאים לפני שמתחילים, הלקוחה חותמת, והטופס נשמר בתיק שלה.</p>
<p><b>מונחים ומספרים.</b> מילה עם קו מנוקד מתחתיה מוסברת במילון הדף שבסוף הפרוטוקול. מספר כמו 3.1 מפנה לפרוטוקול אחר בספר. בקובץ הדיגיטלי לוחצים עליו ומגיעים אליו, וגם הלשונית בצד העמוד מחזירה לפתיחת הפרק.</p>
<p><b>כרטיס העבודה.</b> העמוד האחרון של כל פרוטוקול הוא כרטיס מקוצר לחדר הטיפולים: מה עוצר את הטיפול, השלבים עם משבצת לסימון, ומה אומרים ללקוחה בסוף. ההסבר המלא על מבנה הספר נמצא בסעיף ${xr('1.1')}.</p></div>`,
].filter(Boolean).map((h) => checkCopy('how to use', h));

const EMERG = ['25.6', '25.17', '15.29', '17.16', '1.22', '1.15'];
for (const d of ALL) if (/חירום|תגובה|תגובת|כוויית|עזרה ראשונה|סימני אזהרה|עצירה והפניה|נטרול|אלרגיה|קילוף יתר/.test(d.title) && !EMERG.includes(d.number)) EMERG.push(d.number);
const emerg = EMERG.filter((n) => NUM.has(n)).sort((a, b) => a.split('.')[0] - b.split('.')[0] || a.split('.')[1] - b.split('.')[1]);
const startBlocks = [
  '<div class="kick">מאיפה מתחילים</div>', '<h1>מה את מחפשת עכשיו?</h1>',
  '<p class="lead">ארבע דרכים להגיע מהר לתשובה. לוחצים על התיבה, או פותחים בעמוד שכתוב בה.</p>',
  `<div class="sh4"><div class="shb" data-goto="index-q"><small>לקוחה שאלה אותי שאלה</small><b>שאלות שלקוחות שואלות</b><p>השאלה כמו שהלקוחה שואלת אותה, והפרוטוקול שעונה עליה.</p><span>עמוד <i data-pageof="index-q"></i></span></div>
<div class="shb pk" data-goto="index-cond"><small>אני רואה משהו על העור</small><b>לפי מה שרואים על העור</b><p>אקנה, כתמים, אדמומיות, יובש, שיער, ציפורניים ועוד, וכל הפרוטוקולים לכל מצב.</p><span>עמוד <i data-pageof="index-cond"></i></span></div>
<div class="shb sg" data-goto="toc"><small>אני עושה טיפול מסוים</small><b>תוכן העניינים</b><p>כל הפרקים והפרוטוקולים לפי סוג הטיפול, עם מספר ועמוד.</p><span>עמוד <i data-pageof="toc"></i></span></div>
<div class="shb rd" data-goto="first-aid"><small>משהו השתבש</small><b>תגובה, פציעה או חירום</b><p>עוצרים את הטיפול ופותחים את הפרוטוקול המתאים ברשימה למטה.</p><span>הרשימה בהמשך העמוד</span></div></div>`,
  `<div class="box red" data-a="first-aid"><h3><i class="ic no">✕</i>משהו השתבש: עוצרים ופותחים כאן</h3><div class="fa">${emerg.map((n) => prow(NUM.get(n))).join('')}</div>
<p class="why">בחירום רפואי מתקשרים קודם למד"א 101, ורק אחר כך פותחים את הספר.</p></div>`,
  `<p class="sm">ועוד: <span data-goto="index-preg" class="lk">טבלת הריון</span> (עמוד <i data-pageof="index-preg"></i>) · <span data-goto="index-az" class="lk">מפתח א–ת</span> (עמוד <i data-pageof="index-az"></i>)</p>`,
  `<p class="sm"><b>מחפשת לפי שאלה?</b> פותחים את הקובץ "חיפוש בספר" שהגיע עם הספר, כותבים את השאלה כמו שהלקוחה שאלה, ולוחצים על התוצאה. הספר נפתח בעמוד הנכון. <b>מחפשת מילה?</b> בחיפוש של הקובץ עצמו: במחשב Ctrl+F (ב-Mac: Cmd+F), בטלפון סמל הזכוכית המגדלת. בטלפון הכי נוח לפתוח את הספר באפליקציה החינמית Adobe Acrobat Reader: החיפוש מהיר, והקישורים שבתוך הספר עובדים.</p>`,
  `<p class="sm"><b>עם הספר קיבלת גם:</b> "מה עושים כשזה קורה" (18 מצבים מהחדר, כל אחד בעמוד אחד) · "אפשר לטפל בה היום?" (כל מה שהספר אומר על תרופות ומצבים רפואיים, לפי המצב) · "מה אומרים ללקוחה" · "מתי עוצרים" · "המילון של הספר" · "כרטיסי מבט אחד" להדפסה · דפי הנחיות ללקוחה עם הלוגו שלך.</p>`,
].map((h) => checkCopy('where to start', h));

const discBlocks = [
  '<div class="kick">לפני שמתחילים</div>', '<h1>על הספר הזה</h1>',
  `<div class="box sage"><p>הספר הוא חומר לימוד מקצועי לקוסמטיקאיות, ומידע עיוני בלבד. הוא לא מחליף הכשרה מעשית מוכרת, הדרכה רפואית, אבחון או טיפול רפואי, ולא ייעוץ משפטי או רגולטורי.</p></div>`,
  `<div class="box"><ul>
<li>האחריות לבחירת הטיפול, לבדיקת ההתאמה ללקוחה (התוויות נגד והיסטוריה רפואית), לשימוש בציוד ובחומרים מאושרים ולביצוע בטוח היא כולה של הקוסמטיקאית המטפלת.</li>
<li>עובדים רק בגבולות המקצוע ובגבולות ההכשרה שלך. טיפול שלא למדת ולא תרגלת לא מבצעים מתוך ספר.</li>
<li>בטיפולים שבתחום האפור (מיקרונידלינג, פלזמה, RF לגוף, קביטציה, EMS) המידע הוא להיכרות עיונית. גבולות המקצוע והרגולציה בישראל עשויים להשתנות. לפני שמבצעים, בודקים מול החוק, הנחיות הרשויות, פוליסת הביטוח המקצועי וההכשרה המוכרת שלך.</li>
<li>כשהספר אומר להפנות לרופא, מפנים. לא מחכים לראות אם זה יעבור, ולא מטפלים באזור עד שהלקוחה נבדקה.</li>
<li>עוצמות, זמני חשיפה, ריכוזים והגדרות של מכשירים נקבעים לפי הוראות היצרן וההכשרה שלך. הספר בכוונה לא נותן מספרים כאלה.</li>
${REVIEW_LINE ? '' : '<li>פרוטוקול שמסומן "ממתין לבדיקה מקצועית" עוד לא נבדק בידי איש מקצוע מוסמך. קוראים אותו בזהירות כפולה.</li>'}
<li>אם יש סתירה בין הספר לבין החוק, הנחיות משרד הבריאות או הוראות היצרן, החוק, ההנחיות והיצרן קובעים.</li>
<li>התוצאות משתנות מלקוחה ללקוחה, והספר לא מבטיח תוצאה.</li>
<li>כל לקוחה שונה. בספק בוחרים בדרך הזהירה, ואם עדיין יש ספק, לא מטפלים היום.</li>
<li>תגובה חריגה בזמן טיפול: עוצרים, פועלים לפי ${xr('1.22')} ו-${xr('25.17')}, ובחירום רפואי מתקשרים למד"א 101.</li></ul></div>`,
].map((h) => checkCopy('disclaimer', h));

function tocUnit() {
  const top = `<div class="kick">התנ״ך של הקוסמטיקאית</div><h1>תוכן העניינים</h1><div class="orn"><i></i>${LOTUS}<i></i></div>`;
  const fr = (key, label) => `<div class="tr tch0" data-goto="${key}"><span class="tt">${label}</span><span class="ld"></span><b class="pg" data-pageof="${key}"></b></div>`;
  const rows = [fr('howto', 'איך להשתמש בספר'), fr('start', 'מאיפה מתחילים'), fr('disclaimer', 'על הספר הזה')];
  for (const c of CH) {
    rows.push(`<div class="tr tch" data-goto="ch-${c.chapter}"><span class="no">${String(c.chapter).padStart(2, '0')}</span><span class="tt">${esc(c.title)}</span><span class="ld"></span><b class="pg" data-pageof="ch-${c.chapter}"></b></div>`);
    for (const x of c.sections || c.protocols || []) if (DOC[x.id]) rows.push(prow(x.id));
  }
  rows.push('<div class="tr tch"><span class="tt">מפתחות וטבלאות</span></div>', fr('index-cond', 'לפי מה שרואים על העור'), fr('index-q', 'שאלות שלקוחות שואלות'), fr('index-preg', 'טבלת הריון: מה מותר'), fr('index-az', 'מפתח א–ת'));
  const head = header({ rc: 'תוכן העניינים' });
  return unit('toc', { mode: 'cols', fixed: [page(top + COLS, { head })], shell: page(COLS, { head }), blocks: rows });
}

function frontDoc() {
  const head = header({ rc: 'התנ״ך של הקוסמטיקאית' });
  return [
    unit('title', { fixed: [titlePage] }), unit('edition', { fixed: [editionPage] }),
    unit('howto', { blocks: howBlocks, shell: page('', { head }) }),
    unit('start', { blocks: startBlocks, shell: page('', { head, cls: 'startp' }) }),
    unit('disclaimer', { blocks: discBlocks, shell: page('', { head }) }),
    tocUnit(),
  ];
}

// ---------- end matter ----------
const listUnit = (key, title, intro, rows, rc) => {
  const head = header({ rc });
  return unit(key, { mode: 'cols', fixed: [page(`<div class="kick">מפתחות</div><h1>${title}</h1>${intro ? `<p class="lead">${intro}</p>` : ''}${COLS}`, { head })], shell: page(COLS, { head }), blocks: rows });
};

// 1. by what you see on the skin (chapters.json "conditions" tags, labels from gen_finder.py)
const COND = Object.fromEntries([...readFileSync(path.join(DIR, 'gen_finder.py'), 'utf8').match(/COND = \[([\s\S]*?)\]\n/)[1].matchAll(/\('([a-z-]+)', '([^']+)'\)/g)].map((m) => [m[1], m[2]]));
const CGROUPS = [['אקנה ונקבוביות', ['acne', 'comedones', 'post-acne-marks', 'acne-scars', 'pores', 'oily', 'body-acne']], ['כתמים וגוון', ['pigmentation', 'melasma', 'dull', 'tan']],
  ['אדמומיות ורגישות', ['redness', 'rosacea', 'sensitive']], ['יובש ומרקם', ['dry', 'dehydration', 'texture']], ['הזדקנות', ['aging', 'wrinkles', 'laxity', 'neck']],
  ['עיניים ושפתיים', ['eye-area', 'puffiness', 'lips']], ['שיער, גבות וריסים', ['unwanted-hair', 'ingrown-hair', 'brows', 'lashes', 'scalp']], ['ציפורניים וכפות רגליים', ['nail-health', 'nail-design', 'feet']],
  ['גוף', ['cellulite', 'stretch-marks', 'skin-tags']], ['אירוע ופינוק', ['pre-event', 'relaxation']]];
function condUnit() {
  const used = new Set(), rows = [];
  for (const [g, keys] of CGROUPS) {
    if (!keys.some((k) => PROTOS.some((d) => (d.plan.conditions || []).includes(k)))) { keys.forEach((k) => used.add(k)); continue; }
    rows.push(`<div class="ig">${g}</div>`);
    for (const k of keys) {
      used.add(k);
      const ps = PROTOS.filter((d) => (d.plan.conditions || []).includes(k));
      if (!ps.length) continue;
      rows.push(`<div class="ih">${COND[k] || k}</div>`, ...ps.map((d) => prow(NUM.get(d.number))));
    }
  }
  const left = Object.keys(COND).filter((k) => !used.has(k));
  if (left.length) console.warn('condition tags not grouped:', left.join(', '));
  return listUnit('index-cond', 'לפי מה שרואים על העור', 'מה שרואים על העור של הלקוחה, ואילו פרוטוקולים מטפלים בזה. אותו פרוטוקול יכול להופיע תחת כמה מצבים. לפני טיפול פותחים את הפרוטוקול ובודקים את התיבה האדומה.', rows, 'לפי מה שרואים על העור');
}

// 2. questions clients ask, resolved with the scoring of gen_ask.mjs ("ask the book")
async function questionUnit(browser) {
  execFileSync('node', [path.join(DIR, 'gen_ask.mjs')], { stdio: 'ignore' });
  const Q = J('book_questions.json');
  const pg = await browser.newPage();
  await pg.goto(`file://${path.join(OUT, 'ask.html')}`);
  const res = await pg.evaluate((Q) => Q.map(([q, ...ok]) => { const r = search(q); return { q, ok, hits: (r.list || []).filter((o) => /\d/.test(D[o.d][1])).slice(0, 3).map((o) => ({ n: String(D[o.d][1]).replace(/^[^0-9]+/, '').split(' ')[0], sc: o.sc, full: o.cover.size === r.T.length })) }; }), Q);
  await pg.close();
  const keep = [], dropped = [];
  for (const r of res) {
    const top = r.hits[0];
    // keep only when the top-scored protocol is one that answers the question; add runner-ups only if they also answer it
    if (!top || !r.ok.includes(top.n) || !NUM.has(top.n)) { dropped.push(`${r.q} (top: ${top ? top.n : 'none'})`); continue; }
    const hits = r.hits.filter((h, i) => i === 0 || (r.ok.includes(h.n) && NUM.has(h.n) && h.sc >= 0.6 * top.sc)).map((h) => h.n);
    keep.push({ q: r.q, hits });
  }
  if (dropped.length) log(`questions dropped (top hit does not answer them): ${dropped.length}\n  ${dropped.join('\n  ')}`);
  const rows = [];
  for (const c of CH.filter((c) => c.chapter > 1)) {
    const qs = keep.filter((k) => DOC[NUM.get(k.hits[0])].chapter === c.chapter).sort((a, b) => Number(a.hits[0].split('.')[1]) - Number(b.hits[0].split('.')[1]));
    if (!qs.length) continue;
    rows.push(`<div class="ih">${esc(c.title)}</div>`, ...qs.map((k) => checkCopy('question', `<div class="qe"><p>${esc(k.q)}</p><div class="refs">${k.hits.map((n) => ref(NUM.get(n))).join('')}</div></div>`)));
  }
  log(`questions: ${keep.length} kept of ${Q.length}`);
  return { unit: listUnit('index-q', 'שאלות שלקוחות שואלות', 'השאלות כמו שלקוחות ומטפלות שואלות אותן, ואיפה בספר נמצאת התשובה. המספר הראשון הוא המקום הטוב ביותר להתחיל בו.', rows, 'שאלות שלקוחות שואלות'), kept: keep.length };
}

// 3. pregnancy table (chapters.json "pregnancy" tag)
function pregUnit() {
  const L = [['ok', 'מותר'], ['careful', 'בזהירות, אחרי שיחה'], ['avoid', 'לא בהריון']];
  const hrow = `<div class="pgt ph2"><span>פרק</span>${L.map(([k, l]) => `<span class="${k}">${l}</span>`).join('')}</div>`;
  const rows = CH.filter((c) => c.chapter > 1 && c.protocols).map((c) => `<div class="pgt"><span><b>${c.chapter}</b> ${esc(c.title)}</span>${L.map(([k]) => `<span class="${k}">${c.protocols.filter((x) => DOC[x.id] && x.pregnancy === k).map((x) => `<i data-goto="${x.id}">${x.number}</i>`).join(' ')}</span>`).join('')}</div>`);
  const top = checkCopy('pregnancy', `<div class="kick">טבלאות</div><h1>טבלת הריון: מה מותר</h1><p class="lead">כל פרוטוקול בספר, לפי מה שמותר בהריון ובהנקה. לוחצים על מספר כדי להגיע לפרוטוקול.</p>
<div class="cols3"><p class="ok"><b>מותר:</b> הטיפול מתאים בהריון, בעמודה המחמירה של טבלת ההתאמה.</p><p class="careful"><b>בזהירות, אחרי שיחה:</b> רק חומרים עדינים, בשלב הנמוך ובעמודה המחמירה, אחרי שיחה עם הלקוחה על ההריון.</p><p class="avoid"><b>לא בהריון:</b> לא מבצעים בהריון. מציעים חלופה מהעמודה הראשונה.</p></div>
<p class="sm">הטבלה היא נקודת פתיחה. ההחלטה בפועל נעשית לפי הפרוטוקול עצמו: רצועת המבט האחד והתיבה האדומה.</p>`);
  const head = header({ rc: 'טבלת הריון' });
  return unit('index-preg', { mode: 'fill', fixed: [page(top + hrow, { head })], shell: page(hrow, { head }), blocks: rows });
}

// 4. A–Z: every term from the page glossaries + every protocol title
function azUnit() {
  const key = (s) => s.replace(/\s*\(.*?\)\s*/g, ' ').trim();
  const terms = new Map(); // key -> { forms: Map(form -> count), ks: Set(short ids) }
  for (const [k, d] of Object.entries(DOC)) for (const g of d.data.glossary || []) {
    const term = Array.isArray(g) ? g[0] : g.term; const kk = key(term); if (!kk) continue;
    if (!terms.has(kk)) terms.set(kk, { forms: new Map(), ks: new Set() });
    const e = terms.get(kk); e.forms.set(term, (e.forms.get(term) || 0) + 1); e.ks.add(k);
  }
  const text = Object.fromEntries(Object.entries(DOC).map(([k, d]) => [k, plain(JSON.stringify(d.data))]));
  const CAP = 6;
  const entries = [...terms.entries()].map(([kk, e]) => {
    const label = [...e.forms.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0];
    let ks = [...e.ks];
    const extra = Math.max(0, ks.length - CAP);
    if (extra) { // keep the foundation sections and the protocols where the term matters most
      const score = (k) => (DOC[k].kind === 'section' ? 1e6 : 0) + (DOC[k].title.includes(kk) ? 1e3 : 0) + text[k].split(kk).length;
      ks = ks.sort((a, b) => score(b) - score(a)).slice(0, CAP);
    }
    ks.sort((a, b) => a.localeCompare(b));
    return { label, ks, extra, title: false };
  });
  for (const [k, d] of Object.entries(DOC)) entries.push({ label: d.title, ks: [k], extra: 0, title: true });
  const isHeb = (s) => /^[א-ת]/.test(s.replace(/^["'׳״(]+/, ''));
  const first = (s) => { const c = s.replace(/^["'׳״(]+/, '')[0]; return isHeb(s) ? c : /[A-Za-z]/.test(c) ? 'A–Z' : '#'; };
  entries.sort((a, b) => (isHeb(b.label) - isHeb(a.label)) || a.label.localeCompare(b.label, 'he'));
  const rows = []; let cur = null;
  for (const e of entries) {
    const f = first(e.label);
    if (f !== cur) { rows.push(`<div class="ih az">${f}</div>`); cur = f; }
    rows.push(`<div class="ie${e.title ? ' tl' : ''}"><span class="term">${esc(e.label)}</span> ${e.ks.map(ref).join('')}${e.extra ? `<small class="more">ועוד ${e.extra}</small>` : ''}</div>`);
  }
  log(`A–Z: ${terms.size} terms + ${Object.keys(DOC).length} titles`);
  return listUnit('index-az', 'מפתח א–ת', 'כל מונח שמוסבר במילון של אחד הדפים, וכל שם של פרוטוקול. ליד כל אחד: מספר הפרוטוקול והעמוד. מונח שמופיע בהרבה פרוטוקולים מפנה קודם לסעיפי היסוד ולפרוטוקולים שבהם הוא מרכזי.', rows, 'מפתח א–ת');
}

// 5. the last page: Kalmea, quietly (owner's copy, Dec 2026)
const kalmeaPage = () => unit('kalmea', { fixed: [bare(checkCopy('kalmea page', `<div class="kp"><img class="tlogo" src="${IMG}logo-kalmea.png" alt="kalmea"><div class="rule"></div>
<h1>מהספר לקליניקה, בלי נייר</h1>
<p>את מה שהספר מלמד לרשום, Kalmea מנהלת בשבילך בטלפון: הצהרת בריאות דיגיטלית שהלקוחה ממלאת בקישור, תזכורת לבדיקת רגישות, תיק לקוחה, יומן תורים ותזכורות ללקוחות.</p>
<a class="kurl" href="https://kalmea.app" dir="ltr">kalmea.app</a></div>`), 'nonum kalmeap')] });

// ---------- book CSS: the spread CSS, print only, plus the book parts ----------
const stripMedia = (s, q) => { const i = s.indexOf(q); if (i < 0) return s; let d = 0, j = i + q.length - 1; for (; j < s.length; j++) { if (s[j] === '{') d++; else if (s[j] === '}' && --d === 0) break; } return s.slice(0, i) + s.slice(j + 1); };
const bookCss = stripMedia(spreadCss, '@media (max-width:900px){') + `
html,body{background:none;padding:0}
.page{break-after:page}.page:last-child{break-after:auto}
.page.r .rp,.page.l .rc{display:none}
.nav{position:absolute;bottom:0;display:flex;gap:2.5mm;font-size:7.8pt;color:#5f766b;line-height:1.3}.nav span{border-bottom:1px solid var(--p)}
.page.r .nav{right:0}.page.l .nav{left:0}
.thumb{position:absolute;width:6.4mm;height:8.6mm;display:grid;place-items:center;font-family:var(--serif);font-size:9pt;font-weight:700;z-index:2}
.page.r .thumb{right:0;border-radius:2mm 0 0 2mm}.page.l .thumb{left:0;border-radius:0 2mm 2mm 0}
.thumb.t0{background:var(--s);color:var(--g)}.thumb.t1{background:var(--pp);color:var(--g)}.thumb.t2{background:var(--ss);color:var(--g)}
.xr{border-bottom:1px solid var(--p);white-space:nowrap}span.fl{font-weight:700;border-bottom:1.5px solid var(--p)}
.page.bare header{display:none}.page.bare::before{display:none}.page.nonum footer{display:none}.page.blank>*{display:none}
.c2{flex:1;min-height:0;display:flex;gap:7mm}.col{flex:1;min-width:0;overflow:hidden}
.tr{display:flex;align-items:flex-end;gap:1.5mm;font-size:8.8pt;line-height:1.35;padding:.45mm 0}
.tr .no{flex:none;width:9mm;font-weight:700;color:#4d6358}.tr .tt{flex:0 1 auto}.tr .ld{flex:1 1 3mm;border-bottom:1px dotted #9fb1a6;margin-bottom:1.2mm;min-width:3mm}
.tr .pg{flex:none;min-width:8mm;text-align:left;font-size:8.6pt}
.tr.tch{margin-top:3mm;padding:0 0 1.2mm;align-items:center;border-bottom:.7pt solid var(--ln);font-family:var(--serif);font-weight:700;font-size:12.5pt;line-height:1.2}.tr.tch .ld{border:0}.tr.tch0{font-weight:700}
.tr.tch .no{width:auto;min-width:11mm;font-weight:400;font-size:20pt;line-height:1;color:var(--pn);margin-inline-end:2mm;direction:ltr;text-align:right}.tr.tch .pg{font-family:Heebo,sans-serif;font-size:9pt;font-weight:600}
.orn{display:flex;align-items:center;gap:3mm;margin:-1mm 22mm 1mm}.orn i{flex:1;border-top:.7pt solid var(--ln)}.orn .lotus{width:11mm;height:5.5mm;flex:none}
.cho{display:flex;flex-direction:column;gap:2.5mm;padding:6mm 0 4mm}.cht{display:flex;flex-direction:column;gap:2.5mm}
.cho.haspic{display:grid;grid-template-columns:1fr 78mm;gap:7mm;align-items:center;padding:3mm 0 4mm}.cho.haspic::after{display:none}
.cho.haspic .cht::after{content:"";width:30mm;height:0;border-top:.7pt solid var(--ln)}
.chopen.few .tr{font-size:9.8pt;padding:.9mm 0}.chopen.few .tr .pg{font-size:9.4pt}
.chimg{height:84mm;border-radius:2.2mm;overflow:hidden;background:#fff}.chimg img{width:100%;height:100%;object-fit:cover;display:block}.chn{display:flex;flex-direction:column;align-items:flex-start;gap:1mm}
.chn small{font-size:9pt;font-weight:600;letter-spacing:.03em;background:var(--pp);border-radius:99px;padding:.5mm 4.5mm}.chn b{font-family:var(--serif);font-weight:400;font-size:50pt;line-height:.95;color:var(--pn);direction:ltr}.cho h1{font-size:30pt}.cho .lead{font-size:11.5pt;max-width:150mm}
.cho .meta{font-size:9pt;color:#4d6358;font-weight:600}.cho::after{content:"";width:30mm;height:0;border-top:.7pt solid var(--ln)}
.ih{font-family:var(--serif);font-size:11.5pt;font-weight:700;margin:2.2mm 0 1mm;border-bottom:.7pt solid var(--p);padding-bottom:.6mm}.ih.az{font-size:18pt;font-weight:400;border:0;color:var(--pn);margin-top:3mm}
.ig{font-family:var(--serif);font-size:13pt;font-weight:700;background:var(--ss);color:var(--g);border-radius:2.2mm;padding:1mm 3mm;margin-top:3mm}
.ie{font-size:8.6pt;line-height:1.4;padding:.35mm 0;padding-inline-start:4mm;text-indent:-4mm}.ie .term{font-weight:700}.ie .term{font-weight:800}.ie.tl .term{font-weight:500;color:#3f574c}
.ref{display:inline-block;text-indent:0;margin-inline-start:1.6mm;white-space:nowrap}.ref small{color:#5f766b;font-size:7.6pt}.ref i{font-style:normal}
.more{color:#5f766b;font-size:7.6pt;margin-inline-start:1.6mm}
.qe{font-size:9pt;line-height:1.4;padding:.8mm 0 1mm;border-bottom:1px dashed var(--s)}.qe p{font-weight:600}.qe .refs{margin-top:.3mm}.qe .ref{margin-inline-start:0;margin-inline-end:2.5mm}
.mk{background:#fff;border-radius:2.2mm;padding:2.5mm 4mm;font-size:9.4pt}.mk h4{display:flex;gap:2mm;align-items:center;font-family:var(--serif);font-size:11.5pt;font-weight:700}.mk h4 .n{font-family:Heebo,sans-serif}.mk small{font-weight:500;color:#4d6358}
.tp{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:4mm}.tlogo{height:20mm}
.tp h1{font-size:44pt}.tp .tl{font-size:18pt;font-weight:600;color:#3f574c}.tp p{font-size:12pt;max-width:140mm;color:#2f463c;line-height:1.5}
.rule{width:30mm;height:0;border-top:.8pt solid var(--pn)}
.kalmeap .body{justify-content:center}.kp{margin:0 auto;max-width:132mm;background:var(--ss);border-radius:2.2mm;padding:16mm 14mm 14mm;display:flex;flex-direction:column;align-items:center;text-align:center;gap:5mm}
.kp h1{font-size:24pt;line-height:1.25}.kp p{font-size:12pt;line-height:1.7;color:#2f463c;text-wrap:balance}
h1{text-wrap:balance}
.kurl{font-size:12pt;font-weight:700;color:var(--g);text-decoration:none;border-bottom:1.5px solid var(--p);padding-bottom:.4mm;margin-top:1mm}
.ed{margin-top:auto;font-size:10pt;line-height:1.6;display:flex;flex-direction:column;gap:2.5mm;padding-bottom:10mm}
.how{display:flex;flex-direction:column;gap:2mm;background:#fff;border-radius:2.2mm;padding:3mm 4mm}.how>p{font-size:9.8pt}.hs{pointer-events:none}.how .box{border:1px solid var(--s)}
.sh4{display:grid;grid-template-columns:1fr 1fr;gap:4mm}.shb{background:var(--g);color:#fff;border-radius:2.2mm;padding:5mm;display:flex;flex-direction:column;gap:1.5mm;min-height:52mm}
.shb small{font-size:9pt;opacity:.9;letter-spacing:.04em}.shb b{font-family:var(--serif);font-size:16pt;font-weight:700;line-height:1.2}.shb p{font-size:9.6pt;flex:1}.shb span{font-size:9pt;font-weight:700;border-top:1px solid rgba(255,255,255,.35);padding-top:1.5mm}
.shb.pk{background:var(--p);color:var(--g)}.shb.sg{background:var(--s);color:var(--g)}.shb.rd{background:#F8E3E0;color:var(--g);border:2px solid #B4483D}
.shb.pk span,.shb.sg span,.shb.rd span{border-color:rgba(31,58,48,.25)}.fa{columns:2;column-gap:6mm}.fa .tr{break-inside:avoid}
.lk{font-weight:700;border-bottom:1.5px solid var(--p)}
.cols3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:3mm}.cols3 p{font-size:8.8pt;border-radius:3mm;padding:2mm 3mm}
.ok{background:var(--ss)}.careful{background:#FBF0DC}.avoid{background:#F8E3E0}
.pgt{display:grid;grid-template-columns:34mm 1fr 1fr 1fr;gap:1.5mm;font-size:8.6pt;line-height:1.55}.pgt>span{border-radius:2mm;padding:1mm 2mm}
.pgt>span:first-child{font-weight:600;background:#fff}.pgt i{font-style:normal;display:inline-block;margin-inline-end:1.6mm;white-space:nowrap}
.pgt.ph2{font-weight:800;font-size:9.2pt}.pgt.ph2 span{background:none}
${CARD_CSS}
.cardp .body{gap:0}
.hcardw{display:grid;grid-template-columns:1fr 84mm;gap:3mm 6mm;align-items:center}.hcardw .hcard{grid-column:2;grid-row:1/span 4;align-self:start}
.hcard .gc{width:440px;zoom:.72;box-shadow:none}
.body.sq{gap:2.4mm;line-height:1.5}.body.sq .gl:not(.gl-a){margin-top:-2.4mm}.body.sq>.gl:not(.gl-a):first-child{margin-top:0}
`;

// ---------- the in-page paginator (generalised from build_spread.mjs: many units, columns, numbers set afterwards) ----------
const PAGINATE = `<script>
${FIT_JS}
(async () => {
  await document.fonts.load('400 10pt Heebo'); await document.fonts.load('500 10pt Heebo'); await document.fonts.load('800 10pt Heebo');
  for (const w of [400, 700, 900]) await document.fonts.load(w + ' 12pt "Frank Ruhl Libre"', 'אב'); await document.fonts.ready;
  const book = document.getElementById('book'); const pages = [];
  const over = (el) => el.scrollHeight > el.clientHeight + 1;
  const conts = (pg) => { const c = [...pg.querySelectorAll('.col')]; return c.length ? c : [pg.querySelector('.body')]; };
  for (const tpl of document.querySelectorAll('template.u')) {
    const kids = [...tpl.content.children], key = tpl.dataset.key, cols = tpl.dataset.mode === 'cols', fill = cols || tpl.dataset.mode === 'fill';
    const shell = kids.find((k) => k.classList.contains('shell'));
    const fixed = kids.filter((k) => k.classList.contains('page') && !k.classList.contains('shell'));
    let blocks = kids.filter((k) => !k.classList.contains('page'));
    const up = [];
    for (const fx of fixed) { book.appendChild(fx); up.push(fx);
      const gc = fx.querySelector('.gc-fill'); if (gc && !fitCard(gc, fx.querySelector('.body'))) console.warn('card does not fit: ' + key);
      if (!fill) { const b = fx.querySelector('.body'); while (over(b) && b.children.length > 1) blocks.unshift(b.removeChild(b.lastElementChild)); } }
    let cs = [], ci = 0;
    const open = () => { const pg = shell.cloneNode(true); pg.classList.remove('shell'); book.appendChild(pg); up.push(pg); cs = conts(pg); ci = 0; };
    if (fill && fixed.length) cs = conts(fixed[fixed.length - 1]); else if (blocks.length) open();
    const HEAD = cols ? '.ih,.ig,.tch' : 'h2,h2+p.sm,.gl-a:not(.gl-z)'; // the glossary never breaks after its first row
    const nfix = up.length;
    // a page that would hold only a few closing lines (the end of the glossary, the sources) goes back onto the page
    // before it, set a little tighter (.sq), when that makes it fit; otherwise nothing changes
    const bottom = (c) => (c.lastElementChild ? c.lastElementChild.getBoundingClientRect().bottom - c.getBoundingClientRect().top : 0);
    const squeeze = () => {
      if (cols || up.length - nfix < 2) return;
      const last = up[up.length - 1], prev = up[up.length - 2], lb = last.querySelector('.body'), pb = prev.querySelector('.body');
      if (!lb.children.length || lb.firstElementChild.classList.contains('newpage') || bottom(lb) > 0.5 * lb.clientHeight) return;
      const moved = [...lb.children], was = pb.classList.contains('sq'); pb.classList.add('sq'); pb.append(...moved);
      if (over(pb) || bottom(pb) > pb.clientHeight - 4) { lb.append(...moved); if (!was) pb.classList.remove('sq'); return; }
      last.remove(); up.pop(); cs = conts(prev); ci = 0;
    };
    for (const bl of blocks) {
      if (bl.classList.contains('newpage') && cs[ci].children.length) { squeeze(); open(); }
      cs[ci].appendChild(bl);
      if (over(cs[ci]) && cs[ci].children.length > 1) {
        const prev = cs[ci]; prev.removeChild(bl);
        const carry = [bl]; // a heading never ends a page or a column: it moves on with the block after it
        while (prev.children.length > 1 && prev.lastElementChild.matches(HEAD)) carry.unshift(prev.removeChild(prev.lastElementChild));
        if (ci + 1 < cs.length) ci++; else open();
        cs[ci].append(...carry);
      }
    }
    squeeze();
    // the last page of a two-column list: when the second column holds much less than the first, share them evenly
    const lp = up[up.length - 1], lc = lp ? [...lp.querySelectorAll('.col')] : [];
    if (lc.length === 2 && lc[0].children.length > 5 && bottom(lc[1]) < 0.6 * bottom(lc[0])) {
      while (lc[0].children.length > 1 && bottom(lc[1]) < bottom(lc[0])) lc[1].prepend(lc[0].lastElementChild);
      if (bottom(lc[1]) > bottom(lc[0]) + 1 && lc[1].children.length > 1) lc[0].append(lc[1].firstElementChild);
      while (lc[0].children.length > 1 && lc[0].lastElementChild.matches(HEAD)) lc[1].prepend(lc[0].lastElementChild);
      if (over(lc[1])) lc[0].append(...lc[1].children);
    }
    if (up[0]) up[0].dataset.anchor = up[0].dataset.anchor || key;
    pages.push(...up);
  }
  window.PAGES = pages;
  document.body.dataset.ready = '1';
})();
window.finish = (start, blank, map) => {
  const book = document.getElementById('book');
  if (blank) { const s = document.createElement('section'); s.className = 'page blank'; book.prepend(s); }
  const pages = [...book.querySelectorAll(':scope > .page')], local = {};
  pages.forEach((pg, i) => { const n = start + i; pg.classList.toggle('r', n % 2 === 1); pg.classList.toggle('l', n % 2 === 0);
    const pn = pg.querySelector('footer b'); if (pn) pn.textContent = n;
    if (pg.dataset.anchor) local[pg.dataset.anchor] = n; pg.querySelectorAll('[data-a]').forEach((e) => { local[e.dataset.a] = n; }); });
  const M = { ...map, ...local };
  document.querySelectorAll('[data-pageof]').forEach((e) => { e.textContent = M[e.dataset.pageof] ?? '000'; });
  const first = pages.findIndex((p) => p.dataset.anchor && p.dataset.anchor.startsWith('ch-'));
  document.querySelectorAll('[data-range]').forEach((e) => { e.innerHTML = '<span dir="ltr" style="unicode-bidi:isolate">' + (start + first) + '–' + (start + pages.length - 1) + '</span>'; });
  return pages.length;
};
window.collect = () => {
  const pages = [...document.querySelectorAll('#book > .page')], r = { anchors: {}, links: [], over: [], n: pages.length };
  const b0 = pages[0].getBoundingClientRect(); r.pw = b0.width; r.ph = b0.height;
  pages.forEach((pg, i) => { const pr = pg.getBoundingClientRect();
    if (pg.dataset.anchor) r.anchors[pg.dataset.anchor] = [i, 0];
    pg.querySelectorAll('[data-a]').forEach((e) => { r.anchors[e.dataset.a] = [i, e.getBoundingClientRect().top - pr.top]; });
    pg.querySelectorAll('[data-goto]').forEach((e) => { for (const q of e.getClientRects()) if (q.width > 0) r.links.push([i, q.left - pr.left, q.top - pr.top, q.width, q.height, e.dataset.goto]); });
    for (const c of [...pg.querySelectorAll('.col'), pg.querySelector('.body')]) if (c && c.scrollHeight > c.clientHeight + 2) { r.over.push(i); break; }
  });
  return r;
};
<\/script>`;
const ph = (h) => h.replace(/(data-pageof="[^"]+">)(<\/)/g, (_, a, b) => `${a}0000${b}`).replace('<span data-range></span>', '<span data-range>0000–0000</span>');
// a lead line gets an inner span, so the thin rules on its sides frame the whole line
const leadWrap = (h) => h.replace(/<p class="lead">(?!<span class="lw">)([\s\S]*?)<\/p>/g, '<p class="lead"><span class="lw">$1</span></p>');
const docHtml = (units, title) => `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>${title}</title><style>${bookCss}</style></head><body><div id="book"></div>${leadWrap(ph(units.join('')))}${PAGINATE}</body></html>`;

// ---------- render ----------
const { chromium } = createRequire(import.meta.url)('playwright');
const browser = await chromium.launch();
async function load(name, units) {
  const file = path.join(TMP, `${name}.html`); writeFileSync(file, docHtml(units, name));
  const pg = await browser.newPage({ viewport: { width: 1000, height: 1200 } });
  await pg.emulateMedia({ media: 'print' });
  await pg.goto(`file://${file}`, { timeout: 600000 });
  await pg.waitForSelector('body[data-ready]', { timeout: 600000 });
  return pg;
}
async function render(name, units, start, map, { blankIfEven = false } = {}) {
  const pg = await load(name, units);
  const blank = blankIfEven && start % 2 === 0;
  const n = await pg.evaluate(([s, b, m]) => finish(s, b, m), [start, blank, map]);
  await pg.evaluate(() => document.fonts.ready);
  const info = await pg.evaluate(() => collect());
  const pdf = path.join(TMP, `${name}.pdf`);
  await pg.pdf({ path: pdf, printBackground: true, preferCSSPageSize: true, timeout: 0 });
  await pg.close();
  return { name, file: pdf, start, n, ...info };
}

if (!existsSync(path.join(OUT, 'cover.pdf'))) { console.error('out/cover.pdf missing: run node build_cover.mjs first'); process.exit(1); }
if (missing.length) console.warn(`missing protocol files, skipped (${missing.length}):\n  ${missing.join('\n  ')}`);
log(`${PROTOS.length} protocols, ${ALL.length - PROTOS.length} foundation sections, ${CH.length} chapters`);

// pass 1: how many pages the front matter takes (its page numbers do not change its length)
const FRONT_START = 2; // page 1 = cover
const probe = await load('front', frontDoc());
const frontN = await probe.evaluate(() => finish(2, false, {}));
await probe.close();
log(`front matter: ${frontN} pages`);

// chapters, a few at a time: pagination does not depend on the page numbers, so the next chapters lay out while
// the current one is numbered and printed.
const parts = [], map = {};
let next = FRONT_START + frontN;
const chapterUnits = (c) => [chapterOpener(c), ...(c.sections || c.protocols || []).filter((x) => DOC[x.id]).map((x) => (DOC[x.id].kind === 'section' ? sectionUnit(x.id) : protocolUnit(x.id)))];
const POOL = 3; const loading = [];
const startLoad = (i) => { if (i < CH.length && !loading[i]) loading[i] = load(`ch-${String(CH[i].chapter).padStart(2, '0')}`, chapterUnits(CH[i])); };
for (let i = 0; i < POOL; i++) startLoad(i);
for (let i = 0; i < CH.length; i++) {
  const c = CH[i]; const pg = await loading[i];
  const blank = next % 2 === 0; // chapter openers start on a right-hand (odd) page
  const n = await pg.evaluate(([s, b]) => finish(s, b, {}), [next, blank]);
  const info = await pg.evaluate(() => collect());
  const pdf = path.join(TMP, `ch-${String(c.chapter).padStart(2, '0')}.pdf`);
  await pg.pdf({ path: pdf, printBackground: true, preferCSSPageSize: true, timeout: 0 });
  await pg.close(); loading[i] = null; startLoad(i + POOL);
  parts.push({ name: `ch-${c.chapter}`, file: pdf, start: next, n, ...info });
  for (const [k, [pi]] of Object.entries(info.anchors)) map[k] = next + pi;
  log(`chapter ${c.chapter}: pages ${next}–${next + n - 1}${info.over.length ? `, OVERFLOW on ${info.over.map((x) => next + x).join(',')}` : ''}`);
  next += n;
}

// end matter (needs every protocol's page), then the front matter again with real page numbers
const q = await questionUnit(browser);
const endUnits = [condUnit(), q.unit, pregUnit(), azUnit(), kalmeaPage()];
const probeEnd = await load('end', endUnits); const endN = await probeEnd.evaluate(([s, m]) => finish(s, false, m), [next, map]);
const endAnchors = await probeEnd.evaluate(() => collect().anchors); await probeEnd.close();
for (const [k, [pi]] of Object.entries(endAnchors)) map[k] = next + pi;
const end = await render('end', endUnits, next, map);
if (end.n !== endN) throw new Error('end matter page count changed');
const front = await render('front', frontDoc(), FRONT_START, map);
if (front.n !== frontN) throw new Error(`front matter length changed (${frontN} -> ${front.n})`);
for (const [k, [pi]] of Object.entries(front.anchors)) map[k] = FRONT_START + pi;
await browser.close();
const all = [front, ...parts, end];

// overflow + unresolved link report
const over = all.flatMap((p) => p.over.map((i) => p.start + i));
const unresolved = [...new Set(all.flatMap((p) => p.links.map((l) => l[5])).filter((k) => !(k in map)))];
// outline
const outline = [
  { title: 'איך להשתמש בספר', key: 'howto' }, { title: 'מאיפה מתחילים', key: 'start' }, { title: 'על הספר הזה', key: 'disclaimer' }, { title: 'תוכן העניינים', key: 'toc' },
  ...CH.map((c) => ({ title: `פרק ${c.chapter}: ${c.title}`, key: `ch-${c.chapter}`, kids: (c.sections || c.protocols || []).filter((x) => DOC[x.id]).map((x) => ({ title: `${DOC[x.id].number} ${DOC[x.id].title}`, key: x.id })) })),
  { title: 'לפי מה שרואים על העור', key: 'index-cond' }, { title: 'שאלות שלקוחות שואלות', key: 'index-q' }, { title: 'טבלת הריון', key: 'index-preg' }, { title: 'מפתח א–ת', key: 'index-az' },
];
const manifest = { out: path.join(OUT, 'book.pdf'), cover: path.join(OUT, 'cover.pdf'), title: 'התנ״ך של הקוסמטיקאית: מהאבחון ועד התוצאה', parts: all.map(({ file, start, n, links, pw, ph }) => ({ file, start, n, links, pw, ph })), map, outline };
writeFileSync(path.join(TMP, 'manifest.json'), JSON.stringify(manifest));
log('merging, links and bookmarks (book_pdf.py)');
execFileSync('python3', [path.join(DIR, 'book_pdf.py'), path.join(TMP, 'manifest.json')], { stdio: 'inherit' });
const total = 1 + all.reduce((s, p) => s + p.n, 0);
log(`out/book.pdf: ${total} pages · links ${all.reduce((s, p) => s + p.links.length, 0)} · questions ${q.kept}`);
if (missing.length) console.warn(`skipped ${missing.length} missing protocol file(s), listed above`);
if (over.length) console.error(`overflowing pages: ${over.join(', ')}`); else log('no overflowing pages');
if (unresolved.length) console.error(`links without a target: ${unresolved.join(', ')}`);
// the printable cards file (one card per A4 page), same card source as the book
log('cards.pdf (gen_cards.mjs --pdf)');
execFileSync('node', [path.join(DIR, 'gen_cards.mjs'), '--pdf'], { stdio: 'inherit' });
if (tellErrors.length) { console.error(`writing rules broken in book copy:\n  ${tellErrors.join('\n  ')}`); process.exitCode = 1; }
