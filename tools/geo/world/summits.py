"""Copernicus DEM GLO-30 with GLO-90 fallback. Run from project root in the geo environment. Visual-only relief, no aviation use."""
import numpy as np,rasterio as rio,sys,os,concurrent.futures as c
from rasterio.session import DummySession
from rasterio.windows import Window
from pathlib import Path
import math
regions={'everest':(27.986,86.94,.27),'andes':(-32.651,-70.005,.25),'erciyes':(38.531,35.447,.20),'alps':(45.94,6.91,.226),'ice':(46.534,8.139,.19),'kackar':(40.848,41.157,.2),'ararat':(39.702,44.298,.23)}
root=Path('.cache/peaks')
root.mkdir(parents=True,exist_ok=True)
def patch(rec):
 name,x,y=rec;lat,lon,r=regions[name]
 fpath=root/f'{name}-{x}-{y}.npy'
 if fpath.exists():return
 with rio.Env(session=DummySession(),GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif',GDAL_HTTP_TIMEOUT='60',GDAL_HTTP_CONNECTTIMEOUT='10',GDAL_HTTP_MAX_RETRY='2',GDAL_CACHEMAX=128*1024**2):
  for n in [30,90]:
   key=f'Copernicus_DSM_COG_{n//3:02d}_{"N" if y>=0 else "S"}{abs(y):02d}_00_{"E" if x>=0 else "W"}{abs(x):03d}_00_DEM'
   url=f'https://copernicus-dem-{n}m.s3.amazonaws.com/{key}/{key}.tif'
   try:
    with rio.open(url) as f:
     left=max(x,lon-r);right=min(x+1,lon+r);top=min(y+1,lat+r);bottom=max(y,lat-r)
     w=Window((left-x)*f.width,(y+1-top)*f.height,(right-left)*f.width,(top-bottom)*f.height)
     h=f.read(1,window=w,out_shape=(round((top-bottom)*3600),round((right-left)*3600)),resampling=rio.enums.Resampling.bilinear)
     np.save(fpath,h);print(name,x,y,n,h.shape,h.max(),flush=True);return
   except Exception as e:print(name,x,y,n,str(e)[:90],flush=True)
if __name__=="__main__":
 jobs=[(name,x,y) for name,(lat,lon,r) in regions.items() for x in range(math.floor(lon-r),math.ceil(lon+r)) for y in range(math.floor(lat-r),math.ceil(lat+r))]
 with c.ThreadPoolExecutor(max_workers=4) as pool:list(pool.map(patch,jobs))

# Output uses channel planes for efficient deflate. North faces at the top.
def bake(entry):
 import gzip
 from scipy.ndimage import gaussian_filter
 name,(lat,lon,r)=entry
 path=root/(name+'.gz')
 data=np.vstack([np.hstack([np.load(root/f'{name}-{x}-{y}.npy')
   for x in range(math.floor(lon-r),math.ceil(lon+r))])
   for y in reversed(range(math.floor(lat-r),math.ceil(lat+r)))])
 assert np.isfinite(data).all() and data.min()>-480
 h,w=data.shape
 dz=r*2*111195/h
 dx=r*2*111195*np.cos(np.radians(lat))/w
 # Soft shadows from summits along the west-southwest sun vector.
 # Interpolate the ray at each column using two adjacent rows.
 block=np.full(data.shape,-2000,dtype='f')
 for step in np.unique(np.geomspace(1, min(w-1,810),94).astype(int)):
  offset=step*dx*.48/dz
  row=int(offset); t=offset-row
  if row+1>=h:break
  a=data[row:h-1,:-step]
  b=data[row+1:,:-step]
  d=step*dx*math.hypot(1,.48)
  obs=(a+(b-a)*t-d*.585-data[:h-row-1,step:])/(12+.015*d)
  v=block[:h-row-1,step:]
  np.maximum(v,obs,out=v)
 shadow=gaussian_filter(np.clip(.48-.64*block,0,1),.65)
 south,east=np.gradient(data,dz,dx)
 up=1/np.sqrt(1+east*east+south*south)
 incidence=up*(east-.48*south+.585*math.hypot(1,.48))/math.hypot(1,.48,.585*math.hypot(1,.48))
 curvature=(data-gaussian_filter(data,3))/max(dx,20)
 ambient=np.clip(.55+.31*curvature+.0011*(data-gaussian_filter(data,21)),.08,.97)
 irradiance=np.clip(.72*shadow*np.clip(incidence,0,1)+.28*ambient,0,1)
 metres=np.clip(np.rint(data+500),0,10000).astype('<u2')
 assert h==w and abs(h-r*7200)<1
 blob=np.stack([metres//256,metres%256,np.rint(255*up),np.rint(255*irradiance)]).astype('u1')
 path.write_bytes(gzip.compress(blob.tobytes(),compresslevel=3,mtime=0))
 print(name,w,h,round(data.max()),path.stat().st_size,flush=True)

if __name__=="__main__":
 with c.ThreadPoolExecutor(max_workers=2) as pool:list(pool.map(bake,regions.items()))
