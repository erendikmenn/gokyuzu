"""San Francisco's named high-rises: real outlines and setbacks for the city tiles -> tools/geo/city_towers_sf.json.

The city pipeline extruded one footprint per building to its LiDAR height: the right place and height, but a stepped,
rounded or tapering tower became a box in one of three office facades. This lists the ones people know. Outline and
steps come from OpenStreetMap (building=*, building:part=* with height / building:levels; (c) OpenStreetMap
contributors, ODbL), the height from the sources of Wikipedia's "List of tallest buildings in San Francisco" (read
2026-12-22; 315 Montgomery: OSM), facade and colour were chosen by eye from openly licensed photographs. Crowns that OSM does not have
(`top=`) are estimates from the same photographs.

  python tools/geo/city_towers_osm.py extract <norcal.osm.pbf>      once: buildings and parts of the map -> data/sf/cache
  python tools/geo/city_towers_osm.py build --boxes <dump.json>     dump: city_patch.mjs --dump … --rings 45 of the
                                                                    unpatched tiles (what stands there now)
Then: node tools/geo/city_patch.mjs --map sf --apply
"""
import json
import math
import os
import pickle
import sys

from shapely.geometry import Polygon, Point, MultiPolygon, LineString
from shapely.geometry.polygon import orient
from shapely.ops import unary_union
from shapely import affinity, maximum_inscribed_circle
from shapely.strtree import STRtree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
CACHE = os.path.join(HERE, '..', '..', 'data', 'sf', 'cache', 'osm_buildings.pkl')
OUT = os.path.join(HERE, 'city_towers_sf.json')
WHITE = (1, 1, 1)
TOWERS = []


def T(tid, name, x, z, h, style, tint=WHITE, **kw):
    """x, z: a point inside the tower (map metres); h: roof height above the street (m)."""
    TOWERS.append(dict(id=tid, name=name, x=x, z=z, h=h, style=style, tint=tint, **kw))


# fmt: off
def table():
    T('181_fremont', "181 Fremont", -1927.6, -18942.2, 247, 'glass_sky', (0.8, 0.95, 0.97), top='spire181'),
    T('555_california', "555 California Street", -2671.5, -19192.1, 237, 'grid_precast', (0.46, 0.34, 0.3)),
    T('345_california', "345 California Center", -2379.1, -19248.5, 212, 'grid_precast', (0.66, 0.68, 0.7)),
    T('millennium_tower', "Millennium Tower", -2000.6, -19008, 197, 'glass_sky', (0.95, 1, 1), top='slant', slant=13),
    T('the_avery', "The Avery", -1849.3, -18715.4, 188, 'glass_sky', (0.72, 0.84, 1)),
    T('park_tower', "Park Tower at Transbay", -1825.5, -19011.7, 184, 'glass_sky', (0.68, 0.82, 1)),
    T('one_rincon_hill', "One Rincon Hill", -1644.4, -18495.5, 184, 'glass_res', (0.95, 1, 0.98), only=True),
    T('101_california', "101 California Street", -2174.6, -19283, 183, 'glass_sky', (0.8, 0.88, 0.95)),
    T('salesforce_west', "Salesforce West", -2096.4, -19019.4, 183, 'grid_precast', (0.88, 0.87, 0.84), top='steps'),
    T('575_market', "575 Market Street", -2368.3, -18912.9, 175, 'grid_precast', (0.93, 0.84, 0.68)),
    T('embarcadero_4', "Four Embarcadero Center", -2007.7, -19551.6, 174, 'piers_light', (0.62, 0.55, 0.49)),
    T('embarcadero_1', "One Embarcadero Center", -2307.8, -19465.1, 173, 'piers_light', (0.62, 0.55, 0.49)),
    T('44_montgomery', "44 Montgomery Street", -2495.6, -18934.5, 172, 'piers_light', (0.9, 0.91, 0.93)),
    T('spear_tower', "One Market Plaza (Spear Tower, Steuart Tower)", -1858.3, -19328.4, 172, 'grid_precast', (0.8, 0.73, 0.62)),
    T('one_sansome', "One Sansome Street", -2449.5, -19006.2, 168, 'grid_precast', (0.93, 0.94, 0.93)),
    T('the_harrison', "The Harrison", -1635.2, -18566.1, 165, 'glass_res', (1, 1, 1), only=True),
    T('one_front', "One Front Street", -2243.6, -19157.6, 164, 'ribbon_light', (0.93, 0.93, 0.92)),
    T('mckesson_plaza', "McKesson Plaza", -2571.3, -18824.2, 161, 'grid_precast', (0.52, 0.45, 0.4)),
    T('first_market_tower', "First Market Tower", -2263.5, -19019, 161, 'piers_light', (0.97, 0.92, 0.82)),
    T('425_market', "425 Market Street", -2176.1, -19095.7, 160, 'ribbon_light', (0.66, 0.69, 0.73)),
    T('706_mission', "Four Seasons Private Residences at 706 Mission Street", -2582.9, -18519, 156, 'piers_light', (0.84, 0.88, 0.93)),
    T('one_montgomery_tower', "One Montgomery Tower", -2628.2, -18871.6, 152, 'grid_precast', (0.88, 0.71, 0.61)),
    T('333_bush', "333 Bush Street", -2608.2, -19027.1, 151, 'grid_precast', (0.95, 0.82, 0.68)),
    T('hilton_union_square', "Hilton San Francisco Union Square", -3299.9, -18443.5, 150, 'piers_light', (0.94, 0.89, 0.78)),
    T('pge_building', "Pacific Gas & Electric Building", -1963.8, -19161.6, 150, 'grid_precast', (0.74, 0.75, 0.76)),
    T('50_california', "50 California Street", -2115.2, -19414.4, 148, 'piers_light', (0.88, 0.84, 0.79)),
    T('555_mission', "555 Mission Street", -2211.2, -18800.3, 148, 'glass_sky', (0.88, 0.97, 1), top='slant', slant=7),
    T('100_pine', "100 Pine Center", -2251.6, -19251.3, 145, 'ribbon_light', (0.8, 0.8, 0.77)),
    T('45_fremont', "45 Fremont Street", -2088, -19100.6, 145, 'ribbon_light', (0.74, 0.62, 0.54)),
    T('333_market', "333 Market Street", -2110, -19177.8, 144, 'piers_light', (0.76, 0.69, 0.6)),
    T('650_california', "650 California Street", -2798.3, -19275.9, 142, 'grid_precast', (0.98, 0.98, 0.97)),
    T('100_first', "100 First Plaza", -2120.8, -18885.4, 136, 'grid_precast', (0.88, 0.84, 0.83), top='steps4'),
    T('340_fremont', "340 Fremont Street", -1715.9, -18642.5, 134, 'glass_sky', (0.75, 0.95, 1)),
    T('one_california', "One California", -2092.5, -19320.6, 134, 'piers_light', (0.9, 0.93, 0.96)),
    T('marriott_marquis', "San Francisco Marriott Marquis", -2718, -18444.5, 133, 'grid_precast', (0.66, 0.64, 0.62), top='marriott'),
    T('140_new_montgomery', "140 New Montgomery", -2335.9, -18596, 133, 'deco_stone', (0.84, 0.86, 0.88), top='deco'),
    T('russ_building', "Russ Building", -2595.5, -19115, 133, 'deco_stone', (0.92, 0.8, 0.6)),
    T('500_folsom', "500 Folsom", -1902.3, -18657.1, 133, 'glass_sky', (0.8, 0.95, 0.93)),
    T('415_natoma', "415 Natoma Street", -2848.4, -18003.3, 133, 'glass_sky', (0.7, 0.8, 0.98), top='natoma'),
    T('jasper', "Jasper", -1783.6, -18508.3, 131, 'glass_res', (0.85, 0.88, 0.9)),
    T('mira', "MIRA", -1593.1, -18977.1, 130, 'glass_res', (1, 1, 1), top='mira'),
    T('505_montgomery', "505 Montgomery Street", -2634.5, -19400.8, 130, 'grid_precast', (0.86, 0.88, 0.92), top='pyramid'),
    T('fifteen_fifty', "Fifteen Fifty", -3941.3, -17148.2, 129, 'grid_precast', (0.92, 0.95, 0.98)),
    T('560_mission', "JPMorgan Chase Building", -2287.9, -18828.6, 128, 'glass_green', (0.85, 0.95, 0.9), top='steps1'),
    T('infinity_2', "The Infinity II", -1510.5, -18903.6, 128, 'glass_res', (0.95, 1, 1)),
    T('the_paramount', "The Paramount", -2509.8, -18604.4, 127, 'grid_precast', (0.9, 0.74, 0.56)),
    T('201_mission', "Providian Financial Building", -1889.4, -19096, 127, 'piers_light', (0.95, 0.94, 0.9)),
    T('embarcadero_2', "Two Embarcadero Center", -2204.8, -19496.8, 126, 'piers_light', (0.62, 0.55, 0.49)),
    T('embarcadero_3', "Three Embarcadero Center", -2098.9, -19510.8, 126, 'piers_light', (0.62, 0.55, 0.49)),
    T('350_mission', "350 Mission Street", -2046.9, -19061.7, 126, 'glass_sky', (0.72, 0.86, 1)),
    T('595_market', "595 Market Street", -2406.7, -18874.8, 125, 'ribbon_light', (0.96, 0.95, 0.91)),
    T('123_mission', "123 Mission Street", -1850.9, -19169.5, 124, 'grid_precast', (0.8, 0.77, 0.74)),
    T('101_montgomery', "101 Montgomery", -2558, -19008.4, 123, 'ribbon_light', (0.93, 0.93, 0.88), top='steps1'),
    T('275_battery', "275 Battery Street", -2380.4, -19390.2, 123, 'grid_precast', (0.66, 0.68, 0.63), top='steps1'),
    T('100_van_ness', "100 Van Ness Avenue", -4017.7, -17477.4, 122, 'glass_sky', (0.6, 0.74, 0.95)),
    T('st_francis_tower', "Westin-St. Francis Hotel Tower", -3157.2, -18702, 122, 'deco_stone', (0.66, 0.58, 0.5)),
    T('lumina_1', "LUMINA I", -1655.2, -18818.5, 122, 'glass_res', (0.9, 1, 1)),
    T('399_fremont', "399 Fremont Street", -1651.5, -18667, 122, 'glass_res', (0.88, 1, 1)),
    T('one_maritime_plaza', "One Maritime Plaza", -2274.7, -19585.1, 121, 'glass_dark', (1, 1, 1), top='maritime'),
    T('nema', "8 NEMA", -3850.1, -17373.8, 118, 'glass_res', (0.9, 0.92, 0.94)),
    T('spera', "Spera SF", -2009, -18660, 116, 'glass_res', (0.98, 0.97, 0.92)),
    T('535_mission', "535 Mission Street", -2172.2, -18837.4, 115, 'glass_sky', (0.78, 0.88, 1)),
    T('shell_building', "Shell Building", -2337.7, -19136, 115, 'deco_stone', (0.92, 0.85, 0.76), top='deco'),
    T('456_montgomery', "456 Montgomery Street", -2570.6, -19355.5, 115, 'grid_precast', (0.84, 0.85, 0.87)),
    T('388_market', "388 Market Street", -2169.7, -19211, 114, 'ribbon_light', (0.62, 0.4, 0.35)),
    T('222_second', "222 Second Street", -2183.2, -18558.1, 113, 'glass_sky', (0.66, 0.76, 0.86)),
    T('hilton_financial', "San Francisco Hilton Hotel Financial District", -2749.4, -19531.6, 111, 'ribbon_light', (0.7, 0.66, 0.6)),
    T('199_fremont', "199 Fremont Street", -1885.3, -18962.5, 111, 'grid_precast', (0.86, 0.86, 0.86), top='steps1'),
    T('88_kearny', "88 Kearny Street", -2631.5, -18812.8, 111, 'grid_precast', (0.95, 0.9, 0.8)),
    T('180_montgomery', "180 Montgomery Street", -2518.3, -19045.1, 110, 'ribbon_light', (0.66, 0.62, 0.56)),
    T('425_california', "425 California Street", -2459.4, -19272.8, 109, 'piers_light', (0.8, 0.7, 0.52)),
    T('100_montgomery', "100 Montgomery Street", -2501.4, -18999.8, 108, 'grid_precast', (0.93, 0.87, 0.74)),
    T('grand_hyatt', "Grand Hyatt San Francisco", -2969.2, -18837.8, 108, 'grid_precast', (0.86, 0.8, 0.7)),
    T('101_second', "101 Second Street", -2262.5, -18751, 108, 'glass_green', (0.95, 1, 1)),
    T('fox_plaza', "Fox Plaza", -3884.4, -17521.1, 108, 'grid_precast', (0.95, 0.94, 0.9)),
    T('580_california', "580 California Street", -2704.5, -19289, 107, 'grid_precast', (0.88, 0.86, 0.85), top='mansard'),
    T('450_sutter', "450 Sutter Street", -3028.9, -18921.3, 107, 'deco_stone', (0.94, 0.88, 0.78)),
    T('parc_55', "Parc 55 San Francisco", -3125.8, -18388.2, 107, 'ribbon_light', (0.9, 0.86, 0.8), top='steps1'),
    T('infinity_1', "The Infinity I", -1560.4, -18915, 107, 'glass_res', (0.95, 1, 1)),
    T('lumina_2', "LUMINA II", -1588, -18821.8, 107, 'glass_res', (0.8, 0.92, 1)),
    T('601_california', "601 California Street", -2755.3, -19218.2, 106, 'ribbon_light', (0.82, 0.84, 0.86)),
    T('135_main', "135 Main Street", -1820.1, -19138.6, 104, 'grid_precast', (0.8, 0.76, 0.72)),
    T('intercontinental', "The InterContinental San Francisco", -2749, -18077.8, 104, 'glass_blue', (1, 1, 1)),
    T('royal_towers', "Royal Towers Apartments", -3496.3, -19921.7, 101, 'ribbon_light', (0.95, 0.94, 0.9)),
    T('kpmg_building', "KPMG Building", -2365.1, -18830.5, 101, 'grid_precast', (0.9, 0.88, 0.84)),
    T('150_california', "150 California Street", -2207.1, -19373.1, 101, 'grid_precast', (0.92, 0.9, 0.86)),
    T('225_bush', "225 Bush Street", -2453.5, -19052.9, 100, 'deco_stone', (0.94, 0.9, 0.82)),
    T('fairmont_tower', "Fairmont San Francisco", -3193, -19264.9, 99, 'piers_light', (0.92, 0.9, 0.84)),
    T('union_bank', "Union Bank Building", -2413.3, -19336.8, 99, 'ribbon_light', (0.8, 0.74, 0.66)),
    T('hunter_dulin', "Hunter-Dulin Building", -2561, -18933.4, 98, 'deco_stone', (0.94, 0.86, 0.74), top='mansard'),
    T('w_hotel', "W San Francisco", -2372.3, -18458.4, 96, 'grid_precast', (0.78, 0.76, 0.74)),
    T('mcallister_tower', "McAllister Tower Apartments", -3572.1, -17973.7, 94, 'deco_stone', (0.84, 0.72, 0.58), top='deco'),
    T('315_montgomery', "315 Montgomery Street", -2601.0, -19196.0, 101, 'deco_stone', (0.86, 0.80, 0.72)),
    T('one_bush', "One Bush Plaza", -2340.0, -19069.0, 94, 'glass_green', (0.9, 1, 0.95)),
    T('mark_hopkins', "Mark Hopkins Hotel", -3238.2, -19118.4, 93, 'deco_stone', (0.9, 0.8, 0.66), top='deco'),
    T('mills_tower', "Mills Tower", -2455.3, -19115.5, 92, 'deco_stone', (0.92, 0.88, 0.8)),
    # Oakland, Emeryville, Berkeley, Foster City: heights from OpenStreetMap (without one: the old box less 5 m), colours est.
    T('atlas', "Atlas Apartments", 9133, -20515, 122, 'glass_res', (0.95, 0.98, 1)),
    T('ordway', "Ordway Building", 9610, -21263, 123, 'ribbon_light', (0.9, 0.91, 0.9)),
    T('kaiser_center', "Kaiser Center Tower", 9614, -21130, 119, 'ribbon_light', (0.96, 0.95, 0.9)),
    T('1900_broadway', "1900 Broadway", 9237, -21056, 120, 'glass_res', (0.9, 0.95, 1)),
    T('the_alfred', "The Alfred", 9137, -20844, 116, 'glass_res', (0.82, 0.9, 0.95)),
    T('1111_broadway', "1111 Broadway Building", 8841, -20466, 110, 'piers_light', (0.78, 0.8, 0.83)),
    T('lake_merritt_plaza', "Lake Merritt Plaza Building", 9503, -21013, 113, 'glass_sky', (0.55, 0.68, 0.74)),
    T('601_city_center', "601 City Center", 8527, -20620, 112, 'glass_sky', (0.85, 0.93, 1)),
    T('clorox', "Clorox Building", 8892, -20539, 101, 'grid_precast', (0.66, 0.6, 0.54)),
    T('1200_lakeshore', "1200 Lakeshore Apartments", 10136, -20019, 99, 'grid_precast', (0.96, 0.95, 0.92)),
    T('1800_harrison', "1800 Harrison Building", 9517, -20795, 102, 'grid_precast', (0.9, 0.88, 0.84)),
    T('harris_building', "Elihu M. Harris State Office Building", 8778, -20872, 100, 'grid_precast', (0.94, 0.86, 0.74)),
    T('pacific_park_plaza', "Pacific Park Plaza", 6746, -24799, 95, 'piers_light', (0.94, 0.89, 0.81)),
    T('pandora', "Pandora", 9443, -21298, 90, 'glass_res', (1, 1, 1)),
    T('1330_broadway', "1330 Broadway Building", 9026, -20583, 91, 'grid_precast', (0.9, 0.9, 0.88)),
    T('1950_franklin', "1950 Franklin", 9350, -21021, 85, 'grid_precast', (0.84, 0.8, 0.74)),
    T('555_city_center', "555 City Center", 8627, -20558, 85, 'grid_precast', (0.86, 0.8, 0.72)),
    T('bancroft_fulton', "Bancroft Fulton Student Housing", 9437, -27638, 84, 'grid_precast', (0.86, 0.86, 0.86)),
    T('oakland_marriott', "Oakland Marriott City Center", 8821, -20384, 83, 'ribbon_light', (0.94, 0.92, 0.89)),
    T('skaia', "Skaia Apartments", 9375, -20803, 81, 'glass_res', (0.95, 0.97, 1)),
    T('park_bellevue', "Park Bellevue Tower", 10344, -21029, 81, 'ribbon_light', (0.96, 0.95, 0.92)),
    T('metro_tower', "Metro Tower", 8744, 6679, 80, 'glass_sky', (0.72, 0.86, 0.9)),
    T('the_essex', "The Essex", 9843, -20626, 80, 'ribbon_light', (0.9, 0.87, 0.83)),
    T('the_grand', "The Grand", 9545, -21448, 80, 'grid_precast', (0.88, 0.8, 0.68)),
    T('the_skylyne', "The Skylyne at Temescal", 9414, -23268, 79, 'glass_res', (0.94, 0.95, 0.96)),
    T('st_pauls_towers', "St. Paul's Retirement Community", 9944, -21478, 81, 'ribbon_light', (0.93, 0.9, 0.85)),
    T('forma', "Forma Apartments", 9175, -21221, 73, 'grid_precast', (0.8, 0.82, 0.84)),
    T('central_building', "Central Building", 9040, -20640, 72, 'deco_stone', (0.92, 0.86, 0.76)),
    T('merritt_on_3rd', "Merritt on 3rd", 10291, -19731, 71, 'ribbon_light', (0.93, 0.92, 0.9)),
    T('the_broadway', "The Broadway", 8968, -20495, 69, 'grid_precast', (0.82, 0.78, 0.74)),
    T('davidson_courthouse', "René C. Davidson Courthouse", 9717, -20138, 68, 'deco_stone', (0.97, 0.95, 0.9), top='steps'),
    T('1717_webster', "1717 Webster St", 9320, -20850, 66, 'glass_res', (0.92, 0.95, 0.98)),
    T('wells_fargo_oakland', "Wells Fargo Center", 9480, -20908, 67, 'grid_precast', (0.74, 0.68, 0.62)),
    T('financial_center', "Financial Center Building", 9066, -20563, 65, 'deco_stone', (0.9, 0.82, 0.7)),
    T('the_ellington', "The Ellington", 8604, -19732, 63, 'grid_precast', (0.86, 0.76, 0.66)),
    T('noble_tower', "Noble Tower", 9754, -20418, 59, 'ribbon_light', (0.92, 0.9, 0.86)),
    T('180_grand', "180 Grand", 9726, -21414, 59, 'grid_precast', (0.8, 0.76, 0.7)),
    T('bellevue_staten', "The Bellevue-Staten", 10526, -21044, 58, 'deco_stone', (0.8, 0.62, 0.48), top='deco'),
    T('watergate_4', "Watergate Tower 4", 6565, -24500, 58, 'glass_sky', (0.66, 0.78, 0.84)),
    T('watergate_3', "Watergate Tower 3", 6353, -24359, 53, 'glass_sky', (0.66, 0.78, 0.84)),
    T('watergate_1', "Watergate Tower 1", 6448, -24391, 43, 'glass_sky', (0.6, 0.74, 0.8)),
    T('watergate_2', "Watergate Tower 2", 6289, -24422, 43, 'glass_sky', (0.6, 0.74, 0.8)),
    T('key_at_12th', "The Key at 12th", 8932, -20433, 58, 'glass_sky', (0.86, 0.92, 0.96)),
    T('vespr', "VESPR Apartments", 9732, -21649, 61, 'grid_precast', (0.84, 0.84, 0.84)),
    T('caltrans_4', "Caltrans District 4", 9536, -21366, 59, 'grid_precast', (0.86, 0.77, 0.64)),
    T('lakeside_regency', "The Lakeside Regency Plaza", 9817, -20530, 59, 'ribbon_light', (0.92, 0.88, 0.82)),
# fmt: on


# ------------------------------------------------------------------------------------------------ OpenStreetMap input
def extract(pbf):
    import osmium
    from geo import REGION, lonlat_to_local
    lon0, lat0, lon1, lat1 = REGION['bboxLonLat']
    out = []
    for o in osmium.FileProcessor(pbf, osmium.osm.NODE | osmium.osm.WAY).with_locations():
        if not o.is_way() or not ('building' in o.tags or 'building:part' in o.tags):
            continue
        pts = [lonlat_to_local(n.lon, n.lat) for n in o.nodes if n.location.valid() and lon0 <= n.lon <= lon1 and lat0 <= n.lat <= lat1]
        if len(pts) > 3:
            out.append((o.id, dict(o.tags), [(round(a, 2), round(b, 2)) for a, b in pts]))
    os.makedirs(os.path.dirname(CACHE), exist_ok=True)
    pickle.dump(out, open(CACHE, 'wb'))
    print(len(out), 'outlines')


def num(v):
    try:
        return float(str(v).split()[0].replace("'", ''))
    except (ValueError, IndexError):
        return None


def polys(g, min_area=1.0):
    if g.is_empty:
        return []
    gs = g.geoms if hasattr(g, 'geoms') else [g]
    return [p for p in gs if isinstance(p, Polygon) and p.area >= min_area]


def clean(p, tol=0.12):
    p = p if p.is_valid else p.buffer(0)
    q = polys(p.simplify(tol, preserve_topology=True))
    return max(q, key=lambda a: a.area) if q else p


class Osm:
    def __init__(self):
        self.b, self.p = [], []
        for oid, t, pts in pickle.load(open(CACHE, 'rb')):
            if len(pts) < 4:
                continue
            g = Polygon(pts)
            if not g.is_valid:
                g = g.buffer(0)
            if g.is_empty or g.area < 2:
                continue
            (self.p if 'building:part' in t else self.b).append((t, g))
        self.bt, self.pt = STRtree([g for _, g in self.b]), STRtree([g for _, g in self.p])

    def building(self, x, z):
        q = Point(x, z)
        c = [self.b[i] for i in self.bt.query(q.buffer(18)) if self.b[i][1].area > 150]
        inside = [g for g in c if g[1].contains(q)]
        if inside:
            return min(inside, key=lambda g: g[1].area)
        return min(c, key=lambda g: g[1].distance(q)) if c else None

    def parts(self, area):
        a = area.buffer(1.5)
        return [self.p[i] for i in self.pt.query(a) if a.contains(self.p[i][1].representative_point())]


# --------------------------------------------------------------------------------------------------------- the builder
class Tower:
    def __init__(self, t):
        self.t, self.parts, self.beams = t, [], []

    def add(self, poly, z0, z1, style=None, tint=None, **kw):
        for g in polys(poly, 6.0):
            self.parts.append(dict(g=clean(g), z0=z0, z1=z1, s=style or self.t['style'], t=tint or self.t['tint'], **kw))

    def beam(self, a, b, w, style='blank_stucco', tint=(.9, .9, .9)):
        self.beams.append(dict(a=a, b=b, w=w, s=style, t=tint))


def scaled(p, k, rot=0.0, about=None):
    c = about or p.centroid
    q = affinity.scale(p, k, k, origin=c)
    return affinity.rotate(q, rot, origin=c) if rot else q


def box_axes(p):
    """(centre, unit long axis, unit short axis, half length, half width) of the minimum rotated rectangle."""
    r = list(p.minimum_rotated_rectangle.exterior.coords)[:4]
    e = [(r[(i + 1) % 4][0] - r[i][0], r[(i + 1) % 4][1] - r[i][1]) for i in range(2)]
    n = [math.hypot(*v) for v in e]
    i = 0 if n[0] >= n[1] else 1
    u, v = e[i], e[1 - i]
    c = p.minimum_rotated_rectangle.centroid
    return (c.x, c.y), (u[0] / n[i], u[1] / n[i]), (v[0] / n[1 - i], v[1] / n[1 - i]), n[i] / 2, n[1 - i] / 2


GREY = (.72, .72, .70)


def crown(w, main, z1, t):
    """The top of the main volume `main` (it ends at z1, the tower's height): setbacks, spires, plant rooms."""
    top, h = t.get('top'), t['h']
    base = [p for p in w.parts if p['g'].equals(main) and p['z1'] == z1]
    b = base[0] if base else None
    small = min(box_axes(main)[3:]) * 2
    if top in ('steps', 'steps1', 'steps4', 'deco'):
        lv = {'steps': ((.84, 0), (.92, .10), (1, .20)), 'steps4': ((.70, 0), (.79, .07), (.87, .14), (.94, .21), (1, .28)), 'steps1': ((.92, 0), (1, .13)), 'deco': ((.80, 0), (.90, .11), (1, .24))}[top]
        if main.buffer(-lv[-1][1] * small).area < 40:            # an L (140 New Montgomery): set back by its widest wing
            small = 2 * maximum_inscribed_circle(main).length
        w.parts.remove(b)
        z = b['z0']
        for f, k in lv:
            w.add(main.buffer(-k * small) if k else main, z, h * f)
            z = h * f
        main = main.buffer(-lv[-1][1] * small)
        if top == 'deco':
            w.add(main.buffer(-.18 * small), h, h + 5)
            return
    elif top == 'slant':       # glass roof edge rising to one corner
        b['slant'] = t['slant']
        return
    elif top == 'mansard':
        b['z1'] = h * .93
        w.add(main, h * .93, h, 'roof_metal', (.42, .46, .50), k1=.82)
        return
    elif top == 'pyramid':     # 505 Montgomery: 24 floors, a steep metal roof and a needle
        b['z1'] = 100
        w.add(main.buffer(-3.5), 100, 121, 'roof_metal', (.60, .66, .72), k1=.12)
        c = main.centroid
        w.beam((c.x, c.y, 119), (c.x, c.y, h), .9)
        return
    elif top == 'spire181':    # a taper to a folded crown, white mega-diagonals on the edges, a needle at one corner
        w.parts.remove(b)
        w.add(main, 0, 213, k1=.74)
        c = main.centroid
        w.add(scaled(main, .74), 213, 232, k1=.34)
        r = list(main.minimum_rotated_rectangle.exterior.coords)[:4]
        at = lambda i, z: (c.x + (r[i % 4][0] - c.x) * (1 - .26 * z / 213), c.y + (r[i % 4][1] - c.y) * (1 - .26 * z / 213), z)
        mid = lambda i, z: tuple((p + q) / 2 for p, q in zip(at(i, z), at(i + 1, z)))
        for i in range(4):
            for z in (0, 106):
                w.beam(at(i, z), mid(i, z + 53), 1.1)
                w.beam(at(i + 1, z), mid(i, z + 53), 1.1)
                w.beam(mid(i, z + 53), at(i, z + 106.5), 1.1)
                w.beam(mid(i, z + 53), at(i + 1, z + 106.5), 1.1)
        w.beam((c.x, c.y, 226), (c.x, c.y, 247), .9)
        return
    elif top == 'maritime':    # One Maritime Plaza: the seismic X-braces are the facade
        for i in range(4):
            r = list(main.minimum_rotated_rectangle.exterior.coords)[:4]
            a, c = r[i], r[(i + 1) % 4]
            n = max(1, round(math.dist(a, c) / 26))
            for k in range(n):
                p = [(a[0] + (c[0] - a[0]) * q, a[1] + (c[1] - a[1]) * q) for q in (k / n, (k + 1) / n)]
                for s in range(4):
                    z0, z2 = 6 + s * (h - 8) / 4, 6 + (s + 1) * (h - 8) / 4
                    for u, v in ((p[0], p[1]), (p[1], p[0])):
                        w.beam((*u, z0), (*v, z2), 1.0, tint=(.62, .56, .48))
        for q in list(main.minimum_rotated_rectangle.exterior.coords)[:4]:
            w.beam((*q, 0), (*q, h), 1.6, tint=(.62, .56, .48))
    elif top == 'natoma':      # 415 Natoma: three glass tiers
        w.parts.remove(b)
        c, u, v, a, bb = box_axes(main)
        for z0, z2, k in ((0, 58, 0.0), (58, 97, .14), (97, h, .27)):
            w.add(main.buffer(-k * small), z0, z2)
        main = main.buffer(-.27 * small)
    elif top == 'mira':        # MIRA: bays that turn around the tower as they climb
        w.parts.remove(b)
        c, u, v, a, bb = box_axes(main)
        n = 13
        for k in range(n):
            q = scaled(main, .955, 7.0 * math.sin(k / n * 2 * math.pi))
            w.add(q, h * k / n if k else 0, h * (k + 1) / n)
        main = main.buffer(-2)
    elif top == 'marriott':    # the "jukebox": glass fans stepping up to a half-round crown
        c, u, v, a, bb = box_axes(main)
        b['z1'] = h - 13
        for s, r in ((-1, 8.5), (0, 13), (1, 8.5)):
            m = (c[0] + u[0] * s * a * .58, c[1] + u[1] * s * a * .58)
            n = 6
            for q in range(n):     # a half-round glass vault in slices
                e, d = r * math.sqrt(1 - ((q + .5) / n) ** 2), bb * .8
                w.add(Polygon([(m[0] + u[0] * i * e + v[0] * k * d, m[1] + u[1] * i * e + v[1] * k * d) for i, k in ((-1, -1), (1, -1), (1, 1), (-1, 1))]).intersection(main),
                      h - 13 + r * q / n, h - 13 + r * (q + 1) / n, 'glass_sky', (.8, .9, .95))
        return
    if main.area > 350:        # lift machinery and cooling plant behind a screen
        k = main.buffer(-.24 * small)
        w.add(k, z1 - .5, z1 + (4.5 if small > 24 else 3), 'hvac', GREY)


def diamond(b):
    """A stand-in outline (downtown's grid runs at 45 degrees) when the walls gave no closed one."""
    return [(b['x'] - b['w'] / 2, b['z']), (b['x'], b['z'] - b['d'] / 2), (b['x'] + b['w'] / 2, b['z']), (b['x'], b['z'] + b['d'] / 2)]


def build_tower(t, osm, boxes):
    w = Tower(t)
    here = Point(t['x'], t['z'])
    hit = osm.building(t['x'], t['z'])
    old = [b for b in boxes if any(r.contains(here) for r in b['g']) or math.hypot(b['x'] - t['x'], b['z'] - t['z']) < 6]
    outline = hit[1] if hit else unary_union([r for b in old for r in b['g']])
    ps = []
    for tags, g in osm.parts(outline) if not t.get('plain') else []:
        lv, hm = num(tags.get('building:levels')), num(tags.get('height'))
        lo = num(tags.get('min_height')) or (num(tags.get('building:min_level')) or 0) * 3.9
        z1 = hm or (lv * 3.9 if lv else 0)
        if z1 > 1:
            ps.append([g, lo, z1])
    if t.get('only'):          # a point per volume: some outlines hold more than one tower
        ps = [p for p in ps if p[0].contains(here)]
    if ps:
        k = t['h'] / max(p[2] for p in ps)
        k = k if .75 < k < 1.35 else 1.0
        for p in ps:
            p[1], p[2] = p[1] * k, p[2] * k
        if max(p[2] for p in ps) < t['h'] * .7:    # only the podium is mapped in parts
            rest = outline.difference(unary_union([p[0] for p in ps]).buffer(.3))
            q = polys(rest, 150)
            if q:
                ps.append([max(q, key=lambda a: a.area), 0, t['h']])
        for g, lo, z1 in ps:
            if g.area < 6 and z1 > t['h'] * .9:    # a needle: add() leaves out what is that thin
                w.beam((g.centroid.x, g.centroid.y, max(lo, t['h'] * .7)), (g.centroid.x, g.centroid.y, z1), round(max(.8, math.sqrt(g.area)), 1), tint=(.8, .8, .8))
            w.add(g, lo, z1, **({} if z1 > 30 else dict(style='office_concrete')))
        tall = [p for p in ps if p[2] > t['h'] * .97]
        if not tall:
            w.add(outline, 0, t['h'])
            main, top = clean(outline), t['h']
        else:                  # the volume that carries the roof: a needle or a flagpole is not it
            big = [p for p in ps if p[0].area > 180 and p[2] > t['h'] * .6] or tall
            m = max(big, key=lambda p: (round(p[2]), p[0].area))
            main, top = clean(m[0]), m[2]
        covered = unary_union([p[0] for p in ps] + ([outline] if not tall else []))
        if len(ps) > 12 and all(p[1] == 0 for p in ps):    # a grid of cells (333 Bush): nested floors instead of touching posts
            w.parts, z = [], 0
            for z1 in sorted({round(p[2], 1) for p in ps}):
                if z1 - z > 1.5:
                    w.add(unary_union([p[0].buffer(.15) for p in ps if p[2] > z1 - .1]).buffer(-.15), z, z1)
                    z = z1
            main, top = max((p for p in w.parts if p['g'].area > 150), key=lambda p: p['z1'])['g'], max(p['z1'] for p in w.parts if p['g'].area > 150)
        if outline.area < 9000 and not t.get('only'):
            w.add(outline.difference(covered.buffer(.4)).buffer(-.6).buffer(.6), 0, t.get('podium', 14), 'office_concrete')
    else:
        g = clean(outline)
        if t.get('shape'):
            g = t['shape'](g)
        w.add(g, 0, t['h'])
        main, covered, top = w.parts[-1]['g'], outline, t['h']
    crown(w, main, top, t)
    # what stood there and is not covered any more: the old footprint's low rest
    gone = [b for b in boxes if b in old or (covered.buffer(1).contains(Point(b['x'], b['z'])))
            or (b['g'] and unary_union(b['g']).intersection(covered).area > .55 * unary_union(b['g']).area)]
    if gone:
        rest = unary_union([r for b in gone for r in b['g']]).difference(covered.buffer(1.0)).buffer(-1.5).buffer(1.5)
        for g in polys(rest, 120):
            w.add(g, 0, t.get('podium', 14), 'office_concrete')
    ax, az = round(main.centroid.x, 2), round(main.centroid.y, 2)
    parts = []
    for p in w.parts:
        g = orient(p['g'], 1.0)
        ring = lambda r: [[round(a - ax, 2), round(b - az, 2)] for a, b in list(r.coords)[:-1]]
        d = dict(r=ring(g.exterior), z0=round(p['z0'], 1), z1=round(p['z1'], 1), s=p['s'], t=[round(v, 3) for v in p['t']])
        if g.interiors:
            d['o'] = [ring(i) for i in g.interiors if Polygon(i).area > 25]
        for k in ('k1', 'slant'):
            if k in p:
                d[k] = p[k]
        parts.append(d)
    beams = [dict(a=[round(b['a'][0] - ax, 2), round(b['a'][1] - az, 2), round(b['a'][2], 2)], b=[round(b['b'][0] - ax, 2), round(b['b'][1] - az, 2), round(b['b'][2], 2)], w=b['w'], s=b['s'], t=b['t']) for b in w.beams]
    return dict(id=t['id'], name=t['name'], x=ax, z=az, h=t['h'], rm=[[b['x'], b['z'], b['h']] for b in gone], parts=parts, **({'beams': beams} if beams else {}))


def build(dump):
    table()
    osm = Osm()
    boxes = [dict(b, g=[p.buffer(0) for p in (Polygon(r) for r in b['r'] if len(r) > 2)] or [Polygon(diamond(b))]) for b in json.load(open(dump)) if 'r' in b]
    out = []
    for t in TOWERS:
        near = [b for b in boxes if abs(b['x'] - t['x']) < 160 and abs(b['z'] - t['z']) < 160]
        r = build_tower(t, osm, near)
        out.append(r)
        print(f"{t['id']:22s} parts {len(r['parts']):3d} beams {len(r.get('beams', [])):3d} replaces {['%.0f,%.0f h%.0f' % tuple(b) for b in r['rm']]}")
    ids = [t['id'] for t in out]
    assert len(set(ids)) == len(ids)
    with open(OUT + '.new', 'w') as f:
        f.write('{"note":"Written by tools/geo/city_towers_osm.py. Outlines: (c) OpenStreetMap contributors, ODbL. Metres from x, z; z0/z1 above the ground at x, z.","towers":[\n')
        f.write(',\n'.join(json.dumps(t, separators=(',', ':')) for t in out) + '\n]}\n')
    os.replace(OUT + '.new', OUT)
    print(len(out), 'towers', os.path.getsize(OUT) // 1024, 'KB')


if __name__ == '__main__':
    if len(sys.argv) > 2 and sys.argv[1] == 'extract':
        extract(sys.argv[2])
    elif len(sys.argv) > 1 and sys.argv[1] == 'build':
        build(sys.argv[sys.argv.index('--boxes') + 1])
    else:
        sys.exit(__doc__)
