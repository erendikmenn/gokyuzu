"""Night light map of a region (docs/visual/gece.md "ground"): where the ground glows at night, from OpenStreetMap.

  GEO_REGION=ist python tools/geo/night_lights.py <region .osm.pbf> [--size 2048] [--out <file.png>]
  GEO_REGION=sf  python tools/geo/night_lights.py data/sf/raw/osm/norcal.osm.pbf --lit-decks=-13500,-30500,17500,6500

Reads the region's roads (highway=*) and buildings from an OSM extract (pyosmium; one pass with node locations), keeps
what falls inside region.json's local box and rasterises it on a square grid over that box (x right, z down = the
local frame's +Z, i.e. south at the bottom, like the terrain tiles):

  R  warm (sodium-coloured) light: secondary / tertiary / residential / unclassified / living streets, weighted by road
     class (lamp spacing and power), anti-aliased lines ~1 px, plus a small spill blur; plus 0.2 x the built-up
     density (building count per cell, log-scaled and blurred: lit yards, shop fronts, windows seen from far)
  G  white (LED) street light: motorway / trunk / primary and their links (İstanbul's arterials are LED white)
  B  0 (unused; an RGB PNG compresses the empty channel to almost nothing)

Values are stored as sqrt(v) (more precision in the dim range; the shader squares them). The game keeps only R and G on
the GPU (an RG8 texture, src/world-sf/night_ground.js). Tunnels and covered roads are skipped. Output: an 8-bit RGB PNG
(a linear data texture, row 0 = north) plus <out>.json { box: [minX, minZ, maxX, maxZ], size, cell, sources }. Values
are relative; the shader sets the colours and the absolute brightness. Map data © OpenStreetMap contributors (ODbL).
"""
import argparse, json, math, os, sys, time

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geo import REGION, ASSETS_DIR, lonlat_to_local  # noqa: E402

# road class -> (channel, weight, line width px at 2x supersampling)
ROADS = {
    'motorway': ('G', 1.00, 3), 'motorway_link': ('G', 0.80, 2), 'trunk': ('G', 0.95, 3), 'trunk_link': ('G', 0.75, 2),
    'primary': ('G', 0.85, 3), 'primary_link': ('G', 0.65, 2),
    'secondary': ('R', 0.80, 2), 'secondary_link': ('R', 0.60, 2), 'tertiary': ('R', 0.65, 2), 'tertiary_link': ('R', 0.5, 2),
    'residential': ('R', 0.45, 2), 'unclassified': ('R', 0.35, 2), 'living_street': ('R', 0.35, 2),
    'pedestrian': ('R', 0.40, 2), 'service': ('R', 0.14, 1),
}


def encode_lights(layers, bcount):
    """Merge the supersampled road channels with soft residential light."""
    N = len(bcount)
    out = np.zeros((N, N, 3), np.float32)
    for (ch, w, lw), img in layers.items():
        arr = np.asarray(img.resize((N, N), Image.BOX), np.float32) / 255.0 * w
        k = 0 if ch == 'R' else 1
        out[:, :, k] = np.maximum(out[:, :, k], arr)
    for k in (0,):   # light spill around the sodium lamps (~1 cell); none for the LED arterials (wide coastal
                     # roads would smear into a milky band at the 31 m cell size; LED optics are full cut-off anyway)
        img = Image.fromarray((np.clip(out[:, :, k], 0, 1) * 255).astype(np.uint8))
        spill = np.asarray(img.filter(ImageFilter.GaussianBlur(1.2)), np.float32) / 255.0
        out[:, :, k] = np.clip(np.maximum(out[:, :, k], 0.0) * 0.75 + spill * 0.6, 0, 1)
    dens = np.log1p(bcount) / math.log1p(max(4.0, np.percentile(bcount[bcount > 0], 98) if np.any(bcount) else 4.0))
    img = Image.fromarray((np.clip(dens, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.5))
    out[:, :, 0] = np.clip(out[:, :, 0] + 0.2 * np.asarray(img, np.float32) / 255.0, 0, 1)
    out[:, :, 2] = 0.0
    # a dark 1-texel frame: the texture clamps to its edge and the terrain root is ~2x the box, so a lit edge texel
    # would stretch into a light strip tens of km long (the shader also zeroes samples outside the box)
    out[0, :, :] = out[-1, :, :] = out[:, 0, :] = out[:, -1, :] = 0.0
    out = np.sqrt(np.clip(out, 0, 1))   # (sqrt-encoded)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('pbf')
    ap.add_argument('--size', type=int, default=2048)
    ap.add_argument('--out', default=os.path.join(ASSETS_DIR, 'terrain', 'night_lights.png'))
    ap.add_argument('--lit-decks', help='minX,minZ,maxX,maxZ (m): motorway and trunk bridges in here are models with their own lamps; '
                    'the ground, cliffs and water below them get no light from them (San Francisco: the box of freeways_osm.py)')
    a = ap.parse_args()
    decks = tuple(map(float, a.lit_decks.split(','))) if a.lit_decks else None
    import osmium

    L = REGION['local']
    box = (L['minX'], L['minZ'], L['maxX'], L['maxZ'])
    span = max(box[2] - box[0], box[3] - box[1])
    N = a.size
    SS = 2                      # supersampling for the road lines
    W = N * SS
    lon0, lat0, lon1, lat1 = REGION['bboxLonLat']

    def px(lon, lat):
        x, z = lonlat_to_local(lon, lat)
        return ((x - box[0]) / span * W, (z - box[1]) / span * W)

    # PIL's 'F' images cannot be drawn with a per-line value + max blend; draw per (channel, weight) layer instead
    layers = {}
    bcount = np.zeros((N, N), np.float32)
    t0 = time.time()
    nroads = nb = 0
    fp = osmium.FileProcessor(a.pbf, osmium.osm.NODE | osmium.osm.WAY).with_locations()
    for o in fp:
        if not o.is_way():
            continue
        t = o.tags
        hw = t.get('highway')
        bld = t.get('building')
        if hw is None and bld is None:
            continue
        try:
            pts = [(n.lon, n.lat) for n in o.nodes if n.location.valid()]
        except Exception:
            continue
        if not pts:
            continue
        if not any(lon0 <= p[0] <= lon1 and lat0 <= p[1] <= lat1 for p in pts[:: max(1, len(pts) // 4)] + [pts[-1]]):
            continue
        if hw in ROADS:
            if t.get('tunnel') in ('yes', 'building_passage', 'culvert') or t.get('covered') == 'yes' or t.get('layer', '0').startswith('-'):
                continue
            if decks and hw.startswith(('motorway', 'trunk')) and t.get('bridge', 'no') != 'no':
                q = [lonlat_to_local(*p) for p in pts]
                if all(decks[0] < x < decks[2] and decks[1] < z < decks[3] for x, z in q):
                    continue
            ch, w, lw = ROADS[hw]
            key = (ch, w, lw)
            if key not in layers:
                layers[key] = Image.new('L', (W, W), 0)
            ImageDraw.Draw(layers[key]).line([px(*p) for p in pts], fill=255, width=lw)
            nroads += 1
        elif bld is not None and bld != 'no':
            cx = sum(p[0] for p in pts) / len(pts)
            cy = sum(p[1] for p in pts) / len(pts)
            u, v = px(cx, cy)
            i, j = int(v / SS), int(u / SS)
            if 0 <= i < N and 0 <= j < N:
                bcount[i, j] += 1
                nb += 1
    print(f'read {nroads} roads, {nb} buildings in {time.time() - t0:.0f} s')

    out = encode_lights(layers, bcount)
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB').save(a.out, optimize=True)
    meta = {'box': list(box[:2]) + [box[0] + span, box[1] + span], 'size': N, 'cell': span / N,
            'channels': 'sqrt-encoded: R warm (sodium roads + 0.2 built-up density), G white (LED) arterials, B unused',
            'sources': 'OpenStreetMap contributors (ODbL): highway=*, building=*', 'roads': nroads, 'buildings': nb}
    json.dump(meta, open(os.path.splitext(a.out)[0] + '.json', 'w'), indent=1)
    chk = np.asarray(Image.open(a.out).convert('RGB'))
    edge = np.concatenate([chk[0], chk[-1], chk[:, 0], chk[:, -1]])
    assert chk.shape[:2] == (N, N) and not edge[:, :2].any(), 'night_lights: the border must be dark (R = G = 0)'
    print(f'wrote {a.out} ({os.path.getsize(a.out) / 1e6:.2f} MB), cell {span / N:.1f} m')


if __name__ == '__main__':
    main()
