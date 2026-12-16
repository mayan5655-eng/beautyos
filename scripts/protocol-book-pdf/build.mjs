// scripts/protocol-book-pdf/build.mjs
//
// Builds the three base PDFs of "512 פרוטוקולים" (Hebrew, Arabic, English) from the same data the app reads
// (data/protocol-book, lib/protocolBook/index.json), so the PDF never drifts from the screen. Cover, table of contents with page
// numbers and clickable entries, one protocol per page start. Page numbers and the buyer's stamp are NOT printed here: the
// download route (app/api/protocol-book/pdf) draws both on every copy (lib/protocolBookPdf.ts), so the base files are never handed
// out as they are and are kept outside public/ (data/protocol-book-pdf/).
//
// Two passes per language: Chromium cannot tell where a protocol landed, so pass 1 prints with "000" in the table of contents and
// reads each protocol's page from the PDF's named destinations (the TOC links); pass 2 prints the real numbers. The numbers have
// the same width as the placeholder, so the layout does not move; the script checks that the pages did not move either.
//
//   node scripts/protocol-book-pdf/build.mjs [he|ar|en ...]
//   PLAYWRIGHT_MODULE=<path to playwright/index.mjs> when playwright is not installed in this repo.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFRef, PDFString, PDFHexString } from 'pdf-lib';
import { bookHtml } from '../../lib/protocolBook.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : 'playwright');
const INDEX = JSON.parse(readFileSync(path.join(ROOT, 'lib/protocolBook/index.json'), 'utf8'));
const FORMS = JSON.parse(readFileSync(path.join(ROOT, 'data/protocol-book/forms.json'), 'utf8'));
const OUT = path.join(ROOT, 'data/protocol-book-pdf');
// Inline (data:) fonts: the page is set with setContent (about:blank), which may not load file:// URLs.
const FONT = (f) => `data:font/ttf;base64,${readFileSync(path.join(ROOT, 'public/design-fonts', f)).toString('base64')}`;

// Same headings as the screen (app/ProtocolBook512.jsx EDITION_AR / EDITION_EN).
const L10N = {
  ar: { 'מחמיר': 'متشدّد', 'רגיל': 'عادي', 'פחות מחמיר': 'أقل تشدّداً', 'פרוטוקול': 'بروتوكول', 'מה זה ולמה זה עובד': 'ما هو ولماذا يعمل', 'למי זה מתאים': 'لمن يناسب', 'מתי לא לטפל (התוויות נגד)': 'متى لا نعالج (موانع الاستعمال)', 'מטפלים, אבל בהתאמה': 'نعالج، لكن مع ملاءمة', 'התאמה: מחמיר או פחות מחמיר': 'الملاءمة: متشدّد أو أقل تشدّداً', 'הכנה לפני הטיפול': 'التحضير قبل العلاج', 'ציוד': 'المعدّات', 'שלבי הטיפול': 'مراحل العلاج', 'בדיקה:': 'فحص:', 'עוצרים אם:': 'نتوقف إذا:', 'הנחיות ללקוחה אחרי הטיפול': 'تعليمات للزبونة بعد العلاج', 'מתי לפנות לרופא': 'متى نحيل إلى الطبيب', 'סדרה והתקדמות': 'السلسلة والتقدّم', 'טעויות נפוצות': 'أخطاء شائعة', 'מה אומרים ללקוחה': 'ماذا نقول للزبونة', 'טיפ מקצועי': 'نصيحة مهنية', 'מילון המונחים': 'قاموس المصطلحات', 'עוצמות וזמנים מדויקים תמיד לפי היצרן וההסמכה שלך.': 'الشدّة والأوقات الدقيقة دائماً حسب تعليمات الشركة المصنّعة وتأهيلك.' },
  en: { 'מחמיר': 'Stricter', 'רגיל': 'Standard', 'פחות מחמיר': 'Less strict', 'פרוטוקול': 'Protocol', 'מה זה ולמה זה עובד': 'What it is and why it works', 'למי זה מתאים': 'Who it suits', 'מתי לא לטפל (התוויות נגד)': 'When not to treat (contraindications)', 'מטפלים, אבל בהתאמה': 'Treat, but adapted', 'התאמה: מחמיר או פחות מחמיר': 'Adjusting: stricter or less strict', 'הכנה לפני הטיפול': 'Before the treatment', 'ציוד': 'Equipment', 'שלבי הטיפול': 'Treatment steps', 'בדיקה:': 'Check:', 'עוצרים אם:': 'Stop if:', 'הנחיות ללקוחה אחרי הטיפול': 'Aftercare for the client', 'מתי לפנות לרופא': 'When to refer to a doctor', 'סדרה והתקדמות': 'Series and progress', 'טעויות נפוצות': 'Common mistakes', 'מה אומרים ללקוחה': 'What to say to the client', 'טיפ מקצועי': 'Professional tip', 'מילון המונחים': 'Glossary', 'עוצמות וזמנים מדויקים תמיד לפי היצרן וההסמכה שלך.': 'Exact settings and times always follow the manufacturer and your training.' },
};
const COVER = {
  he: { kicker: 'ספר הפרוטוקולים של Kalmea', title: '512 פרוטוקולים', sub: 'לא רק מה יש בקרם, אלא מה עושים בטיפול. שלב אחרי שלב, מהאבחון ועד התוצאה.', toc: 'תוכן העניינים', chapter: 'פרק', note: 'עותק אישי. אין להעביר או לשתף.' },
  ar: { kicker: 'كتاب البروتوكولات من Kalmea', title: '512 بروتوكول', sub: 'مش بس شو في بالكريم، كمان شو تعملي بالعلاج. خطوة بخطوة، من التشخيص للنتيجة.', toc: 'المحتويات', chapter: 'الفصل', note: 'نسخة شخصية. يُمنع نقلها أو مشاركتها.' },
  en: { kicker: 'The Kalmea protocol book', title: '512 protocols', sub: 'Not just what is in the cream, but what you do in the treatment. Step by step, from assessment to result.', toc: 'Contents', chapter: 'Chapter', note: 'Personal copy. Do not forward or share.' },
};

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function protocolHtml(id, lang) {
  let ed = lang, raw;
  try { raw = readFileSync(path.join(ROOT, 'data/protocol-book', lang, `${id}.json`), 'utf8'); } catch { ed = 'he'; raw = readFileSync(path.join(ROOT, 'data/protocol-book/he', `${id}.json`), 'utf8'); }
  const p = JSON.parse(raw);
  const h = (s) => bookHtml(s, (fid) => (FORMS[fid] && (FORMS[fid][ed] || FORMS[fid].he)) || fid);
  const L = (he) => (L10N[ed] && L10N[ed][he]) || he;
  const H = (t) => `<h3>${esc(t)}</h3>`;
  const why = (s) => (s ? `<p class="why">${h(s)}</p>` : '');
  const list = (a) => (Array.isArray(a) && a.length ? `<ul>${a.map((x) => `<li>${h(x)}</li>`).join('')}</ul>` : '');
  const pairs = (rows) => (Array.isArray(rows) && rows.length ? `<div class="pairs">${rows.map((r) => `<div class="pair"><b>${h(r[0])}</b><span>${h(r[1])}</span></div>`).join('')}</div>` : '');
  const cols = [['s', L('מחמיר')], ['m', L('רגיל')], ['r', L('פחות מחמיר')]];
  let o = `<article id="p-${id}" dir="${ed === 'en' ? 'ltr' : 'rtl'}" lang="${ed}" class="protocol">`;
  o += `<p class="num">${esc(L('פרוטוקול'))} ${esc(p.number)}</p><h2>${esc(p.title)}</h2>`;
  if (p.subtitle) o += `<p class="sub">${h(p.subtitle)}</p>`;
  if (Array.isArray(p.glance) && p.glance.length) o += `<div class="glance">${p.glance.map((g) => `<div><small>${esc(g[0])}</small><b>${h(g[1])}</b></div>`).join('')}</div>`;
  if (p.what) o += H(L('מה זה ולמה זה עובד')) + `<p>${h(p.what.text)}</p>` + why(p.what.why);
  if (p.suits?.length) o += H(L('למי זה מתאים')) + list(p.suits);
  if (p.contra) {
    o += H(L('מתי לא לטפל (התוויות נגד)')) + list(p.contra.items) + why(p.contra.why);
    if (p.contra.adapt?.length) o += `<p class="lbl">${esc(L('מטפלים, אבל בהתאמה'))}</p>` + list(p.contra.adapt);
  }
  if (p.adjust) {
    o += H(L('התאמה: מחמיר או פחות מחמיר'));
    if (p.adjust.intro) o += `<p>${h(p.adjust.intro)}</p>`;
    if (p.adjust.who) for (const [k, label] of cols) if (p.adjust.who[k]) o += `<p class="small"><b>${esc(label)}:</b> ${h(p.adjust.who[k])}</p>`;
    if (Array.isArray(p.adjust.rows) && p.adjust.rows.length) {
      o += `<table><thead><tr>${['', ...cols.map((c) => c[1])].map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>`;
      o += p.adjust.rows.map((r) => `<tr>${r.map((c, j) => `<td class="${j ? '' : 'k'}">${h(c)}</td>`).join('')}</tr>`).join('');
      o += '</tbody></table>';
    }
    o += why(p.adjust.why);
  }
  if (p.prep) o += H(L('הכנה לפני הטיפול')) + pairs(p.prep.cards) + why(p.prep.why);
  if (p.equipment?.length) o += H(L('ציוד')) + list(p.equipment);
  if (p.steps?.length) {
    o += H(L('שלבי הטיפול')) + '<ol class="steps">';
    p.steps.forEach((s, i) => {
      o += `<li><p class="st">${i + 1}. ${h(s.title)}</p><p>${h(s.text)}</p>`;
      if (s.check) o += `<p class="small"><b>${esc(L('בדיקה:'))}</b> ${h(s.check)}</p>`;
      if (s.stop) o += `<p class="small stop"><b>${esc(L('עוצרים אם:'))}</b> ${h(s.stop)}</p>`;
      o += why(s.why) + '</li>';
    });
    o += '</ol>';
  }
  if (p.after) o += H(L('הנחיות ללקוחה אחרי הטיפול')) + list(p.after.items) + why(p.after.why);
  if (p.doctor) o += H(L('מתי לפנות לרופא')) + `<p>${h(p.doctor)}</p>`;
  if (p.series) o += H(L('סדרה והתקדמות')) + pairs(p.series.cards) + why(p.series.why);
  if (p.mistakes?.length) o += H(L('טעויות נפוצות')) + pairs(p.mistakes);
  if (p.say?.length) o += H(L('מה אומרים ללקוחה')) + pairs(p.say);
  if (p.tip) o += H(L('טיפ מקצועי')) + `<p>${h(p.tip)}</p>`;
  if (p.glossary?.length) o += H(L('מילון המונחים')) + pairs(p.glossary);
  o += `<p class="fine">${esc(L('עוצמות וזמנים מדויקים תמיד לפי היצרן וההסמכה שלך.'))}</p></article>`;
  return o;
}

const CSS = (lang) => `
@font-face { font-family: Frank; src: url(${FONT('FrankRuhlLibre-700.ttf')}); font-weight: 700; }
@font-face { font-family: Frank; src: url(${FONT('FrankRuhlLibre-900.ttf')}); font-weight: 900; }
@font-face { font-family: Assist; src: url(${FONT('Assistant-400.ttf')}); font-weight: 400; }
@font-face { font-family: Assist; src: url(${FONT('Assistant-700.ttf')}); font-weight: 700; }
@page { size: A4; margin: 16mm 15mm 20mm 15mm; }
@page cover { margin: 0; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; color: #1f3a30; font: 10.5pt/1.62 ${lang === 'ar' ? "'Segoe UI', Tahoma, Arial" : 'Assist, Arial'}, sans-serif; }
h1, h2, h3, .serif { font-family: ${lang === 'ar' ? "'Segoe UI', Tahoma, Arial" : 'Frank, serif'}; }
.cover { page: cover; height: 297mm; background: #fbf8f1; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; padding: 30mm 22mm; break-after: page; }
.cover .line { width: 34mm; height: 1.2mm; background: #c2a06b; border-radius: 1mm; margin-bottom: 10mm; }
.cover .kicker { font-size: 13pt; font-weight: 700; color: #5d6b63; margin: 0 0 6mm; }
.cover h1 { font-size: 46pt; font-weight: 900; line-height: 1.1; margin: 0 0 8mm; }
.cover .sub { font-size: 14pt; max-width: 140mm; margin: 0 0 16mm; color: #33493f; }
.cover .tag { background: #e9a9a1; border-radius: 4mm; padding: 4mm 9mm; font-size: 14pt; font-weight: 700; }
.cover .brand { margin-top: auto; font-family: Frank, serif; font-size: 20pt; font-weight: 700; letter-spacing: .5pt; }
.cover .note { font-size: 9pt; color: #5d6b63; margin-top: 3mm; }
.toc { break-after: page; }
.toc h1 { font-size: 24pt; margin: 0 0 6mm; }
.toc .ch { break-inside: avoid; margin: 5mm 0 1.5mm; font-weight: 700; font-size: 11.5pt; border-bottom: .3mm solid #c2a06b; padding-bottom: 1mm; }
.toc a { display: flex; gap: 2mm; color: inherit; text-decoration: none; font-size: 9.5pt; line-height: 1.5; }
.toc .t { flex: 1; overflow: hidden; white-space: nowrap; }
.toc .t::after { content: " .................................................................................................................................................................."; color: #b9b2a3; }
.toc .pg { font-variant-numeric: tabular-nums; min-width: 9mm; text-align: end; font-family: Assist, Arial, sans-serif; }
.toc .n { min-width: 10mm; color: #5d6b63; font-variant-numeric: tabular-nums; }
.chapter { break-before: page; padding-top: 60mm; text-align: center; }
.chapter p { font-size: 13pt; color: #5d6b63; margin: 0 0 4mm; }
.chapter h1 { font-size: 30pt; margin: 0; }
.chapter .line { width: 30mm; height: 1mm; background: #c2a06b; margin: 8mm auto 0; }
.protocol { break-before: page; text-align: start; }
.protocol .num { color: #5d6b63; font-size: 9.5pt; margin: 0 0 1mm; }
.protocol h2 { font-size: 20pt; line-height: 1.25; margin: 0 0 3mm; }
.protocol .sub { color: #33493f; margin: 0 0 3mm; }
.protocol h3 { font-size: 13pt; margin: 6mm 0 2mm; break-after: avoid; }
.protocol p { margin: 0 0 1.6mm; }
.protocol ul { margin: 0; padding-inline-start: 6mm; }
.protocol li { margin-bottom: 1mm; }
.glance { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2mm; margin: 3mm 0; }
.glance div { background: #f3eee4; border-radius: 2mm; padding: 2mm 3mm; break-inside: avoid; }
.glance small { display: block; color: #5d6b63; font-size: 8.5pt; }
.glance b { font-size: 9.5pt; }
.why { background: #f3eee4; border-radius: 2mm; padding: 2mm 3mm; font-size: 9.5pt; color: #33493f; margin-top: 2mm !important; }
.pairs { display: grid; grid-template-columns: 1fr 1fr; gap: 2mm; }
.pair { border: .3mm solid #e3dccd; border-radius: 2mm; padding: 2mm 3mm; break-inside: avoid; font-size: 9.5pt; }
.pair b { display: block; }
.small { font-size: 9.5pt; }
.stop { color: #9b3b33; }
.lbl { font-weight: 700; margin-top: 3mm !important; }
table { width: 100%; border-collapse: collapse; font-size: 9pt; margin: 2mm 0; }
th { background: #f3eee4; text-align: start; padding: 1.5mm 2mm; }
td { border-bottom: .3mm solid #e3dccd; padding: 1.5mm 2mm; vertical-align: top; }
td.k { font-weight: 700; }
.steps { list-style: none; margin: 0; padding: 0; }
.steps li { border: .3mm solid #e3dccd; border-radius: 2.5mm; padding: 2.5mm 3.5mm; margin-bottom: 2.5mm; break-inside: avoid; }
.st { font-weight: 700; }
.pb-term { font-weight: 700; }
.pb-form { font-weight: 700; text-decoration: underline; text-decoration-color: #c2a06b; }
.fine { font-size: 8.5pt; color: #5d6b63; margin-top: 5mm !important; }
`;

function documentHtml(lang, pages) {
  const C = COVER[lang];
  const chName = (c) => c[lang] || c.he;
  const pg = (id) => (pages ? String(pages[id]).padStart(3, ' ') : '000');
  let toc = `<section class="toc" dir="${lang === 'en' ? 'ltr' : 'rtl'}"><h1>${esc(C.toc)}</h1>`;
  let body = '';
  for (const ch of INDEX.chapters) {
    const items = INDEX.protocols.filter((p) => p.ch === ch.n);
    if (!items.length) continue;
    toc += `<div class="ch"><a href="#c-${ch.n}"><span class="t">${esc(C.chapter)} ${ch.n}: ${esc(chName(ch))}</span><span class="pg">${pg('c-' + ch.n)}</span></a></div>`;
    for (const it of items) toc += `<a href="#p-${it.id}"><span class="n">${esc(it.n)}</span><span class="t">${esc(it[lang] || it.he)}</span><span class="pg">${pg('p-' + it.id)}</span></a>`;
    body += `<section class="chapter" id="c-${ch.n}" dir="${lang === 'en' ? 'ltr' : 'rtl'}"><p>${esc(C.chapter)} ${ch.n}</p><h1>${esc(chName(ch))}</h1><div class="line"></div></section>`;
    for (const it of items) body += protocolHtml(it.id, lang);
  }
  toc += '</section>';
  const cover = `<section class="cover"><div class="line"></div><p class="kicker">${esc(C.kicker)}</p><h1>${esc(C.title)}</h1><p class="sub">${esc(C.sub)}</p><div class="brand">Kalmea</div><p class="note">${esc(C.note)}</p></section>`;
  return `<!doctype html><html lang="${lang}" dir="${lang === 'en' ? 'ltr' : 'rtl'}"><head><meta charset="utf-8"><style>${CSS(lang)}</style></head><body>${cover}${toc}${body}</body></html>`;
}

/** Named destination -> 1-based page number, from the PDF Chromium printed. */
async function destPages(bytes) {
  const doc = await PDFDocument.load(bytes);
  const pageIndex = new Map(doc.getPages().map((p, i) => [p.ref.toString(), i + 1]));
  const out = {};
  const ctx = doc.context;
  const deref = (o) => (o instanceof PDFRef ? ctx.lookup(o) : o);
  const name = (o) => (o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : String(o));
  const walk = (node) => {
    node = deref(node);
    const names = deref(node.get(PDFName.of('Names')));
    if (names instanceof PDFArray) for (let i = 0; i < names.size(); i += 2) {
      let d = deref(names.get(i + 1));
      if (d instanceof PDFDict) d = deref(d.get(PDFName.of('D')));
      if (d instanceof PDFArray) out[name(names.get(i))] = pageIndex.get(d.get(0).toString());
    }
    const kids = deref(node.get(PDFName.of('Kids')));
    if (kids instanceof PDFArray) for (let i = 0; i < kids.size(); i++) walk(kids.get(i));
  };
  const cat = doc.catalog;
  const namesDict = deref(cat.get(PDFName.of('Names')));
  const dests = namesDict ? deref(namesDict.get(PDFName.of('Dests'))) : deref(cat.get(PDFName.of('Dests')));
  if (dests instanceof PDFDict && dests.get(PDFName.of('Names')) || dests?.get?.(PDFName.of('Kids'))) walk(dests);
  else if (dests instanceof PDFDict) for (const [k, v] of dests.entries()) { const d = deref(v); const arr = d instanceof PDFDict ? deref(d.get(PDFName.of('D'))) : d; if (arr instanceof PDFArray) out[k.decodeText ? k.decodeText() : k.toString().slice(1)] = pageIndex.get(arr.get(0).toString()); }
  return { out, count: doc.getPageCount() };
}

const langs = process.argv.slice(2).length ? process.argv.slice(2) : ['he', 'ar', 'en'];
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  for (const lang of langs) {
    const t0 = Date.now();
    const page = await browser.newPage();
    const print = async (pages) => {
      await page.setContent(documentHtml(lang, pages), { waitUntil: 'load', timeout: 600000 });
      await page.evaluate(() => document.fonts.ready);
      return page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true, timeout: 0 });
    };
    const first = await destPages(await print(null));
    const ids = Object.keys(first.out);
    const want = INDEX.protocols.length + INDEX.chapters.filter((c) => INDEX.protocols.some((p) => p.ch === c.n)).length;
    if (ids.length !== want) throw new Error(`${lang}: ${ids.length} destinations, expected ${want}`);
    const pdf = await print(first.out);
    const second = await destPages(pdf);
    const moved = ids.filter((k) => second.out[k] !== first.out[k]);
    if (moved.length) throw new Error(`${lang}: ${moved.length} entries moved between passes (${moved.slice(0, 3).join(', ')})`);
    // Metadata: title in the book's language, Kalmea as author; the stamp step adds who it was made for.
    const doc = await PDFDocument.load(pdf);
    doc.setTitle(COVER[lang].title); doc.setAuthor('Kalmea'); doc.setCreator('Kalmea'); doc.setProducer('Kalmea'); doc.setLanguage(lang);
    const bytes = await doc.save({ useObjectStreams: true });
    writeFileSync(path.join(OUT, `book-${lang}.pdf`), bytes);
    console.log(`${lang}: ${second.count} pages, ${(bytes.length / 1048576).toFixed(1)} MB, ${Math.round((Date.now() - t0) / 1000)}s`);
    await page.close();
  }
} finally { await browser.close(); }
