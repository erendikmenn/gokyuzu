"""Deck sections, cable hardware, tower cladding and surfaces for the three Bosphorus bridges."""

import numpy as np

from bridgekit import column
from istkit import Build, V, lin, material, texture, tx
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
            albedo=tx.road_texture(
                tag, lanes=n, width=width, w=size, h=size, median=False, edge_inset=0.12, base_v=0.17
            ),
        )
        panel = 512 if lod == 0 else 128
        if key == 'yss':
            albedo, _, _ = tx.concrete_textures(tag + '_form', base=(0.77, 0.75, 0.71), size=panel, boards=0.72)
        else:
            color = '#DCDFDD' if key == 'bogazici' else '#C3C8C8'
            albedo, _, _ = tx.paint_textures(base=color, name=tag + '_plate', size=panel, seams=True)
        self.M['tower'] = material(tag + '_tower_bridgeled', albedo=albedo, rough=0.69)
        self.M['ribbon'] = material(
            tag + '_suspender_cable',
            color=lin('#B8C0C2'),
            rough=0.77,
            double_sided=True,
            alpha=0.80 if lod == 0 else 0.48,
            blend=True,
        )
        if key == 'yss':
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

        strip('road', inner, inner + width, 0, 0, uv='road', ts=12.192)
        for a, c in [(inner + width, road_edge), (0 if not yss else 6.75, inner)]:
            if c > a:
                strip('concrete', a, c, 0, 0, col=(0.32, 0.33, 0.34))
        strip('concrete', road_edge, wh - 0.32, 0.15, 0.15)
        strip('paint', wh - 0.32, wh, 0.15, -0.38)
        strip('paint', wh, wh - 0.32, -0.38, -0.65)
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
        # Transverse joints in the welded box units and inspection stringers on the soffit.
        for s in np.arange(p.s[0] + 12, p.s[-1], 24 if yss else 17.9):
            z = deck.bottom(s)
            b['paint'].box(
                (-deck.bot_half, s - 0.08, z - 0.09), (deck.bot_half, s + 0.08, z + 0.015), col=(0.54, 0.57, 0.59)
            )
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
    b[mat].box((-x, s - d, z0), (x, s + d, z1))
    b.cbox((-x, s - d, z0), (x, s + d, z1))
    if b.lod < 2:
        for z in [z0, z1 - 0.16]:
            b[mat].box((-x, s - d - 0.18, z), (x, s + d + 0.18, z + 0.16))
    if b.lod == 0:
        for xx in np.linspace(-x + 1, x - 1, 9):
            for side in (-1, 1):
                y = s + side * d
                b[mat].box((xx - 0.11, y - 0.14, z0 + 0.1), (xx + 0.11, y + 0.14, z1 - 0.1), col=(0.84, 0.87, 0.89))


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
    if b.lod < 2:
        # Saddle lid has a shallow crown and overhanging drip lips.
        for dy, height in [(-2.8, 0.8), (0, 1.45), (2.8, 0.8)]:
            column(b['tower'], (x, s + dy, 0), widths[1] + 0.55, 3, top - 0.1, top + height, chamfer=0.45)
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
