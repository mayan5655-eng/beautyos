# A lighter copy of the book for phones (owner, Dec 2026: "download the whole book as a PDF").
#   python3 docs/protocol-book/phone_pdf.py  -> out/kalmea-book-phone.pdf
# Same pages, links and bookmarks as out/book.pdf; pictures are re-saved smaller (max 1000px, JPEG q70).
import os, io
from pypdf import PdfReader, PdfWriter
from PIL import Image

D = os.path.dirname(os.path.abspath(__file__))
src = os.path.join(D, 'out', 'book.pdf'); dst = os.path.join(D, 'out', 'kalmea-book-phone.pdf')
w = PdfWriter(clone_from=src)
seen = {}
for page in w.pages:
    for im in page.images:
        key = im.indirect_reference.idnum if im.indirect_reference else id(im)
        if key in seen: continue
        seen[key] = 1
        try:
            pil = im.image
            if pil.width * pil.height < 250_000: continue
            pil.thumbnail((1000, 1000))
            if pil.mode not in ('RGB', 'L'): pil = pil.convert('RGB')
            im.replace(pil, quality=70)
        except Exception:
            pass
w.compress_identical_objects(remove_identicals=True, remove_orphans=True)
with open(dst, 'wb') as f: w.write(f)
print(dst, round(os.path.getsize(dst) / 1e6, 1), 'MB', len(seen), 'images')
