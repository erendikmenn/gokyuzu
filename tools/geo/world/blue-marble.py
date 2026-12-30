"""Bake the global low LOD from NASA Earth Observatory BMNG (Reto Stöckli, July 2004).
Source https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-map/
Download eight base JPEGs into SOURCE. Usage: python blue-marble.py SOURCE TILES BASE_INDEX OUTPUT
"""
import hashlib, json, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from PIL import Image

EDGE = 1200
def bake(job):
    source, tiles, x, y = job
    Image.MAX_IMAGE_PIXELS = 21600**2
    with Image.open(source / f'world.200407.3x21600x21600.{chr(65+x)}{y+1}.jpg') as image:
        assert image.size == (21600,21600)
        for j in range(18):
            for i in range(18):
                path = tiles / f'{18*x+i}-{18*y+j}.webp'
                left, top = i*EDGE, j*EDGE
                tile = image.crop((left-1,top-1,left+EDGE+1,top+EDGE+1))
                # Clamp the outside of each 90 degree source scene. Interior borders
                # are true one-sample overlaps, even across adjacent 5 degree pages.
                if i==0: tile.paste(tile.crop((1,0,2,EDGE+2)),(0,0))
                if i==17: tile.paste(tile.crop((EDGE,0,EDGE+1,EDGE+2)),(EDGE+1,0))
                if j==0: tile.paste(tile.crop((0,1,EDGE+2,2)),(0,0))
                if j==17: tile.paste(tile.crop((0,EDGE,EDGE+2,EDGE+1)),(0,EDGE+1))
                tile.save(path.with_suffix('.tmp'),format='WEBP',quality=83,method=1)
                path.with_suffix('.tmp').replace(path)
    print(source,x,y,flush=True)

def pack(tiles, index, output):
    # Group by latitude for locality. Let identical pages share a single range.
    pending, seen, data = {}, {}, bytearray()
    def flush():
        if not data: return
        key = hashlib.sha256(data).hexdigest()[:24]
        (output / (key+'.bin')).write_bytes(data)
        for name,(offset,n) in pending.items(): index[name]=[key,offset,n]
        pending.clear()
        data.clear()
    for j in range(36):
        for i in range(72):
            name=f'{i}-{j}'
            key='atlas40/'+name
            raw=(tiles/(name+'.webp')).read_bytes()
            digest=hashlib.sha256(raw).digest()
            if digest in seen:
                original=seen[digest]
                if original in pending: pending[key]=pending[original]
                else: index[key]=index[original]
                continue
            if len(data)+len(raw)>5000000: flush()
            seen[digest]=key
            pending[key]=(len(data),len(raw))
            data.extend(raw)
    flush()
    (output/'map.json').write_text(json.dumps(index,separators=(',',':')))

if __name__=='__main__':
    source,tiles,base,output=map(Path,sys.argv[1:])
    tiles.mkdir(exist_ok=True)
    output.mkdir(exist_ok=True)
    with ProcessPoolExecutor(max_workers=2) as pool:
        list(pool.map(bake,((source,tiles,x,y) for y in range(2) for x in [2,1,3,0])))
    pack(tiles,json.loads(base.read_bytes()),output)
