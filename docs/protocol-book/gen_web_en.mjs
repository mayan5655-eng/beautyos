// UK English web edition of the protocol book: a static folder (out/web-en), left to right, en-GB.
// Separate from gen_web.mjs on purpose: the Hebrew web build stays byte-identical.
// Pages come from `LANG_ED=en node render.mjs` (out/en); the reader extras (checks, stop points, common mistakes,
// what to say) are added from protocols-en/*.json, the same idea as gen_web.mjs does for Hebrew.
// Not published by this script. To publish, copy out/web-en to sites/protocol-book-web/en (owner's decision).
// Usage: LANG_ED=en node render.mjs && WEB_CODE=<code> node gen_web_en.mjs
import { readFileSync, writeFileSync, readdirSync, mkdirSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import path from 'node:path';
process.env.LANG_ED = 'en';
process.env.PB_LIB = '1'; // render.mjs as a library: no CLI run
const { FORMS } = await import('./render.mjs');
const DIR = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const OUT = path.join(DIR, 'out'), SRC = path.join(OUT, 'en'), WEB = path.join(OUT, 'web-en');
if (!existsSync(SRC)) throw new Error('run `LANG_ED=en node render.mjs` first (out/en is missing)');
rmSync(WEB, { recursive: true, force: true }); mkdirSync(path.join(WEB, 'img'), { recursive: true });

const CODE = (process.env.WEB_CODE || 'kalmea').trim().toLowerCase();
const fnv = s => { let h = 0x811c9dc5; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
const HASH = fnv(CODE), KEY = 'pb-unlock-en';
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const clean = s => String(s ?? '').replace(/<[^>]+>/g, '').replace(/\[\[(.+?)\]\]/g, '$1').trim();
const NAME = 'The Beauty Therapist’s Protocol Book';
const ENG = '01-23-working-in-england.html';

const CHAPTER_EN = JSON.parse(readFileSync(path.join(DIR, 'chapter-titles-en.json'), 'utf8'));
const numKey = n => String(n).split('.').map(Number);
const cmp = (a, b) => { const x = numKey(a.num), y = numKey(b.num); return x[0] - y[0] || x[1] - y[1]; };

// every page that exists in out/en, with its source json
const ITEMS = [];
for (const [dir, kind] of [['protocols-en', 'p'], ['foundations-en', 'f']]) {
  for (const f of readdirSync(path.join(DIR, dir)).filter(f => f.endsWith('.json'))) {
    const html = f.replace(/\.json$/, '.html');
    if (!existsSync(path.join(SRC, html))) continue; // left out of the UK edition (uk_scope.json)
    const j = JSON.parse(readFileSync(path.join(DIR, dir, f), 'utf8'));
    ITEMS.push({ f: html, kind, j, num: String(j.number), title: clean(j.title), sub: clean(j.subtitle), tags: [].concat(j.tags || []).map(clean).join(' ') });
  }
}
ITEMS.sort(cmp);
if (!ITEMS.some(x => x.f === ENG)) throw new Error('1.23 Working in England is missing from out/en');
const chapOf = num => { const c = Number(String(num).split('.')[0]); return { n: c, title: CHAPTER_EN[c] || '' }; };

// ---------- shared chrome ----------
const GATE = `<script>(function(){var ok=false;try{ok=localStorage.getItem('${KEY}')===${JSON.stringify(HASH)}}catch(e){}
if(!ok&&!/(^|\\/)(index\\.html)?$/.test(location.pathname))location.replace('index.html')})()</script>`;
const HEAD = `<meta name="robots" content="noindex,nofollow"><link rel="icon" href="data:,"><meta name="theme-color" content="#1F3A30"><meta property="og:title" content="${esc(NAME)}"><meta property="og:description" content="The UK edition: ${ITEMS.filter(x => x.kind === 'p').length} step-by-step treatment protocols for beauty therapists working in England."><meta property="og:type" content="website">${GATE}`;
const NAV_CSS = `<style>.pbnav{position:sticky;top:0;z-index:50;display:flex;gap:6px;overflow-x:auto;background:#1F3A30;padding:8px 10px;margin:-22px -16px 14px;scrollbar-width:none}
.pbnav a{flex:none;display:inline-flex;align-items:center;min-height:40px;color:#fff;text-decoration:none;font:600 14px Heebo,sans-serif;padding:0 13px;border-radius:999px;background:rgba(255,255,255,.12)}.pbnav a.on{background:#E9A9A1;color:#1F3A30}@media print{.pbnav{display:none}}</style>`;
const nav = on => `<nav class="pbnav" aria-label="Main">${[['index.html', 'Search'], ['index.html#chapters', 'Chapters'], [ENG, 'Working in England'], ['forms.html', 'Forms']]
  .map(([h, t]) => `<a href="${h}"${h === on ? ' class="on"' : ''}>${t}</a>`).join('')}</nav>`;
const FONTS = ['Heebo', 'Assistant', 'FrankRuhlLibre']; // the pages point at ../../../../public/design-fonts/, which is not part of the site
const fixFont = h => h.replace(/url\([^)]*?(Heebo|Assistant|FrankRuhlLibre)\.ttf\)/g, 'url($1.ttf)');
const PICS = new Set();
const fixPics = h => h.replace(/(["(])(?:\.\.\/)+images\/([\w.-]+)/g, (_, q, x) => { PICS.add(x); return `${q}img/${x}`; });
const inject = (h, on) => fixPics(fixFont(h)).replace('<head>', `<head>${HEAD}`)
  .replace(/<\/style>\s*<\/head>\s*<body([^>]*)>/, `</style>${NAV_CSS}</head><body$1>${nav(on)}`);

// ---------- reader tools (checks, stop points, mistakes, what to say) ----------
const tx = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\[\[(.+?)\]\]/g, '<span class="t">$1</span>')
  .replace(/\{\{form:([a-z-]+)\}\}/g, (_, id) => FORMS?.[id] ? `<a class="flink" href="forms.html#${id}">${esc(FORMS[id].title)}</a>` : 'the form');
const SEC = [['When not to treat (contraindications)', 'contra'], ['Who it suits', 'suits'], ['Treatment steps', 'steps'], ['Aftercare for the client', 'after'], ['When to refer to a doctor', 'doctor'], ['Professional tip', 'tip'], ['Preparation before the treatment', 'prep']];
const READER_CSS = `<style>
.pbnav{position:static}
.rbar{position:sticky;top:0;z-index:60;background:#FBF8F1;margin:0 -16px 10px;padding:8px 12px 6px;box-shadow:0 1px 0 #DCE4D5}
.rrow{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none}.rrow::-webkit-scrollbar{display:none}
.rbar a,.rbar button{flex:none;display:inline-flex;align-items:center;gap:4px;min-height:38px;font:600 14.5px Heebo,sans-serif;color:#1F3A30;background:#fff;border:1px solid #DCE4D5;border-radius:999px;padding:0 13px;text-decoration:none;cursor:pointer}
.rbar .rstop{background:#FBEDE9;border-color:#E9A9A1;color:#8a2f25}
.snow{display:none;align-items:center;gap:8px;margin-top:6px;font:600 15px Heebo,sans-serif}.snow.on{display:flex}
.snow span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.snow button{min-width:64px;justify-content:center}
[id^="step-"],[id^="stop-"],.card[id],.gl[id]{scroll-margin-top:var(--rb,70px)}
.step p,.step li{font-size:15.5px;line-height:1.65}.step h3{font-size:17px}.card li,.card>p,.card p{font-size:15.5px;line-height:1.6}
.why,.mini,.warn{font-size:14.5px}.sub{font-size:15px}.kick{font-size:13px}.tags span{font-size:13px}dd{font-size:14.5px}.card h2{font-size:18px}
.ck,.sp{font-size:15px;line-height:1.55;border-radius:10px;padding:8px 11px;margin-top:8px}.ck{background:#EEF3EA}.sp{background:#FBEDE9;border-left:4px solid #C0574B}
.ck b,.sp b{margin-inline-end:4px}.sp b{color:#8a2f25}
.mist>div{border-bottom:1px solid #EEF1EA;padding:8px 0}.mist>div:last-child{border:0}.mist p{margin:0;font-size:15px}.mist .x b{color:#8a2f25}.mist .v b{color:#1F3A30}
.say p{margin:6px 0;font-size:15.5px}.say b{display:block;font-size:13px;color:#4d6358}
.gc-route li[data-s]{cursor:pointer}.gc-route li[data-s] span{text-decoration:underline;text-decoration-color:#9FB09A;text-underline-offset:3px}
.flash{animation:fl 2.2s ease-out}@keyframes fl{0%,40%{box-shadow:0 0 0 3px #E9A9A1}100%{box-shadow:0 0 0 3px transparent}}
@media print{.rbar{display:none}}
</style>`;
const READER_JS = `<script>(function(){
var bar=document.querySelector('.rbar'),rb=function(){document.documentElement.style.setProperty('--rb',(bar?bar.offsetHeight+10:70)+'px')};rb();
function go(el){if(!el)return;rb();el.scrollIntoView({behavior:'smooth',block:'start'});el.classList.remove('flash');void el.offsetWidth;el.classList.add('flash')}
document.querySelectorAll('.rbar a[href^="#"]').forEach(function(a){a.addEventListener('click',function(e){e.preventDefault();go(document.getElementById(a.getAttribute('href').slice(1)))})});
var stops=[].slice.call(document.querySelectorAll('.sp[id]')),si=-1,sb=document.querySelector('.rstop');
if(sb)sb.onclick=function(){si=(si+1)%stops.length;go(stops[si]);sb.querySelector('small').textContent=(si+1)+'/'+stops.length};
var steps=[].slice.call(document.querySelectorAll('.step[id]')),sn=document.querySelector('.snow');
if(sn&&steps.length){var lab=sn.querySelector('span'),cur=-1;var upd=function(){var y=(bar?bar.getBoundingClientRect().bottom:60)+40,c=-1;
 for(var i=0;i<steps.length;i++){if(steps[i].getBoundingClientRect().top<=y)c=i}var card=document.getElementById('steps'),r=card&&card.getBoundingClientRect();
 var inside=r&&r.top<y&&r.bottom>y+60&&c>=0;sn.classList.toggle('on',!!inside);if(inside&&c!==cur){cur=c;lab.textContent='Step '+(c+1)+' of '+steps.length+': '+steps[c].querySelector('h3').textContent}rb()};
 addEventListener('scroll',upd,{passive:true});upd();
 sn.querySelector('.prev').onclick=function(){go(steps[Math.max(0,cur-1)])};sn.querySelector('.next').onclick=function(){go(steps[Math.min(steps.length-1,cur+1)])}}
document.querySelectorAll('.gc-route li[data-s]').forEach(function(li){li.setAttribute('role','link');li.tabIndex=0;li.onclick=function(){go(document.getElementById('step-'+li.dataset.s))}});
if(location.hash){var t=document.getElementById(decodeURIComponent(location.hash.slice(1)));if(t)setTimeout(function(){go(t)},120)}
})()</script>`;
const rbar = (jumps, stops, steps) => `<div class="rbar"><div class="rrow"><a href="index.html" aria-label="Back to search">Search</a>${jumps.map(([id, l]) => `<a href="#${id}">${l}</a>`).join('')}${stops ? `<button type="button" class="rstop">Stop points <small>${stops}</small></button>` : ''}</div>`
  + (steps ? '<div class="snow" aria-live="polite"><button type="button" class="prev">Previous</button><span></span><button type="button" class="next">Next</button></div>' : '') + '</div>';

function reader(o, it) {
  const p = it.j;
  for (const [h, id] of SEC) o = o.replace(`<div class="card"><h2>${h}</h2>`, `<div class="card" id="${id}"><h2>${h}</h2>`);
  o = o.replace('<div class="gl"><h2>', '<div class="gl" id="gl"><h2>');
  let nstop = 0;
  (p.steps || []).forEach((st, i) => {
    const n = i + 1, tag = `<div class="step"><span class="n">${n}</span><div><h3>`;
    const at = o.indexOf(tag); if (at < 0) throw new Error(`${it.f}: step ${n} not found`);
    o = o.slice(0, at) + `<div class="step" id="step-${n}"><span class="n">${n}</span><div><h3>` + o.slice(at + tag.length);
    const extra = (st.check ? `<p class="ck"><b>Check:</b>${tx(st.check)}</p>` : '') + (st.stop ? `<p class="sp" id="stop-${n}"><b>Stop if:</b>${tx(st.stop)}</p>` : '');
    if (st.stop) nstop++;
    if (extra) { const e = o.indexOf('</p>', at) + 4; o = o.slice(0, e) + extra + o.slice(e); }
  });
  const mist = p.mistakes?.length ? `<div class="card" id="mistakes"><h2>Common mistakes and how to avoid them</h2><div class="mist">${p.mistakes.map(m => Array.isArray(m) ? `<div><p class="x"><b>Mistake:</b> ${tx(m[0])}</p><p class="v"><b>Instead:</b> ${tx(m[1])}</p></div>` : `<div><p>${tx(m)}</p></div>`).join('')}</div></div>` : '';
  const say = p.say?.length ? `<div class="card say" id="say"><h2>What to say to the client</h2>${p.say.map(([a, b]) => `<p><b>${esc(a)}</b>${tx(b)}</p>`).join('')}</div>` : '';
  if (mist || say) { const k = o.indexOf('<div class="card" id="after">'); if (k < 0) throw new Error(`${it.f}: no aftercare card`); o = o.slice(0, k) + mist + say + o.slice(k); }
  const jumps = [['contra', 'Contraindications'], ['steps', 'Steps'], ...(say ? [['say', 'What to say']] : []), ['after', 'Aftercare'], ['doctor', 'Refer']].filter(([id]) => o.includes(`id="${id}"`));
  const steps = it.kind === 'p' && (p.steps || []).length > 0;
  return o.replace('</head>', `${READER_CSS}</head>`).replace('</nav>', `</nav>${rbar(jumps, nstop, steps)}`).replace('</body>', `${READER_JS}</body>`);
}

// ---------- the book's page look: paper page, running head, previous and next ----------
const BOOK_SKIN = `<style>
html{background:#E7E1D4}
body{max-width:720px;background:#FBF8F1;padding:22px 26px 28px;min-height:100vh;box-shadow:inset 10px 0 14px -12px rgba(31,58,48,.35),0 0 0 1px #DED6C6,0 10px 40px rgba(31,58,48,.12);background-image:linear-gradient(to right,rgba(31,58,48,.06),transparent 18px)}
.pbnav{margin:-22px -26px 0}.rbar{margin:0 -26px 10px;padding-inline:18px}
.rhead{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;border-bottom:1px solid #1F3A30;padding:14px 0 8px;margin:0 0 16px}
.rhead b{font:700 14px Heebo,sans-serif}.rhead span{font:500 13px Heebo,sans-serif;color:#4d6358}
.card,.gc{border-radius:4px;box-shadow:none;border:1px solid #E6E0D2}
.step{border-radius:4px;padding:12px 12px 10px;margin:0 -4px 10px}#steps .step:nth-of-type(odd){background:#EEF3EA}#steps .step:nth-of-type(even){background:#fff;border:1px solid #E6E0D2}
.ck{background:#fff;border-left:4px solid #2B6A4F;border-radius:3px}.sp{background:#FBEDE9;border-left:4px solid #C0574B;border-radius:3px}
.pfoot{margin:26px -4px 0}.pnext{display:flex;gap:10px}.pnext a{flex:1;min-width:0;display:block;text-decoration:none;color:#1F3A30;background:#fff;border:1px solid #DED6C6;border-radius:4px;padding:10px 12px;font:600 15px/1.35 Heebo,sans-serif}
.pnext a small{display:block;font-weight:500;font-size:12.5px;color:#6b7f74;margin-bottom:2px}.pnext a.nx{text-align:right}
.pbar{display:flex;justify-content:space-between;align-items:center;background:#1F3A30;color:#FBF8F1;border-radius:999px;padding:7px 16px;margin-top:14px;font:500 13px Heebo,sans-serif}.pbar b{font-weight:700}
@media (max-width:520px){body{padding:22px 16px 28px;box-shadow:none;background-image:none}.pbnav{margin:-22px -16px 0}.rbar{margin:0 -16px 10px;padding-inline:12px}}
@media print{.pfoot{display:none}html{background:none}body{box-shadow:none}}
</style>`;
function bookPage(o, it) {
  const k = ITEMS.indexOf(it), prev = ITEMS[k - 1], next = ITEMS[k + 1], c = chapOf(it.num);
  const head = `<div class="rhead"><b>Kalmea</b><span>Chapter ${c.n} · ${esc(c.title)}</span></div>`;
  const link = (x, cls, lab) => x ? `<a class="${cls}" href="${x.f}"><small>${lab}</small>${x.num} ${esc(x.title)}</a>` : '<span style="flex:1"></span>';
  const foot = `<div class="pfoot"><nav class="pnext" aria-label="Previous and next page">${link(prev, 'pv', 'Previous')}${link(next, 'nx', 'Next')}</nav><div class="pbar"><span>${esc(NAME)}</span><b>${esc(it.num)}</b></div></div>`;
  return o.replace('</head>', `${BOOK_SKIN}</head>`).replace('</nav>', `</nav>${head}`).replace(/<\/body>/, `${foot}</body>`);
}

// ---------- 1) protocol and foundation pages ----------
for (const it of ITEMS) {
  const h = readFileSync(path.join(SRC, it.f), 'utf8');
  let o = inject(h, it.f === ENG ? ENG : '');
  o = o.replace(/<body([^>]*)>/, `<body$1 data-num="${esc(it.num)}" data-title="${esc(it.title)}">`);
  o = reader(bookPage(o, it), it);
  if (o === h) throw new Error(`nothing injected: ${it.f}`);
  writeFileSync(path.join(WEB, it.f), o);
}
// ---------- 2) forms ----------
{
  const h = readFileSync(path.join(SRC, 'forms.html'), 'utf8');
  writeFileSync(path.join(WEB, 'forms.html'), inject(h, 'forms.html'));
}

// ---------- 3) index: gate, search, chapters, link to Working in England ----------
const INDEX = ITEMS.map(x => ({ f: x.f, n: x.num, t: x.title, s: x.sub, k: `${x.num} ${x.title} ${x.sub} ${x.tags} ${chapOf(x.num).title}`.toLowerCase() }));
const chapters = Object.keys(CHAPTER_EN).map(Number).sort((a, b) => a - b).map(c => ({ c, title: CHAPTER_EN[c], items: ITEMS.filter(x => chapOf(x.num).n === c) })).filter(x => x.items.length);
const nProt = ITEMS.filter(x => x.kind === 'p').length;
const INDEX_HTML = `<!doctype html><html lang="en-GB" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(NAME)}</title>${HEAD.replace(GATE, '')}
<style>@font-face{font-family:Heebo;src:url(Heebo.ttf);font-weight:100 900}
:root{--g:#1F3A30;--p:#E9A9A1;--pe:#FBEDE9;--s:#DCE4D5;--c:#FBF8F1;--m:#4d6358}*{box-sizing:border-box}
body{font-family:Heebo,sans-serif;background:var(--c);color:var(--g);margin:0 auto;max-width:640px;padding:22px 16px 48px;font-size:17px;line-height:1.55}
h1{font-size:27px;line-height:1.2;margin:8px 0 6px}.sub{color:var(--m);font-size:16px;margin:0 0 16px}
.eng{display:block;background:var(--pe);border:1px solid var(--p);border-radius:16px;padding:14px 16px;margin:0 0 16px;color:var(--g);text-decoration:none}.eng b{display:block;font-size:17px}.eng span{font-size:14.5px;color:var(--m)}
.box{display:flex;gap:8px;position:sticky;top:56px;z-index:5;background:var(--c);padding:6px 0}.box input{flex:1;min-width:0;font:inherit;padding:12px 14px;border:1.5px solid var(--g);border-radius:999px;background:#fff}
.box button,#lf button{font:700 16px Heebo,sans-serif;background:var(--g);color:#fff;border:0;border-radius:999px;padding:0 20px;min-height:46px}
#res a,.ch a{display:flex;gap:10px;align-items:baseline;background:#fff;border:1px solid var(--s);border-radius:14px;padding:11px 14px;margin:6px 0;color:var(--g);text-decoration:none;font-weight:600;line-height:1.35}
#res small,.ch small{flex:none;color:var(--m);font-weight:500;font-size:13px;min-width:40px}#res em{display:block;font-style:normal;font-weight:400;font-size:14px;color:var(--m)}
.none{color:var(--m)}details.ch{border-top:1px solid var(--s);padding:6px 0}details.ch summary{font-weight:700;font-size:17px;cursor:pointer;min-height:42px;display:flex;align-items:center}
#lock{text-align:center;padding-top:40px}#lf{display:flex;gap:8px;margin:14px 0}#lf input{flex:1;min-width:0;font:inherit;padding:12px 14px;border:1.5px solid var(--g);border-radius:999px;background:#fff}
</style>${NAV_CSS}</head><body>${nav('index.html')}
<div id="lock" hidden><h1>${esc(NAME)}</h1><p class="sub">Enter the access code you received with the book. You only need to do this once on each device.</p>
<form id="lf"><input id="lc" placeholder="Access code" autocomplete="off" aria-label="Access code"><button>Enter</button></form><p id="le" class="none" hidden>That code is not right. Check the email you received with the book.</p></div>
<div id="app"><h1>${esc(NAME)}</h1><p class="sub">UK edition for England: ${nProt} treatment protocols and the professional foundations, each with steps, contraindications, aftercare and when to refer.</p>
<a class="eng" href="${ENG}"><b>Start here: Working in England</b><span>Licences, local council rules and product limits at a glance. Last checked 9 December 2026.</span></a>
<form class="box" id="f"><input id="q" type="search" placeholder="Treatment, skin concern or number" autocomplete="off" aria-label="Search"><button>Search</button></form>
<div id="res" aria-live="polite"></div>
<div id="chapters"><h2 style="font-size:19px;margin:22px 0 4px">Chapters</h2>${chapters.map(c => `<details class="ch"><summary>${c.c}. ${esc(c.title)}</summary>${c.items.map(x => `<a href="${x.f}"><small>${esc(x.num)}</small>${esc(x.title)}</a>`).join('')}</details>`).join('')}</div></div>
<script>(function(){var H=${JSON.stringify(HASH)},K=${JSON.stringify(KEY)},D=${JSON.stringify(INDEX)};
var f=function(s){var h=0x811c9dc5;for(var c of s){h^=c.codePointAt(0);h=Math.imul(h,0x01000193)>>>0}return h.toString(36)};
var ok=false;try{ok=localStorage.getItem(K)===H}catch(e){}var app=document.getElementById('app'),lock=document.getElementById('lock');
if(!ok){app.hidden=true;lock.hidden=false;document.querySelector('.pbnav').style.display='none'}
document.getElementById('lf').onsubmit=function(e){e.preventDefault();if(f(document.getElementById('lc').value.trim().toLowerCase())===H){try{localStorage.setItem(K,H)}catch(x){}location.reload()}else document.getElementById('le').hidden=false};
var q=document.getElementById('q'),res=document.getElementById('res'),ch=document.getElementById('chapters');
var e=function(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;')};
function run(){var t=q.value.trim().toLowerCase();if(!t){res.innerHTML='';ch.hidden=false;return}ch.hidden=true;
 var w=t.split(/\\s+/),r=D.filter(function(x){return w.every(function(a){return x.k.indexOf(a)>-1})}).sort(function(a,b){return (b.t.toLowerCase().indexOf(t)>-1)-(a.t.toLowerCase().indexOf(t)>-1)}).slice(0,40);
 res.innerHTML=r.length?r.map(function(x){return '<a href="'+x.f+'"><small>'+e(x.n)+'</small><span>'+e(x.t)+(x.s?'<em>'+e(x.s)+'</em>':'')+'</span></a>'}).join(''):'<p class="none">Nothing found for “'+e(t)+'”. Try a shorter word, or browse the chapters.</p>'}
q.addEventListener('input',run);document.getElementById('f').addEventListener('submit',function(x){x.preventDefault();run()});})()</script></body></html>`;
writeFileSync(path.join(WEB, 'index.html'), INDEX_HTML);

// ---------- 4) pictures, font, no indexing ----------
for (const x of PICS) { const s = path.join(DIR, 'images', x); if (!existsSync(s)) throw new Error(`missing picture ${x}`); copyFileSync(s, path.join(WEB, 'img', x)); }
for (const f of FONTS) copyFileSync(path.join(DIR, `../../public/design-fonts/${f}.ttf`), path.join(WEB, `${f}.ttf`));
writeFileSync(path.join(WEB, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
console.log(`web-en: ${ITEMS.length} pages (${nProt} protocols, ${ITEMS.length - nProt} foundations), ${PICS.size} pictures -> out/web-en, code hash ${HASH}${process.env.WEB_CODE ? '' : ' (default placeholder code, set WEB_CODE before publishing)'}`);
