"""Extract seamless, zero-mean detail, never whole features, from four Sentinel-2 tiles.
Use the same 20-cell surface.py RGBNIR recipes as the flight. Composite © ESA
WorldCover 2021, processed Copernicus Sentinel-2 data, CC BY 4.0.
"""
import sys,gzip,json,runpy
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
pack=runpy.run_path(str(Path(__file__).with_name('relief-pages.py')))['pack']
def residual(path):
    rgb=np.asarray(Image.open(path),dtype='f4')
    y=rgb@np.array([.23,.68,.09],dtype=np.float32)
    # Retain both ~20-100 m flecks and larger stands or wind-shaped streaks.
    fine=y-gaussian_filter(y,2.8)
    band=gaussian_filter(y,2.8)-gaussian_filter(y,24)
    part=.51*fine/max(1,float(fine.std()))+.86*band/max(1,float(band.std()))
    # Overlap rotated copies in the outer eighth, so there is no 512 px seam.
    t=np.arange(512)
    a=np.clip((np.minimum(t,511-t)-4)/62.,0,1)
    a=a*a*(3-2*a)
    for axis,w in enumerate([a[:,None],a[None,:]]):
        part=(w*part+(1-w)*np.roll(part,256,axis=axis))/np.sqrt(w*w+(1-w)**2)
    return np.clip(128+(part-part.mean())*49,6,250).astype('u1')
if __name__=='__main__':
    src,dest=map(Path,sys.argv[1:])
    dest.mkdir(exist_ok=True)
    keys=['2340-1860','3778-1288','6260-2300','4260-972']
    data=np.stack([residual(src/('mat-'+k+'.webp')) for k in keys],axis=-1)
    pack({'material42/biomes.gz':gzip.compress(data.tobytes(),compresslevel=5,mtime=0)},dest)
