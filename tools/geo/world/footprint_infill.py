"""Supplement sparse z14 city surveys without adding an in-flight request.

Offline inputs: our OpenMapTiles archive, plus Microsoft's Global ML Building
Footprints GeoJSONL shards (CDLA-Permissive-2.0). Existing features and their
IDs are authoritative. Never interpolate houses into unsurveyed terrain.
Requires shapely 2, mapbox-vector-tile 2, numpy and orjson. All distances are
in local Web Mercator ground metres, never degrees.
"""
from collections import Counter, defaultdict
import argparse
import gzip
import hashlib
import math
import os
from pathlib import Path
import re
import shutil
import sys

import numpy as np
import orjson
import shapely as geo
from mapbox_vector_tile.decoder import TileData
from mapbox_vector_tile.Mapbox import vector_tile_pb2 as vt

EXTENT = 4096
N = 16384
MS = 'Microsoft Global ML Building Footprints'
LICENSE = 'CDLA-Permissive-2.0'
ZONES = {'aeroway', 'building', 'landcover', 'landuse', 'water', 'waterway', 'transportation'}
# Half-width plus a small clearance to account for different survey dates.
ROAD = dict(motorway=10., trunk=8., primary=6., secondary=5., tertiary=4.,
            minor=2.7, service=2., rail=4., transit=3., busway=3., track=1.6, path=1.)
PAGE = 5_500_000


def digest(data):
    return hashlib.sha256(data).hexdigest()[:24]


def save(path, data):
    part = path.with_suffix('.part')
    part.write_bytes(data)
    os.replace(part, path)


def save_json(path, obj):
    save(path, orjson.dumps(obj, option=orjson.OPT_SORT_KEYS))


def project(ring):
    """Assign each whole uncut ring to its one quantized centre tile."""
    if not 4 <= len(ring) <= 80 or ring[0] != ring[-1]:
        return
    coords = []
    for p in ring[:-1]:
        lon, lat = p[:2]
        if not (-180 <= lon <= 180 and -85 <= lat <= 85):
            return
        u = round((180+lon)*(N*EXTENT/360))
        v = round((1-math.asinh(math.tan(math.radians(lat)))/math.pi)*(N*EXTENT/2))
        if not coords or coords[-1] != (u,v):
            coords.append((u,v))
    if len(coords)>1 and coords[0]==coords[-1]:
        coords.pop()
    if len(coords)<3:
        return
    us,vs = zip(*coords)
    x,y = (min(us)+max(us))//(2*EXTENT), (min(vs)+max(vs))//(2*EXTENT)
    if max(us)-min(us)>600 or max(vs)-min(vs)>600 or not (0<=x<N and 0<=y<N):
        return
    local = [(u-x*EXTENT, v-y*EXTENT) for u,v in coords]
    # Positive winding in an east/south coordinate system.
    area = sum(u*t-v*s for (u,v),(s,t) in zip(local, local[1:]+local[:1]))
    if not area:
        return
    if area<0:
        local.reverse()
    return f'{x}-{y}',local


def split(path, dest):
    """Stream one z9 shard into bounded local files reusable across releases."""
    if not re.fullmatch(r'[0123]{9}-[A-Za-z0-9_. -]+\.geojsonl\.gz', path.name):
        raise ValueError('Expected quadkey-region.geojsonl.gz')
    meta = orjson.loads(path.with_suffix('.provenance.json').read_bytes())
    with path.open('rb') as f:
        if meta['license'] != LICENSE or hashlib.file_digest(f,'sha256').hexdigest() != meta['sha256']:
            raise ValueError('Footprint source mismatch')
    final = dest/('q-'+meta['sha256'][:20])
    if final.is_dir():
        return final
    temp = final.with_name('.'+final.name)
    temp.mkdir(parents=True)
    bins, stats = defaultdict(bytearray), Counter()
    def flush():
        for key, data in bins.items():
            with (temp/(key+'.rows')).open('ab') as f:
                f.write(data)
        bins.clear()
    with gzip.open(path) as f:
        for n,line in enumerate(f):
            if n and n%60000 == 0:
                flush()
            o = orjson.loads(line)
            geom = o['geometry']
            if geom['type'] != 'Polygon' or len(geom['coordinates']) != 1:
                stats['nonSimple']+=1
                continue
            attrs=o['properties']
            score = attrs.get('confidence')
            # Older surveys use -1, newer surveys use null for no score.
            if score is None or score == -1:
                score = .75
            elif not .65 <= score <= 1:
                stats['lowConfidence']+=1
                continue
            row = project(geom['coordinates'][0])
            if not row:
                stats['invalid']+=1
                continue
            key, points = row
            height=attrs.get('height')
            height=round(height) if height is not None and 2.5<=height<=160 else 0
            bins[key] += orjson.dumps([round(score*1000),height,points])+b'\n'
            stats['candidates']+=1
    flush()
    save_json(temp/'source.json',dict(source=meta,stats=stats))
    temp.rename(final)
    print(path.name, dict(stats), flush=True)
    return final


def setback(name, kind, tunnel=False):
    if name=='building': return 1.2
    if name=='water': return 2.5
    if name=='aeroway':
        return {'runway':65., 'taxiway':27., 'helipad':12., 'parking_position':24.}.get(kind,8.)
    if name=='landcover' and kind in ('wetland','wood','ice','sand','rock'): return 1.
    if name=='landuse' and kind in ('pitch','cemetery','military','stadium','playground',
                                    'park','recreation_ground','parking','railway'): return 1.5
    if name=='waterway' and not tunnel: return 4. if kind=='river' else 1.5
    if name=='transportation' and not tunnel: return ROAD.get(kind.split('_')[0],2.)
    return None


def barriers(tile, unit):
    """Keep actual holes in courtyards and reject complete airport domains."""
    codec=TileData(b'')
    shapes, margins = [], []
    for layer in tile.layers:
        if layer.name not in ZONES: continue
        if layer.extent != EXTENT:
            raise ValueError('Mixed tile extents')
        for f in layer.features:
            tags={layer.keys[f.tags[j]]:layer.values[f.tags[j+1]].string_value
                  for j in range(0,len(f.tags),2)}
            delta=setback(layer.name,tags.get('class',''),tags.get('brunnel')=='tunnel')
            if delta is None or f.type not in (1,2,3) or not f.geometry: continue
            shape=codec.parse_geometry(f.geometry, f.type, EXTENT, True, None)
            if not shape or not shape['coordinates']: continue
            # Disconnected shapes can share one feature. An STRtree must
            # index their individual envelopes for dense city centres.
            if shape['type']=='MultiPolygon':
                parts=(geo.Polygon(p[0],p[1:]) for p in shape['coordinates'])
            elif shape['type']=='MultiLineString':
                parts=map(geo.LineString,shape['coordinates'])
            else:
                parts=[geo.geometry.shape(shape)]
            for p in parts:
                if p.is_empty: continue
                shapes.append(p if p.is_valid else geo.make_valid(p))
                margins.append(delta/unit)
    return shapes,margins


def select(tile, records, unit, capacity=6400):
    if not records: return [],Counter()
    # Sorting by trust first also makes the outcome independent of shard order.
    records.sort(key=lambda r:(-r[0],-bool(r[1]),r[2]))
    shapes = np.asarray([geo.Polygon(row[2]) for row in records],dtype=object)
    areas=geo.area(shapes)*unit*unit
    ok=geo.is_valid(shapes)&(areas>=16)&(areas<=9000)
    stats=Counter(candidates=len(records),invalidArea=int((~ok).sum()))
    keep=np.flatnonzero(ok)
    if not len(keep): return [],stats
    shapes=shapes[keep]
    tree=geo.STRtree(shapes)
    blocked=np.zeros(len(keep),dtype=bool)
    obstacles,widths=barriers(tile,unit)
    if obstacles:
        _,hits=tree.query(obstacles,predicate='dwithin',distance=widths)
        blocked[hits]=True
    stats['conflict']=int(blocked.sum())
    # Adjacent houses may share an edge, but no interiors. Resolve overlaps
    # greedily so an already rejected building cannot suppress another.
    left,right=tree.query(shapes,predicate='intersects')
    pairs=(left<right)&~blocked[left]&~blocked[right]
    left,right=left[pairs],right[pairs]
    overlap=geo.relate_pattern(shapes[left],shapes[right],'T********')
    for i,j in sorted(zip(left[overlap],right[overlap])):
        if not blocked[i]:
            blocked[j]=True
    stats['duplicate']=int(blocked.sum())-stats['conflict']
    picks=keep[~blocked]
    if len(picks)>capacity:
        # Confidence ties must not leave a visibly empty half of a tile.
        # Uniform deterministic spatial thinning retains both sides.
        picks=picks[np.arange(capacity)*len(picks)//capacity]
        stats['thinned']=len(keep)-int(blocked.sum())-len(picks)
    stats['added']=len(picks)
    return [records[i] for i in picks],stats


def encode(layer, records, credit=MS):
    """Append grouped multipolygons without re-encoding any existing feature."""
    groups=defaultdict(list)
    for _, height, coords in records: groups[height].append(coords)
    source=len(layer.keys)
    layer.keys.extend(['source','render_height'])
    source_id=len(layer.values)
    layer.values.add(string_value=credit)
    for height,rings in sorted(groups.items()):
        tags=[source,source_id]
        if height:
            tags.extend([source+1,len(layer.values)])
            layer.values.add(sint_value=height)
        for start in range(0,len(rings),128):
            cmd=[]
            x=y=0
            for ring in rings[start:start+128]:
                cmd.append(9)
                for i,(u,v) in enumerate(ring):
                    if i==1: cmd.append(((len(ring)-1)<<3)|2)
                    dx,dy=u-x,v-y
                    cmd.extend(((dx<<1)^(dx>>31),(dy<<1)^(dy>>31)))
                    x,y=u,v
                cmd.append(15)
            layer.features.add(type=3,tags=tags,geometry=cmd)


def supplement(raw, key, records, capacity=6400):
    x,y=map(int,key.split('-'))
    unit=(40030228.88/(EXTENT*N))/math.cosh(math.pi*(1-(y+.5)/(N/2)))
    if not 0<=x<N or not 0<=y<N:
        raise ValueError('Out of range')
    data=gzip.decompress(raw)
    if len(data)>6_000_000: raise ValueError('Oversize vector')
    tile=vt.tile.FromString(data)
    accepted,stats=select(tile,records,unit,capacity)
    if not accepted: return None,stats
    existing=[l for l in tile.layers if l.name=='building']
    if len(existing)>1: raise ValueError('Duplicate building layer')
    layer=existing[0] if existing else tile.layers.add(name='building',version=2,extent=EXTENT)
    encode(layer,accepted)
    out=tile.SerializeToString(deterministic=True)
    if len(out)>6_000_000:
        stats['oversize']=stats['added']
        stats['added']=0
        return None,stats
    return gzip.compress(out,compresslevel=4,mtime=0),stats


def build(index,archives,shards,out,capacity=6400):
    files={p.stem:p for root in archives for p in sorted(root.glob('*.bin'))}
    cells=defaultdict(list)
    for d in sorted(shards):
        for f in sorted(d.glob('*.rows')):
            if 'osm/'+f.stem in index:
                cells[f.stem].append(f)
    stats,seen=Counter(),{}
    offsets,pages,buf={},{},bytearray()
    def flush():
        if not offsets: return
        part=digest(buf)
        save(out/(part+'.bin'),buf)
        for key,(pos,size,base) in offsets.items(): pages[key]=[base,[part,pos,size]]
        buf.clear()
        offsets.clear()
    out.mkdir(parents=True,exist_ok=True)
    for n,(cell,paths) in enumerate(sorted(cells.items())):
        key='osm/'+cell
        h,off,length=index[key]
        if h not in files:
            stats['unavailable']+=1
            continue
        if h not in seen:
            data=files[h].read_bytes()
            if digest(data)!=h: raise ValueError('Invalid source archive')
            seen[h]=len(data)
        if not 0<=off<off+length<=seen[h]: raise ValueError('Invalid source range')
        with files[h].open('rb') as f:
            f.seek(off)
            raw=f.read(length)
        rows=[]
        for f in paths:
            with f.open('rb') as stream: rows.extend(map(orjson.loads,stream))
        extra,counts=supplement(raw,cell,rows,capacity)
        stats.update(counts)
        if extra:
            if len(buf)+len(extra)>PAGE: flush()
            if len(extra)>PAGE: raise ValueError('Tile too large')
            offsets[key]=(len(buf),len(extra),index[key])
            buf+=extra
            stats['improved']+=1
        if n%30==0: print(n,len(cells),dict(stats),flush=True)
    flush()
    sources=[orjson.loads((d/'source.json').read_bytes())['source'] for d in sorted(shards)]
    save_json(out/'source.json', dict(stats=stats,credit=MS,license=LICENSE,shards=sources))
    save_json(out/'replacements.json',pages)
    print('finished',dict(stats),flush=True)


if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('index',type=Path)
    ap.add_argument('output',type=Path)
    ap.add_argument('--archive',type=Path,nargs='+',required=True)
    ap.add_argument('--shards',type=Path,nargs='+',required=True)
    ap.add_argument('--cache',type=Path,required=True)
    ap.add_argument('--limit',type=int,default=6400)
    a=ap.parse_args()
    if not 0<a.limit<=10000: raise ValueError('Invalid cell capacity')
    if shutil.disk_usage(a.index).free<4*1024**3: raise SystemExit('Insufficient disk')
    shards=[split(p,a.cache) for p in a.shards]
    build(orjson.loads(a.index.read_bytes()),a.archive,shards,a.output,a.limit)
