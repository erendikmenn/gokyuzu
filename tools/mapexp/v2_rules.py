"""Map v2 sample: the İstanbul building rule set, shared by the ground draft (roof colours) and the building meshes.

Per OSM building (seeded by its id, deterministic): storeys, height, roof shape, roof / wall material, ground-floor
use, bay window (cumba). Rules (historic peninsula; documented in the comparison page):
  - storeys: building:levels, else height / 3.1, else 2–4 (footprint > 600 m²: 4–5; > 2500 m²: 3, halls)
  - roof: roof:shape when tagged; else hipped tile roof when the footprint is near-rectangular (area / min. rectangle
    > 0.82), ≤ 450 m² and ≤ 6 storeys (85 %); otherwise flat with parapet, water tanks and (35 %) solar heaters
  - walls: ≤ 3 storeys and ≤ 220 m² → historic (cumbalı apartman / ahşap konak / tuğla), else plastered concrete
    apartment; > 2500 m² → stone civic / han
  - ground floor: shop front when the facade is within 9 m of a primary–tertiary or pedestrian street
  - cumba: historic or apartment walls ≥ 6 m long facing a street, ≥ 3 storeys, 70 %
"""
import hashlib
import json
from pathlib import Path

from shapely.geometry import Polygon, Point

ROOT = Path(__file__).resolve().parents[2]

# atlas layer ids (assets/ist/_exp/atlas/atlas.json, same order as the live atlas)
L = {'apartment_stucco': 6, 'apartment_brick': 7, 'modern_midrise': 8, 'victorian': 10, 'edwardian': 11, 'sunset_house': 12,
     'civic_stone': 18, 'blank_stucco': 19, 'gf_storefront': 22, 'gf_garage': 24, 'gf_victorian': 25, 'roof_tile': 31,
     'roof_shingle': 30, 'roof_gravel': 27, 'roof_concrete': 33, 'roof_tar': 29, 'rear_stucco': 34, 'office_stone': 3}
WALL_TINTS = [(236, 222, 196), (226, 196, 160), (214, 168, 140), (232, 210, 168), (196, 204, 210), (220, 200, 200), (200, 190, 170), (245, 236, 220), (210, 180, 120)]
HIST_TINTS = [(198, 92, 70), (214, 170, 96), (120, 150, 140), (176, 120, 100), (230, 210, 180), (140, 110, 90), (190, 150, 120)]
ROOF_TILE = [(166, 86, 58), (178, 98, 66), (150, 80, 60), (186, 112, 76), (140, 74, 52)]
ROOF_FLAT = [(150, 148, 140), (165, 160, 150), (128, 126, 122), (180, 176, 168)]


def rng(osm_id, salt=''):
    h = hashlib.sha1(f'{osm_id}{salt}'.encode()).digest()
    return int.from_bytes(h[:8], 'little') / 2 ** 64


def levels_of(tags, area, oid):
    try:
        if 'building:levels' in tags: return max(1, min(30, round(float(tags['building:levels'].split(';')[0]))))
        if 'height' in tags: return max(1, min(30, round(float(tags['height'].split()[0]) / 3.1)))
    except ValueError:
        pass
    if area > 2500: return 3
    if area > 600: return 4 + (rng(oid, 'lv') > 0.5)
    return 2 + int(rng(oid, 'lv') * 3)   # 2–4


def rules(oid, tags, poly: Polygon):
    area = poly.area
    lv = levels_of(tags, area, oid)
    rect = poly.minimum_rotated_rectangle
    rectness = area / max(rect.area, 1e-6)
    shape = tags.get('roof:shape')
    if shape in ('hipped', 'gabled', 'pyramidal', 'half-hipped'): roof = 'hipped'
    elif shape in ('flat',): roof = 'flat'
    elif shape in ('dome', 'onion'): roof = 'dome'
    else: roof = 'hipped' if rectness > 0.82 and area <= 450 and lv <= 6 and rng(oid, 'rf') < 0.85 else 'flat'
    historic = lv <= 3 and area <= 220
    if area > 2500 or tags.get('building') in ('public', 'government', 'civic', 'school', 'university', 'hospital', 'museum'):
        wall = 'civic_stone'
    elif historic:
        r = rng(oid, 'wl'); wall = 'victorian' if r < 0.45 else 'edwardian' if r < 0.7 else 'apartment_brick'
    else:
        r = rng(oid, 'wl'); wall = 'apartment_stucco' if r < 0.75 else 'modern_midrise'
    tint = (HIST_TINTS if historic else WALL_TINTS)[int(rng(oid, 'tn') * 997) % len(HIST_TINTS if historic else WALL_TINTS)]
    roof_rgb = (ROOF_TILE if roof == 'hipped' else ROOF_FLAT)[int(rng(oid, 'rc') * 991) % (len(ROOF_TILE) if roof == 'hipped' else len(ROOF_FLAT))]
    return {
        'levels': lv, 'height': lv * 3.1 + 0.5, 'roof': roof, 'wall': wall, 'wallLayer': L[wall], 'tint': tint,
        'roofLayer': L['roof_tile'] if roof == 'hipped' else (L['roof_gravel'] if rng(oid, 'rl') < 0.5 else L['roof_concrete']),
        'roofRgb': roof_rgb, 'solar': roof == 'flat' and rng(oid, 'sol') < 0.35, 'historic': historic,
        'cumba': (wall in ('victorian', 'apartment_stucco', 'apartment_brick', 'edwardian')) and lv >= 3 and rng(oid, 'cb') < 0.7,
    }


def landmark_exclusions():
    d = json.loads((ROOT / 'data/ist/landmarks-exclude.json').read_text())
    ids = set(d.get('osmIds', []))
    zones = []
    for lm in d.get('landmarks', {}).values():
        for z in lm.get('zones', []):
            if len(z) >= 3: zones.append(Polygon(z))
    return ids, zones


def excluded(el_id, poly, ids, zones):
    if el_id in ids: return True
    c = poly.centroid
    return any(z.contains(c) for z in zones)


def as_point(x, z): return Point(x, z)


# ---------------------------------------------------------------- g2c: district facade classes (Sultanahmet trial)
# Same seed and rule set as above; only the wall layer changes (docs/map/harita-v2.md "Semte göre cephe dokuları").
# The OSM extract carries building / name / levels only (no historic=*), so "historic masonry" is read from the
# building type and the name: hans, medreses, hamams, tombs, libraries, places of worship, public halls.
import re
KAGIR_TYPES = {'mosque', 'church', 'synagogue', 'religious', 'chapel', 'public', 'civic', 'government', 'museum',
               'university', 'school', 'historic', 'hospital', 'train_station', 'ruins'}
KAGIR_NAME = re.compile(r'\b(han|hanı|medrese|medresesi|hamam|hamamı|türbe|türbesi|sebil|sebili|kütüphane|kütüphanesi|'
                        r'cami|camii|mescit|mescidi|kilise|kilisesi|tekke|tekkesi|imaret|darüşşifa|bedesten|çeşme|çeşmesi|'
                        r'kasır|kasrı|saray|sarayı)\b')
NOT_KAGIR = re.compile(r'\b(iş ?hanı|hotel|otel)\b')


def _fold(s): return s.replace('I', 'ı').replace('İ', 'i').lower()


def wall_class(oid, tags, area, levels, roof, cx, cz):
    """'kagir' | 'ahsap' | 'apt6090' and a variant 0–3 (same rng salt as the live wall pick).
    Surviving wooden houses are few and stand in street runs: small (≤ 3 storeys, ≤ 150 m²) hipped-roof buildings in
    about a quarter of 80 m cells (position hash, so they cluster), roughly 10 % of the stock; the other small
    buildings are plastered masonry (kagir_3) or apartments. Fable g2c review."""
    name = _fold(tags.get('name', ''))
    var = int(rng(oid, 'wl') * 4) % 4
    if tags.get('building') in KAGIR_TYPES or (KAGIR_NAME.search(name) and not NOT_KAGIR.search(name)) or area > 2500:
        return 'kagir', var
    if levels <= 3 and area <= 150 and roof == 'hipped':
        if rng(f'{int(cx // 80)}_{int(cz // 80)}', 'ah') < 0.25: return 'ahsap', var
        if rng(oid, 'km') < 0.35: return 'kagir', 3
    return 'apt6090', var
