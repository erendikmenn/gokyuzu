"""Buildings without a mapped height that must be low: data/ist/city-low.json for tools/geo/city_patch_ist.py. The bake
guessed 14-65 m for them. The heights here are estimates too (tahmin):
  harbour sheds, pier stations, toilets, kiosks, canopies, garages, cafes, and what stands in a park or a sewage works
  (there only what the bake made 15 m or taller): one storey 4.2 m, over 300 m2 5.5 m, over 1000 m2 8 m;
  villas, schools, consulates and museums in a park 10 m; fire stations 9 m;
  small buildings of a barracks that the bake made 22 m or taller (under 200 m2: 17 m) 15 m, not in officers' housing;
  Ottoman colleges, baths, soup kitchens and hospices (one tall storey) 7 m.
Dwellings, hotels, offices, hospitals and mosques are left alone where they are tagged as such; so are a cafe that touches a
neighbour and a house in a park that touches two. Only what the city tiles draw taller is listed.
The result depends on the OpenStreetMap extract it is run with; that file is not in the repository, so a later extract gives a
slightly different list.

  python tools/geo/city_low_ist.py <istanbul.osm.pbf> <pristine assets/ist/city>
"""
import collections, glob, gzip, json, os, struct, sys

import numpy as np
import osmium

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'mapexp'))
from regions import to_local
from shapely.geometry import Polygon,LineString,Point
from shapely.strtree import STRtree
LOWB={'toilets','kiosk','service','guardhouse','garage','garages','shed','hut','roof','canopy','carport','greenhouse','boathouse','container','ferry_terminal','pier','transformer_tower','gatehouse','houseboat','bunker','stable','barn','farm_auxiliary','tent'}
LOWA={'toilets','fire_station','fuel','ferry_terminal','shelter','kiosk','bicycle_rental','boat_rental','car_wash','cafe','atm','waste_disposal','recycling','parking_entrance','drinking_water','fountain'}
LOWM={'pier','pumping_station','wastewater_plant','water_works','kiosk'}
TALL={'storage_tank','silo','lighthouse'}     # in a harbour, but rightly tall
HOMES={'apartments','residential','dormitory','hotel','office','commercial','hospital','university','mosque','church','tower','stadium','grandstand','house'}   # may be tall in a park
QUARTERS=('lojman','orduevi','konut','misafirhane')     # flats in a military area
B={};area=[];pier=[];green=[];every=[];flats=[]
F=osmium.filter.KeyFilter('building','man_made','leisure','amenity','landuse','harbour')
for o in osmium.FileProcessor(sys.argv[1]).with_locations().with_areas(F).with_filter(F):
    t=dict(o.tags)
    if o.is_way():
        if t.get('man_made') in('pier','quay','breakwater','groyne'):
            try: pier.append(LineString([to_local(n.lon,n.lat) for n in o.nodes]))
            except Exception: pass
        continue
    if not o.is_area(): continue
    try: P=max((Polygon([to_local(n.lon,n.lat) for n in r]) for r in o.outer_rings()),key=lambda p:p.area)
    except Exception: continue
    k=('w' if o.from_way() else 'r')+str(o.orig_id())
    if t.get('leisure')=='marina' or t.get('landuse') in('harbour','port') or t.get('amenity')=='ferry_terminal' or 'harbour' in t: area.append((k,P,t.get('name')))
    if 'building' not in t and (t.get('leisure')=='park' or t.get('man_made')=='wastewater_plant' or t.get('landuse')=='military'): green.append((k,P,t.get('leisure') or t.get('man_made') or 'military'))
    if 'building' in t and t['building']!='no': every.append(P)
    elif any(q in t.get('name','').lower() for q in QUARTERS): flats.append(P)
    if 'building' in t and t['building']!='no' and not any(q in t for q in('height','building:levels','building:height')): B[k]=(P,t)
print(len(B),'yuksekligi yazmayan bina',len(area),'liman/marina',len(pier),'iskele')
T=STRtree([p for p in pier]);TA=STRtree([a[1] for a in area]);TG=STRtree([a[1] for a in green]);TE=STRtree(every);TF=STRtree(flats)
def touching(P,least=80):     # neighbours wall to wall of at least that many m2: a house in a street
    return sum(every[i].area>least for i in TE.query(P,predicate='dwithin',distance=0.3))-(P.area>least)
out={};why=collections.Counter()
for k,(P,t) in B.items():
    c=P.centroid;r=None
    if t.get('man_made') in TALL or t.get('amenity')=='marketplace': continue
    if t['building'] in LOWB: r='bina '+t['building']
    elif t.get('amenity') in LOWA: r='amenity '+t['amenity'] if t['amenity']!='cafe' or not touching(P,25) else None
    elif t.get('man_made') in LOWM: r='man_made '+t['man_made']
    elif t['building'] in HOMES or t.get('amenity') in('place_of_worship','hospital','university'): r=None
    elif len(pier) and any(pier[i].distance(c)<22 for i in T.query(c.buffer(22))): r='iskele yani'
    elif any(area[i][1].contains(c) for i in TA.query(c)): r='liman ici'
    else:
        g={green[i][2] for i in TG.query(c) if green[i][1].contains(c)}
        if g&{'park','wastewater_plant'}:
            if touching(P)<2: r=('park' if 'park' in g else 'wastewater_plant')+' ici'
        elif g and P.area<1500 and not any(flats[i].contains(c) for i in TF.query(c)): r='military ici'
    if r: out[k]=(round(c.x,1),round(c.y,1),round(P.area),r,t.get('name'));why[r]+=1
# keep what the collision rasters of the bake (a solid per building: x, z, height) have taller
S = {}
for f in glob.glob(os.path.join(sys.argv[2], 'obst', '*.bin.gz')):
    b = gzip.decompress(open(f, 'rb').read())
    n = struct.unpack('<4siiIfHH', b[:24])[3]
    for x, z, h in np.frombuffer(b, np.float32, n * 3, 24).reshape(-1, 3):
        S.setdefault((int(x // 20), int(z // 20)), []).append((float(x), float(z), float(h)))
# (not tagged, seen in the pictures: the sheds of the Yenikapı quay)
for k in ('w1059158695', 'w1059158696', 'w1059158697', 'w1059158698', 'w1184308757'):
    if k in B and out.get(k, (0, 0, 0, 'park ici'))[3] == 'park ici':
        P = B[k][0]
        out[k] = (P.centroid.x, P.centroid.y, P.area, 'elle', None)
# colleges, baths and their like by name, and the unnamed ones of Fatih (Sahn-ı Seman) and Süleymaniye
COLLEGE = ('medrese', 'külliyesi', 'imaret', 'tabhane', 'hamam')
COURTS = {'r7531137', 'r7531138', 'r7531139', 'w520569292', 'w520569312', 'r4465521', 'r4465522', 'r4465523', 'r4465524', 'w327139100',
          'r1558807', 'r7567583', 'r7567586', 'r7567587', 'w526149362', 'w524613130'}
for k, (P, t) in B.items():
    n = t.get('name', '').lower()
    if k in COURTS or (any(q in n for q in COLLEGE) and t['building'] in ('yes', 'public', 'college', 'school', 'historic') and P.area > 150):
        out[k] = (P.centroid.x, P.centroid.y, P.area, 'medrese', None)
rows, kinds = [], collections.Counter()
for k, (x, z, area, r, name) in out.items():
    if r == 'amenity cafe' and area > 150:
        continue
    h = 7.0 if r == 'medrese' else 15.0 if r == 'military ici' else 9.0 if r == 'amenity fire_station' else 8.0 if area > 1000 else 5.5 if area > 300 else 4.2
    near = [q for a in (-1, 0, 1) for c in (-1, 0, 1) for q in S.get((int(x // 20) + a, int(z // 20) + c), []) if (q[0] - x) ** 2 + (q[1] - z) ** 2 < (225 if k in COURTS else 16)]
    if not near:
        continue
    q = min(near, key=lambda q: (q[0] - x) ** 2 + (q[1] - z) ** 2)
    if r == 'park ici' and (B[k][1]['building'] in ('school', 'kindergarten') or any(q in (name or '').lower() for q in ('köşk', 'kasr', 'konsolos', 'okul', 'kolej', 'öğretmenevi', 'müze'))):
        h = 10.0                                 # two or three storeys
    if r in ('park ici', 'military ici', 'wastewater_plant ici') and q[2] < (22.0 if r == 'military ici' and area > 200 else 17.0 if r == 'military ici' else 15.0):
        continue                                 # a plausible guess: leave it
    if q[2] > h + 1.0 or r == 'medrese':       # (a college that is low already still gets the plain wall)
        rows.append([k, round(q[0], 1), round(q[1], 1), h])
        kinds[r] += 1
# a wing of a college or bath that the bake has as a building of its own (not one in OpenStreetMap)
mine = {tuple(r[1:3]) for r in rows}
for k, (_, _, _, r, _) in out.items():
    if r != 'medrese': continue
    P = B[k][0]; x0, z0, x1, z1 = P.bounds
    for q in sorted({q for a in range(int((x0 - 12) // 20), int((x1 + 12) // 20) + 1) for c in range(int((z0 - 12) // 20), int((z1 + 12) // 20) + 1) for q in S.get((a, c), [])}):
        p = Point(q[0], q[1]); at = (round(q[0], 1), round(q[1], 1))
        if q[2] > 8 and at not in mine and P.distance(p) < 12 and not any(every[i].contains(p) and not every[i].equals(P) for i in TE.query(p)):
            mine.add(at); rows.append([k + '+', *at, 7.0]); kinds['kanat'] += 1
rows.sort()
with open(os.path.join(ROOT, 'data', 'ist', 'city-low.json'), 'w') as f:
    f.write('{"note":"[OSM id, x, z, height in metres (estimate)]; written by tools/geo/city_low_ist.py","buildings":[\n' + ',\n'.join(json.dumps(r) for r in rows) + '\n]}\n')
print(len(rows), 'lowered', kinds.most_common())
