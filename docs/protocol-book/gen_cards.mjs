// "At a glance" visual card per protocol: picture, numbered steps, four key facts with icons, yes / no boxes and
// the one mistake to avoid. Built from the protocol JSON only (no new claims). Sample mode for review.
// Usage: node gen_cards.mjs [id ...] -> out/cards.html + out/cards-<n>.png
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { illFor } from './illmap.mjs';
const DIR = path.dirname(new URL(import.meta.url).pathname), OUT = path.join(DIR, 'out');
const files = readdirSync(path.join(DIR, 'protocols'));
const ids = process.argv.slice(2).length ? process.argv.slice(2) : ['03-01', '04-03', '18-01'];
const clean = (s) => String(s ?? '').replace(/<[^>]+>/g, '').replace(/\[\[(.+?)\]\]/g, '$1').replace(/\{\{form:[a-z-]+\}\}/g, 'הטופס').trim();
const esc = (s) => clean(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const short = (s) => esc(clean(s).split(/[:(]/)[0].trim());
const img = (f) => `data:image/jpeg;base64,${readFileSync(path.join(DIR, 'images', f)).toString('base64')}`;
// a chapter picture where one exists; otherwise the protocol's first drawing
const PHOTO = {
  3: 'facial-cleanse.jpg', 4: 'facial-mask.jpg', 5: 'facial-moisturize.jpg', 13: 'facial-moisturize.jpg', 14: 'facial-remove.jpg',
  15: 'ch-waxing.jpg', 16: 'ch-brows.jpg', 17: 'ch-lashes.jpg', 18: 'hands-cuticle.jpg', 19: 'hands-gel.jpg', 20: 'feet-basin.jpg',
  21: 'ch-body-scrub.jpg', 22: 'ch-body-device.jpg', 23: 'spray-tan.jpg', 24: 'ch-homecare.jpg', 25: 'ch-hygiene.jpg',
};
// a closer match inside a chapter, by protocol title
const PHOTO_BY_TITLE = [[[18, 19], /שיוף|פצירה|צורת/, 'hands-file.jpg'], [[20], /גזיר/, 'feet-clip.jpg']];
const photoFor = (p) => PHOTO_BY_TITLE.find(([ch, re]) => ch.includes(p.chapter) && re.test(p.title))?.[2] ?? PHOTO[p.chapter];
const I = {
  'זמן': '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  'עומק': '<path d="M3 8h18M3 12h18M3 16h18"/><path d="M12 4v16" stroke-dasharray="2 2"/>',
  'תדירות': '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  'הריון והנקה': '<circle cx="12" cy="6" r="2.5"/><path d="M10 10c-2 2-2 6 0 9h5c2-1 3-4 1-6-1-1-2-2-3-3z"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#2B4A3E" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${I[k]}</svg>`;
const LOGO = `data:image/png;base64,${readFileSync(path.join(DIR, 'images', 'logo-kalmea.png')).toString('base64')}`;
const card = (p) => {
  const G = Object.fromEntries(p.glance);
  const ill = illFor(p).find(Boolean);
  const ph = photoFor(p);
  const pic = ph ? `<img src="${img(ph)}" alt="">` : ill ? readFileSync(path.join(DIR, 'illustrations', ill), 'utf8') : '';
  const facts = ['זמן', 'עומק', 'תדירות', 'הריון והנקה'].map((k) => `<div>${icon(k)}<p><small>${k}</small>${esc(G[k])}</p></div>`).join('');
  const route = p.steps.map((s, i) => `<li><i>${i + 1}</i><span>${esc(s.title)}</span></li>`).join('');
  const yes = p.suits.slice(0, 3).map((x) => `<li>${short(x)}</li>`).join('');
  const no = p.contra.items.slice(0, 3).map((x) => `<li>${short(x)}</li>`).join('');
  const [bad, good] = p.mistakes[0];
  const W = p.adjust.who || {};
  return `<section class="card"><header><img class="logo" src="${LOGO}" alt="kalmea"><span class="num"><bdi>${p.number}</bdi></span></header>
<h1>${esc(p.title)}</h1><p class="ch">פרק ${p.chapter} · ${esc(p.chapterTitle)}</p>
<div class="facts">${facts}</div>
<div class="body"><div class="route"><h2>מסלול הטיפול</h2><ol>${route}</ol></div>
<div class="side"><div class="pic">${pic}</div>
<div class="who"><h2>למי</h2><ul class="y">${yes}</ul><h2>לא היום</h2><ul class="n">${no}</ul></div></div></div>
<div class="cols"><h2>אותו טיפול, שלוש עוצמות</h2><div><p><b>מחמיר</b>${short(W.s)}</p><p><b>רגיל</b>${short(W.m)}</p><p><b>פחות מחמיר</b>${short(W.r)}</p></div></div>
<div class="swap"><p class="bad">${esc(bad)}</p><span>←</span><p class="good">${esc(good)}</p></div>
<footer>הפרוטוקול המלא בעמודים הבאים</footer></section>`;
};
const P = ids.map((id) => JSON.parse(readFileSync(path.join(DIR, 'protocols', files.find((f) => f.startsWith(id))), 'utf8')));
const font = `file://${path.resolve(DIR, '../../public/design-fonts/Heebo.ttf')}`;
writeFileSync(path.join(OUT, 'cards.html'), `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><style>
@font-face{font-family:Heebo;src:url(${font});font-weight:100 900}*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Heebo,sans-serif;background:#ECE7DC;color:#1F3A30;padding:20px;display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start}
.card{flex:none;width:440px;background:#FBF8F1;border-radius:22px;padding:16px 18px 12px;box-shadow:0 10px 30px rgba(31,58,48,.16);border:1px solid #E7DFD0}
header{display:flex;justify-content:space-between;align-items:center}.logo{height:30px}.num{background:#E9A9A1;color:#1F3A30;font-weight:800;border-radius:999px;padding:3px 12px;font-size:15px}
h1{font-size:24px;line-height:1.2;margin:8px 0 2px}.ch{font-size:11.5px;color:#6b7f76;margin-bottom:10px}
h2{font-size:12px;letter-spacing:.04em;color:#6b7f76;font-weight:700;margin:0 0 5px}
.facts{display:grid;grid-template-columns:1fr 1fr;gap:6px 12px;padding:9px 10px;background:#EDF1E9;border-radius:14px}
.facts div{display:flex;gap:7px;align-items:center}.facts p{font-size:12px;font-weight:600;line-height:1.25}.facts small{display:block;font-size:10px;color:#6b7f76;font-weight:400}
.body{display:grid;grid-template-columns:1.15fr 1fr;gap:12px;margin:12px 0}
.route ol{list-style:none;position:relative}.route ol:before{content:"";position:absolute;right:10px;top:8px;bottom:8px;border-right:2px dotted #9FB09A}
.route li{display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:600;padding:2.5px 0;position:relative}
.route i{font-style:normal;width:22px;height:22px;border-radius:50%;background:#FBF8F1;border:2px solid #2B4A3E;display:inline-flex;align-items:center;justify-content:center;font-size:10.5px;flex:none;z-index:1}
.route li.st i{border-color:#C0574A;color:#C0574A}.route em,.key em{font-style:normal;font-size:9.5px;color:#C0574A;border:1px solid #C0574A;border-radius:999px;padding:0 5px;margin-inline-start:auto;font-weight:600}
.key{font-size:10px;color:#6b7f76;margin-top:6px}.key em{margin:0 0 0 3px}
.pic{border-radius:16px;overflow:hidden;background:#fff;height:150px;display:flex;align-items:center;justify-content:center;margin-bottom:10px}.pic img{width:100%;height:100%;object-fit:cover}.pic svg{height:140px;width:auto}
.who ul{list-style:none;font-size:11.5px;line-height:1.35;margin-bottom:8px}.who li{padding-inline-start:16px;position:relative;margin:2px 0}
.who .y li:before{content:"✓";position:absolute;right:0;color:#3E6B57;font-weight:800}.who .n li:before{content:"✕";position:absolute;right:0;color:#C0574A;font-weight:800}
.cols{margin:2px 0 10px}.cols div{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}.cols p{font-size:10.5px;line-height:1.3;border-radius:10px;padding:5px 7px}.cols b{display:block;font-size:11px}
.cols p:nth-child(1){background:#F6E1DD}.cols p:nth-child(2){background:#EDF1E9}.cols p:nth-child(3){background:#DCE4D5}
.swap{display:flex;align-items:stretch;gap:6px;font-size:11.5px}.swap p{flex:1;border-radius:12px;padding:6px 9px;line-height:1.3}.swap span{align-self:center;color:#6b7f76}
.bad{background:#fff;border:1.5px dashed #C0574A;text-decoration:line-through;text-decoration-color:rgba(192,87,74,.5)}.good{background:#2B4A3E;color:#fff}
footer{text-align:center;font-size:10px;color:#9aa8a0;margin-top:9px}
</style></head><body>${P.map(card).join('')}</body></html>`);
const { chromium } = createRequire(import.meta.url)('playwright');
const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 1400, height: 1200 }, deviceScaleFactor: 2 });
await pg.goto('file://' + path.join(OUT, 'cards.html')); await pg.waitForTimeout(400);
const els = await pg.$$('.card'); for (let i = 0; i < els.length; i++) await els[i].screenshot({ path: path.join(OUT, `cards-${i + 1}.png`) });
await br.close(); console.log(`cards: ${P.length} -> out/cards.html`);
