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
const PHOTO = { 3: 'facial-cleanse.jpg', 4: 'facial-mask.jpg', 5: 'facial-moisturize.jpg', 13: 'facial-moisturize.jpg', 14: 'facial-remove.jpg' };
const I = {
  'זמן': '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  'עומק': '<path d="M3 8h18M3 12h18M3 16h18"/><path d="M12 4v16" stroke-dasharray="2 2"/>',
  'תדירות': '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  'הריון והנקה': '<circle cx="12" cy="6" r="2.5"/><path d="M10 10c-2 2-2 6 0 9h5c2-1 3-4 1-6-1-1-2-2-3-3z"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#2B4A3E" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${I[k]}</svg>`;
const card = (p) => {
  const G = Object.fromEntries(p.glance);
  const ill = illFor(p).find(Boolean);
  const hero = PHOTO[p.chapter] ? `<img src="${img(PHOTO[p.chapter])}" alt="">` : ill ? `<div class="svg">${readFileSync(path.join(DIR, 'illustrations', ill), 'utf8')}</div>` : '';
  const facts = ['זמן', 'עומק', 'תדירות', 'הריון והנקה'].map((k) => `<div>${icon(k)}<small>${k}</small><b>${esc(G[k])}</b></div>`).join('');
  const steps = p.steps.map((s, i) => `<li><span>${i + 1}</span>${esc(s.title)}</li>`).join('');
  const yes = p.suits.slice(0, 3).map((x) => `<li>${short(x)}</li>`).join('');
  const no = p.contra.items.slice(0, 4).map((x) => `<li>${short(x)}</li>`).join('');
  return `<section class="card"><div class="top"><span>פרק ${p.chapter} · ${esc(p.chapterTitle)}</span><b><bdi>${p.number}</bdi></b></div>
<h1>${esc(p.title)}</h1><div class="hero">${hero}</div><div class="facts">${facts}</div><ol class="steps">${steps}</ol>
<div class="yn"><div class="y"><h3>✓ מתאים</h3><ul>${yes}</ul></div><div class="n"><h3>✕ לא מטפלים</h3><ul>${no}</ul></div></div>
<div class="avoid"><b>להימנע</b><span>${esc(p.mistakes[0][0])}</span></div></section>`;
};
const P = ids.map((id) => JSON.parse(readFileSync(path.join(DIR, 'protocols', files.find((f) => f.startsWith(id))), 'utf8')));
const font = `file://${path.resolve(DIR, '../../public/design-fonts/Heebo.ttf')}`;
writeFileSync(path.join(OUT, 'cards.html'), `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><style>
@font-face{font-family:Heebo;src:url(${font});font-weight:100 900}*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Heebo,sans-serif;background:#ECE7DC;color:#1F3A30;padding:20px;display:flex;gap:24px;align-items:flex-start}
.card{width:420px;background:#FBF8F1;border-radius:14px;padding:12px 14px 14px;box-shadow:0 10px 30px rgba(31,58,48,.18)}
.top{display:flex;justify-content:space-between;align-items:center;background:#2B4A3E;color:#fff;border-radius:8px;padding:5px 12px;font-size:12px}.top b{font-size:15px}
h1{font-size:23px;line-height:1.2;text-align:center;margin:10px 0 8px}
.hero{border-radius:10px;overflow:hidden;background:#fff;height:190px;display:flex;align-items:center;justify-content:center}.hero img{width:100%;height:100%;object-fit:cover}.hero .svg svg{height:175px;width:auto}
.facts{display:grid;grid-template-columns:repeat(4,1fr);border:1.5px solid #9FB09A;border-radius:10px;margin:10px 0;background:#fff}
.facts div{text-align:center;padding:6px 3px;border-inline-start:1px solid #DCE4D5;display:flex;flex-direction:column;align-items:center;gap:1px}.facts div:first-child{border:0}
.facts small{font-size:10px;color:#6b7f76}.facts b{font-size:11.5px;line-height:1.25}
.steps{list-style:none;display:grid;gap:4px}.steps li{display:flex;align-items:center;gap:8px;border:1.5px solid #2B4A3E;border-radius:8px;padding:3px 8px;font-size:13.5px;font-weight:600;background:#fff}
.steps span{background:#2B4A3E;color:#fff;border-radius:50%;width:20px;height:20px;display:inline-flex;align-items:center;justify-content:center;font-size:11px;flex:none}
.yn{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:10px 0 8px}.yn>div{border-radius:10px;padding:7px 10px;color:#fff}.y{background:#3E6B57}.n{background:#D9785F}
.yn h3{font-size:14px;margin-bottom:3px}.yn ul{padding-inline-start:16px;font-size:12px;line-height:1.35}
.avoid{display:flex;border-radius:8px;overflow:hidden;border:1.5px solid #D9785F;font-size:12px}.avoid b{background:#D9785F;color:#fff;padding:5px 10px;font-size:14px}.avoid span{padding:5px 10px;background:#FBEDE9;align-self:center}
</style></head><body>${P.map(card).join('')}</body></html>`);
const { chromium } = createRequire(import.meta.url)('playwright');
const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 1400, height: 1200 }, deviceScaleFactor: 2 });
await pg.goto('file://' + path.join(OUT, 'cards.html')); await pg.waitForTimeout(400);
const els = await pg.$$('.card'); for (let i = 0; i < els.length; i++) await els[i].screenshot({ path: path.join(OUT, `cards-${i + 1}.png`) });
await br.close(); console.log(`cards: ${P.length} -> out/cards.html`);
