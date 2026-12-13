# Clickable links for the flipbook reader: the table of contents, "ראי 12.3" references and web links keep working on page pictures.
#   python3 docs/protocol-book/flip_links.py  -> out/flip-links.json  {page: [[x0, y0, x1, y1, target], ...]}
# Boxes are fractions of the page (top-left origin); target is a page number, or a web address.
import os, json
from pypdf import PdfReader
from pypdf.generic import IndirectObject

D = os.path.dirname(os.path.abspath(__file__))
r = PdfReader(os.path.join(D, 'out', 'book.pdf'))
idx = {p.indirect_reference.idnum: i + 1 for i, p in enumerate(r.pages)}
named = {}
try:
    for k, v in r.named_destinations.items():
        if v.page is not None: named[k] = idx.get(v.page.idnum if isinstance(v.page, IndirectObject) else None)
except Exception:
    pass

def target(a):
    d = a.get('/Dest'); act = a.get('/A')
    if act is not None:
        act = act.get_object()
        if act.get('/S') == '/URI': return str(act.get('/URI'))
        d = act.get('/D', d)
    if d is None: return None
    d = d.get_object() if hasattr(d, 'get_object') else d
    if isinstance(d, (str, bytes)) or hasattr(d, 'original_bytes'): return named.get(str(d))
    if isinstance(d, list) and d:
        p = d[0]; return idx.get(p.idnum) if isinstance(p, IndirectObject) else None
    return None

out = {}; n = 0
for i, pg in enumerate(r.pages):
    an = pg.get('/Annots')
    if not an: continue
    x0b, y0b, x1b, y1b = [float(v) for v in pg.mediabox]; W, H = x1b - x0b, y1b - y0b
    rows = []
    for a in an:
        a = a.get_object()
        if a.get('/Subtype') != '/Link': continue
        t = target(a)
        if not t: continue
        x0, y0, x1, y1 = [float(v) for v in a['/Rect']]
        rows.append([round((min(x0, x1) - x0b) / W, 4), round((y1b - max(y0, y1)) / H, 4), round((max(x0, x1) - x0b) / W, 4), round((y1b - min(y0, y1)) / H, 4), t])
    if rows: out[i + 1] = rows; n += len(rows)
with open(os.path.join(D, 'out', 'flip-links.json'), 'w') as f: json.dump(out, f, separators=(',', ':'))
print('flip links:', n, 'on', len(out), 'pages', round(os.path.getsize(os.path.join(D, 'out', 'flip-links.json')) / 1e6, 2), 'MB')
