"""Deck sections, cable hardware, tower cladding and surfaces for the three Bosphorus bridges."""

import math

import numpy as np

from bridgekit import column
from istkit import Build, V, fbm, lin, material, texture, tx
from lmkit import norm, perp_axes


class BridgeBuild(Build):
    """Keep bridge materials local. Crossed ribbons use edge normals for the game's rope widening."""

    def __init__(self, key, name, lod):
        super().__init__(key, name, lod)
        self.M = self.M.copy()
        self.ribbon_normals = []
        if lod >= 2:
            self.M['cable'] = material('bos_far_wire', color=lin('#9fa8ac'), rough=0.68)
            self.M['tower'] = material('bs_far_tower', color=lin('#bdbbb7' if key == 'yss' else '#d5d8d7'))
            return
        size = 2048 if lod == 0 else 256
        n = 3 if key == 'bogazici' else 4
        width = {'bogazici': 11.4, 'fsm': 14.8, 'yss': 15.6}[key]
        tag = f'bs_{key}_{lod}'
        self.M['road'] = material(
            tag + '_road',
            rough=0.93,
            albedo=pavement(tag, size, n, width),
        )
        panel = 512 if lod == 0 else 128
        if key == 'yss':
            albedo, _, _ = tx.concrete_textures(tag + '_form', base=(0.77, 0.75, 0.71), size=panel, boards=0.72)
        else:
            color = '#DCDFDD' if key == 'bogazici' else '#C3C8C8'
            albedo, _, _ = tx.paint_textures(base=color, name=tag + '_plate', size=panel, seams=True)
        self.M['tower'] = material(tag + '_tower_bridgeled', albedo=albedo, rough=0.69)
        self.M['cable'] = material(tag + '_main_cable', color=lin('#c8c9c3' if key == 'yss' else '#636c72'),
                                   rough=0.82, spec=0.18)
        self.M['ribbon'] = material(
            tag + '_suspender_cable',
            color=lin('#eff1ee' if key == 'yss' else '#80898e'),
            rough=0.96, spec=0.08,
            # Soft sky fill on the white HDPE sleeve; night mode supplies its own dim colour.
            emissive=lin('#d8dce0') if key == 'yss' else None, emissive_strength=0.58,
            double_sided=True,
            # In the photo-matched LOD1 view most of a white sleeve already fits inside one pixel.
            alpha=(0.54 if lod == 0 else 0.68) if key == 'yss' else (0.43 if lod == 0 else 0.34),
            blend=True,
        )
        if key in ('fsm', 'yss'):
            self.M['edge'] = material(tag + '_edge_bridgeled', color=lin('#939798'), rough=0.8)
        if key == 'yss':
            self.M['shore'] = material(tag + '_shore', color=(1,1,1), rough=0.99, spec=0.12)
            satin, _, _ = tx.paint_textures(base='#CDCFCC', name=tag + '_saddle', size=panel, seams=True)
            self.M['crown'] = material(tag + '_cap_tower_bridgeled', albedo=satin, rough=0.56, metal=0.16)
            self.M['rail'] = material(
                tag + '_windscreen_clip', albedo=windscreen_texture(256), alpha_img=True, double_sided=True, rough=0.48
            )
            self.M['track'] = material(tag + '_track', albedo=track_texture(panel), rough=0.9)

    def objects(self, prefix):
        objects = super().objects(prefix)
        if self.ribbon_normals:
            obj = next(o for o in objects if o.name == prefix + '_ribbon')
            obj.data.normals_split_custom_set_from_vertices(self.ribbon_normals)
        return objects


def pavement(tag, size, count, width):
    """Four 3 m dashes per repeat. Vary aggregate and wear at a much lower contrast than paint."""

    def pixels():
        x = np.arange(size)[None, :] * width / size
        s = np.arange(size)[:, None] * 48 / size
        noise = fbm(size, size, 31, 3, 64)
        asphalt = 0.095 + 0.012 * noise
        wheel = np.abs(((x * count / width) % 1) - 0.5)
        asphalt += 0.008 * np.exp(-(((wheel - 0.24) / 0.085) ** 2))
        stripe = (abs(x - 0.15) < 0.10) | (abs(x - width + 0.15) < 0.10)
        dashed = np.zeros_like(x, dtype=bool)
        for k in range(1, count):
            dashed |= abs(x - k * width / count) < 0.095
        value = np.where(stripe | (dashed & ((s % 12) < 3.2)), 0.91 + noise * 0.035, asphalt)
        return np.stack((value * 0.98, value, value * 1.02), axis=-1)

    return texture(tag + '_asphalt', pixels)


def track_texture(size):
    """One 3 m slab tile with cast sleeper seats, fasteners and two drainage joints."""

    def pixels():
        y, x = np.mgrid[:size, :size] / size
        value = 0.55 + 0.025 * np.sin(56 * x) * np.cos(38 * y)
        seat = (np.abs(x - 0.5) < 0.43) & ((y * 5 % 1) < 0.36)
        value[seat] += 0.15
        value[(y < 0.014) | (x < 0.015)] -= 0.19
        for rail in (0.26, 0.74):
            value[(abs(x - rail) < 0.056) & ((y * 5 % 1) < 0.24)] *= 0.58
        return np.stack((value, value * 0.98, value * 0.94), axis=-1)

    return texture(f'bs_railbed_{size}', pixels, 'jpg')


def ribbon(b, foot, top, radius, far=False):
    """Two crossed quads. Signed edge normals expand width under both WebGL and node rope shaders."""
    if b.lod >= 2:
        if far and b.lod == 2:
            d = V(0, 0.86, 0)
            for side in (-1, 1):
                b['cable'].quad(foot - side * d, foot + side * d, top + side * d, top - side * d)
        return
    for direction in perp_axes(top - foot):
        d = direction * radius
        b['ribbon'].quad(foot - d, foot + d, top + d, top - d)
        b.ribbon_normals.extend([tuple(-direction), tuple(direction), tuple(direction), tuple(-direction)])


def main_wire(b, points, radius, sides):
    """The kit's transported tube rings wind inward. The rope shader needs outward normals."""
    mesh = b['cable']
    first = len(mesh.f)
    mesh.tube(points, radius, sides=sides)
    for i in range(first, len(mesh.f)):
        mesh.f[i] = mesh.f[i][::-1]
        mesh.uv[i].reverse()


def socket(b, foot, top, radius, length, key='paint'):
    if b.lod == 0:
        direction = norm(top - foot)
        b[key].tube([foot, foot + direction * length], radius, sides=8, ts=1.2)


def shaped_barrier(b, p, x, base=0.0, h=0.8):
    """Cast plinth with a sloping traffic face and a steel W-beam crown."""
    for dx0, z0, dx1, z1 in [
        (-0.32, base, -0.17, base + h),
        (-0.17, base + h, 0.17, base + h),
        (0.17, base + h, 0.32, base),
    ]:
        p.strip(b['concrete'], x + dx0, x + dx1, z0, z1, ts=3.0)
    if b.lod == 0:
        for side in [-1, 1]:
            p.strip(
                b['paint'], x + side * 0.19, x + side * 0.23, base + h - 0.25, base + h - 0.14, flip=side < 0, ts=3.0
            )


def deck_surface(b, deck, count, width, inner):
    """Two carriageways, safety shoulders, median or rail reservation, maintenance walks and wing nose."""
    p, wh = deck.path, deck.walk_half
    yss = b.lid == 'yss'
    walk = 2.5 if yss else (2.7 if count == 3 else 2.8)
    road_edge = wh - walk
    for side in (-1, 1):

        def strip(key, x0, x1, z0, z1, **opts):
            p.strip(b[key], x0 * side, x1 * side, z0, z1, flip=side < 0, **opts)

        strip('road', inner, inner + width, 0, 0, uv='road', ts=48)
        for a, c in [(inner + width, road_edge), (0 if not yss else 6.75, inner)]:
            if c > a:
                strip('concrete', a, c, 0, 0, col=(0.32, 0.33, 0.34))
        strip('concrete', road_edge, wh - 0.32, 0.15, 0.15)
        strip('paint', wh - 0.32, wh, 0.15, -0.38)
        strip('paint', wh, wh - 0.32, -0.38, -0.65)
        if b.lod < 2 and b.lid in ('fsm', 'yss'):
            # Diffuser on the nose, visible both from the shore and from the road.
            strip('edge', wh - 0.10, wh + 0.03, -0.12, -0.32)
            strip('edge', wh + 0.03, wh - 0.04, -0.32, -0.49)
        strip('paint', wh - 0.32, deck.bot_half, -0.65, deck.dz_top - deck.depth, col=(0.64, 0.68, 0.71))
        if b.lod < 2:
            guardrail(b, p, side * road_edge)
            if yss:
                shaped_barrier(b, p, side * 7.1, h=1.08)
        if b.lod == 0:
            p.rail(b['rail'], side * (wh - 0.38), 0.15, 2.95 if yss else 1.48, ts=2.05)
    p.strip(b['paint'], deck.bot_half, -deck.bot_half, deck.dz_top - deck.depth, col=(0.59, 0.63, 0.66), ts=7)
    if not yss and b.lod < 2:
        guardrail(b, p, 0.0, double=True)
    if yss:
        p.strip(b['concrete'], -6.75, 6.75, -0.1, ts=4.0)
        if b.lod < 2:
            for track in (-2.75, 2.75):
                p.strip(b['track'], track - 1.5, track + 1.5, 0.05, uv='road', ts=3.0)
                for x in (track - 0.7175, track + 0.7175):
                    p.strip(b['paint'], x - 0.055, x + 0.055, 0.19, col=(0.47, 0.48, 0.49))
    if b.lod == 0:
        # External inspection rails on brackets and flanged transverse joint ribs.
        for s in np.arange(p.s[0] + 12, p.s[-1], 24 if yss else 17.9):
            z = deck.bottom(s)
            for dx in (-1, 1):
                knuckle = V(dx * deck.bot_half, s, z)
                tip = V(dx * (wh-0.35), s, deck.top(s)-0.65)
                b['paint'].beam(knuckle, tip, 0.18, 0.18, col=(0.58, 0.61, 0.64))
                b['paint'].beam(knuckle - V(0,0,0.13), tip - V(0,0,0.13), 0.36, 0.08)
            for w, dz, h in [(0.16, -0.21, 0.22), (0.38, -0.26, 0.06)]:
                b['paint'].box((-deck.bot_half, s-w/2, z+dz), (deck.bot_half, s+w/2, z+dz+h),
                               col=(0.64, 0.67, 0.70))
        for x in (-deck.bot_half * 0.8, deck.bot_half * 0.8):
            p.strip(b['paint'], x + 0.12, x - 0.12, deck.dz_top - deck.depth - 0.10, ts=3.0)


def deck_collision(b, deck):
    """Longitudinal boxes follow the crest. Separate thin bands follow the sloping wing edges."""
    if not b.meta:
        return
    wh, bh = deck.walk_half, deck.bot_half
    stations = np.linspace(deck.path.s[0], deck.path.s[-1], 1 + int(np.ceil(deck.path.length / 18)))
    for a, c in zip(stations[:-1], stations[1:]):
        s = (a + c) / 2
        za, zc = deck.top(a), deck.top(c)
        z = (za + zc) / 2
        bottom = deck.bottom(s)

        def slab(x, width, lo, hi):
            b.meta.obox((x, s, (lo + hi) / 2), (0, 1), width / 2, (c - a) / 2, (hi - lo) / 2, b.name)

        slab(0, bh * 2, bottom, z)
        barrier = 2.5 if b.lid == 'yss' else 2.7 if b.lid == 'bogazici' else 2.8
        median = (-7.1, 7.1) if b.lid == 'yss' else (0,)
        for x in median:
            slab(x, 0.4, z, z + (1.08 if b.lid == 'yss' else 0.82))
        for side in (-1, 1):
            slab(side * (wh - barrier), 0.30, z, z + 0.82)
            slab(side * (wh - 0.38), 0.11, z + 0.15, z + (2.95 if b.lid == 'yss' else 1.48))
        for side in (-1, 1):
            for k in range(3):
                frac = (k + 0.5) / 3
                slab(side * (bh + (wh - bh) * frac), (wh - bh) / 3, bottom + (z - 0.50 - bottom) * frac, z + 0.15)


def steel_portal(b, x, s, d, z0, z1, mat='tower'):
    """Flanged box with joint plates and full-depth end diaphragms."""
    lip = 0.16 if b.lod < 2 else 0.0
    b[mat].box((-x, s - d, z0+lip), (x, s + d, z1-lip), faces='xXyY' if lip else 'xXyYzZ')
    b.cbox((-x, s - d, z0), (x, s + d, z1))
    if b.lod < 2:
        for z in [z0, z1 - 0.16]:
            b[mat].box((-x, s - d - 0.18, z), (x, s + d + 0.18, z + 0.16))
    if b.lod == 0:
        for xx in np.linspace(-x + 1, x - 1, 9):
            for side in (-1, 1):
                y = s + side * d
                b[mat].box((xx - 0.11, y - 0.14, z0 + 0.1), (xx + 0.11, y + 0.14, z1 - 0.1), col=(0.84, 0.87, 0.89))
                if mat == 'tower':
                    for h in (z0+0.45, z1-0.55):
                        b[mat].box((xx-0.38, y-0.21, h), (xx+0.38, y+0.21, h+0.25), col=(0.71,0.75,0.77))


def steel_leg(b, x, s, base, top, widths, depth, stages):
    """A shop-welded box assembled in courses, with raised splices and longitudinal stiffeners."""
    levels = np.linspace(base, top, stages + 1 if b.lod < 2 else 3)
    for a, c in zip(levels[:-1], levels[1:]):
        w, wt = np.interp([a, c], [base, top], widths)
        column(
            b['tower'],
            (x, s, 0),
            w,
            depth,
            a,
            c,
            w_top=wt,
            d_top=depth,
            chamfer=min(wt * 0.14, 0.45) if b.lod < 2 else 0,
            top=c == top,
        )
        b.cbox((x - (wt + w) / 4, s - depth / 2, a), (x + (wt + w) / 4, s + depth / 2, c))
        if b.lod == 0:
            for sy in [-1, 1]:
                for frac in [-0.28, 0.28]:
                    b['tower'].beam(
                        (x + w * frac, s + sy * depth / 2, a),
                        (x + wt * frac, s + sy * depth / 2, c),
                        0.13,
                        0.16,
                        col=(0.85, 0.88, 0.88),
                    )
            column(b['tower'], (x, s, 0), w + 0.13, depth + 0.13, a, a + 0.22, chamfer=0.36, col=(0.78, 0.81, 0.82))
            for sx in (-1, 1):
                for fy in (-0.30, 0.30):
                    xx, yy = x + sx*w/2, s + depth*fy
                    b['tower'].box((xx-0.12, yy-0.28, a+0.25), (xx+0.12, yy+0.28, a+1.32),
                                   col=(0.70,0.74,0.76))
                    for h in (0.40, 1.10):
                        b['tower'].tube([V(xx,yy,a+h),V(xx+sx*0.17,yy,a+h)], 0.10, sides=6, closed_ends=True)
    if b.lod < 2:
        # Saddle lid has a shallow crown and overhanging drip lips.
        for dy, height in [(-2.8, 0.8), (0, 1.45), (2.8, 0.8)]:
            column(b['tower'], (x, s + dy, 0), widths[1] + 0.55, 3, top - 0.1, top + height, chamfer=0.45)
        if b.lod == 0:
            for sy in (-1, 1):
                for xx in np.linspace(x-1.22, x+1.22, 5):
                    b['tower'].cylinder((xx,s+sy*3.15,top+0.8), 0.14, 0.14, sides=6, col=(0.61,0.65,0.67))
    b.cbox((x - widths[1] / 2, s - depth / 2, top), (x + widths[1] / 2, s + depth / 2, top + 1.0))


def bridge_led(b, p, color, size=2.25):
    """Only the WebGL night bridge layer adds these fixtures to its shared point buffer."""
    if b.meta:
        b.meta.d.setdefault('bridgeLights', []).append(
            {
                'p': [round(float(p[0]), 2), round(float(p[2]), 2), round(-float(p[1]), 2)],
                'c': color,
                's': size,
                'i': 0.76,
                'k': 'lamp',
            }
        )


def round_plinth_collision(b, x, s, radius, low, top):
    for k in range(8):
        a, c = radius * (k / 4 - 1), radius * ((k + 1) / 4 - 1)
        d = np.sqrt(radius**2 - ((a + c) / 2) ** 2)
        b.cbox((x + a, s - d, low), (x + c, s + d, top))


def shore_platform(b, sc):
    """Stepped access quay at the existing shore. Heights fit the local DEM benches (m MSL)."""
    if b.lod == 3:
        return
    sign = np.sign(sc)

    def bench(x, half, a, c, h, chamfer, tint):
        lo, hi = sorted((sc + sign * a, sc + sign * c))
        column(b['concrete'], (x, (lo + hi) / 2, 0), half * 2, hi - lo, -1.8, h, chamfer=chamfer, col=tint)
        b.cbox((x - half, lo + chamfer, -1.8), (x + half, hi - chamfer, h))
        for y0, y1 in ((lo, lo + chamfer), (hi - chamfer, hi)):
            b.cbox((x - half + chamfer / 2, y0, -1.8), (x + half - chamfer / 2, y1, h))

    bench(0, 54, -66, -35, 6.4, 5, (0.65, 0.67, 0.64))
    for sx in (-1, 1):
        x = sx * 38
        bench(x, 16, -41, -16, 14 if sc < 0 else 11, 3, (0.74, 0.75, 0.72))
        bench(x, 14, -20, 8, (28.6 if sx < 0 else 22.1) if sc < 0 else 20.0, 3, (0.85, 0.84, 0.80))
    # Below the coping a rubble slope covers the last DEM bank all the way to water.
    # A continuous skin backs the loose outer stones at every viewing distance.
    count = 16 if b.lod < 2 else 6
    xs = np.linspace(-56, 56, count + 1)
    toe = -84 + 4 * np.sin(xs * 0.081) + 0.14 * np.abs(xs)
    for j, (a, c) in enumerate(zip(xs, xs[1:])):
        top = sc - sign * 64
        y0, y1 = sc + sign * toe[j], sc + sign * toe[j + 1]
        tint = 0.46 + 0.045 * math.cos(j * 1.75)
        b['concrete'].quad_facing(
            (a, top, 6.35),
            (c, top, 6.35),
            (c * 0.96, y1, -0.7),
            (a * 0.96, y0, -0.7),
            (0, -sign, 1),
            col=(tint, tint * 0.93, tint * 0.84),
        )
        for k in range(4):
            f = (k + 0.5) / 4
            y = top + (0.5 * (y0 + y1) - top) * f
            d = abs(0.5 * (y0 + y1) - top) / 8
            b.cbox((a * (1 - 0.04 * f), y - d, -1.8), (c * (1 - 0.04 * f), y + d, 6.35 - 7.05 * f))
    foreshore(b, sc)
    if b.lod == 2:
        return
    # Service lane across the low apron, segmented coping and a battered rock toe at the water.
    s = sc - sign * 58
    b['concrete'].box((-48, s - 2.6, 6.39), (48, s + 2.6, 6.46), col=(0.29, 0.31, 0.32))
    for x in np.arange(-48, 48, 4):
        b['concrete'].box((x, sc - sign * 65.5 - 0.26, 6.38), (x + 3.93, sc - sign * 65.5 + 0.26, 6.88))
    if b.lod == 0:
        rng = np.random.default_rng(42 if sc < 0 else 43)
        for row in range(6):
            for x in np.linspace(-51, 51, 36):
                dist = 65 + 2.7 * row + rng.uniform(-0.8, 0.8)
                y = sc - sign * dist
                r = rng.uniform(1.5, 2.7)
                angles = np.arange(5) * np.pi * 0.4 + rng.uniform(0, 1)
                ring = [(x + r * np.cos(a), y + r * np.sin(a)) for a in angles]
                h = 7.0 - 7.05 * (dist - 64) / (-np.interp(x, xs, toe) - 64) + rng.uniform(-0.4, 0.7)
                tone = rng.uniform(0.31, 0.53)
                col = (tone, tone * 0.97, tone * 0.92)
                for j, (ax, ay) in enumerate(ring):
                    bx, by = ring[(j + 1) % len(ring)]
                    b['concrete'].tri((ax, ay, h - 1.9), (bx, by, h - 1.9), (x + 0.45, y, h + 0.4), col=col)


def foreshore(b, sc):
    """Rubble dressing on the low bank already present in the DEM and imagery land mask.

    Rows are local station, left and right bank edge, and centre elevation (m MSL).
    The western shelf reaches farther into the strait. Both toes dip below sea level.
    """
    west = sc < 0
    rows = np.array(
        [
            (492, -17, 10, -0.5),
            (506, -35, 28, 0.53),
            (525, -47, 34, 1.05),
            (555, -71, 38, 1.30),
            (577, -84, 36, 1.45),
            (612, -84, 42, 1.65),
            (638, -67, 54, 2.10),
            (648, -57, 56, 2.85),
        ]
        if west
        else [
            (608, 8, 34, -0.5),
            (620, -12, 51, 0.67),
            (635, -33, 60, 1.29),
            (648, -46, 59, 2.35),
        ]
    )
    rng = np.random.default_rng(300 if west else 301)
    fine = b.lod == 0
    spacing = (3.4, 8.0, 18.0)[b.lod]
    count = (29, 12, 5)[b.lod]
    stations = np.linspace(rows[0, 0], rows[-1, 0], int(np.ceil(np.ptp(rows[:, 0]) / spacing)) + 1)
    previous = None
    rock = b['shore' if b.lod < 2 else 'concrete']
    for s in stations:
        left, right, high = [np.interp(s, rows[:, 0], col) for col in rows[:, 1:].T]
        points = []
        for j, u in enumerate(np.linspace(0, 1, count + 1)):
            x = left + (right - left) * u
            dy = 0
            if 0 < j < count:
                x += rng.uniform(-0.29, 0.29) * (right - left) / count
                dy = rng.uniform(-0.25, 0.25) * spacing
            edge = min(1, min(u, 1 - u) * 12)
            h = -0.7 + (high + 0.7) * edge + edge * rng.uniform(-0.14, 0.14)
            points.append(V(x, np.sign(sc) * (s + dy), h))
        if previous is not None:
            for j in range(count):
                a, c = previous[j : j + 2]
                d, e = points[j : j + 2]
                mid = (a + c + d + e) / 4
                mid[2] += rng.uniform(0.09, 0.44) if fine else 0.18
                tone = 0.064 + rng.integers(10) * 0.01
                for p, q in ((a, c), (c, e), (e, d), (d, a)):
                    rock.tri_facing(p, q, mid, (0, 0, 1), uv=[(0, 0)] * 3, col=(tone, tone * 0.96, tone * 0.84))
            if b.meta:
                lo, hi = sorted((previous[count // 2][1], points[count // 2][1]))
                b.cbox((left + 3, lo, -1.6), (right - 3, hi, max(-0.6, high + 0.15)))
        previous = points


def guardrail(b, path, x, double=False):
    """Pressed W rail and galvanized I-posts; an open medium strip separates the carriageways."""
    strips = [(0.09, 0.48), (0.19, 0.55), (0.12, 0.64), (0.19, 0.73), (0.09, 0.80)]
    for side in (-1, 1) if double else (-1 if x > 0 else 1,):
        for (d0, h0), (d1, h1) in zip(strips[:-1], strips[1:]):
            path.strip(b['paint'], x + side * d0, x + side * d1, h0, h1, flip=side > 0, ts=4.0)
        path.strip(b['paint'], x + side * 0.15, x + side * 0.15, 0.82, 0.70, flip=side < 0, ts=4.0)
    if b.lod == 0:
        for s in np.arange(path.s[0] + 1.5, path.s[-1], 3.0):
            z = path.z_at(s)
            b['paint'].box(
                (x - 0.065, s - 0.08, z), (x + 0.065, s + 0.08, z + 0.78), faces='xXyYZ', col=(0.64, 0.68, 0.70)
            )


def street_lamps(b, deck):
    """Tapered poles, swept brackets and flat luminaires. FSM uses twin arms over the median."""
    p = deck.path
    central = b.lid == 'fsm'
    step = 40 if b.lid == 'yss' else 36
    h = 13 if central else 10
    xs = (0,) if central else (-deck.walk_half + 2, deck.walk_half - 2)
    for x in xs:
        for s in np.arange(p.s[0] + step / 2 + (step / 2 if x < 0 else 0), p.s[-1], step):
            z = p.z_at(s)
            if b.lod == 0:
                b['paint'].cylinder((x, s, z), 0.16, h - 1.5, r_top=0.085, sides=7)
                b['paint'].cylinder((x, s, z), 0.26, 0.26, sides=8)
            for side in (-1, 1) if central else (-1 if x > 0 else 1,):
                end = x + side * (3.7 if central else 2.8)
                if b.lod == 0:
                    pts = [
                        V(x, s, z + h - 1.55),
                        V(x + side * 0.28, s, z + h - 0.85),
                        V((x + end) / 2, s, z + h - 0.22),
                        V(end, s, z + h),
                    ]
                    b['paint'].tube(pts, 0.082, sides=6)
                    b['paint'].box((end - 0.43, s - 0.18, z + h - 0.15), (end + 0.43, s + 0.18, z + h + 0.07))
                    b['lamp'].box((end - 0.34, s - 0.13, z + h - 0.18), (end + 0.34, s + 0.13, z + h - 0.15))
                b.light((end, s, z + h - 0.24), '#ffd8a9', size=4.7, period=0, intensity=0.75, kind='lamp')


def windscreen_texture(size):
    """Clear panels have four horizontal strips and an upright in each 2.05 m bay."""

    def pixels():
        y, x = np.mgrid[:size, :size] / size
        metal = (x < 0.044) | (y < 0.08) | (y > 0.968) | ((y * 4 % 1) < 0.043)
        rgb = np.where((x < 0.044)[..., None], np.array([0.41, 0.45, 0.47]), np.array([0.71, 0.74, 0.74]))
        return np.dstack((rgb, metal.astype(float)))

    return texture(f'bs_windscreen_{size}', pixels, 'png', alpha=True)


def anchorage(b, s, ground, cable_x, exposed_top, plan):
    """KGM block footprint with the buried mass below the approach and a separate splay chamber per cable."""
    length, width = plan
    sign = -1 if s < 0 else 1
    inner, outer = s - sign * 5, s + sign * (length - 5)
    a, c = sorted((inner, outer))
    lid = min(ground(t) for t in (a, (a + c) / 2, c)) - 0.75
    b['concrete'].box((-width / 2, a, lid - 22), (width / 2, c, lid), faces='xXyYZ')
    b.cbox((-width / 2, a, lid - 22), (width / 2, c, lid))
    for side in (-1, 1):
        x = side * cable_x
        width_head = 3.5 if length < 40 else 4.3
        levels = [
            (inner, exposed_top + 0.95),
            (s + sign * 4, exposed_top + 1.15),
            (s + sign * (length - 11), ground(outer) + 1.7),
            (outer, ground(outer) + 0.6),
        ]
        for (y0, z0), (y1, z1) in zip(levels[:-1], levels[1:]):
            lo, hi = sorted((y0, y1))
            b['concrete'].quad_facing(
                (x - width_head, y0, z0),
                (x + width_head, y0, z0),
                (x + width_head, y1, z1),
                (x - width_head, y1, z1),
                (0, 0, 1),
            )
            for dx in (-width_head, width_head):
                b['concrete'].quad_facing(
                    (x + dx, y0, lid), (x + dx, y1, lid), (x + dx, y1, z1), (x + dx, y0, z0), (dx, 0, 0)
                )
            b.cbox((x - width_head, lo, lid), (x + width_head, hi, (z0 + z1) / 2))
        for y, z in (levels[0], levels[-1]):
            b['concrete'].quad_facing(
                (x - width_head, y, lid),
                (x + width_head, y, lid),
                (x + width_head, y, z),
                (x - width_head, y, z),
                (0, sign if y == outer else -sign, 0),
            )
        if b.lod == 0:
            # Access hatch and raised curb on the cable splay chamber.
            y = s + sign * 3
            b['concrete'].box((x-1.45,y-1.4,exposed_top+1.14),(x+1.45,y+1.4,exposed_top+1.40))
            b['paint'].box((x-1.26,y-1.20,exposed_top+1.40),(x+1.26,y+1.20,exposed_top+1.49),
                           col=(0.45,0.48,0.50))
            for t in (0.33, 0.66):
                xx = x + (t - 0.5) * width_head * 2
                b['paint'].box((xx - 0.12, s - 0.3, exposed_top + 1.0), (xx + 0.12, s + 2, exposed_top + 1.25))


def approach_grades(layout, half, tower_road):
    """Shortest piecewise-linear vertical profile over the DEM, between the fixed tower and road tie-ins.
    The upper hull bridges intervening hollows without copying the DEM's individual bumps into the road.
    """
    terrain = np.array(layout['ground'])
    profile = []
    for side, end in [(-1, layout['s0']), (1, layout['s1'])]:
        points = [(half, tower_road)]
        points.extend(sorted((side * s, h + 0.35) for s, h in terrain if half < side * s < abs(end)))
        points.append((abs(end), np.interp(end, *terrain.T) + 0.35))
        hull = []
        for x, y in points:
            while len(hull) >= 2:
                (a, b), (c, d) = hull[-2:]
                if (d - b) * (x - c) > (y - d) * (c - a):
                    break
                hull.pop()
            hull.append((x, y))
        profile.extend((side * s, h) for s, h in hull)
    return np.array(sorted(profile)).T
