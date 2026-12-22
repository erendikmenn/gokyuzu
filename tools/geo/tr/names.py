"""Place names of the map: src/maps/tr-places.js (labels of the chart, and which province, sea or lake lies under the aircraft).

Spelling and positions: OpenStreetMap (name:tr). Neighbours: Natural Earth (public domain). Seas and gulfs: the lines below.
  .venv/bin/python tools/geo/tr/names.py
"""
import json
import pickle
import struct
import zipfile

import numpy as np
from rasterio import Affine
from rasterio.features import rasterize
from scipy import ndimage as nd
import shapely
from shapely import Polygon, box, wkb

from common import CACHE, REGION, ROOT, local
from base import project, waters

CELL = 2000
B = REGION['local']
PROVINCES = '''Adana Adıyaman Afyonkarahisar Ağrı Amasya Ankara Antalya Artvin Aydın Balıkesir Bilecik Bingöl Bitlis Bolu Burdur
Bursa Çanakkale Çankırı Çorum Denizli Diyarbakır Edirne Elazığ Erzincan Erzurum Eskişehir Gaziantep Giresun Gümüşhane Hakkâri
Hatay Isparta Mersin İstanbul İzmir Kars Kastamonu Kayseri Kırklareli Kırşehir Kocaeli Konya Kütahya Malatya Manisa
Kahramanmaraş Mardin Muğla Muş Nevşehir Niğde Ordu Rize Sakarya Samsun Siirt Sinop Sivas Tekirdağ Tokat Trabzon Tunceli
Şanlıurfa Uşak Van Yozgat Zonguldak Aksaray Bayburt Karaman Kırıkkale Batman Şırnak Bartın Ardahan Iğdır Yalova Karabük Kilis
Osmaniye Düzce'''.split()                     # in the order of the plate numbers
CENTRES = {'Hatay': 'Antakya', 'Kocaeli': 'İzmit', 'Sakarya': 'Adapazarı', 'Mersin': 'Mersin'}
BIG = 'İstanbul Ankara İzmir Antalya Adana Konya Gaziantep Diyarbakır Erzurum Trabzon Samsun Van Kayseri Sivas Lefkoşa'.split()
SPELL = {'Hakkari': 'Hakkâri', 'Elâzığ': 'Elazığ', 'Kâhta': 'Kahta'}
# towns worth a name on the chart that are no province centre (OSM place=town)
TOWNS = '''Bodrum Marmaris Fethiye Alanya Kuşadası Çeşme Kemer Kaş Datça Didim Söke Nazilli Ödemiş Bergama Ayvalık Edremit Bandırma
Gönen Gelibolu Keşan Lüleburgaz Çorlu Şile İznik İnegöl Gemlik Mudanya Bozüyük Polatlı Beypazarı Haymana Akşehir Ereğli Beyşehir
Seydişehir Karapınar Kulu Cihanbeyli Manavgat Serik Finike Kumluca Elmalı Silifke Anamur Tarsus Erdemli Ceyhan Kozan İskenderun
Dörtyol Reyhanlı Elbistan Afşin Göksun Develi Ürgüp Avanos Bor Şarkışla Divriği Suşehri Zara Kangal Merzifon Bafra Terme
Ünye Fatsa Çarşamba Akçaabat Of Pazar Hopa Arhavi Ardeşen Yusufeli Şavşat İspir Oltu Horasan Pasinler Sarıkamış Kağızman Göle
Doğubayazıt Patnos Malazgirt Erciş Ahlat Tatvan Muradiye Başkale Yüksekova Çukurca Şemdinli Cizre Silopi Nusaybin Midyat Kızıltepe
Silvan Bismil Ergani Çermik Siverek Viranşehir Suruç Birecik Nizip Kahta Besni Gölbaşı Doğanşehir Arapgir Kemaliye Tercan Refahiye
Karlıova Solhan Varto Bulanık Gerede Safranbolu Amasra Cide İnebolu Boyabat Gerze Ayancık Tosya Osmancık İskilip Sungurlu Sorgun
Akdağmadeni Zile Niksar Turhal Erbaa Şebinkarahisar Tirebolu Dinar Sandıklı Emirdağ Bolvadin Gediz Simav Tavşanlı Soma Akhisar
Salihli Turgutlu Alaşehir Demirci Dikili Foça Urla Seferihisar Selçuk Karaburun Milas Yatağan Köyceğiz Dalaman Ortaca
Demre Eğirdir Yalvaç Bucak Korkuteli Acıpayam Çivril Çal Tavas Gazipaşa Mut Ermenek Pozantı Ulukışla Kilimli Karasu Akçakoca Düziçi
Kırıkhan Samandağ Hilvan Halfeti Hasankeyf Eruh Pervari Şirvan Kozluk Sason Gevaş Çatak Özalp Saray'''.split()
CYPRUS = '''Lefkoşa Girne Gazimağusa Güzelyurt İskele Lefke Lapta Geçitkale Dipkarpaz Değirmenlik Limasol Larnaka Baf Paralimni Poli'''.split()
# summits: OSM spelling -> name on the chart; lowest zoom step
PEAKS = {'Ağrı Dağı': 2, 'Uludoruk Dağı': 3, 'Süphan Dağı': 2, 'Kaçkar Dağı': 2, 'Erciyes Dağı': 2, 'Küçük Ağrı Dağı': 4, 'Hasan Dağı': 2,
         'Medetsiz Dağı': 3, 'Tendürek Dağı': 3, 'Artos Dağı': 3, 'Mor Dağı': 4, 'Altıparmak Dağı': 4,
         'Karçal Dağları': 4, 'Kösedağ': 4, 'Erek Dağı': 4, 'Uludağ': 2, 'Nemrut Dağı': 2, 'Tahtalı Dağı': 3, 'Honaz Dağı': 3,
         'Spil Dağı': 3, 'Sandras Dağı': 4, 'Babadağ': 4, 'Karacadağ': 3, 'Ilgaz Dağı': 3, 'Kızlarsivrisi Dağı': 3, 'Gelincik Dağı': 4,
         'Bozdağ': 3, 'Selvili Tepe': 4}
RANGES = {'Bolkar Dağları': 3, 'Munzur Dağları': 2, 'Nur Dağları': 3, 'Aladağlar': 3, 'Sultan Dağları': 3, 'Yıldız Dağları': 3,
          'Bingöl Dağları': 3, 'Samanlı Dağları': 4, 'Geyik Dağları': 4}
# which one of several places of a name is meant (else the largest town, the highest summit)
WHERE = {'Gölbaşı': 'Adıyaman', 'Babadağ': 'Muğla', 'Karacadağ': 'Diyarbakır', 'Bozdağ': 'İzmir', 'Nemrut Dağı': 'Bitlis'}
SECOND = [('Nemrut Dağı', 'Adıyaman', 3)]         # (the one with the statues)
# names no survey object carries, or whose object is a line (lon, lat)
EXTRA = [('Küre Dağları', 33.2, 41.75, 'peak', 3), ('Köroğlu Dağları', 32.0, 40.5, 'peak', 3), ('Kaz Dağı', 26.863, 39.707, 'peak', 3),
         ('Beşparmak Dağları', 33.4, 35.29, 'peak', 3), ('Kapadokya', 34.83, 38.655, 'peak', 3), ('Pamukkale', 29.124, 37.922, 'peak', 3),
         ('Zigana Geçidi', 39.40, 40.64, 'peak', 4), ('Kop Geçidi', 40.51, 40.03, 'peak', 4), ('Gökçeada', 25.90, 40.17, 'city', 3),
         ('Bozcaada', 26.03, 39.82, 'city', 3), ('Marmara Adası', 27.558, 40.587, 'city', 3), ('Karpaz', 34.13, 35.475, 'peak', 3), ('Karadağ 2.288 m', 33.1469, 37.3994, 'peak', 4),
         # (the survey has these two beside their summits; Palandöken's height: Erzurum Valiliği, Büyük Ejder Tepesi)
         ('Demirkazık 3.756 m', 35.148, 37.806, 'peak', 3), ('Palandöken Dağları 3.176 m', 41.2294, 39.784, 'peak', 3), ('Trodos Dağları', 32.865, 34.937, 'peak', 3),
         ('Göreme', 34.830, 38.642, 'city', 4), ('Göcek', 28.942, 36.754, 'city', 4), ('Kalkan', 29.415, 36.265, 'city', 4)]
SEAS = [('Karadeniz', 34.6, 42.6, 0), ('Karadeniz', 38.6, 41.7, 1), ('Karadeniz', 30.2, 41.75, 1), ('Akdeniz', 31.0, 35.7, 0), ('Akdeniz', 29.3, 36.0, 2),
        ('Ege Denizi', 25.9, 38.95, 0), ('Marmara Denizi', 28.18, 40.66, 1), ('Antalya Körfezi', 30.95, 36.62, 2),
        ('İskenderun Körfezi', 35.85, 36.65, 2), ('Mersin Körfezi', 34.45, 36.55, 2), ('İzmir Körfezi', 26.88, 38.50, 3), ('Saros Körfezi', 26.45, 40.50, 2),
        ('Edremit Körfezi', 26.68, 39.50, 3), ('Kuşadası Körfezi', 27.03, 37.90, 3), ('Gökova Körfezi', 27.85, 36.97, 3), ('Güllük Körfezi', 27.35, 37.20, 4),
        ('Fethiye Körfezi', 29.0, 36.68, 3), ('Çanakkale Boğazı', 26.45, 40.22, 3), ('Gemlik Körfezi', 28.95, 40.40, 4), ('İzmit Körfezi', 29.55, 40.725, 4),
        ('Bandırma Körfezi', 28.0, 40.42, 4), ('Girne açıkları', 33.3, 35.55, 3), ('Gazimağusa Körfezi', 34.15, 35.23, 3), ('Güzelyurt Körfezi', 32.83, 35.22, 3)]
# areas of the seas for the readout (lon, lat), the first hit counts
WATERS = [('Çanakkale Boğazı', [(26.12, 39.97), (26.5, 40.05), (26.85, 40.36), (26.72, 40.46), (26.55, 40.42), (26.1, 40.07)]),
          ('İzmit Körfezi', [(29.33, 40.65), (29.33, 40.80), (30.0, 40.80), (30.0, 40.65)]),
          ('Gemlik Körfezi', [(28.72, 40.33), (28.72, 40.50), (29.2, 40.50), (29.2, 40.33)]),
          ('Bandırma Körfezi', [(27.88, 40.33), (27.88, 40.49), (28.15, 40.49), (28.15, 40.33)]),
          ('Marmara Denizi', [(26.72, 40.38), (26.72, 40.46), (27.0, 40.70), (27.5, 41.1), (28.6, 41.08), (29.0, 41.02), (29.3, 40.95), (30.0, 40.8), (29.4, 40.3), (27.2, 40.25)]),
          ('Saros Körfezi', [(26.1, 40.30), (26.1, 40.75), (26.95, 40.70), (26.8, 40.50), (26.3, 40.33)]),
          ('Edremit Körfezi', [(26.45, 39.40), (26.45, 39.60), (27.0, 39.65), (27.0, 39.35)]),
          ('İzmir Körfezi', [(26.62, 38.68), (26.62, 38.30), (27.25, 38.30), (27.25, 38.75), (26.85, 38.75)]),
          ('Kuşadası Körfezi', [(26.75, 37.66), (26.75, 37.97), (27.35, 37.97), (27.3, 37.66)]),
          ('Güllük Körfezi', [(27.18, 37.10), (27.18, 37.40), (27.65, 37.40), (27.65, 37.10)]),
          ('Gökova Körfezi', [(27.4, 36.78), (27.4, 37.08), (28.4, 37.10), (28.4, 36.72)]),
          ('Fethiye Körfezi', [(28.75, 36.55), (28.75, 36.80), (29.2, 36.80), (29.2, 36.55)]),
          ('Antalya Körfezi', [(30.4, 36.25), (30.4, 36.95), (31.6, 36.85), (32.0, 36.5), (31.9, 36.25)]),
          ('Mersin Körfezi', [(33.95, 36.25), (34.0, 36.9), (34.95, 36.9), (35.0, 36.5), (34.9, 36.35)]),
          ('İskenderun Körfezi', [(35.55, 36.3), (35.55, 36.62), (35.7, 37.0), (36.3, 37.0), (36.3, 36.4), (35.9, 36.25)]),
          ('Güzelyurt Körfezi', [(32.6, 35.12), (32.6, 35.42), (32.92, 35.42), (33.1, 35.2), (32.95, 35.10)]),
          ('Gazimağusa Körfezi', [(33.85, 34.95), (33.85, 35.35), (34.35, 35.5), (34.3, 34.97)]),
          ('Karadeniz', [(27.0, 41.1), (27.0, 47), (42.5, 47), (42.5, 40.8), (29.5, 40.95)]),
          ('Ege Denizi', [(20, 47), (26.9, 40.6), (28.6, 37.1), (28.28, 36.5), (27.7, 36.0), (26.5, 35.3), (20, 35.0)])]
COUNTRIES = {'GRC': 'Yunanistan', 'BGR': 'Bulgaristan', 'GEO': 'Gürcistan', 'ARM': 'Ermenistan', 'AZE': 'Azerbaycan', 'IRN': 'İran',
             'IRQ': 'Irak', 'SYR': 'Suriye', 'LBN': 'Lübnan', 'ROU': 'Romanya', 'RUS': 'Rusya'}
STEPS = [0, .0011, .0022, .0042, .0085, .015]            # px a metre from which a label of the step shows


def survey(name):
    with (CACHE/'osm'/f'{name}.pickle').open('rb') as f:
        return pickle.load(f)


def title(t):
    n = (t.get('name:tr') or t.get('name') or '').split(';')[0].strip()
    return SPELL.get(n, n)


def height(t):
    try:
        return float(str(t.get('ele', '0')).replace(',', '.').split()[0])
    except ValueError:
        return 0


def main():
    tr, cy = survey('turkey'), survey('cyprus')
    labels = []

    def add(kind, name, lon, lat, step):
        x, z = local(lon, lat)
        labels.append([kind, name, round(x), round(z), step])

    borders = {title(t): wkb.loads(b) for t, b in tr['areas'] if t.get('boundary') and t.get('admin_level') == '4'}

    def meant(name, p, province=None):
        province = province or WHERE.get(name)
        return province is None or borders[province].contains(shapely.Point(p))
    # ---- towns
    nodes = [(t, p) for t, p in tr['nodes'] if t.get('place') in ('city', 'town')]
    found = {}
    for t, p in sorted(nodes, key=lambda r: (r[0]['place'] != 'city', -int(''.join(c for c in r[0].get('population', '0') if c.isdigit()) or 0))):
        if meant(title(t), p):
            found.setdefault(title(t), p)
    missing = []
    for p in PROVINCES:
        c = CENTRES.get(p, p)
        if c not in found:
            missing.append(c)
            continue
        add('hub' if c in BIG else 'city', c, *found[c], 0 if c in BIG else 1 if c in ('Bursa', 'Eskişehir', 'Malatya', 'Edirne', 'Kars', 'Mersin', 'Muğla', 'Şanlıurfa', 'Balıkesir', 'Hakkâri', 'Iğdır', 'Zonguldak', 'Denizli') else 2)
    province = {CENTRES.get(p, p) for p in PROVINCES}
    for t in dict.fromkeys(TOWNS):
        if t not in found:
            missing.append(t)
        elif t not in province:
            add('city', t, *found[t], 4)
    where = {}
    for t, p in cy['nodes']:
        if t.get('place') in ('city', 'town'):
            where.setdefault(title(t), p)
    where['Lefkoşa'] = (33.358, 35.190)              # (the survey's point lies south of the line that divides the city)
    for t in CYPRUS:
        if t in where:
            add('hub' if t in BIG else 'city', t, *where[t], 0 if t in BIG else 2 if t in ('Girne', 'Gazimağusa') else 4)
        else:
            missing.append(t)
    # ---- heights
    best, second = {}, {}
    for t, p in tr['nodes']+cy['nodes']:
        if t.get('natural') in ('peak', 'volcano', 'mountain_range'):
            n = title(t)
            if (n in PEAKS or n in RANGES) and meant(n, p) and (n not in best or height(t) > best[n][0]):
                best[n] = (height(t), p)
            for m, province, _ in SECOND:
                if n == m and meant(n, p, province):
                    second[n] = (height(t), p)
    for n, step in {**PEAKS, **RANGES}.items():
        if n in best:
            h = best[n][0]
            add('peak', n+(f' {round(h):,}'.replace(',', '.')+' m' if h and n in PEAKS else ''), *best[n][1], step)
        else:
            missing.append(n)
    for n, _, step in SECOND:
        add('peak', f'{n} {round(second[n][0]):,}'.replace(',', '.')+' m', *second[n][1], step)
    for n, lon, lat, kind, step in EXTRA:
        add(kind, n, lon, lat, step)
    # ---- waters
    for n, lon, lat, step in SEAS:
        add('water', n, lon, lat, step)
    *_, lakes, _tree = waters()
    home = shapely.union_all([project(borders[p]) for p in PROVINCES]).simplify(200).buffer(3000)
    named = [r for r in lakes if r['name']]
    for r in named:
        r['title'] = r['name'].replace(' ve Hidroelektrik Santrali', '').replace('Barajı Gölü', 'Baraj Gölü')
        if r['title'].endswith('Barajı'):
            r['title'] = r['title'][:-6]+'Baraj Gölü'
        r['title'] = {'Durugöl': 'Durugöl', 'Hirfanlı Baraj Gölü': 'Hirfanlı Baraj Gölü', 'Manyas Kuşgölü': 'Manyas Gölü'}.get(r['title'], r['title'])
        a = r['shape'].area/1e6
        if a > 11:
            q = shapely.maximum_inscribed_circle(r['shape'].simplify(200), tolerance=800).coords[0]
            if not home.contains(shapely.Point(q)):
                continue                         # (a lake of a neighbour)
            labels.append(['water', r['title'], round(q[0]), round(q[1]), 1 if a > 700 else 2 if a > 250 else 3 if a > 40 else 4])
    # ---- what lies below: one byte a cell for land, one for water
    w, h = (B['maxX']-B['minX'])//CELL+1, (B['maxZ']-B['minZ'])//CELL+1
    tf = Affine(CELL, 0, B['minX']-CELL/2, 0, CELL, B['minZ']-CELL/2)
    names, shapes = ['Sınır dışı'], []

    def zone(name, shape):
        if name not in names:
            names.append(name)
        shapes.append((shape, names.index(name)))
    with_ne = neighbours()
    for code, name in COUNTRIES.items():
        zone(name, with_ne[code])
    zone('Yunanistan', shapely.Point(local(29.585, 36.145)).buffer(4000))       # (Meis is too small for Natural Earth)
    zone('Nahçıvan', next(g for g in shapely.get_parts(with_ne['AZE']) if g.contains(shapely.Point(local(45.41, 39.21)))))
    areas = {title(t): project(wkb.loads(b)) for t, b in tr['areas'] if t.get('boundary') and t.get('admin_level') == '4'}
    for p in PROVINCES:
        zone(p, areas[p].simplify(300).buffer(1500, quad_segs=2))
    for p in PROVINCES:
        zone(p, areas[p])
    cyp = {title(t): project(wkb.loads(b)) for t, b in cy['areas'] if t.get('boundary') and t.get('admin_level') == '3'}
    zone('Güney Kıbrıs', cyp['Güney Kıbrıs'])
    zone('Kuzey Kıbrıs', cyp['Kuzey Kıbrıs'])
    land = rasterize(shapes, out_shape=(h, w), transform=tf, dtype='uint8')
    # capes and islands outside the drawn coasts belong to the nearest country (up to 30 km)
    far, near = nd.distance_transform_edt(land == 0, return_indices=True)
    land = np.where(far*CELL < 30000, land[tuple(near)], land)
    # the sea with the cells along its shore; every other water without a name of its own is a lake
    coast, *_ = waters()
    sea = rasterize([(g, 1) for g in coast], out_shape=(h*4, w*4), transform=tf*Affine.scale(.25), dtype='uint8') == 0
    sea = nd.binary_dilation(sea.reshape(h, 4, w, 4).any(axis=(1, 3)))
    wet_names, shapes = ['Göl', 'Akdeniz'], [(box(B['minX']-CELL, B['minZ']-CELL, B['maxX']+CELL, B['maxZ']+CELL), 1)]
    for name, ring in reversed(WATERS):
        wet_names.append(name)
        shapes.append((project(Polygon(ring)), len(wet_names)-1))
    water, shapes = rasterize(shapes, out_shape=(h, w), transform=tf, dtype='uint8')*sea, []
    for r in sorted(named, key=lambda r: r['shape'].area):
        if r['shape'].area > 6e6 and len(wet_names) < 250:
            if r['title'] not in wet_names:
                wet_names.append(r['title'])
            shapes.append((r['shape'].simplify(300).buffer(2200, quad_segs=2), wet_names.index(r['title'])))
    fresh = rasterize(shapes, out_shape=(h, w), transform=tf, dtype='uint8')
    water = np.where((fresh > 0) & (water == 0), fresh, water)

    regions = regions_of(tr, areas)
    text = '// Written by tools/geo/tr/names.py: place names © OpenStreetMap contributors (ODbL 1.0), neighbours Natural Earth.\n'
    text += '// labels: [kind, name, x, z, zoom step]; land / water: run lengths of name numbers on a grid (rows from the north).\n'
    text += f'export const steps = {json.dumps(STEPS)};\n'
    text += 'export const labels = '+json.dumps(labels, ensure_ascii=False, separators=(',', ':'))+';\n'
    text += f'export const grid = {{ x: {B["minX"]}, z: {B["minZ"]}, cell: {CELL}, w: {w}, h: {h} }};\n'
    text += 'export const landNames = '+json.dumps(names, ensure_ascii=False, separators=(',', ':'))+';\n'
    text += 'export const waterNames = '+json.dumps(wet_names, ensure_ascii=False, separators=(',', ':'))+';\n'
    text += 'export const regions = '+json.dumps(regions, ensure_ascii=False, separators=(',', ':'))+';\n'
    text += f"export const land = '{runs(land)}';\nexport const water = '{runs(water)}';\n"
    out = ROOT/'src/maps/tr-places.js'
    out.write_text(text, encoding='utf8')
    print(len(labels), 'labels,', len(names), 'land names,', len(wet_names), 'waters,', round(len(text.encode())/1000), 'kB; not in the survey:', missing)


def regions_of(tr, areas):
    """Province -> geographical region (the seven of OSM's level 3)."""
    big = {title(t).replace(' Bölgesi', ''): project(wkb.loads(b)) for t, b in tr['areas'] if t.get('boundary') and t.get('admin_level') == '3'}
    out = {}
    for p, g in areas.items():
        out[p] = max(big, key=lambda k: big[k].intersection(g).area)
    return out


def neighbours():
    """Natural Earth's countries (code -> shape in game metres), straight from the shapefile's records."""
    with zipfile.ZipFile(CACHE/'ne.zip') as z:
        shp, dbf = (z.read(f'ne_10m_admin_0_countries.{e}') for e in ('shp', 'dbf'))
    count, head, size = struct.unpack('<IHH', dbf[4:12])
    at, k = 1, 32
    while dbf[k] != 13:
        name = dbf[k:k+11].split(b'\0')[0].decode()
        if name == 'ADM0_A3':
            where = at, dbf[k+16]
        at, k = at+dbf[k+16], k+32
    codes = [dbf[head+n*size+where[0]:head+n*size+sum(where)].decode().strip() for n in range(count)]
    frame, out, k = box(19, 29, 50, 48), {}, 100
    for code in codes:
        n = 2*struct.unpack('>I', shp[k+4:k+8])[0]
        r, k = shp[k+8:k+8+n], k+8+n
        if code not in COUNTRIES:
            continue
        parts, points = struct.unpack('<II', r[36:44])
        start = [*struct.unpack(f'<{parts}I', r[44:44+4*parts]), points]
        xy = np.frombuffer(r, '<f8', 2*points, 44+4*parts).reshape(-1, 2)
        rings = [Polygon(xy[a:b]).buffer(0) for a, b in zip(start, start[1:])]
        out[code] = project(shapely.union_all([g for g in rings if g.intersects(frame)]).intersection(frame))
    return out


def runs(a):
    """Run lengths: two base 36 digits of the value, two of the length."""
    flat = a.ravel()
    cut = np.flatnonzero(np.diff(flat))+1
    start = np.concatenate([[0], cut])
    size = np.diff(np.concatenate([start, [flat.size]]))
    out = []
    for v, n in zip(flat[start], size):
        while n:
            k = min(int(n), 1295)
            out.append(np.base_repr(int(v), 36).rjust(2, '0')+np.base_repr(k, 36).rjust(2, '0'))
            n -= k
    return ''.join(out).lower()


if __name__ == '__main__':
    main()
