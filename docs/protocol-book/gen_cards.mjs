// "At a glance" visual card per protocol (markup and CSS: card_lib.mjs, shared with the book and the web edition).
// Built from the protocol JSON only (no new claims).
// Usage:
//   node gen_cards.mjs [id ...]   sample mode for review -> out/cards.html + out/cards-<n>.png (pictures embedded)
//   node gen_cards.mjs --pdf      every protocol, in book order, one card per A4 page -> out/cards.pdf
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { cardHtml, CARD_CSS, FIT_JS } from './card_lib.mjs';
const DIR = path.dirname(new URL(import.meta.url).pathname), OUT = path.join(DIR, 'out');
const files = readdirSync(path.join(DIR, 'protocols')).filter((f) => f.endsWith('.json'));
const load = (id) => JSON.parse(readFileSync(path.join(DIR, 'protocols', files.find((f) => f.startsWith(id))), 'utf8'));
const font = `file://${path.resolve(DIR, '../../public/design-fonts/Heebo.ttf')}`;
const FONT_CSS = `@font-face{font-family:Heebo;src:url(${font});font-weight:100 900}`;
const { chromium } = createRequire(import.meta.url)('playwright');
const PDF = process.argv.includes('--pdf');

if (!PDF) {
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : ['03-01', '04-03', '18-01'];
  const b64 = (f, type = 'jpeg') => `data:image/${type};base64,${readFileSync(path.join(DIR, 'images', f)).toString('base64')}`;
  const LOGO = b64('logo-kalmea.png', 'png');
  const P = ids.map(load);
  writeFileSync(path.join(OUT, 'cards.html'), `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><style>${FONT_CSS}*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Heebo,sans-serif;background:#ECE7DC;padding:20px;display:flex;flex-wrap:wrap;gap:24px;align-items:flex-start}.gc{flex:none;width:440px}${CARD_CSS}</style></head>
<body>${P.map((p) => cardHtml(p, { img: (f) => b64(f), logo: LOGO })).join('')}</body></html>`);
  const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 1400, height: 1200 }, deviceScaleFactor: 2 });
  await pg.goto('file://' + path.join(OUT, 'cards.html')); await pg.waitForTimeout(400);
  const els = await pg.$$('.gc'); for (let i = 0; i < els.length; i++) await els[i].screenshot({ path: path.join(OUT, `cards-${i + 1}.png`) });
  await br.close(); console.log(`cards: ${P.length} -> out/cards.html`);
} else {
  // book order: chapters.json, protocols only (chapter 1 is the foundations)
  const ORDER = JSON.parse(readFileSync(path.join(DIR, 'chapters.json'), 'utf8')).flatMap((c) => c.protocols || []).map((x) => x.id)
    .filter((id) => files.some((f) => f.startsWith(id)));
  const P = ORDER.map(load);
  const IMG = `file://${path.join(DIR, 'images')}/`;
  const sheet = (p) => `<div class="sheet">${cardHtml(p, { img: (f) => IMG + f, logo: `${IMG}logo-kalmea.png`, foot: `הפרוטוקול המלא בתנ״ך של הקוסמטיקאית, פרוטוקול <bdi>${p.number}</bdi>`, fill: true })}</div>`;
  const file = path.join(OUT, 'cards-print.html');
  writeFileSync(file, `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>כרטיסי מבט אחד</title><style>${FONT_CSS}
@page{size:A4;margin:0}*{box-sizing:border-box;margin:0;padding:0}html,body{background:#fff}
.sheet{width:210mm;height:297mm;padding:12mm 13mm;display:flex;flex-direction:column;break-after:page;overflow:hidden}.sheet:last-child{break-after:auto}
${CARD_CSS}</style></head><body>${P.map(sheet).join('')}<script>${FIT_JS}
(async () => { await document.fonts.load('400 10pt Heebo'); await document.fonts.load('800 10pt Heebo'); await document.fonts.ready;
  const r = { capped: [], fail: [] };
  for (const s of document.querySelectorAll('.sheet')) { const gc = s.querySelector('.gc'); const ok = fitCard(gc, s);
    const num = gc.querySelector('.gc-num').textContent; if (!ok) r.fail.push(num); else if (gc.dataset.capped) r.capped.push(num); }
  window.RES = r; document.body.dataset.ready = '1'; })();
<\/script></body></html>`);
  const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 900, height: 1200 } });
  await pg.emulateMedia({ media: 'print' });
  await pg.goto('file://' + file, { timeout: 600000 }); await pg.waitForSelector('body[data-ready]', { timeout: 600000 });
  const r = await pg.evaluate(() => window.RES);
  await pg.pdf({ path: path.join(OUT, 'cards.pdf'), printBackground: true, preferCSSPageSize: true, timeout: 0 });
  await br.close();
  console.log(`cards.pdf: ${P.length} cards${r.capped.length ? `, step list shortened on ${r.capped.join(', ')}` : ''}`);
  if (r.fail.length) { console.error(`cards that do not fit one page: ${r.fail.join(', ')}`); process.exitCode = 1; }
}
