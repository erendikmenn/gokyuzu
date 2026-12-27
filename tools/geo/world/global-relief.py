"""Bake a visual-only, north-up world underlay from NOAA ETOPO2v2c (2006).
Source doi:10.7289/V5J1012Q. No navigation or collision use.
https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2/ETOPO2v2-2006/ETOPO2v2c/raw_binary/ETOPO2v2c_i2_LSB.zip
"""
import gzip
import sys
from pathlib import Path
from zipfile import ZipFile

import numpy as np

with ZipFile(sys.argv[1]) as z:
    cells = np.frombuffer(z.read('ETOPO2v2c_i2_LSB.bin'), dtype='<i2').reshape(5400,10800)
# Retain narrow ridgelines. Open water and no-data stay at mean sea level.
block = np.maximum(0,cells).reshape(2700,2,5400,2)
height = .64*block.mean(axis=(1,3), dtype=np.float32) + .36*block.max(axis=(1,3))
assert 4000 < height[int((90-28)*15),int((180+87)*15)] < 9000
assert height[1350,600] == 0
raw = np.rint(255*np.sqrt(height/9000)).astype('u1')
dest = Path('.cache/global/relief.gz')
dest.write_bytes(gzip.compress(raw.tobytes(),compresslevel=6,mtime=0))
print(dest,len(raw.tobytes()),dest.stat().st_size)
