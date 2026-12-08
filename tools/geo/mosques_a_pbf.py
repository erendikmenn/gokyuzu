"""İstanbul A-group mosques: cut the OSM geometry around the 13 mosques out of the Geofabrik Turkey extract (offline).

Same reader and output layout as landmarks_ist_pbf.py (data/ist/_cache/raw/osm_landmarks/<name>.json), only with the
boxes of the A-group mosques (docs/map/harita-v2.md "Simge yapılar"), so the shared extractor stays untouched and one
PBF pass (~7 min) yields every footprint, courtyard and precinct wall these mosques need.
Usage:  GEO_REGION=ist .venv/bin/python tools/geo/mosques_a_pbf.py [pbf]
Source: © OpenStreetMap contributors (ODbL).
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import landmarks_ist_pbf as P  # noqa: E402


def box(lat, lon, half_m=320.0):
    """(south, west, north, east) around a point, half_m metres each way."""
    dlat = half_m / 111_320.0
    dlon = half_m / (111_320.0 * 0.7547)      # cos(41°)
    return (round(lat - dlat, 5), round(lon - dlon, 5), round(lat + dlat, 5), round(lon + dlon, 5))


# approximate centres (refined by name / OSM id in tools/geo/mosques_a_layout.py); wider boxes where the centre is a guess
MOSQUES_A = {
    'ma_fatih': box(41.0195, 28.9497, 380),
    'ma_yavuz_selim': box(41.0270, 28.9495, 420),
    'ma_sehzade': box(41.0136, 28.9598, 380),
    'ma_bayezid': box(41.0103, 28.9652),
    'ma_nuruosmaniye': box(41.0107, 28.9711, 380),
    'ma_laleli': box(41.0101, 28.9566),
    'ma_mihrimah_edirnekapi': box(41.0294, 28.9357),
    'ma_ortakoy': box(41.0473, 29.0268),
    'ma_dolmabahce_camii': box(41.0370, 28.9985, 450),
    'ma_nusretiye': box(41.0274, 28.9831),
    'ma_kilic_ali_pasa': box(41.0264, 28.9809),
    'ma_mihrimah_uskudar': box(41.0268, 29.0159),
    'ma_yeni_valide': box(41.0248, 29.0150),
}


def main():
    P.BOXES.clear()
    P.BOXES.update({k: (bb, 'site') for k, bb in MOSQUES_A.items()})
    P.main()


if __name__ == '__main__':
    main()
