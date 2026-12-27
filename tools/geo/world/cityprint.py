"""Bake transparent, north-up 4 km city overlays from local game geometry.

From the repo root: .cache/geo-python/bin/python3 -B tools/geo/world/cityprint.py
Pass data/tr/towns.json IDs or id,lat,lon to add more centres, e.g.
    .cache/geo-python/bin/python3 -B tools/geo/world/cityprint.py bursa bogaz,41.045,29.035
Each call merges into .cache/cityprint/manifest.json, replacing matching IDs.
Requires local Node, meshoptimizer, draco3dgltf, pyproj, numpy and rasterio
with WebP support. No downloads. Source attribution follows the local game
assets, including © OpenStreetMap contributors (ODbL) and Overture Maps.
"""
import argparse
import json
import math
from pathlib import Path
import re
import subprocess
import warnings
import zlib

import numpy as np
from pyproj import Transformer
import rasterio as rio
from rasterio.transform import from_bounds, from_origin
from rasterio.warp import reproject, Resampling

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


def landmarks(origin):
    """The Türkiye index also includes the İstanbul landmarks and bridge decks."""
    x, z = origin
    for region in ('tr', 'ist'):
        index = Path('assets')/region/'landmarks/index.json'
        if not index.is_file():
            continue
        for t in json.loads(index.read_text())['landmarks']:
            o, bounds = t['origin'], t['bounds']
            reach = math.hypot(*(max(abs(bounds['min'][i]), abs(bounds['max'][i])) for i in (0, 2)))
            if max(abs(o['x']-x), abs(o['z']-z)) > 2600+reach:
                continue
            path = Path(t['lods'][0]['url'])
            if (path.parent not in (Path('assets/ist/landmarks'), Path('assets/tr/landmarks'))
                    or not path.is_file()):
                continue
            # Absolute models without per-vertex ground anchors may have buried foundations.
            base = max(0, bounds['min'][1]) if t['base'] == 'absolute' else 0
            yield dict(path=str(path), x=o['x'], z=o['z'], angle=t['heading'], base=base)
        return


# Decode in the same process as the scan converter to avoid transporting millions
# of vertices across the Node/Python boundary. The pipe carries just the final RGBA.
RENDER = r"""
import fs from 'node:fs';
import { MeshoptDecoder } from 'meshoptimizer';
import { createRequire } from 'node:module';
await MeshoptDecoder.ready;
const {origin, coeff, meshes, trees, models, size, span} = JSON.parse(fs.readFileSync(0));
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
               [184,124,98],[171,177,180],[189,179,165]];
function glb(path) {
    const file=fs.readFileSync(path), end=20+file.readUInt32LE(12);
    return [JSON.parse(file.subarray(20,end)),file.subarray(end+8)];
}
for (const path of meshes) {
    const [doc,bin]=glb(path);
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
        const seed=layers[2*a+1], k=.86+.28*seed/255;
        const warm=((seed*71)%255-127)*.08;
        const channel=j=>color[j]*k*(.36+.72*tint[4*a+j]/255)+warm*(1-j);
        triangle(p,3*a,3*idx[i+1],3*idx[i+2],channel(0),channel(1),channel(2));
    }
}
// Landmark GLBs have separate Draco primitives per material. Read only positions,
// anchor heights and tints. No textures or external buffers are loaded.
function landmarkColor(material) {
    const name=material.name, pbr=material.pbrMetallicRoughness;
    if (/lead|steel|metal/.test(name)) return [144,152,157];
    if (/grass|field|garden|foliage/.test(name)) return [92,113,68];
    if (/road/.test(name)) return [97,97,95];
    if (/paint|white/.test(name)) return [221,215,195];
    if (/tile|brick/.test(name)) return [182,118,87];
    if (pbr?.baseColorFactor) return pbr.baseColorFactor.map(t=>218*Math.sqrt(t));
    return pbr?.baseColorTexture ? [191,183,164] : [216,212,204];
}
if (models.length) {
    const draco=createRequire(import.meta.url)('draco3dgltf');
    const D=await draco.createDecoderModule(), decoder=new D.Decoder();
    for(const model of models) {
        const [doc,bin]=glb(model.path), cs=Math.cos(model.angle), sn=Math.sin(model.angle);
        for(const part of doc.meshes) for(const prim of part.primitives) {
            const ext=prim.extensions?.KHR_draco_mesh_compression;
            if(!ext) continue;
            const view=doc.bufferViews[ext.bufferView], start=view.byteOffset||0;
            const mesh=new D.Mesh();
            const status=decoder.DecodeArrayToMesh(bin.subarray(start,start+view.byteLength),view.byteLength,mesh);
            if(!status.ok()) throw Error(status.error_msg());
            function attribute(name) {
                if(!(name in ext.attributes)) return null;
                const attr=decoder.GetAttributeByUniqueId(mesh,ext.attributes[name]);
                const data=new D.DracoFloat32Array();
                decoder.GetAttributeFloatForAllPoints(mesh,attr,data);
                const values=new Float32Array(data.size());
                for(let i=0;i<values.length;i++) values[i]=data.GetValue(i);
                D.destroy(data);
                return values;
            }
            const p=attribute('POSITION'), anchor=attribute('_ANCHOR'), tint=attribute('COLOR_0');
            for(let i=0;i<p.length;i+=3) {
                const x=p[i], z=p[i+2];
                [p[i],p[i+2]]=project(model.x+cs*x-sn*z,model.z+sn*x+cs*z);
                p[i+1]-=anchor && anchor[i+1]>-99 ? anchor[i+1] : model.base;
            }
            const face=new D.DracoInt32Array(), color=landmarkColor(doc.materials[prim.material]);
            const channels=tint?.length/mesh.num_points();
            for(let i=0;i<mesh.num_faces();i++) {
                decoder.GetFaceFromMesh(mesh,i,face);
                const a=face.GetValue(0);
                const channel=j=>color[j]*(tint ? .15+.85*Math.sqrt(tint[channels*a+j]) : 1);
                triangle(p,3*a,3*face.GetValue(1),3*face.GetValue(2),channel(0),channel(1),channel(2));
            }
            D.destroy(face);
            D.destroy(mesh);
        }
    }
    D.destroy(decoder);
}
for (const path of trees) {
    const d=fs.readFileSync(path);
    if(d.toString('ascii',0,4)!=='TRE1') throw Error(path);
    for(let i=16;i<d.length;i+=12) {
        const [u,v]=project(d.readFloatLE(i),d.readFloatLE(i+4)), h=d[i+9]/4;
        const radius=Math.max(1, h*scale*([.36,.39,.23,.105,.31,.22,.28,.25,.55][d[i+8]] ?? .3));
        const shade=.72+d[i+11]/470, warmth=d[i+10]/255-.5;
        for(let y=Math.max(0,Math.ceil(v-radius));y<=Math.min(N-1,v+radius);y++)
            for(let x=Math.max(0,Math.ceil(u-radius));x<=Math.min(N-1,u+radius);x++) {
                const a=(x-u)/radius, b=(y-v)/radius, q=1-a*a-b*b+.3*grain(y*N+x);
                if(q<=0) continue;
                const top=Math.sqrt(q), f=shade*(.57+.55*top+.35*(b-a));
                paint(y*N+x,h*(.62+.38*top),(77+warmth*36)*f,99*f,(52-warmth*16)*f);
            }
    }
}
function grain(i) {
    let n=Math.imul(i^(i>>>16),0x7feb352d);
    n=Math.imul(n^(n>>>15),0x846ca68b);
    return (n>>>0)/4294967296-.5;
}
// Sweep a horizon from the southwest, testing against the receiving surface.
// Resolve four samples in premultiplied space, then export straight alpha.
const out=Buffer.alloc(size*size*4), horizon=new Float32Array(N);
const row=new Float32Array(size*4);
for(let y=N-1;y>=pad;y--) {
    for(let x=N-1;x>=0;x--) {
        const i=y*N+x, h=height[i], ray=x ? horizon[x-1]-1.7/scale : 0;
        horizon[x]=Math.max(h,ray);
        if(y>=N-pad || x<pad || x>=N-pad) continue;
        const west=height[i-1], east=height[i+1], north=height[i-N], south=height[i+N];
        const high=Math.max(west,east,north,south);
        if(!h && !high && ray<=0) continue;
        // Contact occlusion and sun-facing parapets follow actual depth discontinuities.
        const cast=Math.min(1,Math.max(0,(ray-h)*.55));
        const contact=Math.min(1,Math.max(0,(high-h)*.26));
        const shadow=cast+(1-cast)*contact*.43;
        const alpha=h>0 ? 248 : 127*shadow;
        const edge=h-Math.min(west,south)>2 ? 23 : h-Math.min(east,north)>2 ? -21 : 0;
        const mottling=grain((y>>2)*N+(x>>2));
        const noise=grain(i)*33+mottling*22+edge;
        const offset=4*((x-pad)>>1);
        for(let j=0;j<3;j++) {
            const t=h>0 ? (rgb[i*3+j]+noise)*(1-.5*shadow)+shadow*(9+j*6) : 19+j*7;
            row[offset+j]+=Math.max(0,Math.min(255,t))*alpha;
        }
        row[offset+3]+=alpha;
    }
    if(y<N-pad && y%2===0) {
        const base=((y-pad)>>1)*size*4;
        for(let j=0;j<row.length;j+=4) if(row[j+3]) {
            for(let k=0;k<3;k++) out[base+j+k]=Math.round(row[j+k]/row[j+3]);
            out[base+j+3]=Math.round(row[j+3]/4);
        }
        row.fill(0);
    }
}
process.stdout.write(out);
"""


def target_grid(site, size):
    lat, lon = site['lat'], site['lon']
    dy = SPAN/2/METRES
    dx = dy/math.cos(math.radians(lat))
    return from_bounds(lon-dx, lat-dy, lon+dx, lat+dy, size, size)


def road_density(site, origin, size, region):
    """Soft asphalt tint outside the 2 m coverage, never synthetic road edges.

    tr/lights.py rasterises OSM arterials into G (no spill) and minor roads
    plus a diffuse built-up term into R. Remove the low background before use.
    """
    terrain = Path('assets/tr/terrain')
    index = terrain/'night_lights.json'
    if not index.exists():
        return None
    rings = json.loads(index.read_text()).get('rings')
    if not rings:
        return None
    x0, z0 = rings['origin']
    cell, count = rings['cells'][0], rings['tile']
    span = cell*count
    x, z = origin
    east, north = region['originUTM']
    target = target_grid(site, size)
    density = None
    for i in range(math.floor((x-x0-2600)/span), math.floor((x-x0+2600)/span)+1):
        for j in range(math.floor((z-z0-2600)/span), math.floor((z-z0+2600)/span)+1):
            path = terrain/'night/0'/f'{i}_{j}.bin'
            if not path.is_file():
                continue
            if density is None:
                density = np.zeros((2, size, size), np.uint8)
            data = np.frombuffer(zlib.decompress(path.read_bytes()), np.uint8)
            transform = from_origin(east+x0+i*span, north-z0-j*span, cell, cell)
            reproject(data.reshape(2, count, count), density, src_transform=transform,
                      src_crs=region['crs'], dst_transform=target, dst_crs='EPSG:4326',
                      init_dest_nodata=False, resampling=Resampling.bilinear)
    return density


def daylight(site, origin, size):
    """Sample the existing 2 m OSM ground and signed distances (mapexp.js).

    Keep discrete classes separate from distances. In overlaps prefer the source
    with the greatest margin, so clipped roads don't end at a tile boundary.
    """
    x, z = origin
    target = target_grid(site, size)
    region = json.loads(Path('data/tr/region.json').read_text())
    east, north = region['originUTM']
    sources = []
    for path in sorted(Path('assets/ist/daylight').glob('*_rgb.json')):
        meta = json.loads(path.read_text())
        x0, z0 = meta['x0'], meta['z0']
        margin = min(x-x0, z-z0, x0+meta['sizeX']-x, z0+meta['sizeZ']-z)
        if margin >= -2200 and path.with_suffix('.png').exists():
            sources.append((margin, path.with_suffix('.png'),
                            from_origin(east+x0, north-z0, meta['res'], meta['res'])))
    if not sources:
        return road_density(site, origin, size, region)
    data = np.zeros((3, size, size), np.uint8)
    for _, path, transform in sorted(sources):
        with warnings.catch_warnings():
            warnings.simplefilter('ignore', rio.errors.NotGeoreferencedWarning)
            with rio.open(path) as src:
                packed = src.read()
        for channel in range(3):
            reproject(packed[channel], data[channel], src_transform=transform,
                      src_crs=region['crs'], dst_transform=target, dst_crs='EPSG:4326',
                      init_dest_nodata=False,
                      resampling=Resampling.bilinear if channel else Resampling.nearest)
    return data


def street_color(data, grain):
    """Straight RGBA underlay. Leave open water and unclassified land clear."""
    if len(data) == 2:
        minor, main = data.astype('f')/31
        alpha = np.maximum(86*np.clip(minor**2-.32, 0, 1), 118*main**4)
        tint = np.array([87, 87, 86], np.float32) + grain[:, :, None]
        return np.dstack([tint, alpha])
    packed, road, coast = data
    cls, kind = packed % 32, packed // 32
    rd = (road.astype('f')-128)/8
    cd = (coast.astype('f')-128)/4
    land = (cd > 0) | (cls == 14)
    rgba = np.zeros((*cls.shape, 4), np.float32)
    palette = {
        1: (146, 137, 125, 64), 2: (148, 141, 132, 75), 3: (141, 138, 136, 80),
        4: (111, 124, 76, 162), 5: (70, 89, 54, 145), 6: (103, 112, 85, 147),
        7: (183, 170, 150, 196), 8: (105, 104, 103, 172), 9: (128, 113, 99, 156),
        10: (91, 129, 79, 169), 11: (210, 192, 159, 142), 12: (178, 153, 128, 118),
        14: (171, 164, 151, 230), 16: (157, 148, 133, 86),
    }
    for code, color in palette.items():
        rgba[(cls == code) & land] = color
    rgba[land & (rd > 0) & (rd < 2.4) & (kind < 5)] = [177, 169, 156, 165]
    asphalt = np.array([[108, 105, 100], [84, 86, 88], [94, 94, 93],
                        [108, 105, 101], [119, 115, 108], [181, 170, 149]], np.float32)
    coverage = np.clip(.55-.5*rd, 0, 1) * land
    rgba[:, :, :3] += (asphalt[kind]-rgba[:, :, :3])*coverage[:, :, None]
    rgba[:, :, 3] = np.maximum(rgba[:, :, 3], coverage*224)
    rgba[(cd > 0) & (cd <= 1.75)] = [195, 193, 178, 192]
    rgba[:, :, :3] += grain[:, :, None]
    return rgba


def over_ground(pixels, ground):
    """Composite in strips to keep working memory bounded."""
    if ground is None:
        return pixels
    result = np.empty_like(pixels)
    rng = np.random.default_rng(127)
    for start in range(0, len(pixels), 128):
        rows = slice(start, start+128)
        top = pixels[rows].astype('f')
        grain = rng.standard_normal(top.shape[:2], dtype='f') * 10
        bottom = street_color(ground[:, rows], grain)
        a = top[:, :, 3:]
        b = bottom[:, :, 3:] * (1-a/255)
        alpha = a+b
        color = (top[:, :, :3]*a + bottom[:, :, :3]*b) / np.maximum(1, alpha)
        result[rows, :, :3] = np.clip(color+.5, 0, 255)
        result[rows, :, 3:] = alpha+.5
    return result


def render(site, size=SIZE):
    origin, coeff = frame(site['lat'], site['lon'])
    meshes, trees = sources(origin)
    models = list(landmarks(origin))
    if not meshes and not models:
        raise ValueError(f"No city geometry around {site['id']}")
    payload = dict(origin=origin, coeff=coeff, meshes=meshes, trees=trees, models=models,
                   size=size, span=SPAN)
    raw = subprocess.check_output(['node', '--input-type=module', '-e', RENDER],
                                  input=json.dumps(payload).encode())
    pixels = np.frombuffer(raw, np.uint8).reshape(size, size, 4)
    return over_ground(pixels, daylight(site, origin, size))


def webp(rgba):
    height, width, count = rgba.shape
    with warnings.catch_warnings(), rio.io.MemoryFile() as data:
        warnings.simplefilter('ignore', rio.errors.NotGeoreferencedWarning)
        with data.open(driver='WEBP', width=width, height=height, count=count,
                       dtype='uint8', QUALITY=90) as dst:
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
