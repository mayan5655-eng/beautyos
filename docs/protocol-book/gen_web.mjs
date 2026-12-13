// Web edition of the protocol book: a static folder (out/web) that works on any phone.
// Search -> full protocol page, plus finder, forms, client sheets and the in-the-room moments.
// No server, no database, no accounts. One shared access code per edition (stops casual sharing only:
// anyone can read the page source, the same as anyone can forward the PDF).
// Not published anywhere by this script. Publishing is the owner's decision.
// Usage: WEB_CODE=<code> node gen_web.mjs   (run render.mjs, gen_finder.py, gen_ask.mjs, gen_handouts.mjs first)
import { readFileSync, writeFileSync, readdirSync, mkdirSync, copyFileSync, cpSync, rmSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { cardHtml, CARD_CSS, CARD_CSS_EN } from './card_lib.mjs';
import { FORM_NAMES } from './strings-en.mjs';
import { flipPage } from './web-api/flip_page.mjs';
import { salesPage } from './web-api/sales_page.mjs';
process.env.PB_LIB = '1'; // render.mjs as a library: no CLI run
// UK English edition (LANG_ED=en): the same site, left to right, built from out/en and protocols-en / foundations-en into out/web-en.
// T(hebrew, english) picks the wording; without LANG_ED=en every T() returns the Hebrew text, so the Hebrew build is byte-identical.
const EN = process.env.LANG_ED === 'en';
const T = (he, en) => (EN ? en : he);
// the Hebrew CSS written for right to left, mirrored for the English edition (identity in the Hebrew build)
const LTR = css => (EN ? css.replace(/border-right/g, 'border-left').replace('inset -10px', 'inset 10px').replace('linear-gradient(to left', 'linear-gradient(to right')
  .replace('.pnext a.nx{text-align:left}', '.pnext a.nx{text-align:right}').replace('.see a{display:inline-block;margin:4px 0 0 6px', '.see a{display:inline-block;margin:4px 6px 0 0') : css);
const { bidi, FORMS } = await import('./render.mjs');
const DIR = path.dirname(decodeURIComponent(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1'));
const OUT = path.join(DIR, 'out'), WEB = path.join(OUT, EN ? 'web-en' : 'web');
const SRC = EN ? path.join(OUT, 'en') : OUT; // the rendered pages and the finder / forms / handouts / search page of this language
const PDIR = EN ? 'protocols-en' : 'protocols', FDIR = EN ? 'foundations-en' : 'foundations';
if (EN && !existsSync(SRC)) throw new Error('run `LANG_ED=en node render.mjs` first (out/en is missing)');
rmSync(WEB, { recursive: true, force: true }); mkdirSync(WEB, { recursive: true });
const CODE = (process.env.WEB_CODE || 'kalmea').trim().toLowerCase();
const fnv = s => { let h = 0x811c9dc5; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
const HASH = fnv(CODE);
// selling on (Hebrew only): personal codes from Grow + a price. Off: no sales page, no /api, the shared-code gate as before
const PRICE = existsSync(path.join(DIR, 'price.json')) ? JSON.parse(readFileSync(path.join(DIR, 'price.json'), 'utf8')) : {};
const PB_PRICE = Number(process.env.PB_PRICE || PRICE.price || 0), PB_PRICE_WAS = Number(process.env.PB_PRICE_WAS || 0); // a crossed-out 'regular price' only once it was really charged (lawyer Q17), so not from price.json
const PC = !EN && process.env.PB_PERSONAL_CODES === '1' && PB_PRICE > 0;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const clean = s => String(s ?? '').replace(/<[^>]+>/g, '').replace(/\[\[(.+?)\]\]/g, '$1').trim();

// shared head bits: gate, home-screen icon, no indexing, offline cache
// storage keys: the English edition lives at /en/ on the same origin as the Hebrew one, so every key and cache name differs
const K = { unlock: T('pb-unlock', 'pb-unlock-en'), recent: T('pb-recent', 'pb-en-recent'), fav: T('pb-fav', 'pb-en-fav'), offline: T('pb-offline', 'pb-en-offline'), cache: T('pb-', 'pbe-') };
const GATE = PC ? '<script>window.PB_PERSONAL=true</script><script src="unlock.js"></script>' : `<script>(function(){var ok=false;try{ok=localStorage.getItem('${K.unlock}')===${JSON.stringify(HASH)}}catch(e){}
if(!ok&&!/(^|\\/)(index\\.html)?$/.test(location.pathname))location.replace('index.html');
if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'))navigator.serviceWorker.register('sw.js');})()</script>`;
// the book's address, for the link preview picture (WhatsApp and others need a full address)
const SITE = (process.env.BOOK_SITE || 'https://book.kalmea.app/').trim();
// flipbook reader: shown only when the page pictures are uploaded (flip-base.txt, written by upload_flip.mjs) or FLIP_BASE is set
// (the English edition has no page pictures and no PDF yet, so it shows no flipbook and no PDF link)
const FLIP_BASE = EN ? '' : (process.env.FLIP_BASE ?? (existsSync(path.join(DIR, 'flip-base.txt')) ? readFileSync(path.join(DIR, 'flip-base.txt'), 'utf8') : '')).trim();
const BOOK_PAGES = !EN && existsSync(path.join(OUT, 'book-pages.json')) ? JSON.parse(readFileSync(path.join(OUT, 'book-pages.json'), 'utf8')) : {};
const FLIP = !!(FLIP_BASE && BOOK_PAGES.toc);
const BOOK_NAME = T('התנ״ך של הקוסמטיקאית', 'The Beauty Therapist’s Protocol Book');
const HEAD = `<meta name="robots" content="noindex,nofollow"><link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon-192.png"><link rel="icon" type="image/png" href="icon-192.png"><meta property="og:title" content="${BOOK_NAME}"><meta property="og:description" content="${T('ספר הפרוטוקולים המלא לקוסמטיקאית, מהאבחון ועד התוצאה', 'The full protocol book for beauty therapists, from assessment to results. UK edition for England.')}"><meta property="og:image" content="${SITE}og-book.jpg"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:type" content="website"><meta name="twitter:card" content="summary_large_image"><meta name="theme-color" content="#1F3A30">${GATE}<script src="fx.js"></script>`;
const NAV_CSS = `<style>.pbnav{position:sticky;top:0;z-index:50;display:flex;gap:6px;overflow-x:auto;background:#1F3A30;padding:8px 10px;margin:-22px -16px 14px;scrollbar-width:none}
.pbnav a{flex:none;display:inline-flex;align-items:center;min-height:40px;color:#fff;text-decoration:none;font:600 14px Heebo,sans-serif;padding:0 13px;border-radius:999px;background:rgba(255,255,255,.12)}.pbnav a.on{background:#E9A9A1;color:#1F3A30}
.bar,.box{top:56px}#res{scroll-margin-top:126px}.tip a{color:#2B4A3E;font-weight:700;text-decoration-color:#E9A9A1;text-underline-offset:3px}@media print{.pbnav{display:none}}</style>`;
// (the printable documents centre, docs/index.html, exists in Hebrew only, so the English menu does not show it)
const nav = on => `<nav class="pbnav" aria-label="${T('ניווט', 'Main menu')}">${[...(FLIP ? [['flip.html', 'הספר']] : []), ['index.html', T('חיפוש', 'Search')], ['finder.html', T('מצאי פרוטוקול', 'Find a protocol')], ['moments.html', T('מה עושים כשזה קורה', 'When it happens in the room')], ['forms.html', T('טפסים', 'Forms')], ['handouts.html', T('דפים ללקוחה', 'Client sheets')], ...(EN ? [] : [['docs/index.html', 'מסמכים להדפסה']])]
  .map(([h, t]) => `<a href="${h}"${h === on ? ' class="on"' : ''}>${t}</a>`).join('')}</nav>`;
const fixFont = h => (EN ? h.replace(/url\([^)]*?(Heebo|Assistant|FrankRuhlLibre)\.ttf\)/g, 'url($1.ttf)') : h.replace(/url\([^)]*Heebo\.ttf\)/g, 'url(Heebo.ttf)'));
const inject = (h, on) => fixFont(h).replace('<head>', `<head>${HEAD}`).replace(/<\/style><\/head><body([^>]*)>/, `</style>${NAV_CSS}</head><body$1>${nav(on)}`);

// ---- reader tools on protocol and foundation pages (web edition only) ----
// render.mjs pages leave out the step checks, the stop points, the common mistakes and what to say; the PDF has them.
// They are added here from the protocol JSON, with the same wording as the book (spread_lib.mjs).
// English edition: form links use the translated form titles (forms-en), forms left out of the UK edition show a plain name
const FORMS_EN_TITLE = EN ? Object.fromEntries(readdirSync(path.join(DIR, 'forms-en')).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(path.join(DIR, 'forms-en', f), 'utf8'))).filter(f => !f.hideInEn).map(f => [f.id, f.title])) : {};
const flinkEn = id => FORMS_EN_TITLE[id] ? `<a class="flink" href="forms.html#${id}">${FORMS_EN_TITLE[id]}</a>` : `<span class="flink nf">${FORM_NAMES[id] || 'the form'}</span>`;
const tx = s => bidi(String(s).replace(/\[\[(.+?)\]\]/g, '<span class="t">$1</span>').replace(/\{\{form:([a-z-]+)\}\}/g, (_, id) => EN ? flinkEn(id) : FORMS[id] ? `<a class="flink" href="forms.html#${id}">${FORMS[id].title}</a>` : 'הטופס'));
const SEC = EN ? [['When not to treat (contraindications)', 'contra'], ['Who it suits', 'suits'], ['Treatment steps', 'steps'], ['Aftercare for the client', 'after'], ['When to refer to a doctor', 'doctor'], ['Professional tip', 'tip'], ['Preparation before the treatment', 'prep']]
  : [['מתי לא לטפל (התוויות נגד)', 'contra'], ['למי זה מתאים', 'suits'], ['שלבי הטיפול', 'steps'], ['הנחיות ללקוחה אחרי הטיפול', 'after'], ['מתי לפנות לרופא', 'doctor'], ['טיפ מקצועי', 'tip'], ['הכנה לפני הטיפול', 'prep']];
const STAR = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" fill="var(--sf,none)" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
const READER_CSS = LTR(`<style>
.pbnav{position:static}
.rbar{position:sticky;top:0;z-index:60;background:#FBF8F1;margin:0 -16px 10px;padding:8px 12px 6px;box-shadow:0 1px 0 #DCE4D5}
.rrow{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none}.rrow::-webkit-scrollbar{display:none}
.rbar a,.rbar button{flex:none;display:inline-flex;align-items:center;gap:4px;min-height:38px;font:600 14.5px Heebo,sans-serif;color:#1F3A30;background:#fff;border:1px solid #DCE4D5;border-radius:999px;padding:0 13px;text-decoration:none;cursor:pointer}
.rbar .rstop{background:#FBEDE9;border-color:#E9A9A1;color:#8a2f25}.rbar .rfav[aria-pressed="true"]{--sf:#E9A9A1;background:#FBEDE9}
.snow{display:none;align-items:center;gap:8px;margin-top:6px;font:600 15px Heebo,sans-serif}.snow.on{display:flex}
.snow span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.snow button{min-width:64px;justify-content:center}
[id^="step-"],[id^="stop-"],.card[id],.gl[id]{scroll-margin-top:var(--rb,70px)}
.step p,.step li{font-size:15.5px;line-height:1.65}.step h3{font-size:17px}.card li,.card>p,.card p{font-size:15.5px;line-height:1.6}
.why,.mini,.warn{font-size:14.5px}.sub{font-size:15px}.kick{font-size:13px}.tags span{font-size:13px}dd{font-size:14.5px}.card h2{font-size:18px}
.ck,.sp{font-size:15px;line-height:1.55;border-radius:10px;padding:8px 11px;margin-top:8px}.ck{background:#EEF3EA}.sp{background:#FBEDE9;border-right:4px solid #C0574B}
.ck b,.sp b{margin-inline-end:4px}.sp b{color:#8a2f25}
.mist>div{border-bottom:1px solid #EEF1EA;padding:8px 0}.mist>div:last-child{border:0}.mist p{margin:0;font-size:15px}.mist .x b{color:#8a2f25}.mist .v b{color:#1F3A30}
.say p{margin:6px 0;font-size:15.5px}.say b{display:block;font-size:13px;color:#4d6358}
.gc-route li[data-s]{cursor:pointer}.gc-route li[data-s] span{text-decoration:underline;text-decoration-color:#9FB09A;text-underline-offset:3px}
.flash{animation:fl 2.2s ease-out}@keyframes fl{0%,40%{box-shadow:0 0 0 3px #E9A9A1}100%{box-shadow:0 0 0 3px transparent}}
@media print{.rbar{display:none}}
</style>`);
const READER_JS = `<script>(function(){
var KEY={r:'${K.recent}',f:'${K.fav}'};function get(k){try{return JSON.parse(localStorage.getItem(k)||'[]')}catch(e){return[]}}function put(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
var me={h:location.pathname.split('/').pop(),n:document.body.dataset.num||'',t:document.body.dataset.title||document.title};
put(KEY.r,[me].concat(get(KEY.r).filter(function(x){return x.h!==me.h})).slice(0,12));
var bar=document.querySelector('.rbar'),rb=function(){document.documentElement.style.setProperty('--rb',(bar?bar.offsetHeight+10:70)+'px')};rb();
function go(el){if(!el)return;rb();el.scrollIntoView({behavior:'smooth',block:'start'});el.classList.remove('flash');void el.offsetWidth;el.classList.add('flash')}
document.querySelectorAll('.rbar a[href^="#"]').forEach(function(a){a.addEventListener('click',function(e){e.preventDefault();go(document.getElementById(a.getAttribute('href').slice(1)))})});
document.querySelectorAll('.gc-route li[data-s]').forEach(function(li){li.setAttribute('role','link');li.tabIndex=0;li.onclick=function(){var el=document.getElementById('step-'+li.dataset.s);go(el);if(window.pbFlip)pbFlip(el)}});
var stops=[].slice.call(document.querySelectorAll('.sp[id]')),si=-1,sb=document.querySelector('.rstop');
if(sb)sb.onclick=function(){si=(si+1)%stops.length;go(stops[si]);sb.querySelector('small').textContent=(si+1)+'/'+stops.length};
var fb=document.querySelector('.rfav');if(fb){var on=function(){return get(KEY.f).some(function(x){return x.h===me.h})};var paint=function(){var v=on();fb.setAttribute('aria-pressed',v);fb.querySelector('span').textContent=v?'${T('נשמר', 'Saved')}':'${T('שמירה', 'Save')}'};paint();
 fb.onclick=function(){var l=get(KEY.f).filter(function(x){return x.h!==me.h});if(!on())l.unshift(me);put(KEY.f,l.slice(0,40));paint()}}
var steps=[].slice.call(document.querySelectorAll('.step[id]')),sn=document.querySelector('.snow');
if(sn&&steps.length){var lab=sn.querySelector('span'),cur=-1;var upd=function(){var y=(bar?bar.getBoundingClientRect().bottom:60)+40,c=-1;
 for(var i=0;i<steps.length;i++){if(steps[i].getBoundingClientRect().top<=y)c=i}var card=document.getElementById('steps'),r=card&&card.getBoundingClientRect();
 var inside=r&&r.top<y&&r.bottom>y+60&&c>=0;sn.classList.toggle('on',!!inside);if(inside&&c!==cur){cur=c;lab.textContent='${T('שלב ', 'Step ')}'+(c+1)+'${T(' מתוך ', ' of ')}'+steps.length+': '+steps[c].querySelector('h3').textContent}rb()};
 addEventListener('scroll',upd,{passive:true});upd();
 var turn=function(el){go(el);if(window.pbFlip)pbFlip(el)};sn.querySelector('.prev').onclick=function(){turn(steps[Math.max(0,cur-1)])};sn.querySelector('.next').onclick=function(){turn(steps[Math.min(steps.length-1,cur+1)])}}
if(location.hash){var t=document.getElementById(decodeURIComponent(location.hash.slice(1)));if(t)setTimeout(function(){go(t)},120)}
})()</script>`;
const rbar = (jumps, stops, fav) => `<div class="rbar"><div class="rrow"><a href="index.html" aria-label="${T('חזרה לחיפוש', 'Back to search')}">${T('חיפוש', 'Search')}</a>${jumps.map(([id, l]) => `<a href="#${id}">${l}</a>`).join('')}${stops ? `<button type="button" class="rstop">${T('עוצרים אם', 'Stop if')} <small>${stops}</small></button>` : ''}${fav ? `<button type="button" class="rfav" aria-pressed="false">${STAR}<span>${T('שמירה', 'Save')}</span></button>` : ''}</div>`
  + (fav ? `<div class="snow" aria-live="polite"><button type="button" class="prev">${T('הקודם', 'Previous')}</button><span></span><button type="button" class="next">${T('הבא', 'Next')}</button></div>` : '') + '</div>';
function reader(o, p) {
  for (const [h, id] of SEC) o = o.replace(`<div class="card"><h2>${h}</h2>`, `<div class="card" id="${id}"><h2>${h}</h2>`);
  o = o.replace('<div class="gl"><h2>', '<div class="gl" id="gl"><h2>');
  let nstop = 0;
  p.steps.forEach((st, i) => {
    const n = i + 1, tag = `<div class="step"><span class="n">${n}</span><div><h3>`;
    const at = o.indexOf(tag); if (at < 0) throw new Error(`${p.id}: step ${n} not found`);
    o = o.slice(0, at) + `<div class="step" id="step-${n}"><span class="n">${n}</span><div><h3>` + o.slice(at + tag.length);
    const extra = (st.check ? `<p class="ck"><b>${T('בודקים:', 'Check:')}</b>${tx(st.check)}</p>` : '') + (st.stop ? `<p class="sp" id="stop-${n}"><b>${T('עוצרים אם:', 'Stop if:')}</b>${tx(st.stop)}</p>` : '');
    if (st.stop) nstop++;
    if (extra) { const e = o.indexOf('</p>', at) + 4; o = o.slice(0, e) + extra + o.slice(e); }
  });
  const mist = p.mistakes?.length ? `<div class="card" id="mistakes"><h2>${T('טעויות נפוצות ואיך נמנעים מהן', 'Common mistakes and how to avoid them')}</h2><div class="mist">${p.mistakes.map(m => Array.isArray(m) ? `<div><p class="x"><b>${T('טעות:', 'Mistake:')}</b> ${tx(m[0])}</p><p class="v"><b>${T('במקום:', 'Instead:')}</b> ${tx(m[1])}</p></div>` : `<div><p>${tx(m)}</p></div>`).join('')}</div></div>` : '';
  const say = p.say?.length ? `<div class="card say" id="say"><h2>${T('מה אומרים ללקוחה', 'What to say to the client')}</h2>${p.say.map(([a, b]) => `<p><b>${a}</b>${tx(b)}</p>`).join('')}</div>` : '';
  if (mist || say) { const k = o.indexOf('<div class="card" id="after">'); if (k < 0) throw new Error(`${p.id}: no after card`); o = o.slice(0, k) + mist + say + o.slice(k); }
  // the route on the "at a glance" card jumps to its step
  o = o.replace(/(<div class="gc-route">[\s\S]*?<\/ol>)/, m => m.replace(/<li><i>(\d+)<\/i>/g, '<li data-s="$1"><i>$1</i>'));
  const jumps = [['contra', T('לא מטפלים', 'Do not treat')], ['steps', T('שלבים', 'Steps')], ...(say ? [['say', T('מה אומרים', 'What to say')]] : []), ['after', T('אחרי', 'Aftercare')], ['doctor', T('רופא', 'Doctor')]].filter(([id]) => o.includes(`id="${id}"`));
  o = o.replace('</head>', `${READER_CSS}</head>`).replace(/<body([^>]*)>/, `<body$1 data-num="${p.number}" data-title="${esc(clean(p.title))}">`)
    .replace('</nav>', `</nav>${rbar(jumps, nstop, true)}`).replace('</body>', `${READER_JS}</body>`);
  return o;
}
// foundation pages: section anchors for the search, and the same "recent" list
function foundation(o, f) {
  const fj = path.join(DIR, FDIR, f.replace(/\.html$/, '.json'));
  if (!existsSync(fj)) return o;
  const fd = JSON.parse(readFileSync(fj, 'utf8'));
  (fd.sections || []).forEach((sec, k) => { const h = `<div class="card"><h2>${sec.title}</h2>`; if (o.includes(h)) o = o.replace(h, `<div class="card" id="sec-${k + 1}"><h2>${sec.title}</h2>`); });
  o = o.replace('<div class="gl"><h2>', '<div class="gl" id="gl"><h2>');
  return o.replace('</head>', `${READER_CSS}</head>`).replace(/<body([^>]*)>/, `<body$1 data-num="${fd.number}" data-title="${esc(clean(fd.title))}">`)
    .replace('</nav>', `</nav>${rbar([], 0, false)}`).replace('</body>', `${READER_JS}</body>`);
}

// ---- digital book look for protocol and foundation pages (owner, Dec 2026): a paper page like the printed book,
// running head with the chapter, the book's step cards, and a page footer with the previous and next page. No animation.
const CHAPS = JSON.parse(readFileSync(path.join(DIR, 'chapters.json'), 'utf8'));
const CH_EN = EN ? JSON.parse(readFileSync(path.join(DIR, 'chapter-titles-en.json'), 'utf8')) : {};
const chapOf = num => { const c = CHAPS.find(c => c.chapter === Number(String(num).split('.')[0])); return EN && c ? { ...c, title: CH_EN[c.chapter] || c.title } : c; };
// the English edition leaves out the protocols that are not for therapists (uk_scope.json): only pages that were rendered count
const ORDER = [PDIR, FDIR].flatMap(d => readdirSync(path.join(DIR, d)).filter(f => f.endsWith('.json') && (!EN || existsSync(path.join(SRC, f.replace(/\.json$/, '.html'))))).map(f => {
  const j = JSON.parse(readFileSync(path.join(DIR, d, f), 'utf8')); return { f: f.replace(/\.json$/, '.html'), num: String(j.number), title: clean(j.title) };
})).sort((a, b) => { const x = a.num.split('.').map(Number), y = b.num.split('.').map(Number); return x[0] - y[0] || x[1] - y[1]; });
const BOOK_SKIN = LTR(`<style>
html{background:#E7E1D4}
body{max-width:720px;background:#FBF8F1;padding:22px 26px 28px;min-height:100vh;box-shadow:inset -10px 0 14px -12px rgba(31,58,48,.35),0 0 0 1px #DED6C6,0 10px 40px rgba(31,58,48,.12);
 background-image:linear-gradient(to left,rgba(31,58,48,.06),transparent 18px)}
.pbnav{margin:-22px -26px 0}.rbar{margin:0 -26px 10px;padding-inline:18px}
.rhead{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;border-bottom:1px solid #1F3A30;padding:14px 0 8px;margin:0 0 16px}
.rhead img{height:30px;width:auto}.rhead span{font:500 13px Heebo,sans-serif;color:#4d6358}
.card,.gc{border-radius:4px;box-shadow:none;border:1px solid #E6E0D2}.gc .gc-logo{display:none}
.step{border-radius:4px;padding:12px 12px 10px;margin:0 -4px 10px}#steps .step:nth-of-type(odd){background:#EEF3EA}#steps .step:nth-of-type(even){background:#fff;border:1px solid #E6E0D2}
.ck{background:#fff;border-right:4px solid #2B6A4F;border-radius:3px}.sp{background:#FBEDE9;border-right:4px solid #C0574B;border-radius:3px}
.pfoot{margin:26px -4px 0}.pnext{display:flex;gap:10px}.pnext a{flex:1;min-width:0;display:block;text-decoration:none;color:#1F3A30;background:#fff;border:1px solid #DED6C6;border-radius:4px;padding:10px 12px;font:600 15px/1.35 Heebo,sans-serif}
.pnext a small{display:block;font-weight:500;font-size:12.5px;color:#6b7f74;margin-bottom:2px}.pnext a.nx{text-align:left}
.pbar{display:flex;justify-content:space-between;align-items:center;background:#1F3A30;color:#FBF8F1;border-radius:999px;padding:7px 16px;margin-top:14px;font:500 13px Heebo,sans-serif}.pbar b{font-weight:700}
@media (max-width:520px){body{padding:22px 16px 28px;box-shadow:none;background-image:none}.pbnav{margin:-22px -16px 0}.rbar{margin:0 -16px 10px;padding-inline:12px}}
@media print{.pfoot{display:none}html{background:none}body{box-shadow:none}}
</style>`);
function bookPage(o, num) {
  const c = chapOf(num), k = ORDER.findIndex(x => x.num === String(num));
  const prev = ORDER[k - 1], next = ORDER[k + 1];
  const head = `<div class="rhead"><img src="icon.png" alt="Kalmea"><span>${c ? `${T('פרק', 'Chapter')} ${c.chapter} · ${esc(c.title)}` : ''}</span></div>`;
  const link = (x, cls, lab) => x ? `<a class="${cls}" href="${x.f}"><small>${lab}</small>${x.num} ${esc(x.title)}</a>` : '<span style="flex:1"></span>';
  const bp = FLIP && BOOK_PAGES[ORDER[k] ? ORDER[k].f.slice(0, 5) : ''];
  const inBook = bp ? `<p style="text-align:center;margin:0 0 12px"><a href="flip.html#p=${bp}" style="color:#1F3A30;font-weight:700">לקרוא את הפרוטוקול בספר, עמוד ${bp}</a></p>` : '';
  const foot = `<div class="pfoot">${inBook}<nav class="pnext" aria-label="${T('דפדוף בספר', 'Turn the page')}">${link(prev, 'pv', T('העמוד הקודם', 'Previous page'))}${link(next, 'nx', T('העמוד הבא', 'Next page'))}</nav><div class="pbar"><span>${BOOK_NAME}</span><b>${num}</b></div></div>`;
  if (k < 0) throw new Error(`book order: ${num}`);
  // the head goes right after the top menu; reader() then puts its reading bar above it
  return o.replace('</head>', `${BOOK_SKIN}</head>`).replace('</nav>', `</nav>${head}`).replace(/<\/body>/, `${foot}</body>`);
}
// 1) protocol and foundation pages (phone layout from render.mjs)
let n = 0, nv = 0;
// where the step videos are served from: unset = no videos on the site; 'video/' = copied next to the pages
// video-base.txt holds the R2 public address of the uploaded videos (upload_videos.mjs); the env var overrides it
const VIDEO_BASE = (process.env.VIDEO_BASE ?? (existsSync(path.join(DIR, 'video-base.txt')) ? readFileSync(path.join(DIR, 'video-base.txt'), 'utf8') : '')).trim();
// only pages whose source JSON still exists (out/ can hold stale pages of renamed protocols)
const LIVE = new Set([PDIR, FDIR].flatMap(d => readdirSync(path.join(DIR, d)).filter(f => f.endsWith('.json')).map(f => f.replace(/\.json$/, '.html'))));
// pictures: copied once into img/ (the pages in out/ point at ../images/, which is not part of the site)
const PICS = new Set();
const pic = f => { PICS.add(f); return `img/${f}`; };
const CARD_STYLE = `<style>${EN ? CARD_CSS_EN : CARD_CSS}.gc{margin:0 0 18px}</style>`;
for (const f of readdirSync(SRC).filter(f => LIVE.has(f))) {
  const h = readFileSync(path.join(SRC, f), 'utf8');
  let o = inject(h, '').replace(EN ? /(["(])(?:\.\.\/)+images\/([\w.-]+)/g : /(["(])\.\.\/images\/([\w.-]+)/g, (_, q, x) => q + pic(x));
  // "at a glance" card at the top of every protocol page (card_lib.mjs, the same card as the book's first page)
  const pj = path.join(DIR, PDIR, f.replace(/\.html$/, '.json'));
  if (existsSync(pj)) {
    const pd = JSON.parse(readFileSync(pj, 'utf8'));
    // English: the Hebrew twin picks the photo / drawing (photos.mjs and illmap.mjs match Hebrew titles)
    const twin = EN && existsSync(path.join(DIR, 'protocols', f.replace(/\.html$/, '.json'))) ? JSON.parse(readFileSync(path.join(DIR, 'protocols', f.replace(/\.html$/, '.json')), 'utf8')) : null;
    const card = cardHtml(pd, { img: pic, logo: 'icon.png', foot: T('הפרוטוקול המלא למטה', 'The full protocol is below'), en: EN, twin });
    o = o.replace('</head>', `${CARD_STYLE}</head>`).replace('</nav>', `</nav>${card}`);
    o = reader(bookPage(o, pd.number), pd);
  } else o = foundation(bookPage(o, JSON.parse(readFileSync(path.join(DIR, FDIR, f.replace(/\.html$/, '.json')), 'utf8')).number), f);
  // step video (gen_video.mjs) only when a video host is configured and the file exists: nothing is shown otherwise
  const vid = f.replace(/\.html$/, '.mp4');
  if (!EN && VIDEO_BASE && existsSync(path.join(OUT, 'video', vid))) { // (the step videos are Hebrew: none in the English edition)
    const jpg = vid.replace(/\.mp4$/, '.jpg'), vj = path.join(OUT, 'video', jpg);
    if (!existsSync(vj)) execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-ss', '1.5', '-i', path.join(OUT, 'video', vid), '-frames:v', '1', '-vf', 'scale=480:-1', '-q:v', '4', vj]);
    if (VIDEO_BASE === 'video/') { mkdirSync(path.join(WEB, 'video'), { recursive: true }); for (const x of [vid, jpg]) copyFileSync(path.join(OUT, 'video', x), path.join(WEB, 'video', x)); }
    o = o.replace(/(<div class="tags">.*?<\/div>)/, `$1<div class="stepvid"><video controls playsinline preload="none" poster="${VIDEO_BASE}${jpg}" src="${VIDEO_BASE}${vid}"></video><p>השלבים בסרטון קצר</p></div><style>.stepvid{margin:14px auto 18px;max-width:300px}.stepvid video{width:100%;aspect-ratio:9/16;border-radius:18px;background:#EDF1E9;display:block}.stepvid p{text-align:center;font-size:13px;color:#6b7f76;margin-top:6px}</style>`);
    nv++;
  }
  if (o === fixFont(h).replace('<head>', `<head>${HEAD}`)) throw new Error(`nav not injected: ${f}`);
  writeFileSync(path.join(WEB, f), o); n++;
}
// 2) finder, forms, client sheets
for (const [f, on] of [['finder.html', 'finder.html'], ['forms.html', 'forms.html'], ['handouts.html', 'handouts.html']]) {
  let h = readFileSync(path.join(SRC, f), 'utf8');
  h = fixFont(h).replace(/<head>/i, `<head>${HEAD}`);
  h = /<\/style>\s*<\/head>\s*<body[^>]*>/.test(h) ? h.replace(/(<\/style>)(\s*<\/head>\s*<body[^>]*>)/, `$1${NAV_CSS}$2${nav(on)}`) : h.replace(/<body([^>]*)>/, `<body$1>${NAV_CSS}${nav(on)}`);
  writeFileSync(path.join(WEB, f), h);
}
// 3) in-the-room moments: list page + one page each
const M = JSON.parse(readFileSync(path.join(DIR, T('moments.json', 'moments-en.json')), 'utf8'));
const pageOf = num => { const pre = num.split('.').map(x => String(x).padStart(2, '0')).join('-') + '-'; return [...LIVE].find(f => f.startsWith(pre)); };
const PCSS = LTR(`@font-face{font-family:Heebo;src:url(Heebo.ttf);font-weight:100 900}
:root{--g:#1F3A30;--p:#E9A9A1;--pe:#FBEDE9;--s:#DCE4D5;--c:#FBF8F1;--r:#C0574B}*{box-sizing:border-box}
body{font-family:Heebo,sans-serif;background:var(--c);color:var(--g);margin:0 auto;max-width:640px;padding:22px 16px 40px;font-size:17px;line-height:1.6}
h1{font-size:24px;margin:4px 0}.scene{font-style:italic;color:#3d564b}.card{background:#fff;border:1px solid var(--s);border-radius:16px;padding:12px 16px;margin:12px 0}
.card h2{font-size:17px;margin:0 0 4px}.card ul{margin:0;padding-inline-start:20px}.no{border-right:5px solid var(--r)}.yes{border-right:5px solid var(--g)}.say{background:var(--pe);border:0}
.dec{display:inline-block;font-weight:700;border-radius:10px;padding:4px 14px}.dec.go{background:var(--s)}.dec.adapt{background:var(--pe)}.dec.delay{background:var(--p)}.dec.stop{background:var(--r);color:#fff}
.see a{display:inline-block;margin:4px 0 0 6px;background:var(--s);color:var(--g);border-radius:999px;padding:2px 12px;text-decoration:none;font-weight:600}
.list a{display:block;background:#fff;border:1px solid var(--s);border-radius:14px;padding:12px 14px;margin:8px 0;color:var(--g);text-decoration:none;font-weight:600}.list small{display:block;font-weight:400;color:#6b7f76}`);
const shell = (title, body, on, track) => `<!doctype html><html lang="${T('he', 'en-GB')}" dir="${T('rtl', 'ltr')}"><head>${HEAD}<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${PCSS}</style>${NAV_CSS}</head><body${track ? ` data-num="${T('מה עושים כשזה קורה', 'When it happens in the room')}" data-title="${esc(title)}"` : ''}>${nav(on)}${body}${track ? READER_JS : ''}</body></html>`;
const li = a => `<ul>${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
for (const m of M.moments) {
  const see = m.see.map(r => { const f = pageOf(r); if (!f) throw new Error(`moment ${m.id}: no page for ${r}`); return `<a href="${f}">${r}</a>`; }).join('');
  writeFileSync(path.join(WEB, `m-${m.id}.html`), shell(m.title, `<h1>${esc(m.title)}</h1><p class="scene">${esc(m.scene)}</p>
<div class="card"><h2>${T('מה שואלים', 'What to ask')}</h2>${li(m.ask)}</div><p><span class="dec ${m.decision}">${T('ההחלטה:', 'Decision:')} ${esc(M.decisions[m.decision])}</span></p>
<div class="card yes"><h2>${T('מה עושים היום', 'What to do today')}</h2>${li(m.today)}</div><div class="card no"><h2>${T('מה לא עושים היום', 'What not to do today')}</h2>${li(m.not)}</div>
<div class="card say"><h2>${T('מה אומרים לה', 'What to say to her')}</h2><p>${esc(m.say)}</p></div><div class="card"><h2>${T('מתי היא חוזרת', 'When she comes back')}</h2><p>${esc(m.next)}</p></div>
<p class="see">${T('הפירוט המלא:', 'Full protocols:')} ${see}</p>`, 'moments.html', true));
}
writeFileSync(path.join(WEB, 'moments.html'), shell(M.title, `<h1>${esc(M.title)}</h1><p>${esc(M.intro)}</p><div class="list">${M.moments.map(m => `<a href="m-${m.id}.html">${esc(m.title)}<small>${esc(M.decisions[m.decision])}</small></a>`).join('')}</div>`, 'moments.html'));

const BOOK_CSS = '.book{display:block;margin:4px auto 14px;width:var(--bw,170px);height:auto}';
const BOOK = (w) => `<img class="book" style="--bw:${w}px" src="img/book-3d.webp" alt="${T('כריכת התנ״ך של הקוסמטיקאית', 'Cover of ' + BOOK_NAME)}" width="1094" height="1495" decoding="async">`;
// 4) search home page with the access code
let ask = readFileSync(path.join(SRC, 'ask.html'), 'utf8');
ask = ask.replace(/bonus-moments\.pdf#page=(\d+)/g, (_, p) => `m-${M.moments[Number(p) - 2].id}.html`);
if (/bonus-moments\.pdf/.test(ask)) throw new Error('moment link left');
const LOCK = PC ? `<div id="lock" hidden>${BOOK(210)}<h1>${BOOK_NAME}</h1><p class="sub">כתבי את הקוד האישי שקיבלת אחרי התשלום. צריך לעשות את זה פעם אחת בכל טלפון.</p>
<form class="box" id="lf"><input id="lc" placeholder="הקוד האישי" autocomplete="off" aria-label="הקוד האישי"><button>כניסה</button></form><p id="le" class="none" hidden></p><p class="sub" style="text-align:center"><a href="sales.html" style="color:#1F3A30;font-weight:700">עוד אין לך את הספר? לרכישה</a></p></div>
<script>(function(){if(!(window.PBU&&PBU.unlocked))return;var go=function(){setTimeout(function(){document.getElementById('res').scrollIntoView({behavior:'smooth',block:'start'})},60)};document.getElementById('f').addEventListener('submit',go);document.getElementById('ex').addEventListener('click',go)})()</script>` : `<div id="lock" hidden>${BOOK(210)}<h1>${BOOK_NAME}</h1><p class="sub">${T('כתבי את קוד הכניסה שקיבלת עם הספר. צריך לעשות את זה פעם אחת בכל טלפון.', 'Enter the access code you received with the book. You only need to do this once on each phone.')}</p>
<form class="box" id="lf"><input id="lc" placeholder="${T('קוד הכניסה', 'Access code')}" autocomplete="off" aria-label="${T('קוד הכניסה', 'Access code')}"><button>${T('כניסה', 'Enter')}</button></form><p id="le" class="none" hidden>${T('הקוד לא נכון. בדקי את הקוד במייל שקיבלת עם הספר.', 'That code is not right. Check the email you received with the book.')}</p></div>
<script>(function(){var H=${JSON.stringify(HASH)};var f=function(s){var h=0x811c9dc5;for(var c of s){h^=c.codePointAt(0);h=Math.imul(h,0x01000193)>>>0}return h.toString(36)};
var ok=false;try{ok=localStorage.getItem('${K.unlock}')===H}catch(e){}var app=document.getElementById('app'),lock=document.getElementById('lock');
if(!ok){app.hidden=true;lock.hidden=false;document.querySelector('.pbnav').style.display='none'}
else{var go=function(){setTimeout(function(){document.getElementById('res').scrollIntoView({behavior:'smooth',block:'start'})},60)};document.getElementById('f').addEventListener('submit',go);document.getElementById('ex').addEventListener('click',go)}
document.getElementById('lf').onsubmit=function(e){e.preventDefault();if(f(document.getElementById('lc').value.trim().toLowerCase())===H){try{localStorage.setItem('${K.unlock}',H)}catch(e){}location.reload()}else document.getElementById('le').hidden=false}})()</script>`;
ask = fixFont(ask).replace('<script>', '</div>' + LOCK + '<script>') // the page's only script, before the gate is added to <head>
  .replace('<head>', `<head>${HEAD}`).replace(T('<title>שאלי את הספר</title>', '<title>Ask the book</title>'), `<title>${BOOK_NAME}</title>`)
  .replace(/(<\/style>)(<\/head><body>)/, `$1${NAV_CSS}<style>${BOOK_CSS}</style>$2${nav('index.html')}<div id="app">${FLIP ? `<a href="flip.html" aria-label="פתיחת הספר">${BOOK(150)}</a><p style="text-align:center;margin:-6px 0 14px"><a href="flip.html" style="display:inline-block;background:#1F3A30;color:#fff;text-decoration:none;font-weight:700;padding:10px 22px;border-radius:999px">פתיחת הספר</a></p>` : BOOK(150)}`);
if ((ask.match(/id="lock"/g) || []).length !== 1 || ask.indexOf('id="lock"') < ask.indexOf('<div id="app">')) throw new Error('lock placement');
if (!ask.includes('<div id="app">')) throw new Error('search page layout changed');
ask = ask.replace('<p class="sub">', `<p class="tip">${T('טיפ: בטלפון, "הוספה למסך הבית" בתפריט הדפדפן הופכת את הספר לאייקון, כמו אפליקציה.', 'Tip: on your phone, "Add to Home Screen" in the browser menu turns the book into an icon, like an app.')} <a href="#a2hs" onclick="document.getElementById('a2hs').open=true">${T('איך עושים את זה', 'How to do it')}</a></p><p class="sub">`).replace('</style>', '.tip{font-size:14px;background:#DCE4D5;border-radius:12px;padding:8px 12px;margin:8px 0}</style>');
// files of the site, for "save the whole book on this phone" (the service worker serves them without reception)
mkdirSync(path.join(WEB, 'img'), { recursive: true });
for (const x of PICS) copyFileSync(path.join(DIR, 'images', x), path.join(WEB, 'img', x));
for (const ft of EN ? ['Heebo', 'Assistant', 'FrankRuhlLibre'] : ['Heebo']) copyFileSync(path.join(DIR, `../../public/design-fonts/${ft}.ttf`), path.join(WEB, `${ft}.ttf`));
copyFileSync(path.join(DIR, 'images/logo-kalmea.png'), path.join(WEB, 'icon.png'));
// (the page-turn and cover effects are off, but fx.js carries Hebrew text: the English edition gets English wording)
if (EN) writeFileSync(path.join(WEB, 'fx.js'), readFileSync(path.join(DIR, 'web-api/fx.js'), 'utf8').replace('התנ״ך של הקוסמטיקאית', BOOK_NAME).replace('צליל הדפדוף פועל. הקשה מכבה', 'Page-turn sound is on. Tap to turn off').replace('צליל הדפדוף כבוי. הקשה מפעילה', 'Page-turn sound is off. Tap to turn on'));
else copyFileSync(path.join(DIR, 'web-api/fx.js'), path.join(WEB, 'fx.js'));
execFileSync('python3', ['-I', '-c', 'import sys;from PIL import Image;im=Image.open(sys.argv[1]).convert("RGB");im.thumbnail((480,680));im.save(sys.argv[2],quality=82,optimize=True,progressive=True)', path.join(SRC, 'cover-1.png'), path.join(WEB, 'img/book-cover.jpg')]);
// (English: the cover is out/en/cover-1.png, and the book is mirrored: spine on the left, page block on the right)
execFileSync('python3', ['-I', path.join(DIR, 'mockup.py')], EN ? { env: { ...process.env, PB_OUT: SRC, PB_LTR: '1' } } : undefined);
execFileSync('python3', ['-I', '-c', 'import sys;from PIL import Image;im=Image.open(sys.argv[1]);im.thumbnail((560,800));im.save(sys.argv[2],quality=86,method=6)', path.join(SRC, 'book-3d.png'), path.join(WEB, 'img/book-3d.webp')]);
// home screen icons and the link preview (owner, Dec 2026): the 3D book (mockup.py) on the brand green,
// inside the middle of the square so Android's round mask never cuts it
execFileSync('python3', ['-I', '-c', `import sys
from PIL import Image
bk=Image.open(sys.argv[1]).convert('RGBA')
def put(cw,ch,hh,dx=0):
  im=Image.new('RGBA',(cw,ch),'#1F3A30');h=int(hh);w=int(h*bk.width/bk.height);b=bk.resize((w,h),Image.LANCZOS)
  im.alpha_composite(b,((cw-w)//2+dx,(ch-h)//2));return im.convert('RGB')
for s in (192,512): put(s,s,s*.64).save(sys.argv[2]+'/icon-%d.png'%s)
put(1200,630,560).save(sys.argv[2]+'/og-book.jpg',quality=88)`, path.join(SRC, 'book-3d.png'), WEB]);
if (FLIP) {
  const n = Object.values(BOOK_PAGES).reduce((a, b) => Math.max(a, b), 0);
  const chapters = [['תוכן העניינים', BOOK_PAGES.toc], ...CHAPS.map(c => [`${c.chapter}. ${c.title}`, BOOK_PAGES[`ch-${c.chapter}`]]).filter(x => x[1]), ['מפתחות', BOOK_PAGES['index-cond']]].filter(x => x[1]);
  writeFileSync(path.join(WEB, 'flip.html'), flipPage({ base: FLIP_BASE, pages: n, chapters: chapters.map(([t, p]) => [esc(t), p]), head: HEAD }));
  copyFileSync(path.join(DIR, 'web-api/vendor/page-flip.browser.js'), path.join(WEB, 'page-flip.browser.js'));
  if (existsSync(path.join(OUT, 'flip-links.json'))) copyFileSync(path.join(OUT, 'flip-links.json'), path.join(WEB, 'flip-links.json'));
}
// sales page: only when buying is really on (personal codes + price); otherwise nothing about buying exists on the site
if (PC) {
  // the Grow functions (/api/buy, /api/thanks, /api/notify, /api/check) and the personal-code gate
  cpSync(path.join(DIR, 'web-api/api'), path.join(WEB, 'api'), { recursive: true });
  copyFileSync(path.join(DIR, 'web-api/unlock.js'), path.join(WEB, 'unlock.js'));
  [861, 915, 916].forEach((pg, i) => { const f = path.join(OUT, 'flip', `p-${String(pg).padStart(4, '0')}.webp`); if (existsSync(f)) copyFileSync(f, path.join(WEB, 'img', `sample-${i + 1}.webp`)); });
  writeFileSync(path.join(WEB, 'sales.html'), salesPage({ price: PB_PRICE, was: PB_PRICE_WAS, pages: BOOK_PAGES.kalmea || 0, chapterList: CHAPS.map(c => c.title), protocols: readdirSync(path.join(DIR, 'protocols')).filter(f => f.endsWith('.json')).length,
    foundations: readdirSync(path.join(DIR, 'foundations')).filter(f => f.endsWith('.json')).length, chapters: CHAPS.length, videos: nv, docs: 1037 }));
}
const ALL = ['index.html', 'fx.js', ...(PC ? ['unlock.js'] : []), ...(FLIP ? ['page-flip.browser.js'] : []), 'img/book-cover.jpg', 'img/book-3d.webp', 'manifest.webmanifest', ...readdirSync(WEB).filter(x => /\.(html|ttf|png)$/.test(x)), ...[...PICS].map(x => `img/${x}`)];
const VER = fnv(ALL.join() + fnv(ask) + n);
const MB = Math.round((ALL.filter(x => x !== 'index.html' && existsSync(path.join(WEB, x))).reduce((a, x) => a + statSync(path.join(WEB, x)).size, 0) + Buffer.byteLength(ask)) / 1e6 / 5) * 5;
const PDF_URL = EN ? '' : (process.env.PDF_URL ?? (existsSync(path.join(DIR, 'pdf-url.txt')) ? readFileSync(path.join(DIR, 'pdf-url.txt'), 'utf8') : '')).trim();
const PDF_MB = existsSync(path.join(OUT, 'book.pdf')) ? Math.round(statSync(path.join(OUT, 'book.pdf')).size / 1e6) : 0;
const PDF_LINK = PDF_URL ? `<a class="pdfl" href="${PDF_URL}" download="kalmea-book.pdf" target="_blank" rel="noopener">הורדת כל הספר כקובץ PDF אחד (${PDF_MB}MB)</a>` : '';
const MINE = `<div id="mine"></div><div id="off" hidden><h2>${T('הספר בטלפון, גם בלי אינטרנט', 'The book on your phone, even without internet')}</h2><p id="offt">${T(`אפשר לקרוא אונליין, או להוריד את כל הספר לטלפון פעם אחת, ואז כל פרוטוקול, החיפוש והטפסים נפתחים גם בלי קליטה. ההורדה תופסת בערך ${MB}MB, כדאי לעשות אותה בוויפיי.`, `You can read online, or download the whole book to your phone once. Then every protocol, the search and the forms open even without signal. The download is about ${MB}MB, so do it on wifi.`)}</p>
<p id="offs" class="offs" hidden></p><div class="offp" id="offp" hidden><i></i></div><button type="button" id="offb">${T('הורדת הספר לטלפון לעבודה בלי אינטרנט', 'Download the book to this phone to work offline')}</button><button type="button" id="offr" class="offr" hidden>${T('הסרת ההורדה מהטלפון', 'Remove the download from this phone')}</button>${PDF_LINK}</div>
<details class="a2hs" id="a2hs"><summary>${T('איך שמים את הספר כאייקון במסך הבית', 'How to put the book on your home screen as an icon')}</summary>${T(`<p><b>באייפון (ספארי):</b> מקישים על כפתור השיתוף בתחתית המסך, גוללים ובוחרים "הוספה למסך הבית", ואז "הוספה".</p><p><b>באנדרואיד (כרום):</b> מקישים על שלוש הנקודות למעלה, ובוחרים "הוספה למסך הבית" או "התקנת אפליקציה".</p><p>הספר נפתח מהאייקון במסך מלא, כמו אפליקציה.</p>`, `<p><b>iPhone (Safari):</b> tap the Share button at the bottom of the screen, scroll down and choose "Add to Home Screen", then "Add".</p><p><b>Android (Chrome):</b> tap the three dots at the top, then choose "Add to Home screen" or "Install app".</p><p>The book then opens from the icon in full screen, like an app.</p>`)}</details>`;
const MINE_CSS = `#mine h2,#off h2{font-size:17px;margin:18px 0 6px}#res:not(:empty)~#mine,#res:not(:empty)~#off{display:none}
.ml a{display:flex;gap:10px;align-items:baseline;background:#fff;border:1px solid var(--s);border-radius:14px;padding:11px 14px;margin:6px 0;color:var(--g);text-decoration:none;font-weight:600;line-height:1.35}.ml small{flex:none;color:var(--m);font-weight:500;font-size:13px;min-width:40px}
#off{background:#fff;border:1px solid var(--s);border-radius:16px;padding:4px 16px 14px;margin:18px 0}#off p{font-size:15px;margin:4px 0 10px}#offb{width:100%;padding:12px}
.offs{font-weight:700}.offs.ok{color:var(--g)}.offs.ok:before{content:"";display:inline-block;width:9px;height:9px;border-radius:50%;background:#5c8a6c;margin-inline-end:7px}.offp{height:8px;background:var(--s);border-radius:9px;overflow:hidden;margin:6px 0 10px}.offp i{display:block;height:100%;width:0;background:var(--g);transition:width .2s}
.pdfl{display:block;text-align:center;margin:12px 0 0;padding:11px;border:1.5px solid var(--g);border-radius:999px;color:var(--g);font-weight:700;text-decoration:none}.offr[hidden]{display:none}.offr{display:block;margin:8px auto 0;background:none;color:var(--m);text-decoration:underline;font-weight:500;font-size:15px}.a2hs{background:var(--s);border-radius:14px;padding:10px 14px;margin:0 0 18px}.a2hs summary{font-weight:700;cursor:pointer;min-height:32px}.a2hs p{font-size:15px;margin:6px 0}.okd{border:0;border-radius:18px;padding:22px 20px 16px;max-width:340px;background:#FBF8F1;color:#1F3A30;box-shadow:0 20px 60px rgba(0,0,0,.3)}.okd::backdrop{background:rgba(31,58,48,.45)}.okd h2{margin:0 0 8px;font-size:20px}.okd p{margin:0 0 14px;font-size:15.5px;line-height:1.6}.okd button{width:100%;min-height:46px;border:0;border-radius:999px;background:#1F3A30;color:#fff;font:700 16px Heebo,sans-serif}`;
const MINE_JS = `<script>(function(){function get(k){try{return JSON.parse(localStorage.getItem(k)||'[]')}catch(e){return[]}}
var e=function(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;')};
var li=function(l){return '<div class="ml">'+l.map(function(x){return '<a href="'+e(x.h)+'"><small>'+e(x.n)+'</small>'+e(x.t)+'</a>'}).join('')+'</div>'};
var f=get('${K.fav}'),r=get('${K.recent}').slice(0,6),h='';if(f.length)h+='<h2>${T('השמורים שלך', 'Your saved protocols')}</h2>'+li(f);if(r.length)h+='<h2>${T('נפתחו לאחרונה', 'Opened recently')}</h2>'+li(r);
document.getElementById('mine').innerHTML=h;
var C=${JSON.stringify(K.cache + VER)},ALL=${JSON.stringify(ALL)},off=document.getElementById('off'),b=document.getElementById('offb'),rm=document.getElementById('offr'),st=document.getElementById('offs'),pr=document.getElementById('offp'),bar=pr.firstChild;
if(!('caches' in window)||!('serviceWorker' in navigator)||!window.isSecureContext)return;
var flag=function(v){try{v?localStorage.setItem('${K.offline}','1'):localStorage.removeItem('${K.offline}')}catch(x){}},want=function(){try{return localStorage.getItem('${K.offline}')==='1'}catch(x){return false}};
var done_dialog=function(){var d=document.createElement('dialog');d.className='okd';d.innerHTML='<h2>${T('הספר נשמר בטלפון', 'The book is saved on this phone')}</h2><p>${T('מעכשיו כל הפרוטוקולים, החיפוש והטפסים נפתחים גם בלי אינטרנט. אין קובץ לחפש: פותחים את הספר כרגיל, מהאייקון במסך הבית או מהקישור הזה.', 'From now on every protocol, the search and the forms open even without internet. There is no file to look for: open the book as usual, from the home screen icon or from this link.')}</p><form method="dialog"><button>${T('הבנתי', 'Got it')}</button></form>';document.body.appendChild(d);if(d.showModal)d.showModal();else alert('${T('הספר נשמר בטלפון. פותחים אותו כרגיל, גם בלי אינטרנט.', 'The book is saved on this phone. Open it as usual, even without internet.')}')};
var say=function(t,ok){st.hidden=!t;st.textContent=t||'';st.className='offs'+(ok?' ok':'')};
// iPhone: Safari and the home screen icon keep separate storage, so the download must happen inside the icon
var ios=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1),app=navigator.standalone===true||(window.matchMedia&&matchMedia('(display-mode: standalone)').matches);
if(ios&&!app){off.hidden=false;b.hidden=true;rm.hidden=true;document.getElementById('offt').innerHTML='${T('באייפון שומרים את הספר מתוך האייקון שלו: קודם מוסיפים אותו למסך הבית (בספארי: כפתור השיתוף, ואז "הוספה למסך הבית"), פותחים אותו מהאייקון, ושם לוחצים "הורדת הספר לטלפון". הורדה מתוך ספארי לא עוברת לאייקון.', 'On iPhone, save the book from its own icon: first add it to the home screen (in Safari: the Share button, then "Add to Home Screen"), open it from the icon, and tap "Download the book to this phone" there. A download made inside Safari does not carry over to the icon.')} <a href="#a2hs" onclick="document.getElementById(&quot;a2hs&quot;).open=true">${T('איך מוסיפים למסך הבית', 'How to add it to the home screen')}</a>';return}
function state(saved){off.hidden=false;b.hidden=saved;rm.hidden=!saved;pr.hidden=true;b.disabled=false;say(saved?'${T('הספר שמור בתוך הדפדפן בטלפון, לא כקובץ בתיקיית ההורדות. כדי לקרוא בלי אינטרנט פותחים אותו כרגיל, מהאייקון במסך הבית או מהקישור הזה, והכול נפתח גם בלי קליטה.', 'The book is saved inside the browser on this phone, not as a file in your downloads. To read without internet, open it as usual, from the home screen icon or from this link, and everything opens even without signal.')}':'',saved)}
function save(quiet){b.disabled=true;var done=0,fail=0,i=0;if(!quiet){pr.hidden=false;say('${T('מורידה את הספר. אפשר להמשיך לקרוא בינתיים.', 'Downloading the book. You can keep reading meanwhile.')}')}caches.open(C).then(function(c){
 function next(){if(i>=ALL.length)return Promise.resolve();var u=ALL[i++];return c.match(u).then(function(m){return m||c.add(u)}).catch(function(){fail++}).then(function(){done++;bar.style.width=Math.round(done*100/ALL.length)+'%';return next()})}
 return Promise.all([next(),next(),next(),next()])}).then(function(){if(fail){b.disabled=false;pr.hidden=true;say('${T('חלק מהעמודים לא ירדו. בדקי שיש אינטרנט ונסי שוב.', 'Some pages did not download. Check your internet connection and try again.')}');return}
 flag(1);state(true);if(!quiet)done_dialog()})}
caches.open(C).then(function(c){return c.keys()}).then(function(k){if(k.length>=ALL.length&&want())return state(true);state(false);if(want()&&navigator.onLine)save(true)});
b.onclick=function(){save(false)};
rm.onclick=function(){flag(0);caches.keys().then(function(k){return Promise.all(k.filter(function(x){return x.indexOf('${K.cache}')===0}).map(function(x){return caches.delete(x)}))}).then(function(){state(false);say('${T('ההורדה הוסרה. הספר נשאר זמין אונליין.', 'The download was removed. The book is still available online.')}')})};})()</script>`;
ask = ask.replace('<div id="res" aria-live="polite"></div>', `<div id="res" aria-live="polite"></div>${MINE}`).replace('</style>', `${MINE_CSS}</style>`)
  .replace('</body>', `${MINE_JS}</body>`)
  .replace('</head>', `<script>window.PB_MORE='${T('<br><br>אפשר גם לחפש לפי מה שרואים על העור ב<a href="finder.html">מצאי פרוטוקול</a>, או לפתוח את <a href="moments.html">מה עושים כשזה קורה</a>.', '<br><br>You can also search by what you see on the skin in <a href="finder.html">Find a protocol</a>, or open <a href="moments.html">When it happens in the room</a>.')}'</script></head>`);
if (!ask.includes('id="mine"')) throw new Error('search page: results block changed');
writeFileSync(path.join(WEB, 'index.html'), ask);

// 5) pictures, font, icon, manifest, offline cache, no indexing
writeFileSync(path.join(WEB, 'manifest.webmanifest'), JSON.stringify({ name: BOOK_NAME, short_name: T('התנ״ך', 'Protocol Book'), lang: T('he', 'en-GB'), dir: T('rtl', 'ltr'), start_url: 'index.html', display: 'standalone', background_color: '#FBF8F1', theme_color: '#1F3A30', id: './', scope: './', icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] }));
writeFileSync(path.join(WEB, 'robots.txt'), 'User-agent: *\nDisallow: /\n'); // paid content: keep every page out of search engines
writeFileSync(path.join(WEB, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
writeFileSync(path.join(WEB, 'sw.js'), `// network first, cache as fallback: pages already opened work without reception
const C='${K.cache}${VER}';self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(['index.html','finder.html','moments.html','Heebo.ttf','fx.js',${PC ? "'unlock.js'," : ''}'icon.png','img/book-cover.jpg','img/book-3d.webp'])))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C&&x.indexOf('${K.cache}')===0).map(x=>caches.delete(x))))));
// weak reception: after 3.5 seconds a saved copy is used if there is one (the network answer still refreshes the cache)
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||/\\.mp4(\\?|$)/.test(e.request.url)${PC ? "||/\\/api\\//.test(e.request.url)" : ''}||new URL(e.request.url).origin!==location.origin)return;
const net=fetch(e.request).then(r=>{if(r.ok){const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp))}return r});
e.respondWith(new Promise(res=>{let done=false;const fb=()=>caches.match(e.request,{ignoreSearch:true}).then(m=>{if(m&&!done){done=true;res(m)}return m});
const t=setTimeout(fb,3500);net.then(r=>{clearTimeout(t);if(!done){done=true;res(r)}}).catch(()=>{clearTimeout(t);fb().then(m=>{if(!done){done=true;res(m||Response.error())}})})}))});`);
const files = readdirSync(WEB);
console.log(`web: ${files.length} files (${n} protocol and foundation pages, ${M.moments.length} moments, ${nv} videos) -> out/${EN ? 'web-en' : 'web'}, code hash ${HASH}${process.env.WEB_CODE ? '' : ' (default placeholder code, set WEB_CODE before publishing)'}`);
