"""Local A350 paint selection and planar outlines in metres. No image files."""
from math import acos, cos, sin, pi
from os import getenv
import brand
from mesh import WHITE, interp, steps

THY = getenv('IRTIFA_A350_THY') == '1' and brand.enabled()
REGISTRATION = 'TC-LGA' if THY else 'TC-IRF'
RED = 'c4071c'
# Optional closed contours in the private brand directory. Coordinates are
# forward/up in a unit circle for the emblem and right/up in [0,1] for text.
OUTLINES = brand.load_json('liveries/a350/outlines.json') if THY else {}


def outlines(key, lod):
    return OUTLINES.get('far' if lod else 'near', {}).get(key)



def fill(part, row, nxt, color, reverse=False):
    """Join two edges, collapsing a tapered end into a single triangle."""
    quad = [row[0], nxt[0], nxt[1], row[1]]
    for i in (3, 1):
        if all(abs(a-b) < 1e-6 for a, b in zip(quad[i], quad[(i+1) % len(quad)])):
            quad.pop(i)
    if len(quad) < 3:
        return
    start = len(part.verts)
    part.verts.extend(reversed(quad) if reverse else quad)
    part.colors.extend([color]*len(quad))
    part.faces.append(tuple(range(start, start+len(quad))))
    part.smooth.append(True)


def strips(paths, spacing=1):
    """Even-odd horizontal fill. Include every corner, even on a coarse LOD."""
    edges = []
    for path in paths:
        for p, q in zip(path, path[1:]+path[:1]):
            if p[1] != q[1]:
                edges.append((p, q) if p[1] < q[1] else (q, p))
    ys = sorted({p[1] for edge in edges for p in edge})
    for lo, hi in zip(ys, ys[1:]):
        if hi-lo < 1e-8:
            continue
        active = [(x, y, (xx-x)/(yy-y)) for (x, y), (xx, yy) in edges if y <= lo and yy >= hi]
        active.sort(key=lambda edge: edge[0]+((lo+hi)/2-edge[1])*edge[2])
        for a, b in zip(active[::2], active[1::2]):
            def row(y):
                return (y, a[0]+(y-a[1])*a[2], b[0]+(y-b[1])*b[2])
            levels = steps(lo, hi, 1+int((hi-lo)/spacing))
            for y, yy in zip(levels, levels[1:]):
                yield row(y), row(yy)


def bezier(a, b, c, d, n):
    return [tuple((1-t)**3*j+3*t*(1-t)**2*k+3*t*t*(1-t)*l+t**3*m for j, k, l, m in zip(a, b, c, d))
            for t in steps(0, 1, n)]


def roundel(s, h, radius, lod):
    """White rim and swept goose. Local x points forward on both sides."""
    emblem = outlines('emblem', lod)
    if emblem:
        for pair in strips(emblem, .12 if lod else .06):
            yield tuple((h+radius*y, s-radius*b, s-radius*a) for y, a, b in pair)
        return
    n = 12 if lod else 24
    inner = .929
    # Sample the rim at the three contact angles too. Sharing the exact
    # boundary keeps the white tips from overlapping a coplanar white rim.
    contacts = (.61, 1.452, 2.387)
    arc = sorted(steps(0, pi, n)+list(contacts))
    def circle(r):
        return [(r*sin(a), r*cos(a)) for a in arc]+[
            (-r*sin(a), r*cos(a)) for a in reversed(arc[1:-1])]

    # Wing, breast, long neck and the return into the trailing feather.
    tip, beak, tail = [(d*inner*sin(a), inner*cos(a)) for d, a in zip((-1, 1, -1), contacts)]
    wing = bezier(tip, (-.062, .54), (.153, .2), (.017, -.094), n)
    bird = wing+[beak, tail]+bezier(tail, (-.224, -.39), (-.265, .422), tip, n)[1:-1]
    for paths in [[circle(1), circle(inner)], [bird]]:
        for pair in strips(paths, .12 if lod else .06):
            yield tuple((h+radius*y, s-radius*b, s-radius*a) for y, a, b in pair)


# Geometric capitals in hundredths of the cap height. Scan-convert each
# outline, including its counters, into short bands following the skin.
NAVY = '182b4e'
CAPS = {
    'T': [[(0, 100), (79, 100), (79, 81), (51, 81), (51, 0), (28, 0), (28, 81), (0, 81)]],
    'U': [[(0, 100), (23, 100), (23, 39), (24, 29), (30, 21), (41, 18), (52, 21),
           (58, 29), (59, 39), (59, 100), (82, 100), (82, 36), (80, 22), (73, 10),
           (60, 2), (41, -1), (22, 2), (9, 10), (2, 22), (0, 36)]],
    'R': [[(0, 0), (0, 100), (42, 100), (56, 98), (67, 92), (74, 82), (76, 70),
           (74, 58), (68, 48), (56, 41), (83, 0), (56, 0), (33, 37), (23, 37), (23, 0)],
          [(23, 55), (39, 55), (48, 57), (53, 63), (53, 73), (48, 80), (39, 82), (23, 82)]],
    'K': [[(0, 0), (0, 100), (23, 100), (23, 57), (56, 100), (82, 100), (44, 54),
           (85, 0), (57, 0), (23, 46), (23, 0)]],
    'I': [[(0, 0), (0, 100), (23, 100), (23, 0)]],
    'S': [[(68, 95), (53, 100), (35, 101), (19, 98), (7, 90), (2, 80), (2, 67), (7, 57),
           (17, 49), (44, 37), (49, 31), (48, 24), (42, 19), (29, 18), (14, 21), (2, 26),
           (0, 6), (16, 1), (32, -1), (49, 1), (62, 7), (70, 17), (72, 30), (69, 42),
           (61, 51), (49, 57), (30, 64), (24, 70), (25, 77), (32, 82), (46, 82), (65, 76)]],
    'H': [[(0, 0), (0, 100), (23, 100), (23, 61), (62, 61), (62, 100), (85, 100),
           (85, 0), (62, 0), (62, 41), (23, 41), (23, 0)]],
    'A': [[(0, 0), (36, 100), (63, 100), (99, 0), (74, 0), (67, 21), (31, 21), (24, 0)],
          [(37, 39), (61, 39), (49, 77)]],
    'L': [[(0, 0), (0, 100), (23, 100), (23, 19), (68, 19), (68, 0)]],
    'N': [[(0, 0), (0, 100), (25, 100), (64, 37), (64, 100), (86, 100), (86, 0),
           (63, 0), (22, 65), (22, 0)]],
    'E': [[(0, 0), (0, 100), (68, 100), (68, 82), (23, 82), (23, 60), (63, 60), (63, 42),
           (23, 42), (23, 19), (69, 19), (69, 0)]],
    '-': [[(0, 40), (0, 56), (44, 56), (44, 40)]],
    'C': [[(80, 95), (58, 101), (37, 100), (19, 93), (5, 77), (0, 51), (4, 28), (15, 12),
           (32, 2), (55, -1), (79, 5), (76, 25), (58, 19), (43, 20), (31, 27), (24, 40),
           (24, 60), (31, 73), (44, 81), (60, 81), (77, 75)]],
    'G': [[(79, 95), (58, 101), (37, 100), (19, 93), (5, 77), (0, 51), (4, 28), (15, 12),
           (32, 2), (55, -1), (84, 5), (84, 55), (46, 55), (46, 38), (62, 38), (62, 20),
           (45, 19), (31, 27), (24, 40), (24, 60), (31, 73), (44, 81), (60, 81), (77, 75)]],
}


def lettering(part, at, text, center, sill, width, height, lod):
    wordmark = outlines('wordmark', lod) if text in ('TURKISH', 'AIRLINES') else None
    if wordmark:
        # The second exit separates the words. Each glyph has one or more
        # closed contours. Fit both words without stretching one interletter gap.
        wordmark = wordmark[:7] if text == 'TURKISH' else wordmark[7:]
        xs = [x for paths in wordmark for path in paths for x, _ in path]
        mid, span = (max(xs)+min(xs))/2, max(xs)-min(xs)
        def row(y, a, b):
            return [at(center + (x-mid)*width/span, sill+y*height) for x in (a, b)]
        for paths in wordmark:
            for a, b in strips(paths, .16 if lod else .08):
                fill(part, row(*a), row(*b), NAVY, True)
        return
    glyphs = []
    cursor = 0
    for letter in text:
        if letter == ' ':
            cursor += 33
            continue
        paths = CAPS[letter]
        glyphs.append((cursor, paths))
        cursor += max(x for x, _ in paths[0])+13
    scale = width/(cursor-13)
    for origin, paths in glyphs:
        def edge(y, left, right):
            return [at(center-width/2+(origin+x)*scale, sill+y*height/100) for x in (left, right)]
        for a, b in strips(paths, 16 if lod else 8):
            fill(part, edge(*a), edge(*b), NAVY, True)


def flag(part, at):
    levels = steps(0, 1, 8)
    for y, yy in zip(levels, levels[1:]):
        fill(part, [at(x, y, .009) for x in (0, 1.5)], [at(x, yy, .009) for x in (0, 1.5)], RED, True)
    # Outer radius 1/4, inner radius 1/5 and centre offset 1/16 of hoist.
    dx = (.25**2-.20**2+.0625**2)/.125
    def arc(x, r):
        a = acos((dx+.5-x)/r)
        return [(x+r*cos(t), .5+r*sin(t)) for t in steps(a, 2*pi-a, 32)]
    moon = arc(.5, .25)+arc(.5625, .2)[-2:0:-1]
    star = [(.895+r*cos(i*pi/5), .5+r*sin(i*pi/5)) for i, r in enumerate([.048, .125]*5)]
    def edge(y, left, right):
        return [at(x, y, .018) for x in [left, right]]
    for a, b in strips([moon, star]):
        fill(part, edge(*a), edge(*b), WHITE, True)


SILVER = 'c2c7ca'


def ribbon(part, rows, d):
    # Share normals along each curved strip. A pointed end needs a fan,
    # not a row of zero-width quads (also visible after Draco compression).
    previous = None
    for row in rows:
        start = len(part.verts)
        if all(abs(a-b) < 1e-6 for a, b in zip(row[0], row[-1])):
            indices = [start]*len(row)
            row = row[:1]
        else:
            indices = list(range(start, start+len(row)))
        part.verts.extend(row)
        part.colors.extend([SILVER]*len(row))
        if previous:
            for a, b, c, e in zip(previous, indices, indices[1:], previous[1:]):
                face = tuple(dict.fromkeys((a, b, c, e)))
                if len(face) > 2:
                    part.faces.append(face[::-1] if d < 0 else face)
                    part.smooth.append(True)
        previous = indices


def tulip(m, d, side, panels):
    """Aft flower in side elevation. Two white channels open out of a common cup."""
    def point(z, y):
        return side(d, z, y, .009)

    # The stem curls back towards the crown ahead of door 3, then passes
    # under its sill. Sample both edges together through the vertical tangent.
    n = 12 if m.lod else 32
    tip = (41.46, 7.84)
    outer = bezier(tip, (38.5, 7.76), (38.33, 4.16), (45.2, 5.02), n)
    inner = bezier(tip, (39.21, 7.53), (38.88, 4.47), (45.2, 5.16), n)
    rows = [[point(*b), point(*a)] for a, b in zip(outer, inner)]
    ribbon(m.skin, rows, d)

    # Station, lower and upper edge. Split the cup only where each
    # white slit starts. The three tips rise clear of the cabin windows.
    profiles = [
        [(44.98, 5.64, 5.64), (45.03, 5.43, 5.82), (45.12, 5.27, 5.96), (45.2, 5.16, 6.04)],
        [(45.2, 5.02, 6.04), (45.48, 4.95, 6.18), (46.16, 4.88, 6.43)],
        [(46.16, 4.88, 5.64), (46.36, 4.86, 5.58), (46.7, 4.84, 5.68), (47.15, 4.84, 5.89)],
        [(46.16, 5.64, 6.43), (46.36, 5.85, 6.51), (46.7, 6.06, 6.65), (47.15, 6.3, 6.84),
         (48.6, 7.01, 7.4), (49.8, 7.59, 7.94), (50.38, 8.12, 8.25), (50.54, 8.31, 8.31)],
        [(47.15, 4.84, 5.29), (48.6, 5.01, 5.42), (50, 5.55, 6.1),
         (51.5, 6.73, 7.32), (52.6, 7.69, 7.69)],
        [(47.15, 5.29, 5.89), (47.62, 5.47, 6.11), (48.6, 5.82, 6.59), (50, 6.54, 7.2),
         (50.85, 7.24, 7.8), (51.38, 8.07, 8.25), (51.56, 8.32, 8.32)],
    ]
    for profile in profiles:
        zs = set()
        for (z, _, hi), (zz, _, top) in zip(profile, profile[1:]):
            # Stronger curvature approaching the crown: bound both the
            # longitudinal and vertical step to keep the chord above the skin.
            spacing = .09 if top > 7.3 else .19
            count = 1+int(max(zz-z, abs(top-hi))/spacing)
            zs.update(steps(z, zz, max(1, count//2) if m.lod else count))
        first, last = min(zs), max(zs)
        cuts = {first, last}
        for a, b, _ in panels:
            cuts.update(z for z in (a, b) if first < z < last)
        knots = sorted(cuts)
        for start, end in zip(knots, knots[1:]):
            samples = [(z, *interp(profile, z)) for z in sorted(zs | cuts) if start <= z <= end]
            panel = next((p for a, b, p in panels if a <= start and end <= b), None)
            for part in ([m.skin, panel] if panel else [m.skin]):
                rows = []
                for z, lo, hi in samples:
                    if panel:
                        if part is panel:
                            hi = min(hi, panel.pivot.y)
                        else:
                            lo = max(lo, panel.pivot.y)
                    if lo <= hi+1e-6:
                        rows.append([point(z, y) for y in steps(hi, lo, 3 if m.lod else 5)])
                if len(rows) > 1:
                    ribbon(part, rows, d)


def fuselage(m, d, side, panels):
    def at(s, y):
        return side(d, -d*s, y, .012)
    # Stations estimated from the two side views of TC-LGA. Keep the names
    # readable on both sides, clear of door 2 and above the tops of the panes.
    lettering(m.skin, at, 'TURKISH', -d*(13.96 if d < 0 else 23.93), 6.69, 8.19, 1.095, m.lod)
    lettering(m.skin, at, 'AIRLINES', -d*(23.93 if d < 0 else 13.96), 6.69, 8.42, 1.095, m.lod)
    flag(m.skin, lambda x, y, lift: side(d, 30.84-d*.63*(x-.75), 6.80+.63*y, lift))
    tulip(m, d, side, panels)
    if not m.lod:
        # Faceted five-point alliance badge under the aft flight deck pane.
        for i in range(5):
            a = i*2*pi/5
            def point(u, v):
                return at(-d*5.34+.31*(u*cos(a)-v*sin(a)), 5.83+.31*(v*cos(a)+u*sin(a)))
            for b, c, tint in [((0, 1), (-.47, .35), '2e3541'), ((-.47, .35), (.26, .366), '5b616b'),
                               ((.26, .366), (0, 1), '959da7')]:
                p = point(.025, .55)
                fill(m.skin, [p, p], [point(*b), point(*c)], tint)
        lettering(m.skin, at, REGISTRATION, -d*56.74, 6.945, 1.64, .281, False)
