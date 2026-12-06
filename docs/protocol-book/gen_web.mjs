// Web edition of the protocol book: a static folder (out/web) that works on any phone.
// Search -> full protocol page, plus finder, forms, client sheets and the in-the-room moments.
// No server, no database, no accounts. One shared access code per edition (stops casual sharing only:
// anyone can read the page source, the same as anyone can forward the PDF).
// Not published anywhere by this script. Publishing is the owner's decision.
// Usage: WEB_CODE=<code> node gen_web.mjs   (run render.mjs, gen_finder.py, gen_ask.mjs, gen_handouts.mjs first)
import { readFileSync, writeFileSync, readdirSync, mkdirSync, copyFileSync, rmSync, existsSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { cardHtml, CARD_CSS } from './card_lib.mjs';
const DIR = path.dirname(new URL(import.meta.url).pathname);
const OUT = path.join(DIR, 'out'), WEB = path.join(OUT, 'web');
rmSync(WEB, { recursive: true, force: true }); mkdirSync(WEB, { recursive: true });
const CODE = (process.env.WEB_CODE || 'kalmea').trim().toLowerCase();
const fnv = s => { let h = 0x811c9dc5; for (const c of s) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
const HASH = fnv(CODE);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const clean = s => String(s ?? '').replace(/<[^>]+>/g, '').replace(/\[\[(.+?)\]\]/g, '$1').trim();

// shared head bits: gate, home-screen icon, no indexing, offline cache
const GATE = `<script>(function(){var ok=false;try{ok=localStorage.getItem('pb-unlock')===${JSON.stringify(HASH)}}catch(e){}
if(!ok&&!/(^|\\/)(index\\.html)?$/.test(location.pathname))location.replace('index.html');
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js');})()</script>`;
const HEAD = `<meta name="robots" content="noindex,nofollow"><link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon.png"><meta name="theme-color" content="#1F3A30">${GATE}`;
const NAV_CSS = `<style>.pbnav{position:sticky;top:0;z-index:50;display:flex;gap:6px;overflow-x:auto;background:#1F3A30;padding:8px 10px;margin:-22px -16px 14px;scrollbar-width:none}
.pbnav a{flex:none;color:#fff;text-decoration:none;font:600 14px Heebo,sans-serif;padding:6px 12px;border-radius:999px;background:rgba(255,255,255,.12)}.pbnav a.on{background:#E9A9A1;color:#1F3A30}
.bar,.box{top:50px}#res{scroll-margin-top:120px}@media print{.pbnav{display:none}}</style>`;
const nav = on => `<nav class="pbnav" aria-label="ניווט">${[['index.html', 'חיפוש'], ['finder.html', 'מצאי פרוטוקול'], ['moments.html', 'מה עושים כשזה קורה'], ['forms.html', 'טפסים'], ['handouts.html', 'דפים ללקוחה']]
  .map(([h, t]) => `<a href="${h}"${h === on ? ' class="on"' : ''}>${t}</a>`).join('')}</nav>`;
const fixFont = h => h.replace(/url\([^)]*Heebo\.ttf\)/g, 'url(Heebo.ttf)');
const inject = (h, on) => fixFont(h).replace('<head>', `<head>${HEAD}`).replace(/<\/style><\/head><body([^>]*)>/, `</style>${NAV_CSS}</head><body$1>${nav(on)}`);

// 1) protocol and foundation pages (phone layout from render.mjs)
let n = 0, nv = 0;
// where the step videos are served from: unset = no videos on the site; 'video/' = copied next to the pages
const VIDEO_BASE = (process.env.VIDEO_BASE || '').trim();
// only pages whose source JSON still exists (out/ can hold stale pages of renamed protocols)
const LIVE = new Set(['protocols', 'foundations'].flatMap(d => readdirSync(path.join(DIR, d)).filter(f => f.endsWith('.json')).map(f => f.replace(/\.json$/, '.html'))));
// pictures: copied once into img/ (the pages in out/ point at ../images/, which is not part of the site)
const PICS = new Set();
const pic = f => { PICS.add(f); return `img/${f}`; };
const CARD_STYLE = `<style>${CARD_CSS}.gc{margin:0 0 18px}</style>`;
for (const f of readdirSync(OUT).filter(f => LIVE.has(f))) {
  const h = readFileSync(path.join(OUT, f), 'utf8');
  let o = inject(h, '').replace(/(["(])\.\.\/images\/([\w.-]+)/g, (_, q, x) => q + pic(x));
  // "at a glance" card at the top of every protocol page (card_lib.mjs, the same card as the book's first page)
  const pj = path.join(DIR, 'protocols', f.replace(/\.html$/, '.json'));
  if (existsSync(pj)) {
    const card = cardHtml(JSON.parse(readFileSync(pj, 'utf8')), { img: pic, logo: 'icon.png', foot: 'הפרוטוקול המלא למטה' });
    o = o.replace('</head>', `${CARD_STYLE}</head>`).replace('</nav>', `</nav>${card}`);
  }
  // step video (gen_video.mjs) only when a video host is configured and the file exists: nothing is shown otherwise
  const vid = f.replace(/\.html$/, '.mp4');
  if (VIDEO_BASE && existsSync(path.join(OUT, 'video', vid))) {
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
  let h = readFileSync(path.join(OUT, f), 'utf8');
  h = fixFont(h).replace(/<head>/i, `<head>${HEAD}`);
  h = /<\/style>\s*<\/head>\s*<body[^>]*>/.test(h) ? h.replace(/(<\/style>)(\s*<\/head>\s*<body[^>]*>)/, `$1${NAV_CSS}$2${nav(on)}`) : h.replace(/<body([^>]*)>/, `<body$1>${NAV_CSS}${nav(on)}`);
  writeFileSync(path.join(WEB, f), h);
}
// 3) in-the-room moments: list page + one page each
const M = JSON.parse(readFileSync(path.join(DIR, 'moments.json'), 'utf8'));
const pageOf = num => { const pre = num.split('.').map(x => String(x).padStart(2, '0')).join('-') + '-'; return [...LIVE].find(f => f.startsWith(pre)); };
const PCSS = `@font-face{font-family:Heebo;src:url(Heebo.ttf);font-weight:100 900}
:root{--g:#1F3A30;--p:#E9A9A1;--pe:#FBEDE9;--s:#DCE4D5;--c:#FBF8F1;--r:#C0574B}*{box-sizing:border-box}
body{font-family:Heebo,sans-serif;background:var(--c);color:var(--g);margin:0 auto;max-width:640px;padding:22px 16px 40px;font-size:17px;line-height:1.6}
h1{font-size:24px;margin:4px 0}.scene{font-style:italic;color:#3d564b}.card{background:#fff;border:1px solid var(--s);border-radius:16px;padding:12px 16px;margin:12px 0}
.card h2{font-size:17px;margin:0 0 4px}.card ul{margin:0;padding-inline-start:20px}.no{border-right:5px solid var(--r)}.yes{border-right:5px solid var(--g)}.say{background:var(--pe);border:0}
.dec{display:inline-block;font-weight:700;border-radius:10px;padding:4px 14px}.dec.go{background:var(--s)}.dec.adapt{background:var(--pe)}.dec.delay{background:var(--p)}.dec.stop{background:var(--r);color:#fff}
.see a{display:inline-block;margin:4px 0 0 6px;background:var(--s);color:var(--g);border-radius:999px;padding:2px 12px;text-decoration:none;font-weight:600}
.list a{display:block;background:#fff;border:1px solid var(--s);border-radius:14px;padding:12px 14px;margin:8px 0;color:var(--g);text-decoration:none;font-weight:600}.list small{display:block;font-weight:400;color:#6b7f76}`;
const shell = (title, body, on) => `<!doctype html><html lang="he" dir="rtl"><head>${HEAD}<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${PCSS}</style>${NAV_CSS}</head><body>${nav(on)}${body}</body></html>`;
const li = a => `<ul>${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
for (const m of M.moments) {
  const see = m.see.map(r => { const f = pageOf(r); if (!f) throw new Error(`moment ${m.id}: no page for ${r}`); return `<a href="${f}">${r}</a>`; }).join('');
  writeFileSync(path.join(WEB, `m-${m.id}.html`), shell(m.title, `<h1>${esc(m.title)}</h1><p class="scene">${esc(m.scene)}</p>
<div class="card"><h2>מה שואלים</h2>${li(m.ask)}</div><p><span class="dec ${m.decision}">ההחלטה: ${esc(M.decisions[m.decision])}</span></p>
<div class="card yes"><h2>מה עושים היום</h2>${li(m.today)}</div><div class="card no"><h2>מה לא עושים היום</h2>${li(m.not)}</div>
<div class="card say"><h2>מה אומרים לה</h2><p>${esc(m.say)}</p></div><div class="card"><h2>מתי היא חוזרת</h2><p>${esc(m.next)}</p></div>
<p class="see">הפירוט המלא: ${see}</p>`, 'moments.html'));
}
writeFileSync(path.join(WEB, 'moments.html'), shell(M.title, `<h1>${esc(M.title)}</h1><p>${esc(M.intro)}</p><div class="list">${M.moments.map(m => `<a href="m-${m.id}.html">${esc(m.title)}<small>${esc(M.decisions[m.decision])}</small></a>`).join('')}</div>`, 'moments.html'));

// 4) search home page with the access code
let ask = readFileSync(path.join(OUT, 'ask.html'), 'utf8');
ask = ask.replace(/bonus-moments\.pdf#page=(\d+)/g, (_, p) => `m-${M.moments[Number(p) - 2].id}.html`);
if (/bonus-moments\.pdf/.test(ask)) throw new Error('moment link left');
const LOCK = `<div id="lock" hidden><h1>ספר הפרוטוקולים</h1><p class="sub">כתבי את קוד הכניסה שקיבלת עם הספר. צריך לעשות את זה פעם אחת בכל טלפון.</p>
<form class="box" id="lf"><input id="lc" placeholder="קוד הכניסה" autocomplete="off" aria-label="קוד הכניסה"><button>כניסה</button></form><p id="le" class="none" hidden>הקוד לא נכון. בדקי את הקוד במייל שקיבלת עם הספר.</p></div>
<script>(function(){var H=${JSON.stringify(HASH)};var f=function(s){var h=0x811c9dc5;for(var c of s){h^=c.codePointAt(0);h=Math.imul(h,0x01000193)>>>0}return h.toString(36)};
var ok=false;try{ok=localStorage.getItem('pb-unlock')===H}catch(e){}var app=document.getElementById('app'),lock=document.getElementById('lock');
if(!ok){app.hidden=true;lock.hidden=false;document.querySelector('.pbnav').style.display='none'}
else{var go=function(){setTimeout(function(){document.getElementById('res').scrollIntoView({behavior:'smooth',block:'start'})},60)};document.getElementById('f').addEventListener('submit',go);document.getElementById('ex').addEventListener('click',go)}
document.getElementById('lf').onsubmit=function(e){e.preventDefault();if(f(document.getElementById('lc').value.trim().toLowerCase())===H){try{localStorage.setItem('pb-unlock',H)}catch(e){}location.reload()}else document.getElementById('le').hidden=false}})()</script>`;
ask = fixFont(ask).replace('<script>', '</div>' + LOCK + '<script>') // the page's only script, before the gate is added to <head>
  .replace('<head>', `<head>${HEAD}`).replace('<title>שאלי את הספר</title>', '<title>ספר הפרוטוקולים</title>')
  .replace(/(<\/style>)(<\/head><body>)/, `$1${NAV_CSS}$2${nav('index.html')}<div id="app">`);
if ((ask.match(/id="lock"/g) || []).length !== 1 || ask.indexOf('id="lock"') < ask.indexOf('<div id="app">')) throw new Error('lock placement');
if (!ask.includes('<div id="app">')) throw new Error('search page layout changed');
ask = ask.replace('<p class="sub">', `<p class="tip">טיפ: בטלפון, "הוספה למסך הבית" בתפריט הדפדפן הופכת את הספר לאייקון, כמו אפליקציה.</p><p class="sub">`).replace('</style>', '.tip{font-size:14px;background:#DCE4D5;border-radius:12px;padding:8px 12px;margin:8px 0}</style>');
writeFileSync(path.join(WEB, 'index.html'), ask);

// 5) pictures, font, icon, manifest, offline cache, no indexing
mkdirSync(path.join(WEB, 'img'), { recursive: true });
for (const x of PICS) copyFileSync(path.join(DIR, 'images', x), path.join(WEB, 'img', x));
copyFileSync(path.join(DIR, '../../public/design-fonts/Heebo.ttf'), path.join(WEB, 'Heebo.ttf'));
copyFileSync(path.join(DIR, 'images/logo-kalmea.png'), path.join(WEB, 'icon.png'));
writeFileSync(path.join(WEB, 'manifest.webmanifest'), JSON.stringify({ name: 'ספר הפרוטוקולים', short_name: 'פרוטוקולים', lang: 'he', dir: 'rtl', start_url: 'index.html', display: 'standalone', background_color: '#FBF8F1', theme_color: '#1F3A30', icons: [{ src: 'icon.png', sizes: 'any', type: 'image/png' }] }));
writeFileSync(path.join(WEB, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
const VER = fnv(String(readdirSync(WEB).length) + ask.length);
writeFileSync(path.join(WEB, 'sw.js'), `// network first, cache as fallback: pages already opened work without reception
const C='pb-${VER}';self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(['index.html','finder.html','moments.html','Heebo.ttf'])))});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x))))));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||/\\.mp4(\\?|$)/.test(e.request.url))return;e.respondWith(fetch(e.request).then(r=>{const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp));return r}).catch(()=>caches.match(e.request)))});`);
const files = readdirSync(WEB);
console.log(`web: ${files.length} files (${n} protocol and foundation pages, ${M.moments.length} moments, ${nv} videos) -> out/web, code hash ${HASH}${process.env.WEB_CODE ? '' : ' (default placeholder code, set WEB_CODE before publishing)'}`);
