// docs/protocol-book/strings-en.mjs
//
// The one strings table for the UK edition (en-GB, left to right) of render.mjs: every UI label render.mjs hard-codes
// in Hebrew, keyed by that exact Hebrew string, plus the English form names and the LTR stylesheet additions.
// Terms follow TRANSLATION-GUIDE.md (beauty therapist, client, consultation form, stricter / standard / less strict,
// aftercare, patch test). British spelling. No "!" and no dashes as punctuation.
//
// render.mjs looks every label up here when LANG_ED=en and throws on a missing key, so no Hebrew can slip through.

export const STR = {
  // protocol page cards
  'תנאים מוקדמים: בלי כל אלה לא מטפלים': 'Prerequisites: do not treat without all of these',
  'מה זה ולמה זה עובד': 'What it is and why it works',
  'למי זה מתאים': 'Who it suits',
  'מתי לא לטפל (התוויות נגד)': 'When not to treat (contraindications)',
  'מטפלים, אבל בהתאמה': 'Treat, but with adjustments',
  'התאמה לפי רמת הסיכון: מחמיר או פחות מחמיר': 'Adjusting for the level of risk: stricter or less strict',
  'התאמה לפי סוג העור: מחמיר או פחות מחמיר': 'Adjusting for skin type: stricter or less strict',
  'הכנה לפני הטיפול': 'Preparation before the treatment',
  'ציוד': 'Equipment',
  'הטפסים לטיפול הזה': 'Forms for this treatment',
  '<b>איך:</b> לוחצים על טופס, מוסיפים פעם אחת את הלוגו ושם העסק שלך, ומדפיסים או שולחים ללקוחה.':
    '<b>How:</b> tap a form, add your logo and business name once, then print it or send it to the client.',
  'שלבי הטיפול': 'Treatment steps',
  'צפייה בסרטון של השלב': 'Watch this step on video',
  'צפייה בסרטון של כל הטיפול': 'Watch the whole treatment on video',
  'הנחיות ללקוחה אחרי הטיפול': 'Aftercare for the client',
  'מתי לפנות לרופא': 'When to refer to a doctor',
  'סדרה והתקדמות': 'Course and progression',
  'טיפ מקצועי': 'Professional tip',
  'מילון הדף: מה פירוש המונחים': 'Page glossary: what the terms mean',
  'טיוטה לפני אימות מקורות · עוצמות וזמנים מדויקים תמיד לפי היצרן':
    'Draft before source verification · Exact strengths and times always follow the manufacturer',
  'עוצמות וזמנים מדויקים תמיד לפי היצרן': 'Exact strengths and times always follow the manufacturer',
  // adjustment levels (the stricter / standard / less strict columns)
  'מחמיר': 'Stricter',
  'רגיל': 'Standard',
  'פחות מחמיר': 'Less strict',
  // kicker line
  'פרק': 'Chapter',
  'פרוטוקול': 'Protocol',
  // foundation pages
  'איך זה בנוי': 'How it is structured',
  'השרירים, אחד אחד': 'The muscles, one by one',
  'מה הוא עושה:': 'What it does:',
  'הקמט:': 'The line it makes:',
  'בעיסוי:': 'In massage:',
  'מקורות': 'Sources',
  // forms page (only built when forms-en/ holds translated forms)
  'כן': 'Yes',
  'לא': 'No',
  'למטפלת, אם "כן":': 'For the therapist, if "yes":',
  'למטפלת:': 'For the therapist:',
  'ממלאת:': 'Filled in by:',
  'מתי:': 'When:',
  'שם המטפלת': 'Therapist\'s name',
  'שם הלקוחה': 'Client\'s name',
  'חתימה ותאריך': 'Signature and date',
  'הדפסה / PDF': 'Print / PDF',
  'כל הטפסים': 'All forms',
  'התנ״ך של הקוסמטיקאית · נספח': 'The Beauty Therapist\'s Bible · Appendix',
  'טפסים להדפסה': 'Printable forms',
  'כל הטפסים במקום אחד. מוסיפים פעם אחת את הלוגו ושם העסק, והם מופיעים על כל טופס.':
    'All the forms in one place. Add your logo and business name once and they appear on every form.',
  'שם העסק': 'Business name',
  'טלפון / כתובת': 'Phone / address',
  'הלוגו שלך': 'Your logo',
  'הסרת לוגו': 'Remove logo',
  'הציגי הנחיות למטפלת ("מה עושים אם התשובה כן")': 'Show guidance for the therapist ("what to do if the answer is yes")',
};

// {{form:id}} in English text. A translated form in forms-en/<id>.json wins (its title, linked to forms.html).
// Until then the reference shows this neutral English name as a plain chip, with no link and no Hebrew.
// The names read as nouns inside the sentence ("Send the client the consultation form to fill in").
export const FORM_NAMES = {
  general: 'consultation form',
  body: 'body and massage supplement',
  'brows-lashes': 'brows and lashes supplement',
  devices: 'devices supplement',
  'hair-removal': 'waxing, sugaring and threading supplement',
  'minor-consent': 'parental consent form',
  nails: 'nails supplement',
  needles: 'microneedling and mesotherapy supplement',
  peel: 'peel supplement',
  'photo-consent': 'photo consent',
  plasma: 'plasma supplement',
  pregnancy: 'pregnancy and breastfeeding supplement',
  'self-tan': 'spray tan supplement',
  'skin-assessment': 'skin assessment form',
  'treatment-consent': 'treatment consent form',
};

// The UK regulation wording (TRANSLATION-GUIDE.md) quotes the 1.5 mm microneedling depth ("keep needle depth under 1.5 mm"). That is a legal
// limit, not a device setting, so the English validation reads the text without it.
export const LEGAL_NUMBERS = /(under|below|over|deeper than) 1\.5 mm/g;

// book.css also gives table.adj the grid rule of the .adj cards, so the table sizes to its longest word; the English
// edition puts it back to a fixed table (long English words would push it out of the card) and hyphenates values only.
// Stylesheet additions for the left-to-right edition, appended after book.css + forms.css.
// Fonts: the brand pair already in the repo (public/design-fonts): Assistant for text (Source Sans Latin, made for
// running English text) and Frank Ruhl Libre for the page title. Paths are relative to out/en/.
export const CSS_EN = `
@font-face{font-family:Assistant;src:url(../../../../public/design-fonts/Assistant.ttf);font-weight:200 800}
@font-face{font-family:'Frank Ruhl Libre';src:url(../../../../public/design-fonts/FrankRuhlLibre.ttf);font-weight:300 900}
body{font-family:Assistant,Heebo,sans-serif}
svg text{font-family:Assistant,Heebo,sans-serif}
h1{font-family:'Frank Ruhl Libre',Georgia,serif;font-weight:700;font-size:24px;line-height:1.2;margin:6px 0 4px}
.kick{letter-spacing:.06em}
p,li{font-size:14.5px;line-height:1.55}
.sub{font-size:14px}
.card h2{font-size:16px}.gl h2{font-size:15px}
.step h3{font-size:15px}
.why,.mini,.grp div{font-size:13.5px}.mini b{font-size:14px}
.warn{font-size:14px;border-right:0;border-left:4px solid #C0574B}
.gl dt{font-size:14px}.gl dd{font-size:13.5px}
table.adj{display:table}
table.adj td{font-size:12.2px}table.adj th{font-size:12px}
table.adj th.p{width:28%}
table.adj th.p,table.adj td.p{text-align:left;hyphens:manual}
table.adj td{hyphens:manual;overflow-wrap:break-word}
.nw{white-space:nowrap}.tags span.nw{background:none;border:0;padding:0;border-radius:0;font:inherit}
.fhead .biz{text-align:right}
.guide{border-right:0;border-left:3px solid #C0574B}
.flink.nf{cursor:default;white-space:normal}
table.adj .flink.nf{display:inline;padding:0 4px;font-size:inherit;font-weight:600;hyphens:manual;box-decoration-break:clone;-webkit-box-decoration-break:clone}
.card>p+p{margin-top:8px}
.fl b{display:block}.form h2::first-letter,.fl b::first-letter{text-transform:uppercase}
`;

// Soft hyphens for the long words in the narrow adjustment-table cells. Browsers without an English hyphenation
// dictionary (headless and some Linux builds) would otherwise break "manufacturer's" anywhere. Break points follow
// British dictionary hyphenation; add a word here when a new long word shows up in a table.
const HYPH = `manu|fac|turer con|cen|tra|tion in|struc|tions con|sul|ta|tion breast|feed|ing ster|il|isa|tion cer|ti|fi|ca|tion
con|ver|sa|tion dis|in|fec|tion strength|en|ing re|gis|tra|tion der|ma|tol|o|gist mois|tur|is|ing spec|i|fi|ca|tion
in|ves|ti|gated pro|fes|sion|al straight|en|ing dis|in|fec|tant re|pro|cess|ing pig|men|ta|tion con|fir|ma|tion
anti|oxi|dants oc|ca|sion|ally cer|tifi|cates ap|point|ments al|ter|na|tives anti|co|ag|u|lants elec|tro|por|a|tion
iso|tret|i|noin in|ter|me|di|ate in|flam|ma|tion ques|tion|naire in|tro|duc|tory oc|cu|pa|tion|al
hy|dro|derm|abra|sion des|in|crus|ta|tion in|ves|ti|ga|tion hy|dro|col|loid
sup|ple|ment mas|sage as|sess|ment`.split(/\s+/);
const HY = Object.fromEntries(HYPH.map((w) => [w.replace(/\|/g, ''), w.split('|').map((x) => x.length)]));
const RE_HY = new RegExp(`\\b(${Object.keys(HY).join('|')})`, 'gi');
export const hyphenate = (s) => String(s).replace(RE_HY, (w) => {
  let out = '', i = 0;
  for (const n of HY[w.toLowerCase()]) { out += (i ? '­' : '') + w.slice(i, i + n); i += n; }
  return out;
});
