"""Grey copy of the published, paletted assets/ist/terrain/landclass.png (value = class id) for ?mapexp=b+.
usage: .venv/bin/python tools/mapexp/landclass_ids.py [path to landclass.png, default the dev server cache]"""
import sys
from PIL import Image
from regions import OUT, ROOT

src = sys.argv[1] if len(sys.argv) > 1 else ROOT / '.cache/assets/assets/ist/terrain/landclass.png'
im = Image.open(src)
assert im.mode == 'P', im.mode
OUT.mkdir(parents=True, exist_ok=True)
Image.frombytes('L', im.size, im.tobytes()).save(OUT / 'landclass_ids.png', optimize=True)
print('saved', OUT / 'landclass_ids.png', (OUT / 'landclass_ids.png').stat().st_size)
