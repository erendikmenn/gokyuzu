"""Bake transparent, north-up 4 km city overlays from local game geometry.

From the repo root: .cache/geo-python/bin/python3 -B tools/geo/world/cityprint.py
Pass towns.json IDs or id,lat,lon to add more centres. Requires local Node and
meshoptimizer, pyproj, numpy and rasterio with WebP support. No downloads.
"""
import argparse
import json
import math
from pathlib import Path
import re
import subprocess
import warnings

import numpy as np
from pyproj import Transformer
import rasterio as rio

OUT = Path('.cache/cityprint')
SIZE = 2048
SPAN = 4000
METRES = 111319.49079327358
DEFAULTS = ('ist', 'ank', 'izm', 'antalya', 'fethiye')


def centre(spec):
    if ',' in spec:
        key, lat, lon = spec.split(',')
        lat, lon = float(lat), float(lon)
    elif spec == 'ist':
        key, lat, lon = 'ist', 41.016, 28.972
    else:
        towns = json.loads(Path('data/tr/towns.json').read_text())['towns']
        town = next((t for t in towns if t['id'] == spec), None)
        if not town:
            raise ValueError(f'Unknown town: {spec}')
        key, lat, lon = spec, town['lat'], town['lon']
    if not re.fullmatch('[a-z0-9_-]+', key) or not (34 <= lat <= 43 and 25 <= lon <= 45):
        raise ValueError(f'Invalid centre: {spec}')
    return dict(id=key, lat=lat, lon=lon)


def frame(lat, lon):
    """Fit a local inverse UTM projection including meridian convergence and scale."""
    region = json.loads(Path('data/tr/region.json').read_text())
    e0, n0 = region['originUTM']
    tr = Transformer.from_crs('EPSG:4326', region['crs'], always_xy=True)
    e, n = tr.transform(lon, lat)
    u, v = np.mgrid[-3:4, -3:4].reshape(2, -1)
    lng, phi = tr.transform(e + u*1000, n - v*1000, direction='INVERSE')
    xy = np.array([(lng-lon)*math.cos(math.radians(lat)), lat-phi]).T * METRES
    terms = np.array([u, v, u*u, u*v, v*v]).T
    return (e-e0, n0-n), np.linalg.lstsq(terms, xy, rcond=None)[0].T.tolist()


def sources(origin):
    x, z = origin
    meshes, trees = [], []
    for region in ('ist', 'tr'):
        root = Path('assets') / region / 'city'
        if not (root/'index.json').exists():
            continue
        level = json.loads((root/'index.json').read_text())['levels'][0]
        for t in level['tiles']:
            if (t['minX'] < x+2600 and t['maxX'] > x-2600 and
                    t['minZ'] < z+2600 and t['maxZ'] > z-2600):
                path = root/level['dir']/f"{t['i']}_{t['j']}.glb"
                if path.is_file():
                    meshes.append(str(path))
        for i in range(math.floor((x-2600)/2000), math.floor((x+2600)/2000)+1):
            for j in range(math.floor((z-2600)/2000), math.floor((z+2600)/2000)+1):
                path = root/'trees'/f'{i}_{j}.bin'
                if path.is_file():
                    trees.append(str(path))
    return meshes, trees


# Decode in the same process as the scan converter to avoid transporting millions
# of vertices across the Node/Python boundary. The pipe carries just the final RGBA.
RENDER = r"""
import fs from 'node:fs';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const {origin, coeff, meshes, trees, size, span} = JSON.parse(fs.readFileSync(0));
const scale = 2*size/span, pad = 128, N = size*2 + 2*pad;
const height = new Float32Array(N*N), rgb = new Uint8ClampedArray(N*N*3);
function project(x,z) {
    const u = (x-origin[0])/1000, v = (z-origin[1])/1000;
    return coeff.map(c => N/2 - .5 + scale*(u*c[0]+v*c[1]+u*u*c[2]+u*v*c[3]+v*v*c[4]));
}
function paint(i,h,r,g,b) {
    if (h <= height[i]) return;
    height[i] = h;
    rgb[3*i] = r; rgb[3*i+1] = g; rgb[3*i+2] = b;
}
function triangle(p,a,b,c,r,g,blue) {
    const X=p[a], Y=p[a+2], bx=p[b]-X, by=p[b+2]-Y, cx=p[c]-X, cy=p[c+2]-Y;
    const det = bx*cy-by*cx;
    if (Math.abs(det)<.001) return;
    const x0=Math.max(0,Math.ceil(X+Math.min(0,bx,cx))), x1=Math.min(N-1,X+Math.max(0,bx,cx));
    const y0=Math.max(0,Math.ceil(Y+Math.min(0,by,cy))), y1=Math.min(N-1,Y+Math.max(0,by,cy));
    const h=p[a+1], dh=p[b+1]-h, dk=p[c+1]-h;
    const sx=(dh*cy-dk*by)/det, sy=(dk*bx-dh*cx)/det;
    const light=.48+(.52+.48*(sx-sy))/Math.sqrt(1+sx*sx+sy*sy);
    for(let y=y0;y<=y1;y++) for(let x=x0;x<=x1;x++) {
        const u=((x-X)*cy-(y-Y)*cx)/det, v=((y-Y)*bx-(x-X)*by)/det;
        if(u>=-1e-6 && v>=-1e-6 && u+v<=1.000001)
            paint(y*N+x,h+dh*u+dk*v,r*light,g*light,blue*light);
    }
}
// city_mesh.py atlas layers 27..33: gravel, membrane, tar, shingle, tile, metal, concrete.
const roofs = [[175,163,146],[199,194,184],[127,121,116],[155,117,97],
               [194,116,83],[171,177,180],[189,179,165]];
for (const path of meshes) {
    const file=fs.readFileSync(path), end=20+file.readUInt32LE(12);
    const doc=JSON.parse(file.subarray(20,end)), bin=file.subarray(end+8);
    function read(index) {
        const acc=doc.accessors[index];
        const ext=doc.bufferViews[acc.bufferView].extensions.EXT_meshopt_compression;
        const data=new Uint8Array(ext.count*ext.byteStride);
        MeshoptDecoder.decodeGltfBuffer(data,ext.count,ext.byteStride,
            bin.subarray(ext.byteOffset,ext.byteOffset+ext.byteLength),ext.mode,ext.filter);
        const Type=({5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array})[acc.componentType];
        return new Type(data.buffer);
    }
    const prim=doc.meshes[0].primitives[0], A=prim.attributes, idx=read(prim.indices);
    const p=read(A.POSITION), layers=read(A.TEXCOORD_2), tint=read(A.COLOR_0);
    const [ox,,oz]=doc.nodes[0].translation;
    for(let i=0;i<p.length;i+=3) [p[i],p[i+2]]=project(ox+p[i],oz+p[i+2]);
    for(let i=0;i<idx.length;i+=3) {
        const a=idx[i], color=roofs[layers[2*a]-27] || [164,156,145];
        const k=.91+.18*layers[2*a+1]/255;
        const channel=j=>color[j]*k*(.36+.72*tint[4*a+j]/255);
        triangle(p,3*a,3*idx[i+1],3*idx[i+2],channel(0),channel(1),channel(2));
    }
}
for (const path of trees) {
    const d=fs.readFileSync(path);
    if(d.toString('ascii',0,4)!=='TRE1') throw Error(path);
    for(let i=16;i<d.length;i+=12) {
        const [u,v]=project(d.readFloatLE(i),d.readFloatLE(i+4)), h=d[i+9]/4;
        const radius=Math.max(1, h*scale*([.36,.39,.23,.105,.31,.22,.28,.25,.55][d[i+8]] ?? .3));
        const shade=.72+d[i+11]/470;
        for(let y=Math.max(0,Math.ceil(v-radius));y<=Math.min(N-1,v+radius);y++)
            for(let x=Math.max(0,Math.ceil(u-radius));x<=Math.min(N-1,u+radius);x++) {
                const a=(x-u)/radius, b=(y-v)/radius, q=1-a*a-b*b;
                if(q<=0) continue;
                const top=Math.sqrt(q), f=shade*(.57+.55*top+.35*(b-a));
                paint(y*N+x,h*(.62+.38*top),77*f,99*f,52*f);
            }
    }
}
// Sweep a horizon from the southwest, testing against the receiving surface.
// Resolve four samples in premultiplied space, then export straight alpha.
const out=Buffer.alloc(size*size*4), horizon=new Float32Array(N);
for(let y=N-1;y>=pad;y--) {
    for(let x=N-1;x>=0;x--) {
        const i=y*N+x, h=height[i], ray=x ? horizon[x-1]-1.7/scale : 0;
        horizon[x]=Math.max(h,ray);
        if(y>=N-pad || x<pad || x>=N-pad) continue;
        const shadow=Math.min(1,Math.max(0,(ray-h)*.6));
        const alpha=h>0 ? 246 : Math.round(132*shadow);
        const noise=(((Math.imul(i,1597334677)>>>24)/255)-.5)*24;
        const offset=4*(((y-pad)>>1)*size+((x-pad)>>1));
        const w=alpha/4/255;
        for(let j=0;j<3;j++) {
            const t=h>0 ? (rgb[i*3+j]+noise)*(1-.48*shadow)+shadow*(7+j*4) : 17+j*6;
            out[offset+j]+=Math.max(0,Math.min(63,Math.round(t*w)));
        }
        out[offset+3]+=Math.round(alpha/4);
    }
}
for(let i=0;i<out.length;i+=4) if(out[i+3])
    for(let j=0;j<3;j++) out[i+j]=Math.min(255,Math.round(out[i+j]*255/out[i+3]));
process.stdout.write(out);
"""


def render(site, size=SIZE):
    origin, coeff = frame(site['lat'], site['lon'])
    meshes, trees = sources(origin)
    if not meshes:
        raise ValueError(f"No city geometry around {site['id']}")
    payload = dict(origin=origin, coeff=coeff, meshes=meshes, trees=trees, size=size, span=SPAN)
    raw = subprocess.check_output(['node', '--input-type=module', '-e', RENDER],
                                  input=json.dumps(payload).encode())
    return np.frombuffer(raw, np.uint8).reshape(size, size, 4)


def webp(rgba):
    height, width, count = rgba.shape
    with warnings.catch_warnings(), rio.io.MemoryFile() as data:
        warnings.simplefilter('ignore', rio.errors.NotGeoreferencedWarning)
        with data.open(driver='WEBP', width=width, height=height, count=count,
                       dtype='uint8', QUALITY=92) as dst:
            dst.write(rgba.transpose(2, 0, 1))
        return data.read()


def save(path, content):
    tmp = path.with_suffix('.tmp')
    if path.is_symlink() or tmp.is_symlink():
        raise ValueError('Refusing symlink output')
    tmp.write_bytes(content)
    tmp.replace(path)


def bake(sites):
    manifest = OUT/'manifest.json'
    if any(p.is_symlink() for p in (OUT.parent, OUT, manifest)):
        raise ValueError('Refusing symlink output')
    OUT.mkdir(exist_ok=True, parents=True)
    old = json.loads(manifest.read_text()) if manifest.exists() else []
    entries = {row['id']: row for row in old}
    for site in sites:
        path = OUT/(site['id']+'.webp')
        rgba = render(site)
        if not rgba[:, :, 3].any():
            raise ValueError(f'No visible geometry in {path}')
        data = webp(rgba)
        save(path, data)
        entries[site['id']] = site
        save(manifest, (json.dumps(list(entries.values()), indent=2)+'\n').encode())
        print(path, len(data), flush=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sites', nargs='*', default=DEFAULTS, help='town ID or id,lat,lon')
    bake([centre(s) for s in parser.parse_args().sites])
