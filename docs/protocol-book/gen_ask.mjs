// "שאלי את הספר": the cosmetician types the client's question, the page points to the exact place in the book.
// Pure static page, no server, no AI, no cost. Answers come only from the book text, always with the protocol number.
// Usage: node gen_ask.mjs  -> out/ask.html
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
const DIR = path.dirname(decodeURIComponent(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1'));
const OUT = path.join(DIR, 'out'); mkdirSync(OUT, { recursive: true });
const EN = process.env.LANG_ED === 'en';
const OUTL = EN ? path.join(OUT, 'en') : OUT; mkdirSync(OUTL, { recursive: true }); // the UK build writes out/en/ask.html next to the English pages
const have = f => !EN || existsSync(path.join(OUTL, f.replace(/\.json$/, '.html'))); // UK build: only pages that exist in out/en (uk_scope.json leaves some out)
const clean = s => String(s ?? '').replace(/<[^>]+>/g, '').replace(/\[\[(.+?)\]\]/g, '$1').replace(/\{\{form:[a-z-]+\}\}/g, EN ? 'the form' : 'הטופס').replace(/\s+/g, ' ').trim();
const P = readdirSync(path.join(DIR, EN ? 'protocols-en' : 'protocols')).filter(f => f.endsWith('.json') && have(f)).sort()
  .map(f => JSON.parse(readFileSync(path.join(DIR, EN ? 'protocols-en' : 'protocols', f), 'utf8')));

// passage and document labels: the Hebrew build keeps its labels exactly; the UK build (LANG_ED=en) uses English ones
const LB = EN
  ? { proto: 'Protocol ', found: 'Foundations ', about: 'About the treatment', glance: 'At a glance', contra: 'When not to treat', adapt: 'Adjust the treatment', suits: 'Who it suits', step: 'Step', stop: 'Stop if', mistake: 'Common mistake', instead: 'Instead', say: 'What to say to the client', after: 'Aftercare', doctor: 'When to refer to a doctor', tip: 'Professional tip', gl: 'Glossary', topic: 'About this topic',
      mTitle: 'What to do when it happens', mSit: 'The situation', mDec: 'The decision', mAsk: 'What to ask', mToday: 'What to do today', mNot: 'What not to do today', mSay: 'What to say to her', mNext: 'When she comes back' }
  : { proto: 'פרוטוקול ', found: 'יסודות ', about: 'על הטיפול', glance: 'במבט אחד', contra: 'מתי לא מטפלים', adapt: 'מטפלים בהתאמה', suits: 'למי מתאים', step: 'שלב', stop: 'עוצרים אם', mistake: 'טעות נפוצה', instead: 'מה עושים', say: 'מה אומרים ללקוחה', after: 'אחרי הטיפול', doctor: 'מתי מפנים לרופא', tip: 'טיפ מהקליניקה', gl: 'מילון', topic: 'על הנושא',
      mTitle: 'מה עושים כשזה קורה', mSit: 'המצב', mDec: 'ההחלטה', mAsk: 'מה שואלים', mToday: 'מה עושים היום', mNot: 'מה לא עושים היום', mSay: 'מה אומרים לה', mNext: 'מתי היא חוזרת' };

// passages: [protocolIndex, label, text]
const docs = [], pas = [];
P.forEach((p, i) => {
  docs.push([p.id + '.html', LB.proto + p.number, clean(p.title), clean(p.chapterTitle)]);
  // 4th field: the section anchor on the web page (gen_web.mjs adds these ids), '' = top of the page
  const add = (label, text, at = '') => { text = clean(text); if (text.length > 3) pas.push(at ? [i, label, text, at] : [i, label, text]); };
  add(LB.about, `${p.title}. ${p.subtitle ?? ''} ${p.purpose?.what ?? p.purpose ?? ''}`);
  for (const [k, v] of p.glance ?? []) add(LB.glance, `${k}: ${v}`);
  for (const x of p.contra?.items ?? []) add(LB.contra, x, 'contra');
  for (const x of p.contra?.adapt ?? []) add(LB.adapt, x, 'contra');
  for (const x of p.suits ?? []) add(LB.suits, x, 'suits');
  (p.steps ?? []).forEach((s, k) => {
    add(`${LB.step}: ${clean(s.title)}`, s.text, `step-${k + 1}`);
    if (s.stop) add(`${LB.stop} (${clean(s.title)})`, s.stop, `stop-${k + 1}`);
  });
  for (const m of p.mistakes ?? []) add(LB.mistake, Array.isArray(m) ? `${m[0]}. ${LB.instead}: ${m[1]}` : m, 'mistakes');
  for (const s of p.say ?? []) add(`${LB.say} (${s[0]})`, s[1], 'say');
  const flat = v => v == null ? [] : typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(flat) : Object.values(v).flatMap(flat);
  for (const x of flat(p.after)) add(LB.after, x, 'after');
  for (const x of flat(p.doctor)) add(LB.doctor, x, 'doctor');
  if (p.tip) add(LB.tip, p.tip, 'tip');
  for (const g of p.glossary ?? []) add(LB.gl, Array.isArray(g) ? `${g[0]}: ${g[1]}` : `${g.term}: ${g.def}`, 'gl');
});
// foundations (chapter 1 sections)
readdirSync(path.join(DIR, EN ? 'foundations-en' : 'foundations')).filter(f => /^01-\d\d.*\.json$/.test(f) && have(f)).sort().forEach(f => {
  const p = JSON.parse(readFileSync(path.join(DIR, EN ? 'foundations-en' : 'foundations', f), 'utf8'));
  const i = docs.length;
  docs.push([p.id + '.html', LB.found + p.number, clean(p.title), clean(p.chapterTitle)]);
  const add = (label, text, at = '') => { text = clean(text); if (text.length > 3) pas.push(at ? [i, label, text, at] : [i, label, text]); };
  add(LB.topic, `${p.title}. ${p.subtitle ?? ''} ${p.intro ?? ''}`);
  (p.sections ?? []).forEach((sec, k) => { for (const x of sec.items ?? []) add(clean(sec.title), x, `sec-${k + 1}`); if (sec.why) add(clean(sec.title), sec.why, `sec-${k + 1}`); });
  for (const g of p.glossary ?? []) add(LB.gl, Array.isArray(g) ? `${g[0]}: ${g[1]}` : `${g.term}: ${g.def}`, 'gl');
});
// in-the-room moments (moments.json; UK build: moments-en.json, skipped while that file does not exist) are searchable too
const MOMF = path.join(DIR, EN ? 'moments-en.json' : 'moments.json');
if (existsSync(MOMF)) {
  const MOM = JSON.parse(readFileSync(MOMF, 'utf8'));
  MOM.moments.forEach((m, k) => {
    const i = docs.length;
    docs.push([`bonus-moments.pdf#page=${k + 2}`, LB.mTitle, clean(m.title), `${MOM.decisions[m.decision]} · ${m.see.join(', ')}`]);
    const add = (label, text) => { text = clean(text); if (text.length > 3) pas.push([i, label, text]); };
    add(LB.mSit, `${m.title}. ${m.scene}`);
    add(LB.mDec, MOM.decisions[m.decision]);
    for (const x of m.ask) add(LB.mAsk, x);
    for (const x of m.today) add(LB.mToday, x);
    for (const x of m.not) add(LB.mNot, x);
    add(LB.mSay, m.say); add(LB.mNext, m.next);
  });
}

// word families: any word in a group also searches the others
const HE_SYN = [
  ['רואקוטן', 'איזוטרטינואין', 'רוקוטן'], ['הריון', 'בהריון', 'הרה', 'הריונית', 'היריון', 'בהיריון'], ['הנקה', 'מניקה', 'מיניקה', 'מניקות'],
  ['רטינול', 'רטינואיד', 'רטינואידים', 'רטינואל'], ['פילינג', 'קילוף', 'פילינגים'], ['אקנה', 'פצעונים', 'חצקונים', 'פצעים'],
  ['כתמים', 'פיגמנטציה', 'כתם', 'PIH', 'מלזמה'], ['אדמומיות', 'אודם', 'רוזציאה', 'אדום'], ['שמש', 'SPF', 'קרם הגנה', 'SPF50'],
  ['שעווה', 'ווקס', 'שעוות'], ['סוכר', 'שוגרינג'], ['בוטוקס', 'רעלן', 'בוטולינום', 'הזרקה', 'זריקות'], ['פילר', 'חומרי מילוי', 'מילוי'],
  ['לייזר', 'IPL'], ['ריסים', 'ריס'], ['גבות', 'גבה'], ['ציפורן', 'ציפורניים', 'ציפורנים'], ['ג׳ל', "ג'ל", 'גל', 'לק ג׳ל'],
  ['ויטמין C', 'חומצה אסקורבית'], ['חומצה', 'חומצות', 'AHA', 'BHA'], ['סליצילית', 'BHA'], ['גליקולית', 'AHA'],
  ['הרפס', 'פצע קור'], ['סוכרת', 'סכרת'], ['מדלל דם', 'מדללי דם', 'קומדין', 'אספירין'], ['רגיש', 'רגישות', 'רגישה'],
  ['שילוב', 'לשלב', 'משלבים', 'ביחד', 'יחד'], ['גירוד', 'מגרד', 'עקצוץ'], ['צריבה', 'שורף', 'בוער'], ['נפיחות', 'נפוח', 'בצקת'],
  ['כוויה', 'נכווה', 'נכוותה'], ['פטרייה', 'פטריה'], ['יבלת', 'יבלות'], ['שערה חודרנית', 'שערות חודרניות', 'שיער חודרני'],
  ['מיקרונידלינג', 'דרמפן', 'מחטים'], ['פלזמה', 'פלזמה פן'], ['קורונה', 'חיסון'], ['כימותרפיה', 'אונקולוגי', 'סרטן', 'הקרנות'],
  // English and everyday names (the cosmetician often says the device or treatment in English)
  ['rosacea', 'רוזציאה'], ['acne', 'אקנה'], ['pigmentation', 'melasma', 'hyperpigmentation', 'כתמים'], ['pregnant', 'pregnancy', 'הריון'],
  ['peel', 'peeling', 'פילינג'], ['wax', 'waxing', 'שעווה'], ['laser', 'לייזר'], ['microneedling', 'מיקרונידלינג'], ['lashes', 'lash', 'ריסים'],
  ['brows', 'brow', 'גבות'], ['lamination', 'למינציה'], ['pedicure', 'פדיקור'], ['manicure', 'מניקור'], ['ingrown', 'חודרנית'],
  ['הידרודרמבריזן', 'הידרפציאל', 'הידרהפציאל', 'hydrafacial', 'hydradermabrasion'], ['מיקרודרמבריישן', 'מיקרודרם', 'microdermabrasion'],
  ['דרמפליינינג', 'dermaplaning'], ['מיקרוזרם', 'microcurrent'], ['RF', 'רדיופרקוונסי', 'microneedlingrf'], ['LED', 'לד'], ['כלואזמה', 'מלזמה'],
  ['ביתי', 'ביתית', 'בבית', 'home'], ['צילום', 'צילומי', 'מצלמים', 'לצלם', 'מצלמת', 'צילומים', 'תמונות'], ['ניקוי', 'cleansing', 'facial', 'פציאל'],
  ['נער', 'נערה', 'נוער', 'מתבגרת', 'קטינה'], ['שומה', 'שומות', 'נקודת חן', 'נגע', 'נגעים', 'ABCDE'], ['השתנתה', 'שינתה', 'שינוי', 'משתנה'], ['גבר', 'גברים'], ['מעשנת', 'מעשנות', 'עישון', 'מעשנים'], ['מתנתקת', 'מורמת', 'מתרוממת', 'נפרדת'], ['בדיקת רגישות', 'מבחן רגישות'], ['בדיקת', 'מבחן'], ['ממפים', 'מיפוי', 'למפות'], ['מפנים', 'הפניה', 'להפנות'], ['מיטה', 'מצעים'], ['מבוגרת', 'גיל המעבר', 'מנופאוזה'],
];
// spelling variants (full and short Hebrew spelling): the same word, mapped to one form in the index and in the question
const HE_SPELL = { 'היריון': 'הריון', 'בהיריון': 'בהריון', 'להיריון': 'להריון', 'ההיריון': 'ההריון', 'סכרת': 'סוכרת', 'רוזצאה': 'רוזציאה', 'רוזציה': 'רוזציאה',
  'פיגמנטציה': 'פיגמנטציה', 'מיקרונידלינג': 'מיקרונידלינג', 'מיקרו נידלינג': 'מיקרונידלינג', 'אקנע': 'אקנה', 'קולגן': 'קולגן' };
// whole phrases rewritten before the search (several words for one thing, mostly English)
const HE_ALIAS = [['lash lift', 'הרמת ריסים'], ['lash lifting', 'הרמת ריסים'], ['ליפט ריסים', 'הרמת ריסים'], ['brow lamination', 'למינציה לגבות'],
  ['home care', 'טיפוח ביתי'], ['aftercare', 'אחרי הטיפול'], ['after care', 'אחרי הטיפול'], ['high frequency', 'תדר גבוה'], ['radio frequency', 'RF'],
  ['רדיו תדר', 'RF'], ['הידרה פיישל', 'הידרודרמבריזן'], ['הידרה פציאל', 'הידרודרמבריזן'], ['chemical peel', 'פילינג כימי'], ['skin booster', 'בוסטר'],
  ['חומצה היאלורונית', 'היאלורונית'], ['פצעי בגרות', 'אקנה'], ['ראשים שחורים', 'ראשים שחורים קומדונים']];
const HE_STOP = new Set('אפשר מה איך אם את עם של זה זו היא הוא לי לה לו אני יש האם כן גם או על אחרי לפני כמה מתי למה מותר צריך צריכה רוצה שאלה שואלת אומרת לקוחה הלקוחה שלי שלה כל עוד רק כבר אז כי אבל אחד אחת עושים לעשות בלי ללא'.split(' '));
// ---- UK English search (LANG_ED=en): word families, spelling, stop words and the language-bound JS of the page ----
const EN_SYN = [
  ['isotretinoin', 'roaccutane', 'accutane', 'roacutane'], ['pregnancy', 'pregnant', 'pregnancies', 'expecting'], ['breastfeeding', 'breastfeed', 'nursing', 'lactating', 'lactation'],
  ['retinol', 'retinoid', 'retinoids', 'retinal', 'tretinoin'], ['peel', 'peeling', 'exfoliation', 'exfoliate'], ['acne', 'spots', 'breakouts', 'pimples', 'blemishes', 'zits'],
  ['pigmentation', 'melasma', 'hyperpigmentation', 'pih', 'chloasma'], ['redness', 'rosacea', 'couperose', 'flushing'], ['sun', 'spf', 'sunscreen', 'sunblock'],
  ['wax', 'waxing'], ['sugar', 'sugaring'], ['botox', 'botulinum', 'injectables', 'filler', 'fillers', 'injection', 'injections'], ['laser', 'ipl'],
  ['lash', 'lashes', 'eyelash', 'eyelashes'], ['brow', 'brows', 'eyebrow', 'eyebrows'], ['nail', 'nails', 'fingernail', 'fingernails', 'toenail', 'toenails'],
  ['gel', 'shellac'], ['microneedling', 'dermapen', 'needling', 'dermaroller'], ['aha', 'glycolic', 'lactic', 'mandelic'], ['bha', 'salicylic'],
  ['herpes', 'hsv', 'coldsore'], ['diabetes', 'diabetic'], ['warfarin', 'aspirin', 'anticoagulant', 'anticoagulants', 'coumadin'],
  ['sensitive', 'sensitivity', 'reactive'], ['itch', 'itching', 'itchy'], ['burn', 'burning', 'burnt', 'stinging', 'sting'],
  ['swelling', 'swollen', 'puffiness', 'oedema', 'edema'], ['fungus', 'fungal', 'mould'], ['wart', 'warts', 'verruca', 'verrucas'], ['ingrown', 'ingrowing'],
  ['radiofrequency', 'rf'], ['hydrafacial', 'hydradermabrasion', 'hydrodermabrasion'], ['microdermabrasion', 'microderm'], ['dermaplaning', 'dermaplane'],
  ['mole', 'moles', 'naevus', 'lesion', 'lesions'], ['smoker', 'smokers', 'smoking'], ['menopause', 'menopausal'], ['photo', 'photos', 'photograph', 'photographs', 'photography'],
  ['homecare', 'home'], ['chemotherapy', 'chemo', 'oncology', 'cancer', 'radiotherapy'], ['lamination', 'laminate', 'laminating'], ['teen', 'teenager', 'teenagers', 'teenage', 'adolescent'],
  ['men', 'mens', 'male', 'beard'], ['hair', 'hairs'], ['led', 'phototherapy'],
];
const EN_SPELL = { color: 'colour', colors: 'colours', moisturizer: 'moisturiser', moisturizers: 'moisturisers', moisturizing: 'moisturising', moisturize: 'moisturise', sanitize: 'sanitise', sanitizer: 'sanitiser',
  sterilize: 'sterilise', sterilization: 'sterilisation', sterilizer: 'steriliser', aging: 'ageing', gray: 'grey', tumor: 'tumour', fiber: 'fibre', center: 'centre', sulfur: 'sulphur', sulfate: 'sulphate',
  program: 'programme', anesthetic: 'anaesthetic', esthetician: 'aesthetician', edema: 'oedema' };
const EN_ALIAS = [['chemical peel', 'peel'], ['blood thinner', 'warfarin'], ['blood thinners', 'warfarin'], ['after care', 'aftercare'], ['home care', 'homecare'], ['hydra facial', 'hydrafacial'],
  ['micro needling', 'microneedling'], ['micro current', 'microcurrent'], ['dermal filler', 'filler'], ['dermal fillers', 'filler'], ['dark spots', 'pigmentation'], ['age spots', 'pigmentation'], ['sun spots', 'pigmentation']];
const EN_STOP = 'a an the is are was were be been can could may might should would will do does did i me my you your she her hers he his it its we to of for with on in at by and or if as that this there what how when why which who about any some get got has have had after before client clients customer wants want needs need ask asks asking please tell than then so just also very much many refer'.split(' ');
const EN_EX = ['Can I wax after Roaccutane?', 'Pregnant client wants a peel', 'Does retinol thin the skin?', 'What if the skin burns during a peel', 'When to refer a mole to a doctor', 'Gel polish on a nail with fungus'];
const EN_J = {
  lang: String.raw`const EX=${JSON.stringify(EN_EX)};
// one spelling for everything: lower case, no apostrophes or punctuation (British and American spellings are mapped in SPELL)
const norm=s=>s.toLowerCase().replace(/[’'\u0060]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const SPN=Object.fromEntries(Object.entries(SPELL).map(([a,b])=>[norm(a),norm(b)]));
const words=s=>norm(s).split(' ').filter(Boolean).map(w=>SPN[w]||w);
const STOP=new Set(STOP0.map(norm));
// plain endings: plurals (s, es, ies), -ing, -ed, -er, -ly, -ion, and a trailing e (cleanse = cleansing = cleansed)
const stems=w=>{const o=new Set([w]),add=x=>{if(x.length>=3)o.add(x)};
 if(w.endsWith('ies'))add(w.slice(0,-3)+'y');
 for(const s of ['es','s','ing','ed','er','ers','ly','ion','ions']){if(!w.endsWith(s)||(s==='s'&&w.endsWith('ss')))continue;const b=w.slice(0,-s.length),m=/^(es|s|ing|ed)$/.test(s)?3:4;if(b.length<m)continue;
  add(b);if(/^(ing|ed|er|ers|ion|ions)$/.test(s))add(b+'e');if(/^(ing|ed)$/.test(s)&&/(.)\1$/.test(b))add(b.slice(0,-1));}
 if(w.endsWith('e')&&w.length>=4)add(w.slice(0,-1));return o;};
const SYNN=SYN.map(g=>g.map(norm));
const ALN=ALIAS.map(([a,b])=>[norm(a),b]);`,
  hl: String.raw`/([A-Za-z0-9’'-]+)/`,
  condq: String.raw`const CONDQ=/pregnan|breastfe|nursing|pacemaker|diabet|epilep|blood thinn|warfarin|aspirin|isotretinoin|roaccutane|accutane|herpes|cold sore|implant|cancer|chemo|heart|kidney|liver|varicose|hypertens|blood pressure|lupus|autoimmun/;`,
  gl: "'Glossary'", condLab: String.raw`/when not to treat|adjust|stop if/i`, refLab: String.raw`/stop if|when not to treat|refer to a doctor/i`, refQ: String.raw`/\b(can|may|could|when|if|safe|allowed)\b/i`,
  protoLab: String.raw`/^Protocol/`, stopLab: String.raw`/stop if|when not to treat|what not to do/i`,
};
const EN_U = {
  none: '<b>I could not find that in the book.</b><br>Try one word: a treatment (peel), what you see on the skin (acne, pigmentation) or an ingredient (retinol). The spelling does not need to be exact.',
  tl1: ' protocols with this word in the name', all1: 'All ', all2: ' protocols', tlAns: 'Answers inside the protocols', also: 'I also searched: ', more: 'More results',
};
const EN_C = {
  lang: 'en-GB', dir: 'ltr', title: 'Ask the book', h1: 'Ask the book', sub: 'Type the question the way the client asked it. The book shows which protocol and which section holds the answer.',
  ph: 'Type your question', aria: 'Question', btn: 'Search',
  note: 'Answers come only from the book, with the protocol number. Before any treatment, always open the full protocol and check &quot;When not to treat&quot;.',
  hit: 'border-left:4px solid var(--p);padding:4px 0 4px 10px', up: '../', cb: '1.6', dt: '0.4',
};
const HE_J = { lang: `const EX=['אפשר שעווה אחרי רואקוטן?','לקוחה בהריון רוצה פילינג','רטינול מדקק את העור?','מה עושים אם העור נשרף בפילינג','מתי מפנים לרופא עם כתם','ג׳ל על ציפורן עם פטרייה'];
const fin={'ך':'כ','ם':'מ','ן':'נ','ף':'פ','ץ':'צ'};
// one spelling for everything: no niqqud, no geresh or quotes, no final letters, double vav/yod as one (שעווה = שעוה)
const norm=s=>s.toLowerCase().replace(/[\\u0591-\\u05C7]/g,'').replace(/[׳'"״\`’]/g,'').replace(/[ךםןףץ]/g,c=>fin[c]).replace(/וו+/g,'ו').replace(/יי+/g,'י');
const SPN=Object.fromEntries(Object.entries(SPELL).map(([a,b])=>[norm(a),norm(b)]));
const words=s=>norm(s).split(/[^a-z0-9\\u05D0-\\u05EA]+/).filter(Boolean).map(w=>SPN[w]||w);
const STOP=new Set(STOP0.map(norm));
const PRE=['וכש','שכש','וה','וב','ול','ומ','וש','שה','שב','של','כש','מה','ה','ו','ב','ל','מ','ש','כ'];
// prefixes (ו ה ב ל מ ש כ), plural and feminine endings, and the construct ת of a ה word (כוויית שעווה = כוויה)
const stems=w=>{const o=new Set([w]);for(const p of PRE)if(w.startsWith(p)&&w.length-p.length>=2)o.add(w.slice(p.length));
 for(const x of [...o]){for(const s of ['ות','ים','ית','ה'])if(x.endsWith(s)&&x.length-s.length>=3)o.add(x.slice(0,-s.length));if(x.length>=4&&x.endsWith('ת'))o.add(x.slice(0,-1)+'ה');}return o;};
const SYNN=SYN.map(g=>g.map(norm));
const ALN=ALIAS.map(([a,b])=>[norm(a),b]);`, hl: `/([\\u05D0-\\u05EAA-Za-z0-9\\u0591-\\u05C7'׳"״-]+)/`, condq: `const CONDQ=/הריונ|הירינ|הנקה|מניקה|קוצב|סוכרת|אפילפס|מדלל|קומדינ|אספירינ|איזוטרטינואינ|רואקוטנ|הרפס|שתל|לחצ דמ|סרטנ|כימותרפ|לב|כליות|כבד|דליות/;`, gl: `'מילון'`, condLab: `/לא מטפלים|בהתאמה|עוצרים/`, refLab: `/עוצרים|לא מטפלים|רופא/`, refQ: `/(אפשר|מותר|מתי|אם)/`, protoLab: `/^פרוטוקול/`, stopLab: `/עוצרים|לא מטפלים|לא עושים/` };
const HE_U = { none: `<b>לא מצאתי את זה בספר.</b><br>נסי מילה אחת: שם הטיפול (פילינג), מה רואים על העור (אקנה, כתמים) או שם החומר (רטינול). אפשר לכתוב גם בלי ניקוד ובלי סיומות.`, tl1: ` פרוטוקולים עם המילה הזו בשם`, all1: `כל `, all2: ` הפרוטוקולים`, tlAns: `התשובות בתוך הפרוטוקולים`, also: `חיפשתי גם: `, more: `עוד תוצאות` };
const HE_C = { title: `שאלי את הספר`, h1: `שאלי את הספר`, sub: `כתבי את השאלה כמו שהלקוחה שאלה אותך. הספר יראה לך באיזה פרוטוקול ובאיזה סעיף נמצאת התשובה.`, ph: `למשל: אפשר שעווה אחרי רואקוטן?`, aria: `השאלה`, btn: `חפשי`, note: `התשובות לקוחות רק מתוך הספר, עם מספר הפרוטוקול. לפני טיפול תמיד פותחים את הפרוטוקול המלא ובודקים את "מתי לא לטפל".` };
HE_C.lang = 'he'; HE_C.dir = 'rtl'; HE_C.hit = 'border-right:4px solid var(--p);padding:4px 10px 4px 0'; HE_C.up = ''; HE_C.cb = '1'; HE_C.dt = '2';
const J = EN ? EN_J : HE_J, U = EN ? EN_U : HE_U, C = EN ? EN_C : HE_C;
const SYN = EN ? EN_SYN : HE_SYN, SPELL = EN ? EN_SPELL : HE_SPELL, ALIAS = EN ? EN_ALIAS : HE_ALIAS, STOP = EN ? new Set(EN_STOP) : HE_STOP;


const html = `<!doctype html><html lang="${C.lang}" dir="${C.dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${C.title}</title><style>
@font-face{font-family:Heebo;src:url(${C.up}../../../public/design-fonts/Heebo.ttf);font-weight:100 900}
:root{--g:#1F3A30;--p:#E9A9A1;--pe:#FBEDE9;--s:#DCE4D5;--c:#FBF8F1;--r:#C0574B;--m:#4d6358}
*{box-sizing:border-box}body{font-family:Heebo,sans-serif;background:var(--c);color:var(--g);margin:0 auto;max-width:640px;padding:20px 16px 40px;font-size:17px;line-height:1.6}
h1{font-size:26px;margin:4px 0}.sub{margin:0 0 14px;color:#3d564b}
.box{display:flex;gap:8px;position:sticky;top:0;background:var(--c);padding:8px 0;z-index:2}
input{flex:1;min-width:0;font:inherit;font-size:18px;padding:12px 14px;border:2px solid var(--g);border-radius:14px;background:#fff;color:var(--g)}
button{font:inherit;font-weight:700;border:0;border-radius:14px;background:var(--g);color:#fff;padding:0 18px;cursor:pointer;min-height:44px}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin:10px 0 16px}.chip{background:var(--s);color:var(--g);font-weight:500;font-size:15px;padding:6px 12px}
.card{background:#fff;border:1px solid var(--s);border-radius:16px;padding:14px 16px;margin:12px 0}
.card h2{font-size:18px;margin:0;line-height:1.35}.card h2 a{color:var(--g);text-decoration:none;display:block;padding:2px 0}.num{font-size:14px;color:var(--m);font-weight:500}
a.hit{display:block;color:inherit;text-decoration:none;${C.hit};margin:10px 0 0}.lab{font-size:13px;font-weight:700;color:var(--m)}
.hit .tx{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.hit.stop{border-color:var(--r)}.hit.stop .lab{color:#9a3b31}mark{background:var(--pe);color:inherit;border-radius:4px;padding:0 2px;font-weight:600}
.go{font-size:13px;font-weight:700;color:var(--g);text-decoration:underline}
.none{background:var(--s);border-radius:14px;padding:14px}.note{font-size:14px;color:var(--m);margin-top:20px}
.tl{background:#fff;border:1px solid var(--s);border-radius:16px;padding:10px 14px;margin:10px 0 18px}.tl a{display:block;color:var(--g);text-decoration:none;padding:9px 0;border-bottom:1px solid #EEF1EA;line-height:1.35}.tl a:last-of-type{border:0}.tl b{display:inline-block;min-width:44px;color:var(--m);font-weight:600}
.fz{font-size:15px;color:var(--m);margin:6px 0}.more{display:block;width:100%;margin:8px 0;padding:12px;background:var(--s);color:var(--g)}
</style></head><body>
<h1>${C.h1}</h1>
<p class="sub">${C.sub}</p>
<form class="box" id="f" role="search"><input id="q" type="search" enterkeyhint="search" placeholder="${C.ph}" autocomplete="off" aria-label="${C.aria}"><button>${C.btn}</button></form>
<div class="chips" id="ex"></div><div id="res" aria-live="polite"></div>
<p class="note">${C.note}</p>
<script>
const BOOST=0.6,TW1=1,TW2=0.15,TF=4,GL=1,CB=${C.cb},DT=${C.dt},SW=0.85,FW=0.8,OT=2;const D=${JSON.stringify(docs)},A=${JSON.stringify(pas)},SYN=${JSON.stringify(SYN)},ALIAS=${JSON.stringify(ALIAS)},SPELL=${JSON.stringify(SPELL)},STOP0=${JSON.stringify([...STOP])};
${J.lang}
// the index is built in small slices after the page shows, so the phone stays responsive; a search finishes it at once
const IDX=new Array(A.length),TI=D.map(d=>{const set=new Set();for(const w of words(d[2]))for(const s of stems(w))set.add(s);return set;});
const DF=new Map();let built=0,tiDone=false;
const idf=w=>Math.log(1+A.length/(1+(DF.get(w)||0)));
function slice(n){const end=Math.min(A.length,built+n);for(;built<end;built++){const a=A[built],ws=words(a[2]+' '+a[1]),set=new Set();for(const w of ws)for(const s of stems(w))set.add(s);IDX[built]=set;set.forEach(w=>DF.set(w,(DF.get(w)||0)+1));}
 if(built===A.length&&!tiDone){tiDone=true;TI.forEach(s=>s.forEach(w=>{if(!DF.has(w))DF.set(w,1)}));}}
const ready=()=>{if(built<A.length)slice(A.length);};
(function bg(){if(built<A.length){slice(1500);setTimeout(bg,0);}})();
let VOC=null;const voc=()=>VOC||(VOC=[...DF.keys()].filter(w=>w.length>=3&&(DF.get(w)||0)>=2));
// edit distance with a cap (typos: one letter missing, extra, swapped or wrong)
function lev(a,b,k){if(Math.abs(a.length-b.length)>k)return k+1;let p=[];for(let j=0;j<=b.length;j++)p[j]=j;
 for(let i=1;i<=a.length;i++){const c=[i];let mn=i;for(let j=1;j<=b.length;j++){c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));
  if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])c[j]=Math.min(c[j],(p2[j-2]??9)+1);mn=Math.min(mn,c[j]);}if(mn>k)return k+1;var p2=p;p=c;}return p[b.length];}
const known=st=>[...st].some(x=>DF.has(x));
function near(w){const k=w.length>=7?2:1,out=[];if(w.length<4)return out;
 for(const v of voc()){if(Math.abs(v.length-w.length)>k)continue;const d=lev(w,v,k);if(d<=k)out.push([d,-(DF.get(v)||0),v]);}
 out.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);return out.slice(0,3).map(x=>x[2]);}
function pref(w){if(w.length<3)return[];return voc().filter(v=>v.length>w.length&&v.startsWith(w)).sort((a,b)=>(DF.get(b)||0)-(DF.get(a)||0)).slice(0,6);}
function terms(q,live){ready();const out=[];let nq=' '+norm(q)+' ';for(const [a,b] of ALN)if(nq.includes(' '+a+' '))nq=nq.replace(' '+a+' ',' '+norm(b)+' ');
 const ws=words(nq);ws.forEach((w,wi)=>{if(STOP.has(w)||w.length<2)return;const own=stems(w),wt=new Map();own.forEach(x=>wt.set(x,1));
  const syn=new Set(own);for(const g of SYNN)if(g.some(x=>own.has(x)||x===w))for(const x of g)for(const s of stems(x.split(' ')[0]))if(!wt.has(s))wt.set(s,SW);
  let fz=null;if(!known(own)){const cand=(live&&wi===ws.length-1?pref(w):[]);const nr=cand.length?cand:near(w);
   for(const v of nr){for(const s of stems(v))if(!wt.has(s))wt.set(s,FW);for(const g of SYNN)if(g.includes(v))for(const x of g)for(const s of stems(x.split(' ')[0]))if(!wt.has(s))wt.set(s,FW*SW);}
   if(nr.length&&!cand.length)fz=nr[0];}
  out.push({w,alt:[...wt.keys()],wt,fz});});
 for(const g of SYNN)for(const x of g)if(x.includes(' ')&&nq.includes(x)&&!out.some(t=>t.alt.includes(x.split(' ')[0]))){const wt=new Map(g.map(y=>[y.split(' ')[0],SW]));out.push({w:x,alt:[...wt.keys()],wt});}
 return out;}
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;');
// marks whole words whose normalised form contains one of the search stems
function hl(text,T){const al=[...new Set(T.flatMap(t=>t.alt))].filter(x=>x.length>=2);if(!al.length)return esc(text);
 return text.split(${J.hl}).map((p,i)=>{if(i%2===0)return esc(p);const w=norm(p);
  return al.some(x=>w.includes(x)&&(x.length>=3||w===x||w.length<=x.length+2))?'<mark>'+esc(p)+'</mark>':esc(p);}).join('');}
${J.condq}
function search(q,live){const T=terms(q,live);if(!T.length)return{T,list:[]};const by=new Map();const cq=CONDQ.test(norm(q));
 const bw=(t,set)=>{let b=0;for(const x of t.alt)if(set.has(x))b=Math.max(b,idf(x)*t.wt.get(x));return b;};
 A.forEach((a,i)=>{let sc=0,hit=0;for(const t of T){const b=bw(t,IDX[i]);if(b){sc+=b;hit++;}}
  if(!hit)return;sc*=hit/T.length;if(a[1]===${J.gl})sc*=GL;if(cq&&${J.condLab}.test(a[1]))sc*=CB;if(${J.refLab}.test(a[1])&&${J.refQ}.test(q))sc*=1.15;
  const d=a[0];if(!by.has(d))by.set(d,{d,sc:0,hits:[],cover:new Set()});const o=by.get(d);o.hits.push([sc,i]);
  T.forEach((t,k)=>{if(t.alt.some(x=>IDX[i].has(x)))o.cover.add(k);});});
 for(const o of by.values()){o.hits.sort((x,y)=>y[0]-x[0]);let ts=0,tw=0,td=0,to=0;T.forEach(t=>{const b=bw(t,TI[o.d]);if(b){ts+=1;tw+=b;if(cq&&!CONDQ.test(t.w))td+=1;for(const x of t.alt)if(t.wt.get(x)===1&&TI[o.d].has(x)){to+=1;break;}}});
  o.sc=o.hits[0][0]+0.35*(o.hits[1]?.[0]||0)+TW1*ts+TW2*tw+OT*to+(T.length>1&&ts===T.length?TF:0)+DT*td+1.5*(o.cover.size/T.length)+(${J.protoLab}.test(D[o.d][1])?0:BOOST);}
 // short queries ("אקנה", "שעווה", "LED"): every protocol with the words in its name, in book order
 const titles=T.length<=2?D.map((d,k)=>k).filter(k=>/\\d/.test(D[k][1])&&T.every(t=>bw(t,TI[k])>0)):[];
 const own=k=>T.every(t=>t.alt.some(x=>t.wt.get(x)===1&&TI[k].has(x)));titles.sort((a,b)=>(own(b)-own(a))||a-b);
 return{T,titles,list:[...by.values()].sort((x,y)=>y.sc-x.sc).slice(0,30)};}
const link=(d,i)=>{const at=i!=null&&A[i][3];return d[0]+(at&&/\\.html$/.test(d[0])?'#'+at:'');};
let shown=8,lastQ='';
function show(q,live){const r=search(q,live),el=document.getElementById('res');if(q!==lastQ){shown=8;lastQ=q;}
 const fz=r.T.filter(t=>t.fz).map(t=>t.fz);
 if(!r.list.length){el.innerHTML='<div class="none">${U.none}'+(window.PB_MORE||'')+'</div>';return;}
 const tl=r.titles.length>=2?'<div class="tl"><p class="lab">'+r.titles.length+'${U.tl1}</p>'+r.titles.map((k,j)=>'<a href="'+link(D[k])+'"'+(j>=5?' class="x" hidden':'')+'><b>'+esc(D[k][1].replace(/^[^0-9]+/,''))+'</b> '+esc(D[k][2])+'</a>').join('')+(r.titles.length>5?'<button type="button" class="more" id="tlm">${U.all1}'+r.titles.length+'${U.all2}</button>':'')+'</div><p class="lab">${U.tlAns}</p>':'';
 el.innerHTML=(fz.length?'<p class="fz">${U.also}'+esc(fz.join(', '))+'</p>':'')+tl+r.list.slice(0,shown).map(o=>{const d=D[o.d];return '<div class="card"><h2><a href="'+link(d)+'">'+esc(d[2])+'</a></h2><div class="num">'+d[1]+' · '+esc(d[3])+'</div>'+
  o.hits.slice(0,2).map(([s,i])=>'<a class="hit'+(${J.stopLab}.test(A[i][1])?' stop':'')+'" href="'+link(d,i)+'"><div class="lab">'+esc(A[i][1])+'</div><div class="tx">'+hl(A[i][2],r.T)+'</div></a>').join('')+'</div>';}).join('')+
  (r.list.length>shown?'<button type="button" class="more" id="more">${U.more}</button>':'');
 const tm2=document.getElementById('tlm');if(tm2)tm2.onclick=()=>{el.querySelectorAll('.tl .x').forEach(a=>a.hidden=false);tm2.remove();};
 const m=document.getElementById('more');if(m)m.onclick=()=>{shown+=10;show(q,live);};}
const qi=document.getElementById('q');let tm=0;
const run=(q,live)=>{if(q){show(q,live);history.replaceState(null,'','#'+encodeURIComponent(q));}else{document.getElementById('res').innerHTML='';history.replaceState(null,'',location.pathname);}};
document.getElementById('f').onsubmit=e=>{e.preventDefault();clearTimeout(tm);run(qi.value.trim(),false);qi.blur();};
qi.addEventListener('input',()=>{clearTimeout(tm);tm=setTimeout(()=>{const q=qi.value.trim();if(q.length>=2||!q)run(q,true);},180);});
document.getElementById('ex').innerHTML=EX.map(x=>'<button type="button" class="chip">'+x+'</button>').join('');
document.querySelectorAll('.chip').forEach(b=>b.onclick=()=>{qi.value=b.textContent;run(b.textContent,false);});
if(location.hash){const q=decodeURIComponent(location.hash.slice(1));qi.value=q;show(q);}
</script></body></html>`;
writeFileSync(path.join(OUTL, 'ask.html'), html);
// search.html: the same search, but every result opens the full book PDF at its page (book.pdf next to this file).
// Needs out/book-pages.json, written by book_pdf.py when the full book is built. Font embedded so the file works anywhere.
const PAGES = path.join(OUT, 'book-pages.json');
if (!EN && existsSync(PAGES)) {
  const map = JSON.parse(readFileSync(PAGES, 'utf8'));
  const bd = docs.map(d => {
    if (d[0].startsWith('bonus-')) return d;
    const pg = map[d[0].slice(0, 5)];
    return pg ? [`book.pdf#page=${pg}`, `${d[1]} · עמוד ${pg}`, d[2], d[3]] : d;
  });
  const miss = bd.filter(d => d[0].endsWith('.html')).map(d => d[1]);
  if (miss.length) console.warn('search.html: no book page for', miss.join(', '));
  const font = 'data:font/ttf;base64,' + readFileSync(path.join(DIR, '../../public/design-fonts/Heebo.ttf')).toString('base64');
  const sh = html.replace(JSON.stringify(docs), JSON.stringify(bd)).replace('url(../../../public/design-fonts/Heebo.ttf)', `url(${font})`)
    .replace('<title>שאלי את הספר</title>', '<title>חיפוש בתנ״ך של הקוסמטיקאית</title>').replace('<h1>שאלי את הספר</h1>', '<h1>חיפוש בספר</h1>')
    .replace('הספר יראה לך באיזה פרוטוקול ובאיזה סעיף נמצאת התשובה.', 'לוחצים על התוצאה, והספר נפתח בעמוד שבו נמצאת התשובה. הקובץ הזה צריך להיות באותה תיקייה עם קובץ הספר.');
  writeFileSync(path.join(OUT, 'search.html'), sh);
  console.log(`search.html: links to book.pdf pages (${bd.length - miss.length}/${bd.length})`);
}
console.log(`ask.html: ${P.length} protocols, ${pas.length} passages, ${(html.length / 1024 / 1024).toFixed(1)} MB`);
