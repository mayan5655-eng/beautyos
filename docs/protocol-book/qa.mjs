// docs/protocol-book/qa.mjs — the book's automatic quality gate (layer 1 of the review engine, see QA.md).
// Runs every rule a machine can check reliably, over every written protocol, and writes out/qa-report.html.
//
//   node docs/protocol-book/qa.mjs            content, safety, consistency, accessibility, marketing-claims checks
//   node docs/protocol-book/qa.mjs --layout   also builds every book layout and checks for clipped pages (slow)
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(DIR, 'out'); mkdirSync(OUT, { recursive: true });
process.env.PB_LIB = '1';
const { validate } = await import('./render.mjs');
const J = (f) => JSON.parse(readFileSync(path.join(DIR, f), 'utf8'));
const chapters = J('chapters.json');
const plan = Object.fromEntries(chapters.flatMap((c) => (c.protocols || []).map((p) => [p.number, { ...p, chapter: c.chapter }])));
const numbers = new Set([...Object.keys(plan), ...chapters.flatMap((c) => (c.sections || []).map((s) => s.number))]);
const files = readdirSync(path.join(DIR, 'protocols')).filter((f) => f.endsWith('.json')).sort();

const strings = (v, out = []) => { if (typeof v === 'string') out.push(v); else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!['sources', 'id', 'forms', 'photo', 'illustration', 'status', 'reviewed'].includes(k)) strings(x, out); return out; };
const plain = (s) => s.replace(/<[^>]+>/g, '').replace(/\[\[|\]\]/g, '').replace(/\{\{form:[a-z-]+\}\}/g, 'טופס');

const results = [];
const sentenceCount = new Map(); // copy-paste detection across protocols
for (const f of files) {
  const p = J(`protocols/${f}`);
  const issues = []; // [area, severity, message]
  const add = (area, sev, msg) => issues.push([area, sev, msg]);
  const all = strings(p).map(plain);
  const text = all.join('\n');

  // 1. Structure and house rules (the same validator the build uses)
  for (const e of validate(p)) add('מבנה', 'חוסם', e);
  for (const k of ['purpose', 'glance', 'mistakes', 'say']) if (!p[k]) add('מבנה', 'חסר', `אין שדה ${k}`);
  if (p.steps?.some((s) => !s.check)) add('מבנה', 'חסר', 'יש שלבים בלי "בודקים"');
  if ((p.adjust?.rows || []).length < 5) add('מבנה', 'חסר', 'טבלת ההתאמה קצרה מ-5 שורות');

  // 2. Consistency with the chapter plan
  const pl = plan[p.number];
  if (!pl) add('עקביות', 'חוסם', `המספר ${p.number} לא קיים ברשימת הפרקים`);
  else {
    const missing = (pl.forms || []).filter((x) => !(p.forms || []).includes(x));
    if (missing.length) add('עקביות', 'חסר', `טפסים מהתוכנית שחסרים בפרוטוקול: ${missing.join(', ')}`);
    const preg = (p.contra?.items || []).concat(p.contra?.adapt || []).join(' ');
    if (pl.pregnancy === 'avoid' && !/הריון/.test(preg)) add('בטיחות', 'חוסם', 'מסומן "לא בהריון" אבל אין שורת הריון בהתוויות הנגד');
    if (pl.pregnancy === 'ok' && /הריון והנקה: לא/.test(preg)) add('עקביות', 'לבדיקה', 'מסומן "מותר בהריון" אבל כתוב "לא" בהתוויות הנגד');
  }
  for (const m of text.matchAll(/(?:פרוטוקול|סעיף|פרק|ראי)\s*\(?(\d{1,2}\.\d{1,2})\)?/g)) if (!numbers.has(m[1])) add('עקביות', 'לבדיקה', `הפניה למספר שלא קיים: ${m[1]}`);

  // 3. Safety (owner's rules)
  if (/אישור רופא|באישור הרופא/.test(text) && !/פלזמה|נגע/.test(p.title)) add('בטיחות', 'חוסם', 'נוסח "אישור רופא" מחוץ לנגעים בפלזמה');
  const neg = (i) => /לא|אין|בלי|אסור|מחוץ|רופא/.test(text.slice(Math.max(0, i - 45), i));
  const doing = [...(p.steps || []).map((x) => x.text), ...(p.equipment || [])].map(plain).join('\n');
  for (const m of doing.matchAll(/TCA|טרי-?כלורו|ג'סנר קלאסי|חומצה רטינואית|הזרקה|הזרקות|זריקה/g)) if (!/לא|אין|בלי|אסור/.test(doing.slice(Math.max(0, m.index - 45), m.index))) add('בטיחות', 'לבדיקה', `"${m[0]}" בתוך שלבי הטיפול או הציוד: "${doing.slice(Math.max(0, m.index - 30), m.index + 15)}"`);
  for (const m of text.matchAll(/(\d{2,3})\s*%/g)) if (+m[1] > 30 && !/SPF|לחות|אחוז/.test(text.slice(Math.max(0, m.index - 12), m.index))) add('בטיחות', 'לבדיקה', `ריכוז מעל 30%: "${text.slice(Math.max(0, m.index - 20), m.index + 5)}"`);

  // 4. Accessibility and readability (a beginner must understand the page in one reading)
  const sentences = all.flatMap((s) => s.split(/(?<=[.:?])\s+/)).map((s) => s.trim()).filter((s) => s.split(/\s+/).length > 3);
  const long = sentences.filter((s) => s.split(/\s+/).length > 30);
  if (long.length) add('נגישות', 'לבדיקה', `${long.length} משפטים ארוכים מ-30 מילים, למשל: "${long[0].slice(0, 70)}…"`);
  const avg = sentences.reduce((a, s) => a + s.split(/\s+/).length, 0) / Math.max(1, sentences.length);
  if (avg > 18) add('נגישות', 'לבדיקה', `ממוצע ${avg.toFixed(1)} מילים למשפט (יעד: עד 18)`);
  const latin = [...text.matchAll(/[A-Za-z]{4,}/g)].filter((m) => !/\(/.test(text.slice(Math.max(0, m.index - 30), m.index))).map((m) => m[0]);
  const unexplained = [...new Set(latin)].filter((w) => !/^(SPF|LED|PIH|AHA|BHA|PHA|Fitzpatrick|Glogau)$/.test(w));
  if (unexplained.length > 2) add('נגישות', 'לבדיקה', `מילים באנגלית בלי הסבר בסוגריים: ${unexplained.slice(0, 5).join(', ')}`);

  // 5. Marketing and advertising claims (consumer and advertising law: no promises, no medical claims)
  for (const m of text.matchAll(/מובטח|מבטיח|הבטחה|100%|ללא כאב|תוצאה מיידית|לצמיתות|קסום|פלא|מספר 1|מרפא(?!ה)/g))
    if (!/לא |אין |בלי |אל /.test(text.slice(Math.max(0, m.index - 15), m.index))) add('שיווק', 'לבדיקה', `ניסוח שעלול להיחשב הבטחה או טענה רפואית: "${text.slice(Math.max(0, m.index - 25), m.index + 12)}"`);
  if (/\b(Dermalogica|Obagi|PCA|SkinCeuticals|Murad|Hydrafacial|Dermapen|Plasma ?Pen|Image Skincare|Environ)\b/i.test(text)) add('שיווק', 'לבדיקה', 'שם מותג: הספר צריך להיות נייטרלי למותגים');

  // only the parts that must be written for this treatment (glossary, contraindications and the standard step 1 may repeat)
  const own = [p.subtitle, p.what?.text, p.tip, ...(p.mistakes || []).flat(), ...(p.say || []).map((x) => x[1])].filter(Boolean).map(plain)
    .flatMap((x) => x.split(/(?<=[.:?])\s+/)).map((x) => x.trim());
  for (const s of own) if (s.length > 45) sentenceCount.set(s, (sentenceCount.get(s) || new Set()).add(p.id));
  results.push({ id: p.id, number: p.number, title: p.title, issues });
}

// 6. Copy-paste across protocols (each page should be written for its own treatment)
for (const [s, ids] of sentenceCount) if (ids.size >= 3) for (const r of results) if (ids.has(r.id)) r.issues.push(['כפילות', 'לבדיקה', `משפט זהה ב-${ids.size} פרוטוקולים: "${s.slice(0, 60)}…"`]);

// 7. Layout (optional): every protocol laid out as book pages, nothing clipped
if (process.argv.includes('--layout')) for (const r of results) {
  try {
    const o = execFileSync('node', [path.join(DIR, 'build_spread.mjs'), r.id], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    if (/overflowing/.test(o)) r.issues.push(['עיצוב', 'חוסם', 'עמוד נחתך בעימוד']);
  } catch (e) { r.issues.push(['עיצוב', 'חוסם', `העימוד נכשל: ${String(e.stderr || e).split('\n').find((l) => /overflow|Error/.test(l)) || 'שגיאה'}`]); }
}

// Report
const sevOrder = { 'חוסם': 0, 'חסר': 1, 'לבדיקה': 2 };
const count = (sev) => results.reduce((a, r) => a + r.issues.filter((i) => i[1] === sev).length, 0);
const clean = results.filter((r) => !r.issues.length).length;
const byArea = {};
for (const r of results) for (const [a] of r.issues) byArea[a] = (byArea[a] || 0) + 1;
const written = files.length, planned = Object.keys(plan).length;
const rows = results.filter((r) => r.issues.length).sort((a, b) => Math.min(...a.issues.map((i) => sevOrder[i[1]])) - Math.min(...b.issues.map((i) => sevOrder[i[1]])))
  .map((r) => `<details><summary><b>${r.number}</b> ${r.title} <em>${r.issues.length}</em></summary><ul>${r.issues.sort((a, b) => sevOrder[a[1]] - sevOrder[b[1]]).map(([a, s, m]) => `<li><span class="s s${sevOrder[s]}">${s}</span> <span class="a">${a}</span> ${m.replace(/</g, '&lt;')}</li>`).join('')}</ul></details>`).join('');
const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>בקרת איכות</title><style>
body{font-family:Heebo,system-ui,sans-serif;background:#FBF8F1;color:#1F3A30;max-width:860px;margin:0 auto;padding:22px 16px}h1{font-size:24px}
.k{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin:14px 0}.k div{background:#fff;border-radius:14px;padding:10px 12px}.k b{display:block;font-size:24px}
details{background:#fff;border-radius:12px;margin:6px 0;padding:8px 12px}summary{cursor:pointer}summary em{float:left;font-style:normal;background:#F4F7F1;border-radius:99px;padding:0 8px}
li{margin:4px 0;font-size:14px;line-height:1.5}.s{font-size:12px;font-weight:700;border-radius:99px;padding:1px 8px}.s0{background:#F8E3E0;color:#8a2f26}.s1{background:#FBF0DC;color:#7a4f10}.s2{background:#EDF1E9}
.a{font-size:12px;color:#4d6358;font-weight:600}</style></head><body><h1>בקרת איכות לתנ״ך של הקוסמטיקאית</h1>
<p>שכבה 1: בדיקות אוטומטיות. נכתבו ${written} מתוך ${planned} פרוטוקולים מתוכננים.</p>
<div class="k"><div><b>${clean}</b>נקיים לגמרי</div><div><b>${count('חוסם')}</b>חוסמים</div><div><b>${count('חסר')}</b>חסרים</div><div><b>${count('לבדיקה')}</b>לבדיקה</div>${Object.entries(byArea).map(([a, n]) => `<div><b>${n}</b>${a}</div>`).join('')}</div>${rows}</body></html>`;
writeFileSync(path.join(OUT, 'qa-report.html'), html);
console.log(`QA: ${written} protocols, ${clean} clean, blockers ${count('חוסם')}, missing ${count('חסר')}, to review ${count('לבדיקה')} → out/qa-report.html`);
console.log(Object.entries(byArea).map(([a, n]) => `${a} ${n}`).join(' · '));
