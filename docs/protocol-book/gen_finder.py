# docs/protocol-book/gen_finder.py
# Builds out/finder.html: the digital "protocol finder". Two ways in:
#   1. By the client: what bothers her, skin tone (Fitzpatrick), special states, preferred treatment type -> matching protocols
#   2. By treatment type: chapters
# Reads chapters.json (tags: family, conditions, area, pregnancy, darkSkin, sensitiveOk). Pure static page, no server.
#   python3 docs/protocol-book/gen_finder.py
import json, os, re
# LANG_ED=en builds the UK English finder (out/en/finder.html) from the pages that exist in out/en (run render.mjs with
# LANG_ED=en first). Without it nothing changes: the Hebrew build is byte-identical to before the English edition.
EN = os.environ.get('LANG_ED') == 'en'
D = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(D, 'out', 'en') if EN else os.path.join(D, 'out'); os.makedirs(OUT, exist_ok=True)
d = json.load(open(os.path.join(D, 'chapters.json')))
written = {f[:-5] for f in os.listdir(os.path.join(D, 'protocols')) if f.endswith('.json')}
if EN:  # a protocol exists in the UK edition when its page was rendered (uk_scope.json leaves some out)
    written = {f[:-5] for f in os.listdir(OUT) if re.match(r'\d\d-\d\d-.*\.html$', f)}
by_prefix = {w[:5]: w for w in written}  # "06-07" -> "06-07-mandelic"

protos = []
for c in d:
    if c['chapter'] == 1:
        continue
    for p in c['protocols']:
        q = {k: p.get(k) for k in ('id', 'number', 'title', 'for', 'family', 'conditions', 'area', 'pregnancy', 'darkSkin', 'sensitiveOk', 'level', 'prerequisites')}
        q['chapter'] = c['chapter']
        q['page'] = (by_prefix[p['id']] + '.html') if p['id'] in by_prefix else None
        protos.append(q)
chapters = [{'n': c['chapter'], 't': c['title']} for c in d if c['chapter'] != 1]
if EN:
    # English titles, one-line description and level come from protocols-en; nothing is shown that is not in the UK edition
    LEVELS = ('Beginner', 'Intermediate', 'Advanced', 'Experienced', 'Very advanced')
    kept = []
    for q in protos:
        if not q['page']:
            continue
        j = json.load(open(os.path.join(D, 'protocols-en', q['page'][:-5] + '.json'), encoding='utf-8'))
        q['title'] = re.sub(r'<[^>]+>', '', j['title']).replace('[[', '').replace(']]', '').strip()
        q['for'] = re.sub(r'<[^>]+>', '', j.get('subtitle') or '').strip()
        lv = next((v for k, v in (j.get('glance') or []) if k == 'Level'), '')
        lv = lv.split(',')[0].strip()
        q['level'] = lv if lv in LEVELS else None
        kept.append(q)
    protos = kept
    titles_en = json.load(open(os.path.join(D, 'chapter-titles-en.json'), encoding='utf-8'))
    have = {q['chapter'] for q in protos}
    chapters = [{'n': c['chapter'], 't': titles_en[str(c['chapter'])]} for c in d if c['chapter'] != 1 and c['chapter'] in have]

COND = [('acne', 'אקנה ופצעונים'), ('comedones', 'ראשים שחורים'), ('post-acne-marks', 'כתמים אחרי אקנה'), ('acne-scars', 'צלקות אקנה'),
        ('pigmentation', 'כתמים ופיגמנטציה'), ('melasma', 'מלזמה'), ('rosacea', 'רוזציאה'), ('redness', 'אדמומיות'), ('sensitive', 'עור רגיש'),
        ('aging', 'הזדקנות'), ('wrinkles', 'קמטים'), ('laxity', 'רפיון'), ('dehydration', 'עור מיובש'), ('dry', 'עור יבש'), ('oily', 'עור שמני'),
        ('dull', 'עור עמום'), ('texture', 'מרקם לא אחיד'), ('pores', 'נקבוביות'), ('eye-area', 'אזור העיניים'), ('lips', 'שפתיים'), ('neck', 'צוואר ומחשוף'),
        ('pre-event', 'לפני אירוע'), ('relaxation', 'פינוק והרגעה'), ('unwanted-hair', 'הסרת שיער'), ('ingrown-hair', 'שערות חודרניות'), ('brows', 'גבות'),
        ('lashes', 'ריסים'), ('nail-health', 'בריאות הציפורן'), ('nail-design', 'עיצוב ציפורניים'), ('feet', 'כפות רגליים'), ('cellulite', 'צלוליט'),
        ('body-acne', 'אקנה בגוף'), ('stretch-marks', 'סימני מתיחה'), ('tan', 'שיזוף'), ('skin-tags', 'תגי עור ונגעים'), ('scalp', 'קרקפת'), ('puffiness', 'נפיחות ובצקות')]
FAM = [('all', 'הכול'), ('facial', 'טיפולי פנים'), ('peel', 'פילינג'), ('exfoliation', 'קילוף מכני ואנזימטי'), ('device', 'מכשירים'),
       ('needles', 'מיקרונידלינג'), ('plasma', 'פלזמה'), ('massage', 'עיסוי'), ('wax', 'שעווה'), ('threading-brows', 'גבות וחוט'), ('lashes', 'ריסים'),
       ('nails', 'מניקור'), ('gel', "ג'ל ובנייה"), ('pedicure', 'פדיקור'), ('body', 'גוף'), ('body-device', 'מכשירי גוף'), ('tan', 'שיזוף'), ('homecare', 'טיפוח ביתי')]

if EN:
    COND = [('acne', 'Acne and spots'), ('comedones', 'Blackheads'), ('post-acne-marks', 'Marks after acne'), ('acne-scars', 'Acne scars'),
            ('pigmentation', 'Pigmentation and dark spots'), ('melasma', 'Melasma'), ('rosacea', 'Rosacea'), ('redness', 'Redness'), ('sensitive', 'Sensitive skin'),
            ('aging', 'Ageing'), ('wrinkles', 'Wrinkles'), ('laxity', 'Loss of firmness'), ('dehydration', 'Dehydrated skin'), ('dry', 'Dry skin'), ('oily', 'Oily skin'),
            ('dull', 'Dull skin'), ('texture', 'Uneven texture'), ('pores', 'Enlarged pores'), ('eye-area', 'Eye area'), ('lips', 'Lips'), ('neck', 'Neck and décolletage'),
            ('pre-event', 'Before an event'), ('relaxation', 'Pampering and relaxation'), ('unwanted-hair', 'Hair removal'), ('ingrown-hair', 'Ingrown hairs'), ('brows', 'Brows'),
            ('lashes', 'Lashes'), ('nail-health', 'Nail health'), ('nail-design', 'Nail design'), ('feet', 'Feet'), ('cellulite', 'Cellulite'),
            ('body-acne', 'Body acne'), ('stretch-marks', 'Stretch marks'), ('tan', 'Tanning'), ('skin-tags', 'Skin tags and lesions'), ('scalp', 'Scalp'), ('puffiness', 'Puffiness and swelling')]
    FAM = [('all', 'All'), ('facial', 'Facials'), ('peel', 'Peels'), ('exfoliation', 'Mechanical and enzyme exfoliation'), ('device', 'Devices'),
           ('needles', 'Microneedling'), ('plasma', 'Plasma'), ('massage', 'Massage'), ('wax', 'Waxing'), ('threading-brows', 'Brows and threading'), ('lashes', 'Lashes'),
           ('nails', 'Manicure'), ('gel', 'Gel and extensions'), ('pedicure', 'Pedicure'), ('body', 'Body'), ('body-device', 'Body devices'), ('tan', 'Tanning'), ('homecare', 'Home care')]
    # only choices that lead to at least one protocol in the UK edition (the plasma protocols are not offered there)
    COND = [x for x in COND if any(x[0] in (p.get('conditions') or []) for p in protos)]
    FAM = [x for x in FAM if x[0] == 'all' or any(p.get('family') == x[0] for p in protos)]

css = re.sub(r"@font-face\{[^}]*\}", "", open(os.path.join(D, 'book.css')).read())
extra = """
.tabs{display:flex;gap:6px;margin:10px 0 14px}.tabs button{flex:1}
.chips{display:flex;flex-wrap:wrap;gap:6px}.chip{font:inherit;font-size:12.5px;padding:6px 11px;border-radius:99px;border:1.5px solid #CBD6C4;background:#fff;color:#1F3A30;cursor:pointer}
.chip[aria-pressed=true]{background:#1F3A30;color:#fff;border-color:#1F3A30}
.fz .chip{min-width:44px}.q{font-size:14px;font-weight:800;margin:0 0 8px}.qs{font-size:12px;color:#5d7268;margin:-4px 0 8px}
.res{display:block;background:#fff;border-radius:14px;padding:10px 12px;margin-bottom:8px;text-decoration:none;color:#1F3A30;box-shadow:0 1px 0 rgba(31,58,48,.06),0 4px 12px rgba(31,58,48,.05)}
.res b{font-size:14px}.res small{display:block;color:#5d7268;font-size:12px;margin-top:2px}.res .bd{display:flex;flex-wrap:wrap;gap:4px;margin-top:5px}
.bd span{font-size:10.5px;font-weight:700;border-radius:99px;padding:1px 8px;background:#F4F7F1}.bd .s{background:#FBEDE9;color:#C0574B}.bd .w{background:#EEF2EA}
.res.soon{opacity:.6}.alert{background:#FBEDE9;border-right:4px solid #C0574B;border-radius:10px;padding:8px 11px;font-size:12.5px;margin-bottom:10px}
.count{font-size:13px;font-weight:700;margin:4px 0 8px}#q{width:100%;font:inherit;font-size:14px;padding:9px 12px;border:1.5px solid #CBD6C4;border-radius:12px;margin-bottom:12px;background:#fff}
.btn{font:inherit;font-size:13px;font-weight:700;padding:8px 12px;border-radius:99px;border:1.5px solid #1F3A30;background:#fff;color:#1F3A30;cursor:pointer}.btn[aria-pressed=true]{background:#1F3A30;color:#fff}
"""
body = """
<div class="kick">התנ״ך של הקוסמטיקאית</div><h1>מצאי פרוטוקול</h1>
<div class="sub">בוחרים מה מטריד את הלקוחה ואת גוון העור שלה, ומקבלים רק את הפרוטוקולים שמתאימים לה.</div>
<div class="tabs"><button class="btn" id="t1" aria-pressed="true">לפי הלקוחה</button><button class="btn" id="t2" aria-pressed="false">לפי סוג טיפול</button></div>
<input id="q" type="search" placeholder="חיפוש חופשי, לדוגמה: מנדלי, שעווה, LED">
<div id="v1">
 <div class="card"><div class="q">1. מה מטריד את הלקוחה?</div><div class="qs">אפשר לבחור כמה</div><div class="chips" id="cond"></div></div>
 <div class="card"><div class="q">2. גוון העור (פיצפטריק)</div><div class="qs">לא בטוחה? בחרי את הכהה מבין השניים</div><div class="chips fz" id="fz"></div></div>
 <div class="card"><div class="q">3. מצבים מיוחדים</div><div class="chips" id="sp"></div></div>
 <div class="card"><div class="q">4. איזה סוג טיפול?</div><div class="chips" id="fam"></div></div>
</div>
<div id="v2" hidden><div class="chips" id="chs" style="margin-bottom:12px"></div></div>
<div id="alerts"></div><div class="count" id="count"></div><div id="list"></div>
"""
js = """
const P=__P__,COND=__COND__,FAM=__FAM__,CH=__CH__;
const st={cond:new Set(),fz:0,sp:new Set(),fam:'all',ch:0,q:'',view:1};
const SP=[['preg','בהריון או מניקה'],['sens','עור רגיש או מגיב'],['roa','רואקוטן בחצי השנה האחרונה'],['blood','מדללי דם']];
const chip=(label,on,fn)=>{const b=document.createElement('button');b.className='chip';b.textContent=label;b.setAttribute('aria-pressed',on);b.onclick=fn;return b};
function draw(){
 const c=document.getElementById('cond');c.innerHTML='';COND.forEach(([k,l])=>c.append(chip(l,st.cond.has(k),()=>{st.cond.has(k)?st.cond.delete(k):st.cond.add(k);draw()})));
 const f=document.getElementById('fz');f.innerHTML='';['I','II','III','IV','V','VI'].forEach((r,i)=>f.append(chip(r,st.fz===i+1,()=>{st.fz=st.fz===i+1?0:i+1;draw()})));
 const s=document.getElementById('sp');s.innerHTML='';SP.forEach(([k,l])=>s.append(chip(l,st.sp.has(k),()=>{st.sp.has(k)?st.sp.delete(k):st.sp.add(k);draw()})));
 const m=document.getElementById('fam');m.innerHTML='';FAM.forEach(([k,l])=>m.append(chip(l,st.fam===k,()=>{st.fam=k;draw()})));
 const h=document.getElementById('chs');h.innerHTML='';CH.forEach(x=>h.append(chip(x.n+'. '+x.t,st.ch===x.n,()=>{st.ch=st.ch===x.n?0:x.n;draw()})));
 results();
}
const NOROA=new Set(['peel','exfoliation','needles','plasma','wax']),NOBLOOD=new Set(['needles','plasma']);
function results(){
 const q=st.q.trim();let r=P.slice(),al=[];
 if(q) r=r.filter(p=>(p.title+' '+(p.for||'')).includes(q));
 if(st.view===2){ if(st.ch) r=r.filter(p=>p.chapter===st.ch); }
 else{
  if(st.cond.size) r=r.filter(p=>(p.conditions||[]).some(c=>st.cond.has(c)));
  if(st.fam!=='all') r=r.filter(p=>p.family===st.fam);
  if(st.sp.has('preg')){r=r.filter(p=>p.pregnancy!=='avoid');al.push('בהריון ובהנקה: מוצגים רק טיפולים שאינם אסורים. מה שמסומן "בזהירות": רק חומרים עדינים, בשלב הנמוך ובעמודה המחמירה.');}
  if(st.sp.has('sens')) r=r.filter(p=>p.sensitiveOk!==false);
  if(st.sp.has('roa')){r=r.filter(p=>!NOROA.has(p.family));al.push('רואקוטן בחצי השנה האחרונה: הוסתרו פילינג, קילוף, מחטים, פלזמה ושעווה.');}
  if(st.sp.has('blood')){r=r.filter(p=>!NOBLOOD.has(p.family));al.push('מדללי דם: הוסתרו מחטים ופלזמה. בכל טיפול אחר, עבודה עדינה.');}
  if(st.fz>=4||st.sp.has('sens')) al.push('עובדים לפי העמודה המחמירה בטבלת ההתאמה של כל פרוטוקול.');
  const score=p=>(p.conditions||[]).filter(c=>st.cond.has(c)).length;
  if(st.cond.size) r.sort((a,b)=>score(b)-score(a));
 }
 document.getElementById('alerts').innerHTML=al.map(a=>'<div class="alert">'+a+'</div>').join('');
 const any=q||st.view===2||st.cond.size||st.fam!=='all';
 document.getElementById('count').textContent=any?(r.length+' פרוטוקולים מתאימים'):'בחרי לפחות דבר אחד כדי לראות פרוטוקולים';
 const L=document.getElementById('list');L.innerHTML='';if(!any) return;
 r.slice(0,200).forEach(p=>{const a=document.createElement(p.page?'a':'div');a.className='res'+(p.page?'':' soon');if(p.page)a.href=p.page;
  const b=[];if(st.fz>=4&&p.darkSkin==='caution')b.push('<span class="s">עור כהה: זהירות, עמודה מחמירה</span>');
  if(p.pregnancy==='careful'&&st.sp.has('preg'))b.push('<span class="s">בהריון: בזהירות</span>');
  if(p.prerequisites)b.push('<span class="s">תנאים מוקדמים</span>');if(p.level)b.push('<span class="w">'+p.level+'</span>');
  if(!p.page)b.push('<span>בכתיבה</span>');
  a.innerHTML='<b>'+p.number+' · '+p.title+'</b><small>'+(p.for||'')+'</small>'+(b.length?'<div class="bd">'+b.join('')+'</div>':'');L.append(a)});
}
document.getElementById('q').oninput=e=>{st.q=e.target.value;results()};
const tab=v=>{st.view=v;t1.setAttribute('aria-pressed',v===1);t2.setAttribute('aria-pressed',v===2);v1.hidden=v!==1;v2.hidden=v!==2;results()};
t1.onclick=()=>tab(1);t2.onclick=()=>tab(2);draw();
"""
if EN:
    def rep(s, pairs):
        for a, b in pairs:
            assert a in s, a
            s = s.replace(a, b)
        return s
    extra = extra.replace('border-right:4px solid #C0574B', 'border-left:4px solid #C0574B')
    body = rep(body, [
        ('<div class="kick">התנ״ך של הקוסמטיקאית</div><h1>מצאי פרוטוקול</h1>', '<div class="kick">The Beauty Therapist’s Protocol Book</div><h1>Find a protocol</h1>'),
        ('בוחרים מה מטריד את הלקוחה ואת גוון העור שלה, ומקבלים רק את הפרוטוקולים שמתאימים לה.', 'Choose what is bothering the client and her skin tone, and see only the protocols that suit her.'),
        ('>לפי הלקוחה<', '>By client<'), ('>לפי סוג טיפול<', '>By treatment type<'),
        ('placeholder="חיפוש חופשי, לדוגמה: מנדלי, שעווה, LED"', 'placeholder="Free search, for example: mandelic, waxing, LED"'),
        ('1. מה מטריד את הלקוחה?', '1. What is bothering the client?'), ('אפשר לבחור כמה', 'You can choose more than one'),
        ('2. גוון העור (פיצפטריק)', '2. Skin tone (Fitzpatrick)'), ('לא בטוחה? בחרי את הכהה מבין השניים', 'Not sure? Choose the darker of the two'),
        ('3. מצבים מיוחדים', '3. Special situations'), ('4. איזה סוג טיפול?', '4. What type of treatment?'),
    ])
    js = rep(js, [
        ("[['preg','בהריון או מניקה'],['sens','עור רגיש או מגיב'],['roa','רואקוטן בחצי השנה האחרונה'],['blood','מדללי דם']]",
         "[['preg','Pregnant or breastfeeding'],['sens','Sensitive or reactive skin'],['roa','Isotretinoin in the last six months'],['blood','Blood thinners']]"),
        ("(p.title+' '+(p.for||'')).includes(q)", "(p.title+' '+(p.for||'')).toLowerCase().includes(q.toLowerCase())"),
        ("'בהריון ובהנקה: מוצגים רק טיפולים שאינם אסורים. מה שמסומן \"בזהירות\": רק חומרים עדינים, בשלב הנמוך ובעמודה המחמירה.'",
         "'Pregnancy and breastfeeding: only treatments that are not ruled out are shown. Where a protocol says “With care”, use gentle ingredients only, at the lowest level and in the stricter column.'"),
        ("'רואקוטן בחצי השנה האחרונה: הוסתרו פילינג, קילוף, מחטים, פלזמה ושעווה.'", "'Isotretinoin in the last six months: peels, exfoliation, needling and waxing are hidden.'"),
        ("'מדללי דם: הוסתרו מחטים ופלזמה. בכל טיפול אחר, עבודה עדינה.'", "'Blood thinners: needling is hidden. For every other treatment, work gently.'"),
        ("'עובדים לפי העמודה המחמירה בטבלת ההתאמה של כל פרוטוקול.'", "'Work in the stricter column of the adjustment table in each protocol.'"),
        ("(r.length+' פרוטוקולים מתאימים')", "(r.length+(r.length===1?' protocol matches':' protocols match'))"),
        ("'בחרי לפחות דבר אחד כדי לראות פרוטוקולים'", "'Choose at least one thing to see protocols'"),
        ("'<span class=\"s\">עור כהה: זהירות, עמודה מחמירה</span>'", "'<span class=\"s\">Darker skin: take care, stricter column</span>'"),
        ("'<span class=\"s\">בהריון: בזהירות</span>'", "'<span class=\"s\">Pregnancy: with care</span>'"),
        ("'<span class=\"s\">תנאים מוקדמים</span>'", "'<span class=\"s\">Prerequisites</span>'"),
        ("if(!p.page)b.push('<span>בכתיבה</span>');", ""),
    ])
js = (js.replace('__P__', json.dumps(protos, ensure_ascii=False)).replace('__COND__', json.dumps(COND, ensure_ascii=False))
        .replace('__FAM__', json.dumps(FAM, ensure_ascii=False)).replace('__CH__', json.dumps(chapters, ensure_ascii=False)))
html = (f"<!doctype html><html lang='he' dir='rtl'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>"
        f"<title>מצאי פרוטוקול</title><style>{css}{extra}</style></head><body>{body}<script>{js}</script></body></html>")
if EN:
    html = html.replace("lang='he' dir='rtl'", "lang='en-GB' dir='ltr'").replace('<title>מצאי פרוטוקול</title>', '<title>Find a protocol</title>')
    assert "lang='en-GB'" in html and '<title>Find a protocol</title>' in html
open(os.path.join(OUT, 'finder.html'), 'w').write(html)
tagged = sum(1 for p in protos if p.get('family'))
print(f"finder: {len(protos)} protocols, {tagged} tagged, {sum(1 for p in protos if p['page'])} written")
