# A 3D-looking book of the cover (owner, Dec 2026: "like a real book"), on a transparent background.
#   python3 docs/protocol-book/mockup.py  -> out/book-3d.png   (needs out/cover-1.png from build_cover.mjs)
# Hebrew book: the page block shows on the left, the spine hinge is on the right of the cover.
# gen_web.mjs uses it for the opening screen, the home screen icon and the link preview picture.
import os, sys
from PIL import Image, ImageDraw, ImageFilter

D = os.path.dirname(os.path.abspath(__file__))
# PB_OUT: folder with cover-1.png (the UK English edition uses out/en); PB_LTR=1 mirrors the whole book (spine on the left, page block on the right)
OUT = os.environ.get('PB_OUT') or os.path.join(D, 'out')
LTR = os.environ.get('PB_LTR') == '1'
cv = Image.open(os.path.join(OUT, 'cover-1.png')).convert('RGB')
if LTR: cv = cv.transpose(Image.FLIP_LEFT_RIGHT)  # flipped again at the end, so the cover text reads correctly
H = 1400; W = round(H * cv.width / cv.height)
cv = cv.resize((W, H), Image.LANCZOS)

def coeffs(src, dst):
    # perspective coefficients mapping dst quad -> src quad (PIL wants output->input)
    import numpy as np
    A = []; B = []
    for (x, y), (u, v) in zip(dst, src):
        A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]; B += [u, v]
    return list(np.linalg.solve(np.array(A, float), np.array(B, float)))

# hinge groove and light on the cover itself (right side = spine)
ov = Image.new('RGBA', (W, H), (0, 0, 0, 0)); dr = ImageDraw.Draw(ov)
for i in range(int(W * .09)):
    t = i / (W * .09); x = W - 1 - i
    a = int(90 * (1 - t) ** 2.2)
    dr.line((x, 0, x, H), fill=(0, 0, 0, a))
g = int(W * .055); dr.line((W - g, 0, W - g, H), fill=(255, 255, 255, 70), width=3); dr.line((W - g - 4, 0, W - g - 4, H), fill=(0, 0, 0, 40), width=2)
for i in range(int(W * .5)):  # soft sheen from the left
    dr.line((i, 0, i, H), fill=(255, 255, 255, int(28 * (1 - i / (W * .5)))))
front = Image.alpha_composite(cv.convert('RGBA'), ov)

PAD = 120; Wf = int(W * .9); d = int(H * .035); T = int(W * .085)   # visible width, perspective drop, page block depth
CW, CH = Wf + T + PAD * 2 + 60, H + PAD * 2
x0, y0 = PAD + T, PAD
quad = [(x0, y0), (x0 + Wf, y0 + d), (x0 + Wf, y0 + H - d), (x0, y0 + H)]
img = Image.new('RGBA', (CW, CH), (0, 0, 0, 0))

# shadow
sh = Image.new('L', (CW, CH), 0); ImageDraw.Draw(sh).polygon([(x0 - T + 10, y0 + H - 6), (x0 + Wf + 40, y0 + H - d + 10), (x0 + Wf + 55, y0 + H - d + 34), (x0 - T + 30, y0 + H + 26)], fill=120)
ImageDraw.Draw(sh).polygon([(x0 + 20, y0 + 30), (x0 + Wf + 18, y0 + d + 30), (x0 + Wf + 30, y0 + H - d + 18), (x0 + 20, y0 + H + 8)], fill=70)
img.paste((20, 34, 28, 255), (0, 0), sh.filter(ImageFilter.GaussianBlur(22)))

# page block on the left: thin receding strip with page lines
pq = [(x0 - T, y0 + int(d * .55)), (x0, y0), (x0, y0 + H), (x0 - T, y0 + H - int(d * .55))]
pb = Image.new('RGBA', (T, H), (239, 233, 221, 255)); pd = ImageDraw.Draw(pb)
for x in range(0, T, 2): pd.line((x, 0, x, H), fill=(214, 206, 190, 255) if (x // 2) % 2 else (248, 245, 238, 255))
shd = Image.new('RGBA', (T, H), (0, 0, 0, 0)); sd = ImageDraw.Draw(shd)
for x in range(T): sd.line((x, 0, x, H), fill=(0, 0, 0, int(55 * (1 - x / T))))
pb = Image.alpha_composite(pb, shd)
pbw = pb.transform((CW, CH), Image.PERSPECTIVE, coeffs([(0, 0), (T, 0), (T, H), (0, H)], pq), Image.BICUBIC)
img = Image.alpha_composite(img, pbw)
# cover board edge on the left of the page block (hard cover is a bit larger than the pages)
ImageDraw.Draw(img).line([(x0 - T, y0 + int(d * .55)), (x0 - T, y0 + H - int(d * .55))], fill=(205, 198, 184, 255), width=3)

fw = front.transform((CW, CH), Image.PERSPECTIVE, coeffs([(0, 0), (W, 0), (W, H), (0, H)], quad), Image.BICUBIC)
img = Image.alpha_composite(img, fw)
img = img.crop(img.getbbox())
if LTR: img = img.transpose(Image.FLIP_LEFT_RIGHT)
img.save(os.path.join(OUT, 'book-3d.png'))
print('out/book-3d.png', img.size)
