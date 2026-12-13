# docs/protocol-book/book_pdf.py — called by build_book.mjs.
# Joins the cover and the printed parts into out/book.pdf and adds what Chromium cannot add across separately printed
# parts: internal links (TOC, indexes, chapter tabs, running heads, cross references), PDF bookmarks, RTL reading
# direction and metadata. Uses pypdf only.
#   python3 docs/protocol-book/book_pdf.py <manifest.json>
import json, os, sys
from pypdf import PdfWriter
from pypdf.generic import ArrayObject, DictionaryObject, FloatObject, NameObject, NullObject, NumberObject, TextStringObject

m = json.load(open(sys.argv[1]))
w = PdfWriter()
w.append(m['cover'])
for part in m['parts']:
    w.append(part['file'], import_outline=False)
    assert len(w.pages) == part['start'] + part['n'] - 1, f"page count mismatch in {part['file']}: {len(w.pages)} vs {part['start'] + part['n'] - 1}"

pages = w.pages
target = m['map']  # key -> page number (1-based)
# page map for the search file (gen_ask.mjs -> out/search.html opens book.pdf#page=N)
json.dump(target, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out', 'book-pages.json'), 'w'))
n_links = 0
for part in m['parts']:
    for (pi, x, y, wd, ht, key) in part['links']:
        if key not in target:
            continue
        pno = part['start'] + pi - 1
        box = pages[pno].mediabox
        W, H = float(box.width), float(box.height)
        kx, ky = W / part['pw'], H / part['ph']
        rect = (x * kx, H - (y + ht) * ky, (x + wd) * kx, H - y * ky)
        tp = target[key] - 1
        th = float(pages[tp].mediabox.height)
        annot = DictionaryObject({
            NameObject('/Type'): NameObject('/Annot'), NameObject('/Subtype'): NameObject('/Link'),
            NameObject('/Rect'): ArrayObject([FloatObject(round(v, 2)) for v in rect]),
            NameObject('/Border'): ArrayObject([NumberObject(0)] * 3),
            NameObject('/Dest'): ArrayObject([pages[tp].indirect_reference, NameObject('/XYZ'), NullObject(), FloatObject(round(th, 2)), NullObject()]),
        })
        pg = pages[pno]
        if '/Annots' not in pg:
            pg[NameObject('/Annots')] = ArrayObject()
        pg['/Annots'].get_object().append(w._add_object(annot))
        n_links += 1

def outline(items, parent=None):
    for it in items:
        if it['key'] not in target:
            continue
        node = w.add_outline_item(it['title'], target[it['key']] - 1, parent=parent)
        if it.get('kids'):
            outline(it['kids'], node)
outline(m['outline'])

w.page_mode = '/UseOutlines'
w.page_layout = '/TwoPageRight'
w.create_viewer_preferences()
w.viewer_preferences.direction = '/R2L'
w._root_object[NameObject('/Lang')] = TextStringObject('he')
w.add_metadata({'/Title': m['title'], '/Author': 'Kalmea', '/Subject': 'ספר פרוטוקולים לקוסמטיקאית', '/Creator': 'build_book.mjs'})
w.compress_identical_objects(remove_duplicates=True, remove_unreferenced=True)
with open(m['out'], 'wb') as f:
    w.write(f)
print(f'book.pdf: {len(pages)} pages, {n_links} internal links')
