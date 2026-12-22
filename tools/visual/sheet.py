#!/usr/bin/env python3
"""Contact sheets of tools/visual/places.mjs captures.
  python3 tools/visual/sheet.py out.jpg <dir> [<dir2>] [--only text,text] [--cols 3] [--width 640] [--crop x,y,w,h (0..1)]
One folder: its pictures in a grid. Two folders: before | after side by side for every file name they share."""
import argparse
from pathlib import Path
from PIL import Image, ImageDraw
ap = argparse.ArgumentParser()
ap.add_argument('out'); ap.add_argument('dirs', nargs='+'); ap.add_argument('--only', default=''); ap.add_argument('--cols', type=int, default=3)
ap.add_argument('--width', type=int, default=640); ap.add_argument('--crop')
a = ap.parse_args()
sets = [{p.name: p for p in sorted(Path(d).glob('*.jpg'))} for d in a.dirs]
names = [n for n in sets[0] if all(n in s for s in sets) and (not a.only or any(t in n for t in a.only.split(',')))]
cells = [(n, s[n], i) for n in names for i, s in enumerate(sets)]
cols = len(sets) * max(1, a.cols // len(sets)) if len(sets) > 1 else a.cols
def load(p):
    im = Image.open(p).convert('RGB')
    if a.crop:
        x, y, w, h = map(float, a.crop.split(','))
        im = im.crop((int(x * im.width), int(y * im.height), int((x + w) * im.width), int((y + h) * im.height)))
    return im.resize((a.width, round(im.height * a.width / im.width)), Image.LANCZOS)
ims = [(n, load(p), i) for n, p, i in cells]
h = max(im.height for _, im, _ in ims) + 16
out = Image.new('RGB', (a.width * cols, h * -(-len(ims) // cols)), (18, 18, 18))
d = ImageDraw.Draw(out)
for k, (n, im, i) in enumerate(ims):
    x, y = k % cols * a.width, k // cols * h
    out.paste(im, (x, y + 16))
    d.text((x + 4, y + 3), n[:-4] + ('' if len(sets) == 1 else (' · before', ' · after')[i] if len(sets) == 2 else f' · {i}'), fill=(235, 235, 235))
out.save(a.out, quality=90)
print(a.out, out.size, len(names), 'places')
