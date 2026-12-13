// Step-by-step explainer video per protocol (vertical 1080x1920, MP4). Built only from the protocol JSON, the
// owner-approved images and our drawings: no new claims. Text is laid out by Chromium (real Hebrew shaping),
// one frame at a time, then encoded with ffmpeg.
// Usage: node gen_video.mjs <id prefix> [...]  -> out/video/<id>.mp4
//        node gen_video.mjs --all [--jobs 3] [--force]   (skips videos that already exist unless --force)
// OUT_W (default 720) sets the output width; the layout is always drawn at 1080x1920 and scaled.
import { readFileSync, readdirSync, mkdirSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { illFor } from './illmap.mjs';
import { stepPhoto, STEP_MATCH } from './photos.mjs';
import { FORMS } from './spread_lib.mjs';
const DIR = path.dirname(new URL(import.meta.url).pathname), OUT = path.join(DIR, 'out', 'video');
mkdirSync(OUT, { recursive: true });
const OUT_W = Number(process.env.OUT_W || 720), FPS = 25, W = 1080, H = 1920, INTRO = 3, STEP = 5, END = 3, FADE = 0.35;
const files = readdirSync(path.join(DIR, 'protocols'));
const clean = (s) => String(s ?? '').replace(/<[^>]+>/g, '').replace(/\[\[(.+?)\]\]/g, '$1').replace(/\{\{form:([a-z-]+)\}\}/g, (_, f) => FORMS[f]?.title || 'הטופס').replace(/\s+/g, ' ').trim();
const esc = (s) => clean(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
// the first one or two sentences, so a step can be read in a few seconds
const lead = (t) => { const ss = clean(t).match(/[^.]+\./g) || [clean(t)]; let o = ss[0]; if (o.length < 70 && ss[1] && (o + ss[1]).length < 150) o += ss[1]; return o.trim(); };
const b64 = (f, mime) => `data:${mime};base64,${readFileSync(path.join(DIR, f)).toString('base64')}`;
const font = `file://${path.resolve(DIR, '../../public/design-fonts/Heebo.ttf')}`;
const LOGO = b64('images/logo-kalmea.png', 'image/png');

const page = (p) => {
  const IL = illFor(p);
  const slides = [];
  const cover = stepPhoto(p, { title: '' });
  slides.push({ d: INTRO, html: `<div class="intro">${cover ? `<div class="ph"><img src="${b64('images/' + cover, 'image/jpeg')}"></div>` : ''}
    <span class="num"><bdi>${p.number}</bdi></span><h1>${esc(p.title)}</h1><p class="sub">${p.steps.length} שלבים, צעד אחר צעד</p></div>` });
  p.steps.forEach((s, i) => {
    const ill = IL[i] ? `<div class="ill">${readFileSync(path.join(DIR, 'illustrations', IL[i]), 'utf8')}</div>` : '';
    const ph = !ill && STEP_MATCH(p, s);
    const vis = ill || (ph ? `<div class="ph"><img src="${b64('images/' + ph, 'image/jpeg')}"></div>` : `<div class="big"><b>${i + 1}</b></div>`);
    slides.push({ d: STEP, html: `<div class="step">${vis}<div class="txt"><p class="k"><i>${i + 1}</i><span>שלב ${i + 1} מתוך ${p.steps.length}</span></p>
      <h2>${esc(s.title)}</h2><p class="do">${esc(lead(s.text))}</p>${s.check ? `<p class="chk"><b>בודקות:</b> ${esc(lead(s.check))}</p>` : ''}</div></div>` });
  });
  slides.push({ d: END, html: `<div class="end"><img class="lg" src="${LOGO}"><h2>הפרוטוקול המלא, עם הסיבות, ההתאמות ומתי עוצרים</h2><p>${esc(p.title)} · <bdi>${p.number}</bdi></p></div>` });
  return { slides, html: `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><style>
@font-face{font-family:Heebo;src:url(${font});font-weight:100 900}*{box-sizing:border-box;margin:0;padding:0}
html,body{width:${W}px;height:${H}px;overflow:hidden;background:#FBF8F1;font-family:Heebo,sans-serif;color:#1F3A30}
.s{position:absolute;inset:0;opacity:0;background:#FBF8F1;padding:130px 80px 120px;display:flex;flex-direction:column}
.bar{position:absolute;top:60px;right:80px;left:80px;height:8px;border-radius:9px;background:#E7DFD0;z-index:5}.bar b{display:block;height:100%;border-radius:9px;background:#9FB09A;width:0}
.brand{position:absolute;bottom:50px;left:0;right:0;text-align:center;z-index:5}.brand img{height:54px}
.ph{border-radius:44px;overflow:hidden;height:820px;flex:none;box-shadow:0 18px 50px rgba(31,58,48,.18)}.ph img{width:100%;height:100%;object-fit:cover;transform:scale(var(--z,1))}
.ill{height:820px;flex:none;background:#fff;border-radius:44px;display:flex;align-items:center;justify-content:center;padding:40px;box-shadow:0 18px 50px rgba(31,58,48,.12)}.ill svg{width:100%;height:100%;transform:scale(var(--z,1))}
.big{height:620px;flex:none;display:flex;align-items:center;justify-content:center;border-radius:44px;background:#EDF1E9}.big b{font-size:420px;font-weight:800;color:#9FB09A;line-height:1;transform:scale(var(--z,1))}
.intro .num{align-self:flex-start;margin-top:70px;background:#E9A9A1;border-radius:999px;padding:8px 34px;font-size:46px;font-weight:800}
.intro h1{font-size:92px;line-height:1.12;margin-top:30px;font-weight:800}.intro .sub{font-size:44px;color:#6b7f76;margin-top:24px}
.txt{margin-top:64px;transform:translateY(var(--y,0))}
.k{display:flex;align-items:center;gap:22px;font-size:38px;color:#6b7f76;font-weight:600}.k i{font-style:normal;width:84px;height:84px;border-radius:50%;border:5px solid #2B4A3E;display:inline-flex;align-items:center;justify-content:center;font-size:44px;font-weight:800;color:#1F3A30;background:#FBF8F1}
h2{font-size:72px;line-height:1.15;font-weight:800;margin:26px 0 22px}.do{font-size:44px;line-height:1.45}
.chk{margin-top:30px;font-size:38px;line-height:1.4;background:#EDF1E9;border-radius:28px;padding:22px 30px}
.end{justify-content:center;text-align:center;align-items:center}.end .lg{height:120px;margin-bottom:60px}.end h2{font-size:64px}.end p{font-size:40px;color:#6b7f76}
</style></head><body><div class="bar"><b></b></div>${slides.map((s, i) => `<div class="s ${s.html.match(/class="(\w+)/)[1]}-w" id="s${i}">${s.html}</div>`).join('')}
<div class="brand" id="brand"><img src="${LOGO}"></div>
<script>
const D=${JSON.stringify(slides.map((s) => s.d))},F=${FADE};let st=[];D.reduce((a,d)=>(st.push(a),a+d),0);
const T=D.reduce((a,b)=>a+b,0);
window.setT=(t)=>{D.forEach((d,i)=>{const el=document.getElementById('s'+i),u=t-st[i];
 const O=0.25;let o=u<0?0:u<F?u/F:(u<=d-O||i===D.length-1)?1:u<=d?(d-u)/O:0;if(i===0&&u<F)o=1;el.style.opacity=Math.max(0,Math.min(1,o));
 const k=Math.max(0,Math.min(1,u/d));el.style.setProperty('--z',(1+0.06*k).toFixed(4));
 const e=Math.max(0,Math.min(1,(u-0.1)/0.6));el.style.setProperty('--y',(40*(1-e)*(1-e)).toFixed(1)+'px');});
 const n=D.length-2,cur=Math.min(n,Math.max(0,st.findLastIndex(x=>x<=t)));document.querySelector('.bar b').style.width=(100*Math.min(1,Math.max(0,(t-st[1])/(st[D.length-1]-st[1])))).toFixed(2)+'%';
 document.querySelector('.bar').style.opacity=t<st[1]||t>=st[D.length-1]?0:1;document.getElementById('brand').style.opacity=t>=st[D.length-1]?0:1;};
window.TOTAL=T;
</script></body></html>` };
};

const argv = process.argv.slice(2), flag = (k) => argv.includes(k);
const JOBS = Number(argv[argv.indexOf('--jobs') + 1]) || 3;
let ids = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--jobs');
if (flag('--all')) ids = files.filter((f) => f.endsWith('.json')).map((f) => f.replace(/\.json$/, '')).sort();
if (!flag('--force')) ids = ids.filter((id) => !existsSync(path.join(OUT, `${files.find((f) => f.startsWith(id))?.replace(/\.json$/, '')}.mp4`)));
// the parent splits the work across JOBS child processes (one browser each)
if (flag('--all') && !process.env.VIDEO_CHILD) {
  console.log(`videos to render: ${ids.length}, jobs: ${JOBS}`);
  const parts = Array.from({ length: JOBS }, (_, j) => ids.filter((_, i) => i % JOBS === j)).filter((x) => x.length);
  const codes = await Promise.all(parts.map((part) => new Promise((r) => spawn(process.execPath, [new URL(import.meta.url).pathname, ...part, '--force'],
    { stdio: 'inherit', env: { ...process.env, VIDEO_CHILD: '1' } }).on('close', r))));
  console.log(`done, exit codes: ${codes.join(',')}`); process.exit(codes.some(Boolean) ? 1 : 0);
}
const { chromium } = createRequire(import.meta.url)('playwright');
const br = await chromium.launch();
for (const id of ids) {
  const p = JSON.parse(readFileSync(path.join(DIR, 'protocols', files.find((f) => f.startsWith(id))), 'utf8'));
  const { html } = page(p);
  const tmp = path.join(OUT, `${p.id}.html`); writeFileSync(tmp, html);
  const pg = await br.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: OUT_W / W });
  await pg.goto('file://' + tmp); await pg.evaluate(() => document.fonts.ready);
  const total = await pg.evaluate(() => window.TOTAL), N = Math.round(total * FPS);
  const mp4 = path.join(OUT, `${p.id}.mp4`), part = mp4 + '.part.mp4';
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'medium', '-crf', '24', '-movflags', '+faststart', part], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((r, j) => ff.on('close', (c) => (c ? j(new Error('ffmpeg ' + c)) : r())));
  for (let f = 0; f < N; f++) {
    await pg.evaluate((t) => window.setT(t), f / FPS);
    const buf = await pg.screenshot({ type: 'jpeg', quality: 90 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end(); await done; await pg.close(); renameSync(part, mp4); unlinkSync(tmp);
  console.log(`video: ${p.number} ${total}s -> out/video/${p.id}.mp4`);
}
await br.close();
