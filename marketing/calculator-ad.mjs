// marketing/calculator-ad.mjs
//
// A 20 s vertical ad (1080x1920, H.264 mp4, 30 fps) for the public money calculator (kalmea.app/calculator), in Hebrew,
// Arabic and English (owner, 2026-12-16). Built and recorded frame by frame the same way as cost-animation.mjs: nothing on
// the page runs by itself, everything is a pure function of the clock t, so every run gives the same video.
//
//   0.0-3.4   the hook: clients who have not been back for 3 months
//   3.6-9.4   the sum builds: 20 clients x 250 ₪, then the result counts up to "5,000 ₪ waiting in your calendar"
//   9.8-13.6  and every month they stay away: about 3,610 ₪
//  14.2-20.0  "how much is waiting for you?", free calculator, 30 seconds, no sign-up, and the calculator's address
//
// The numbers are NOT typed here: they are the calculator's own defaults run through its own math (lib/moneyCalc.ts), so the
// ad shows exactly what a visitor sees when she opens the page, and the address is the page's own (CALC_PATH).
//
//   node calculator-ad.mjs                     -> out/calculator-ad-he.mp4, -ar.mp4, -en.mp4
//   node calculator-ad.mjs --lang=ar           -> only the Arabic one
//   node calculator-ad.mjs --frame=8.8         -> out/calculator-frame-<lang>.png, one still per language (for checking)
//
// Text is laid out by Chromium in the DOM, one line per element with our own line breaks (no auto-wrap), and every amount is
// a number and a ₪ sign as separate flex children, so no bidi rule can move the sign to the other end of a line.

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { BASE, BRAND, OUT, openBrowser, log } from './lib.mjs';
import { DEFAULTS, calculate, CALC_PATH, fmt } from '../lib/moneyCalc.ts';

const require = createRequire(import.meta.url);
const ffmpeg = require('ffmpeg-static');

const FPS = 30, SECONDS = 20, W = 540, H = 960;
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1];
const stillAt = arg('frame');
const only = arg('lang');

const R = calculate(DEFAULTS);
if (R.waiting !== DEFAULTS.lapsed * DEFAULTS.price) throw new Error('the calculator math changed; check this ad before rendering');

// One entry per line. {n} is a number, {m} an amount in shekels; both are rendered as separate children.
const COPY = {
  he: {
    dir: 'rtl',
    hook: ['יש לך לקוחות', 'שלא חזרו כבר', '3 חודשים?'],
    r1: 'לקוחות שלא חזרו',
    r2: 'לטיפול',
    label: 'מחכים לך ביומן',
    m1: 'וכל חודש שהן לא חוזרות:',
    m2: ['בערך', '{m}', 'בחודש'],
    c1: ['כמה מחכה', 'לך?'],
    c2: 'מחשבון חינמי · 30 שניות · בלי הרשמה',
  },
  ar: {
    dir: 'rtl',
    hook: ['لديكِ زبونات', 'لم يعدن منذ', '3 أشهر؟'],
    r1: 'زبونة لم تعد',
    r2: 'للعلاج',
    label: 'تنتظركِ في جدولك',
    m1: 'وكل شهر لا يعدن فيه:',
    m2: ['حوالي', '{m}', 'في الشهر'],
    c1: ['كم ينتظركِ', 'أنتِ؟'],
    c2: 'حاسبة مجانية · 30 ثانية · بدون تسجيل',
  },
  en: {
    dir: 'ltr',
    hook: ['Clients who', 'haven\u2019t been back', 'in 3 months?'],
    r1: 'clients who never came back',
    r2: 'a treatment',
    label: 'waiting in your calendar',
    m1: 'And every month they stay away:',
    m2: ['about', '{m}', 'a month'],
    c1: ['How much is', 'waiting for you?'],
    c2: 'Free calculator · 30 seconds · no sign-up',
  },
};

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
// An amount: the number, then the ₪ sign, as two isolated children of a flex line (the calculator page writes "5,000 ₪" in all three languages).
const money = (id, v) => `<span class="amt"><bdi class="n"${id ? ` id="${id}"` : ''}>${fmt(v)}</bdi><bdi>₪</bdi></span>`;

function html(lang) {
  const c = COPY[lang];
  const ar = lang === 'ar';
  const head = ar ? "'Noto Sans Arabic',sans-serif" : 'KF,serif';
  const body = ar ? "'Noto Sans Arabic',sans-serif" : 'KA,sans-serif';
  const headW = ar ? 800 : 700;
  const url = `kalmea.app${CALC_PATH[lang]}`;
  return `<!doctype html><html lang="${lang}" dir="${c.dir}"><head><meta charset="utf-8">
${ar ? '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@600;800&display=block">' : ''}
<style>
@font-face{font-family:KF;src:url(${BASE}/design-fonts/FrankRuhlLibre-700.ttf);font-weight:700}
@font-face{font-family:KA;src:url(${BASE}/design-fonts/Assistant-600.ttf);font-weight:600}
html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:${BRAND.cream}}
#stage{position:absolute;inset:0;overflow:hidden}
.abs{position:absolute;left:0;right:0;text-align:center}
.hd{font-family:${head};font-weight:${headW};color:${BRAND.deep}}
.bd{font-family:${body};font-weight:600}
.line{display:flex;justify-content:center;align-items:baseline;gap:10px;white-space:nowrap}
.amt{display:inline-flex;align-items:baseline;gap:6px;direction:${c.dir}}
.amt .n{direction:ltr;unicode-bidi:isolate}
#card{position:absolute;left:34px;right:34px;top:250px;background:#fff;border-radius:22px;border:1px solid rgba(24,48,36,.08);box-shadow:0 1px 2px rgba(24,48,36,.04),0 18px 34px -20px rgba(24,48,36,.22);padding:26px 22px 30px}
.row{font-size:30px;color:#2A2233;height:58px}
.row .big{font-family:${head};font-weight:${headW};font-size:44px;color:${BRAND.deep}}
.row .op{font-family:KA,sans-serif;font-size:34px;color:${BRAND.petal}}
#rule{height:3px;background:${BRAND.petal};border-radius:2px;margin:16px auto 18px;width:0}
#total{font-size:76px;line-height:1.05}
#tlabel{font-size:28px;color:#4a5a54;margin-top:6px}
#month{position:absolute;left:34px;right:34px;top:690px;background:${BRAND.palePetal};border-radius:18px;padding:20px 16px}
#month .a{font-size:26px;color:#4a5a54}
#month .b{font-size:40px;margin-top:6px}
#pill{display:inline-block;background:${BRAND.deep};color:#fff;border-radius:999px;padding:16px 28px;font-size:27px;direction:ltr}
</style></head><body><div id="stage">
<img src="${BASE}/flower-full.png" style="position:absolute;${c.dir === 'rtl' ? 'left' : 'right'}:-90px;top:-70px;width:330px;opacity:.07">
<img id="head" src="${BASE}/kalmea-wordmark.png" style="position:absolute;left:190px;width:160px;top:54px;opacity:0">

<div id="hook" class="abs hd" style="top:300px;font-size:${ar ? 54 : 60}px;line-height:1.3">${c.hook.map((l) => `<div class="hl" style="opacity:0">${esc(l)}</div>`).join('')}</div>

<div id="card" style="opacity:0">
  <div class="line row" id="r1" style="opacity:0"><bdi class="big">${DEFAULTS.lapsed}</bdi><span class="bd">${esc(c.r1)}</span></div>
  <div class="line row" id="r2" style="opacity:0"><span class="op">×</span><span class="big">${money('', DEFAULTS.price)}</span><span class="bd">${esc(c.r2)}</span></div>
  <div id="rule"></div>
  <div class="line hd" id="total" style="opacity:0">${money('num', 0)}</div>
  <div class="abs bd" id="tlabel" style="position:static;opacity:0">${esc(c.label)}</div>
</div>

<div id="month" class="abs" style="opacity:0;text-align:center">
  <div class="a bd">${esc(c.m1)}</div>
  <div class="b line hd">${c.m2.map((p) => (p === '{m}' ? money('', R.monthly) : `<span>${esc(p)}</span>`)).join('')}</div>
</div>

<img id="endflower" src="${BASE}/flower-full.png" style="position:absolute;left:215px;width:110px;top:230px;opacity:0">
<div id="c1" class="abs hd" style="top:${ar ? 350 : 370}px;font-size:${ar ? 56 : 62}px;line-height:${ar ? 1.5 : 1.2};opacity:0">${c.c1.map((l) => `<div>${esc(l)}</div>`).join('')}</div>
<div id="c2" class="abs bd" style="top:560px;font-size:25px;color:#4a5a54;opacity:0">${esc(c.c2)}</div>
<div id="url" class="abs" style="top:640px;opacity:0"><span id="pill" class="bd">${url}</span></div>
</div><script>
const clamp = (x) => Math.max(0, Math.min(1, x));
const out3 = (x) => 1 - Math.pow(1 - clamp(x), 3);
const inOut = (x) => { x = clamp(x); return x < .5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2; };
const $ = (id) => document.getElementById(id);
const show = (el, p, dy = 14) => { el.style.opacity = p; el.style.transform = 'translateY(' + (1 - p) * dy + 'px)'; };
const hook = [...document.querySelectorAll('.hl')];
const TOTAL = ${R.waiting};
window.__t = (t) => {
  // the small wordmark stays at the top until the close
  $('head').style.opacity = out3((t - .2) / .8) * (1 - inOut((t - 13.8) / .6));
  // hook: three lines, 0.45 s apart, leave at 3.0-3.5
  const hl = 1 - inOut((t - 3.0) / .5);
  hook.forEach((el, i) => show(el, out3((t - (.4 + i * .45)) / .6) * hl, 18));
  // the sum
  const leave = 1 - inOut((t - 13.6) / .6);
  $('card').style.opacity = out3((t - 3.5) / .4) * leave;
  show($('r1'), out3((t - 3.8) / .6) * leave);
  show($('r2'), out3((t - 4.9) / .6) * leave);
  $('rule').style.width = (out3((t - 6.0) / .7) * 100) + '%';
  const cu = out3((t - 6.4) / 2.2);
  show($('total'), out3((t - 6.4) / .5) * leave);
  $('num').textContent = Math.min(TOTAL, Math.round(TOTAL * cu / 10) * 10).toLocaleString('en-US');
  show($('tlabel'), out3((t - 8.2) / .6) * leave);
  // the monthly line
  show($('month'), out3((t - 9.9) / .7) * leave, 18);
  // close
  const ef = out3((t - 14.2) / 1.0);
  $('endflower').style.opacity = ef; $('endflower').style.transform = 'translateY(' + (1 - ef) * 20 + 'px) rotate(' + (1 - ef) * 8 + 'deg)';
  show($('c1'), out3((t - 14.6) / .9));
  show($('c2'), out3((t - 15.8) / .7));
  const u = out3((t - 16.6) / .7);
  show($('url'), u, 10);
  $('pill').style.transform = 'scale(' + (1 + .04 * Math.sin(Math.max(0, t - 17.6) * 3) * clamp(t - 17.4)) + ')';
};
window.__t(0);
</script></body></html>`;
}

fs.mkdirSync(OUT, { recursive: true });
const browser = await openBrowser();
for (const lang of Object.keys(COPY).filter((l) => !only || l === only)) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, locale: lang === 'en' ? 'en-US' : lang === 'ar' ? 'ar' : 'he-IL' });
  const page = await ctx.newPage();
  await page.setContent(html(lang), { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
  // Fail rather than render in a fallback font.
  const fonts = await page.evaluate((ar) => (ar ? [document.fonts.check("800 40px 'Noto Sans Arabic'", 'كم')] : [document.fonts.check('700 40px KF', 'א'), document.fonts.check('600 40px KA', 'א')]), lang === 'ar');
  if (fonts.includes(false)) throw new Error(`${lang}: a brand font did not load`);
  // No line may run off the frame.
  const over = await page.evaluate((w) => [...document.querySelectorAll('.line, .hl, #c1 div, #c2, #pill, #month .a')].filter((el) => { const r = el.getBoundingClientRect(); return el.scrollWidth > el.clientWidth + 1 || r.left < 0 || r.right > w; }).map((el) => el.textContent), W);
  if (over.length) throw new Error(`${lang}: text runs off the frame: ${over.join(' | ')}`);

  if (stillAt) {
    await page.evaluate((t) => window.__t(t), +stillAt);
    const f = path.join(OUT, `calculator-frame-${lang}.png`);
    await page.screenshot({ path: f });
    log(`${lang} still at t=${stillAt}s -> ${f}`);
    await ctx.close();
    continue;
  }

  const outFile = path.join(OUT, `calculator-ad-${lang}.mp4`);
  const enc = spawn(ffmpeg, ['-y', '-f', 'image2pipe', '-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '17', '-preset', 'medium', '-r', String(FPS), '-movflags', '+faststart', outFile], { stdio: ['pipe', 'ignore', 'pipe'] });
  let encErr = ''; enc.stderr.on('data', (d) => { encErr += d; });
  const done = new Promise((res) => enc.on('close', res));
  const N = FPS * SECONDS;
  for (let i = 0; i < N; i++) {
    await page.evaluate((t) => window.__t(t), i / FPS);
    const png = await page.screenshot({ type: 'png' });
    if (!enc.stdin.write(png)) await new Promise((r) => enc.stdin.once('drain', r));
    if (i % 150 === 0) log(`${lang} frame ${i}/${N}`);
  }
  enc.stdin.end();
  const code = await done;
  await ctx.close();
  if (code !== 0) { console.error(encErr.slice(-800)); process.exit(1); }
  log(`${lang}: ${N} frames -> ${outFile}`);
}
await browser.close();
