# docs/protocol-book/gen_chapters.py
# Rebuilds CHAPTERS.md (the table + chapters; keeps the "left out" section) and CHAPTERS.html from chapters.json.
#   python3 docs/protocol-book/gen_chapters.py
import json, re, os
D = os.path.dirname(os.path.abspath(__file__))
d = json.load(open(os.path.join(D, 'chapters.json')))
total = sum(len(c['protocols']) for c in d)
old = open(os.path.join(D, 'CHAPTERS.md')).read()
left = old[old.index('## מה נשאר מחוץ לספר'):]

def entry(p):
    lvl = f" `[{p['level']}]`" if p.get('level') else ''
    pre = ' `[תנאים מוקדמים]`' if p.get('prerequisites') else ''
    return f"- **{p['number']}** – {p['title']}{lvl}{pre} – {p.get('for') or p.get('about', '')}"

md = ["# התנ״ך של הקוסמטיקאית: רשימת פרקים ופרוטוקולים", "",
      f"סטטוס: טיוטה לאישור. סה\"כ **{total} פרוטוקולים** ב-{len(d) - 1} פרקים, ועוד פרק יסודות ({len(d[0]['sections'])} סעיפים).", "",
      "| פרק | שם הפרק | מספר פרוטוקולים |", "|---|---|---|"]
for c in d:
    md.append(f"| {c['chapter']} | {c['title']} | {len(c['sections']) if c['chapter'] == 1 else len(c['protocols'])}{' סעיפי יסוד' if c['chapter'] == 1 else ''} |")
md += [f"| | **סה\"כ** | **{total}** |", "",
       "מקרא: `[תנאים מוקדמים]` = נפתח בבלוק תנאים מוקדמים. בפרקי הציפורניים כל פרוטוקול מסומן ברמה: מתחילות, מתקדמות או מקצועיות.", ""]
for c in d:
    md += ["", f"## פרק {c['chapter']}: {c['title']}", "", c.get('description', ''), ""]
    md += [entry(p) for p in (c['sections'] if c['chapter'] == 1 else c['protocols'])]
md += ["", left]
open(os.path.join(D, 'CHAPTERS.md'), 'w').write('\n'.join(md))

css = re.sub(r"@font-face\{[^}]*\}", "", open(os.path.join(D, 'book.css')).read())
extra = """table.toc{width:100%;border-collapse:collapse;font-size:12.5px}table.toc td{padding:5px 4px;border-bottom:1px solid #E3E9DE}table.toc td:last-child{text-align:left;font-weight:700}
details.card{padding:0}details summary{list-style:none;display:flex;gap:8px;align-items:center;padding:12px 14px;cursor:pointer;font-size:14px}details summary::-webkit-details-marker{display:none}
details summary em{margin-inline-start:auto;font-style:normal;font-size:12px;background:#F4F7F1;border-radius:99px;padding:2px 9px}
details ol{list-style:none;padding:0 14px 12px;margin:0}details li{padding:7px 0;border-top:1px dashed #E3E9DE;font-size:13px}details li small{display:block;color:#5d7268;font-size:11.8px}
.d{font-size:12.5px;color:#4a6157;padding:0 14px}.lvl,.pre{font-size:10.5px;font-weight:700;border-radius:99px;padding:1px 7px;margin-inline-start:4px}.lvl{background:#DCE4D5}.pre{background:#FBEDE9;color:#C0574B}"""

def li(p):
    tags = (f"<span class='lvl'>{p['level']}</span>" if p.get('level') else '') + ("<span class='pre'>תנאים מוקדמים</span>" if p.get('prerequisites') else '')
    return f"<li><b>{p['number']}</b> {p['title']} {tags}<small>{p.get('for') or p.get('about', '')}</small></li>"

rows = ''.join(f"<tr><td>{c['chapter']}</td><td>{c['title']}</td><td>{len(c['sections']) if c['chapter'] == 1 else len(c['protocols'])}</td></tr>" for c in d)
secs = ''.join(
    f"<details class='card'><summary><span class='n'>{c['chapter']}</span><b>{c['title']}</b><em>{(str(len(c['sections'])) + ' סעיפים') if c['chapter'] == 1 else len(c['protocols'])}</em></summary>"
    f"<p class='d'>{c.get('description', '')}</p><ol>{''.join(li(p) for p in (c['sections'] if c['chapter'] == 1 else c['protocols']))}</ol></details>" for c in d)
body = (f"<div class='kick'>התנ״ך של הקוסמטיקאית · טיוטה לאישור</div><h1>רשימת הפרקים</h1><div class='sub'>{total} פרוטוקולים ב-{len(d) - 1} פרקים, ועוד פרק יסודות. לחיצה על פרק פותחת את הרשימה שלו.</div>"
        f"<div class='card'><table class='toc'>{rows}<tr><td></td><td><b>סה\"כ פרוטוקולים</b></td><td>{total}</td></tr></table></div>{secs}")
body = re.sub(r'(\d+%?)\s*–\s*(\d+%?)', r'<span dir="ltr" style="unicode-bidi:isolate">\1–\2</span>', body)
open(os.path.join(D, 'CHAPTERS.html'), 'w').write(
    f"<!doctype html><html lang='he' dir='rtl'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>רשימת הפרקים</title><style>{css}{extra}</style></head><body>{body}</body></html>")
print(total)
