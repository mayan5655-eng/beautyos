// docs/protocol-book/card_lib.mjs
//
// The "at a glance" card of one protocol: picture, numbered steps, four key facts with icons, yes / no boxes, the three
// intensities and the one mistake to avoid. Built from the protocol JSON only (no new claims).
// One source for the three places it appears:
//   gen_cards.mjs   sample PNGs (review) and out/cards.pdf (printable, one card per A4 page)
//   build_book.mjs  the first page of every protocol in the book
//   gen_web.mjs     the top of every protocol page on the phone site
//
//   cardHtml(p, { img, logo, foot, fill })
//     img(file)  -> URL of a picture in images/ (file://, a relative web path or a data: URL)
//     logo       -> URL of the logo, or '' for none (the book page header already carries it)
//     foot       -> the line under the card
//     fill       -> true on a fixed-size page: the card stretches to the page and FIT_JS shrinks it to fit
//   CARD_CSS     every rule is scoped to .gc / .gc-*, so it can sit next to the book and web styles
//   FIT_JS       defines window.fitCard(card, box): sizes a fill card to its box, nothing is ever cut
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { illFor } from './illmap.mjs';
import { photoFor } from './photos.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
let FORM_WORD = 'הטופס'; // set per card by cardHtml (the English edition says "the form")
const clean = (s) => String(s ?? '').replace(/<[^>]+>/g, '').replace(/\[\[(.+?)\]\]/g, '$1').replace(/\{\{form:[a-z-]+\}\}/g, FORM_WORD).trim();
// number ranges such as 30–45 or IV–VI stay left to right, and on one line, inside the Hebrew line
const esc = (s) => clean(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/(\d+%?|\b[IVX]+)\s*–\s*(\d+%?|[IVX]+\b)/g, '<span dir="ltr" style="unicode-bidi:isolate;white-space:nowrap">$1–$2</span>');
// the first clause only (before ":" or "("), for the short yes / no lines and the intensities
const short = (s) => { const c = clean(s), a = c.split(/[:(]/)[0].trim(); return esc(a || c); };

const I = {
  'זמן': '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  'עומק': '<path d="M3 8h18M3 12h18M3 16h18"/><path d="M12 4v16" stroke-dasharray="2 2"/>',
  'תדירות': '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  'הריון והנקה': '<circle cx="12" cy="6" r="2.5"/><path d="M10 10c-2 2-2 6 0 9h5c2-1 3-4 1-6-1-1-2-2-3-3z"/>',
};
const icon = (k) => `<svg viewBox="0 0 24 24" fill="none" stroke="#2B4A3E" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;

// the picture file a card uses ('' when it shows a drawing instead)
export const cardPhoto = (p) => photoFor(p) || '';

// en: the UK English edition (labels, arrow direction). twin: the Hebrew protocol with the same id, because the picture and
// illustration rules (photos.mjs, illmap.mjs) match Hebrew titles; the English glance keys map onto the Hebrew icon keys.
const L_EN = { time: 'Time', depth: 'Depth', freq: 'Frequency', preg: 'Pregnancy and breastfeeding', chapter: 'Chapter', route: 'Treatment route', who: 'Who for', no: 'Not today', cols: 'Same treatment, three intensities', s: 'Stricter', m: 'Standard', r: 'Less strict', foot: 'The full protocol is below' };
export function cardHtml(p, { img = (f) => `images/${f}`, logo = '', foot = 'הפרוטוקול המלא בעמודים הבאים', fill = false, en = false, twin = null } = {}) {
  FORM_WORD = en ? 'the form' : 'הטופס';
  const G = Object.fromEntries(p.glance || []);
  const src = twin || p;
  const ph = photoFor(src);
  const ill = ph ? '' : illFor(src).find(Boolean);
  const pic = ph ? `<img src="${img(ph)}" alt="">` : ill ? readFileSync(path.join(DIR, en && existsSync(path.join(DIR, 'illustrations-en', ill)) ? 'illustrations-en' : 'illustrations', ill), 'utf8') : '';
  const FK = en ? [['time', 'זמן'], ['depth', 'עומק'], ['freq', 'תדירות'], ['preg', 'הריון והנקה']] : [['זמן', 'זמן'], ['עומק', 'עומק'], ['תדירות', 'תדירות'], ['הריון והנקה', 'הריון והנקה']];
  const facts = FK.map(([k, ik]) => [en ? L_EN[k] : k, ik]).filter(([k]) => G[k]).map(([k, ik]) => `<div>${icon(ik)}<p><small>${k}</small>${esc(G[k])}</p></div>`).join('');
  const route = p.steps.map((s, i) => `<li><i>${i + 1}</i><span>${esc(s.title)}</span></li>`).join('');
  const yes = (p.suits || []).slice(0, 3).map(short).filter(Boolean).map((x) => `<li>${x}</li>`).join('');
  const no = (p.contra?.items || []).slice(0, 3).map(short).filter(Boolean).map((x) => `<li>${x}</li>`).join('');
  const W = p.adjust?.who;
  const T = en ? { cols: L_EN.cols, s: L_EN.s, m: L_EN.m, r: L_EN.r, arrow: '→', ch: `${L_EN.chapter} ${p.chapter}`, route: L_EN.route, who: L_EN.who, no: L_EN.no }
    : { cols: 'אותו טיפול, שלוש עוצמות', s: 'מחמיר', m: 'רגיל', r: 'פחות מחמיר', arrow: '←', ch: `פרק ${p.chapter}`, route: 'מסלול הטיפול', who: 'למי', no: 'לא היום' };
  const cols = W ? `<div class="gc-cols"><p class="gc-h">${T.cols}</p><div><p><b>${T.s}</b>${short(W.s)}</p><p><b>${T.m}</b>${short(W.m)}</p><p><b>${T.r}</b>${short(W.r)}</p></div></div>` : '';
  const m = p.mistakes?.[0];
  const swap = m ? `<div class="gc-swap"><p class="gc-bad">${esc(m[0])}</p><span aria-hidden="true">${T.arrow}</span><p class="gc-good">${esc(m[1])}</p></div>` : '';
  return `<section class="gc${fill ? ' gc-fill' : ''}" data-steps="${p.steps.length}"><div class="gc-top">${logo ? `<img class="gc-logo" src="${logo}" alt="kalmea">` : ''}<span class="gc-num"><bdi>${p.number}</bdi></span></div>
<p class="gc-title">${esc(p.title)}</p><p class="gc-ch">${T.ch} · ${esc(p.chapterTitle)}</p>
${facts ? `<div class="gc-facts">${facts}</div>` : ''}
<div class="gc-body"><div class="gc-route"><p class="gc-h">${T.route}</p><ol>${route}</ol></div>
<div class="gc-side">${pic ? `<div class="gc-pic">${pic}</div>` : ''}
<div class="gc-who">${yes ? `<p class="gc-h">${T.who}</p><ul class="gc-y">${yes}</ul>` : ''}${no ? `<p class="gc-h">${T.no}</p><ul class="gc-n">${no}</ul>` : ''}</div></div></div>
${cols}${swap}<p class="gc-foot">${foot}</p></section>`;
}

// Sizes are written in "u" (1u = 1px on the phone; on a print page FIT_JS sets --u so the card fills the page).
const U = (css) => css.replace(/(-?\d*\.?\d+)u\b/g, 'calc(var(--u) * $1)');
const CSS_SRC = `
.gc,.gc *{box-sizing:border-box;margin:0;padding:0}
.gc{--u:1px;container-type:inline-size;font-family:Heebo,sans-serif;color:#1F3A30;background:#FBF8F1;border:1px solid #E7DFD0;border-radius:22u;padding:16u 18u 12u;
  box-shadow:0 10u 30u rgba(31,58,48,.16);text-align:right;line-height:1.35;display:flex;flex-direction:column;gap:0}
.gc-top{display:flex;justify-content:space-between;align-items:center;min-height:26u}.gc-logo{height:30u;width:auto;display:block}
.gc-num{background:#E9A9A1;color:#1F3A30;font-weight:800;border-radius:999px;padding:3u 12u;font-size:15u;line-height:1.35}
.gc .gc-title{font-size:24u;line-height:1.2;font-weight:800;margin:8u 0 2u}.gc .gc-ch{font-size:11.5u;color:#5f766b;margin-bottom:10u}
.gc .gc-h{font-size:12u;letter-spacing:.04em;color:#5f766b;font-weight:700;margin:0 0 5u;line-height:1.35}
.gc-facts{display:grid;grid-template-columns:1fr 1fr;gap:6u 12u;padding:9u 10u;background:#EDF1E9;border-radius:14u}
.gc-facts div{display:flex;gap:7u;align-items:center}.gc-facts svg{width:22u;height:22u;flex:none;display:block}
.gc-facts p{font-size:12u;font-weight:600;line-height:1.25}.gc-facts small{display:block;font-size:10u;color:#5f766b;font-weight:400}
.gc-body{display:grid;grid-template-columns:1.15fr 1fr;gap:12u;margin:12u 0}
.gc-route ol{list-style:none;position:relative}.gc-route ol:before{content:"";position:absolute;right:10u;top:8u;bottom:8u;border-right:2px dotted #9FB09A}
.gc-route li{display:flex;align-items:center;gap:7u;font-size:12.5u;line-height:1.3;font-weight:600;padding:2.5u 0;position:relative;margin:0}
.gc-route i{font-style:normal;width:22u;height:22u;border-radius:50%;background:#FBF8F1;border:2px solid #2B4A3E;display:inline-flex;align-items:center;justify-content:center;font-size:10.5u;flex:none;z-index:1}
.gc-route li.gc-more{color:#5f766b;font-weight:600}.gc-route li.gc-more i{border-style:dotted;color:#5f766b}
.gc-side{display:flex;flex-direction:column;min-width:0}
.gc-pic{border-radius:16u;overflow:hidden;background:#fff;height:150u;display:flex;align-items:center;justify-content:center;margin-bottom:10u;flex:none}
.gc-pic img{width:100%;height:100%;object-fit:cover;display:block}.gc-pic svg{height:92%;width:auto;max-width:100%;display:block}
.gc-who ul{list-style:none;margin-bottom:8u}.gc-who li{font-size:11.5u;line-height:1.35;padding-inline-start:16u;position:relative;margin:2u 0}
.gc-who .gc-y li:before{content:"✓";position:absolute;right:0;color:#3E6B57;font-weight:800}.gc-who .gc-n li:before{content:"✕";position:absolute;right:0;color:#C0574A;font-weight:800}
.gc-cols{margin:2u 0 10u}.gc-cols div{display:grid;grid-template-columns:repeat(3,1fr);gap:6u}
.gc-cols p{font-size:10.5u;line-height:1.3;border-radius:10u;padding:5u 7u}.gc-cols b{display:block;font-size:11u}
.gc-cols div p:nth-child(1){background:#F6E1DD}.gc-cols div p:nth-child(2){background:#EDF1E9}.gc-cols div p:nth-child(3){background:#DCE4D5}
.gc-swap{display:flex;align-items:stretch;gap:6u}.gc-swap p{flex:1;border-radius:12u;padding:6u 9u;font-size:11.5u;line-height:1.3}.gc-swap span{align-self:center;color:#5f766b;font-size:12u}
.gc .gc-bad{background:#fff;border:1.5px dashed #C0574A;text-decoration:line-through;text-decoration-color:rgba(192,87,74,.5)}.gc .gc-good{background:#2B4A3E;color:#fff}
.gc .gc-foot{text-align:center;font-size:10u;color:#7d8f86;margin-top:9u}
/* a narrow phone: steps full width, then picture and yes / no side by side */
@container (max-width:400px){.gc-body{grid-template-columns:1fr}.gc-side{display:grid;grid-template-columns:1fr 1.25fr;gap:10u;align-items:start}.gc-pic{height:auto;aspect-ratio:4/5;margin:0}
  .gc-cols div{grid-template-columns:1fr}.gc .gc-title{font-size:22u}}
/* on a print page: no shadow, the card fills the page, spare height goes to the picture and the steps */
.gc-fill{box-shadow:none;flex:1 1 auto;min-height:0;break-inside:avoid}
.gc-fill.gc-grow .gc-body{flex:1 1 auto}.gc-fill.gc-grow .gc-pic{flex:1 1 150u;height:auto;min-height:150u}
.gc-fill.gc-grow .gc-route{display:flex;flex-direction:column}.gc-fill.gc-grow .gc-route ol{flex:1 1 auto;display:flex;flex-direction:column;justify-content:space-evenly}
.gc-fill.gc-tight .gc-route li{font-size:11u;padding:1u 0}.gc-fill.gc-tight .gc-route i{width:19u;height:19u;font-size:9.5u}
.gc-fill.gc-tight .gc-who li{font-size:10.5u}.gc-fill.gc-tight .gc-pic{height:110u}
`;
export const CARD_CSS = U(CSS_SRC);
// the same card left to right (UK English edition): text, dotted route line and the check / cross marks start on the left
export const CARD_CSS_EN = U(CSS_SRC.replace('text-align:right', 'text-align:left').replace('right:10u;top:8u;bottom:8u;border-right:2px dotted', 'left:10u;top:8u;bottom:8u;border-left:2px dotted')
  .replace('content:"✓";position:absolute;right:0', 'content:"✓";position:absolute;left:0').replace('content:"✕";position:absolute;right:0', 'content:"✕";position:absolute;left:0'));

// Runs in the page (book paginator, cards.pdf). For every fill card: the largest --u (up to the width of the design)
// at which the whole card fits its box; below the smallest comfortable size the step list gets tighter, then shows the
// first steps and "ועוד N שלבים". The card is never cut: if nothing fits, the page overflow check reports it.
export const FIT_JS = `window.fitCard = (gc, box) => {
  const cs = getComputedStyle(box), px = (k) => parseFloat(cs[k]) || 0;
  const W = box.clientWidth - px('paddingLeft') - px('paddingRight'), H = box.clientHeight - px('paddingTop') - px('paddingBottom'), fits = () => gc.offsetHeight <= H + 0.5;
  gc.classList.remove('gc-grow'); gc.style.flex = 'none';
  const MAX = Math.min(W / 440, 2), MIN = 1;
  const tryU = () => { for (let u = MAX; u >= MIN - 1e-6; u -= 0.02) { gc.style.setProperty('--u', u.toFixed(3) + 'px'); if (fits()) return true; } return false; };
  let ok = tryU();
  if (!ok) { gc.classList.add('gc-tight'); ok = tryU(); }
  if (!ok) {
    const ol = gc.querySelector('.gc-route ol'), items = [...ol.children], n = items.length;
    const more = document.createElement('li'); more.className = 'gc-more'; more.innerHTML = '<i>+</i><span></span>'; ol.appendChild(more);
    for (let k = n - 1; k >= 3 && !ok; k--) { items.forEach((li, i) => { li.style.display = i < k ? '' : 'none'; }); more.querySelector('span').textContent = n - k === 1 ? 'ועוד שלב אחד' : 'ועוד ' + (n - k) + ' שלבים'; ok = fits(); }
    gc.dataset.capped = ok ? '1' : 'fail';
  }
  gc.style.flex = ''; gc.classList.add('gc-grow');
  return ok;
};`;
