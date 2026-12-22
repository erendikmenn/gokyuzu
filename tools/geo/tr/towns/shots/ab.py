"""ab.py out.jpg dirA dirB key... : before | after, one row per key"""
import sys
from PIL import Image, ImageDraw
out,a,b,*keys=sys.argv[1:]
W,H=1000,562
sh=Image.new('RGB',(W*2,H*len(keys)))
for r,k in enumerate(keys):
    for c,d in enumerate((a,b)):
        try: im=Image.open(f'{d}/{k}.jpg').convert('RGB').resize((W,H))
        except Exception as e: print(k,e); continue
        ImageDraw.Draw(im).text((6,4),f'{k} {d.split("/")[-1]}',fill=(255,255,0)); sh.paste(im,(c*W,r*H))
sh.save(out,quality=88); print(sh.size)
