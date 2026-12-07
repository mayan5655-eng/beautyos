// docs/protocol-book/build_spread.mjs
//
// Book layout (A4 pages, RTL, shown as two-page spreads): renders one protocol as a sequence of book pages
//   page 1: opener (title, purpose, who it suits, contraindications, equipment, preparation)
//   page 2: anatomy plate (face muscles + skin cross-section, vector Hebrew labels with leader lines)
//   page 3+: numbered steps (photo when there is one, "what to check", "when to stop")
//   last:   aftercare, when to refer, adjust table, sources + professional-review date, page glossary
// Outputs out/book-<id>.html, out/book-<id>.pdf and out/book-<id>-spread-N.png (preview of each spread).
//
//   node docs/protocol-book/build_spread.mjs [protocol-id]   (default: 03-01-classic-deep-cleansing)
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

import { DIR, J, css, protocolBlocks } from './spread_lib.mjs';

const OUT = path.join(DIR, 'out');
mkdirSync(OUT, { recursive: true });
const id = process.argv[2] || '03-01-classic-deep-cleansing';
const p = J(`protocols/${id}.json`);

// Fixed pages first (opener, anatomy plate); then the steps and closing blocks flow into as many pages as they
// need. The paginator runs in the page itself (so the HTML, the PDF and every one of the 500 protocols paginate the
// same way): it fills a page block by block and opens a new page when the next block would overflow.
const START = 41; // sample page number; the full-book build assigns real numbers
const { fixed, flow, shell } = protocolBlocks(p, { start: START });
const paginate = `<script>
(() => {
  const book = document.getElementById('book'), blocks = [...document.getElementById('flow').content.children];
  // a long opener never gets clipped: blocks that do not fit move to the start of the flow
  for (const fx of book.querySelectorAll('.page')) { const b = fx.querySelector('.body');
    while (b.scrollHeight > b.clientHeight + 1 && b.children.length > 1) blocks.unshift(b.removeChild(b.lastElementChild)); }
  const pages = [...book.querySelectorAll('.page')];
  let n = ${START} + pages.length, page = null;
  const open = () => { const d = document.createElement('div'); d.innerHTML = ${JSON.stringify(shell)}; page = d.firstElementChild;
    page.className = 'page ' + (n % 2 ? 'r' : 'l'); page.querySelector('.pn').textContent = n++; book.appendChild(page); pages.push(page); };
  open();
  for (const bl of blocks) {
    if (bl.classList.contains('newpage') && page.querySelector('.body').children.length) open();
    const body = page.querySelector('.body'); body.appendChild(bl);
    if (body.scrollHeight > body.clientHeight + 1 && body.children.length > 1) { body.removeChild(bl); open(); page.querySelector('.body').appendChild(bl); }
  }
  // a heading never ends a page
  for (const pg of pages) { const b = pg.querySelector('.body'), last = b.lastElementChild; const nx = pages[pages.indexOf(pg) + 1];
    if (last && last.matches('h2') && nx) nx.querySelector('.body').prepend(last); }
  book.innerHTML = '';
  for (let i = 0; i < pages.length; i += 2) { const s = document.createElement('div'); s.className = 'spread'; s.append(...pages.slice(i, i + 2)); book.appendChild(s); }
  document.body.dataset.ready = '1';
})();
<\/script>`;
const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${p.title} · התנ״ך של הקוסמטיקאית</title><style>${css}</style></head><body><div id="book">${fixed.join('')}</div><template id="flow">${flow.join('')}</template>${paginate}<div class="size" aria-label="גודל טקסט"><button onclick="z(1)" aria-label="הגדלת טקסט">א+</button><button onclick="z(-1)" aria-label="הקטנת טקסט">א-</button></div><script>let Z=1;try{Z=+localStorage.getItem('pb-zoom')||1}catch(e){}const zz=()=>{document.getElementById('book').style.zoom=Z};function z(d){Z=Math.min(1.8,Math.max(.8,Z+d*.15));try{localStorage.setItem('pb-zoom',Z)}catch(e){}zz()}zz()<\/script></body></html>`;
const file = path.join(OUT, `book-${id}.html`);
writeFileSync(file, html);

const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch();
const pg = await b.newPage({ viewport: { width: 1640, height: 1200 }, deviceScaleFactor: 1 });
await pg.goto(`file://${file}`);
await pg.waitForSelector('body[data-ready]');
await pg.waitForTimeout(300);
// overflow check: every page's content must fit inside the page
const over = await pg.$$eval('.page', (ps) => ps.map((x, i) => { const b = x.querySelector('.body'); return b.scrollHeight > b.clientHeight + 2 ? i + 1 : 0; }).filter(Boolean));
if (over.length) console.error(`overflowing page(s): ${over.join(', ')}`);
await pg.addStyleTag({ content: '.size{display:none}' });
const els = await pg.$$('.spread');
for (let i = 0; i < els.length; i++) await els[i].screenshot({ path: path.join(OUT, `book-${id}-spread-${i + 1}.png`) });
await pg.pdf({ path: path.join(OUT, `book-${id}.pdf`), format: 'A4', printBackground: true, preferCSSPageSize: true });
const np = await pg.$$eval('.page', (x) => x.length);
await b.close();
console.log(`${np} pages, ${els.length} spreads → out/book-${id}.{html,pdf}`);
