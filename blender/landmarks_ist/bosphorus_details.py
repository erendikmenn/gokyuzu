"""Deck sections, cable hardware, tower cladding and surfaces for the three Bosphorus bridges."""

import math

import numpy as np

from bridgekit import column
from istkit import Build, V, fbm, lin, material, texture, tx
from lmkit import norm, perp_axes


class BridgeBuild(Build):
    """Keep bridge materials local. Crossed ribbons use edge normals for the game's rope widening."""

    def __init__(self, key, name, lod, phone=False):
        super().__init__(key, name, lod)
        self.phone = phone
        self.M = self.M.copy()
        self.ribbon_normals = []
        if lod >= 2:
            self.M['cable'] = material('bos_far_wire', color=lin('#9fa8ac'), rough=0.68)
            self.M['tower'] = material(f'bs_{key}_far_tower_bridgeled', color=lin('#ddd6c9' if key == 'yss' else '#d2cfc7'))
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
            albedo, _, _ = tx.concrete_textures(tag + '_form', base=(0.88, 0.85, 0.79), size=panel, boards=0.72)
            self.M['tower'] = material(tag + '_tower_bridgeled', albedo=albedo, rough=0.92, spec=0.18,
                                       emissive=lin('#cabda8'), emissive_strength=0.10)
        else:
            color = '#d4d1c8' if key == 'bogazici' else '#cccac4'
            albedo, _, normal = tx.paint_textures(base=color, name=tag + '_plate', size=panel, seams=True)
            self.M['tower'] = material(tag + '_tower_bridgeled', albedo=albedo, rough=0.74,
                                       normal=normal if lod == 0 and not phone else None, normal_strength=0.35)
        self.M['cable'] = material(tag + '_main_cable', color=lin('#c8c9c3' if key == 'yss' else '#c8ccc8'),
                                   rough=0.76, spec=0.19, emissive=lin('#c8ccc8'), emissive_strength=0.11)
        self.M['ribbon'] = material(
            tag + '_suspender_cable',
            color=lin('#cbd0ce' if key == 'yss' else '#a6aeae'),
            rough=0.96, spec=0.08,
            # Soft sky fill on the white HDPE sleeve; night mode supplies its own dim colour.
            emissive=lin('#d8dce0') if key == 'yss' else None, emissive_strength=0.09,
            double_sided=True,
            # In the photo-matched LOD1 view most of a white sleeve already fits inside one pixel.
            alpha=(0.54 if lod == 0 else 0.68) if key == 'yss' else (0.43 if lod == 0 else 0.34),
            blend=True,
        )
        if key in ('fsm', 'yss'):
            self.M['edge'] = material(tag + '_edge_bridgeled', color=lin('#939798'), rough=0.8)
        if key == 'bogazici' and lod == 0:
            self.M['rail'] = material(tag + '_pedestrian_clip', albedo=pedestrian_railing(), alpha_img=True,
                                      alpha_clip=0.5, double_sided=True, rough=0.77)
        if key == 'yss':
            self.M['shore'] = material(tag + '_shore', albedo=armour_stone(256 if lod == 0 else 128),
                                       rough=0.99, spec=0.12)
            satin, _, _ = tx.paint_textures(base='#CDCFCC', name=tag + '_saddle', size=panel, seams=True)
            self.M['crown'] = material(tag + '_cap_tower_bridgeled', albedo=satin, rough=0.56, metal=0.16)
            self.M['rail'] = material(
                tag + '_windscreen_clip', albedo=windscreen_texture(256), alpha_img=True, double_sided=True, rough=0.48
            )
            self.M['track'] = material(tag + '_track', albedo=track_texture(panel), rough=0.9)

    def objects(self, prefix):
        if self.lod < 2 and self.lid != 'yss':
            # Rain deposits at the base and under splices; vary each face/course over the full tower.
            tower = self['tower']
            for i, (x, s, z) in enumerate(tower.v):
                t = np.clip((z - (62.9 if self.lid == 'fsm' else 2.0)) / 40, 0, 1)
                shade = 0.81 + 0.15 * t + 0.035 * math.sin(0.083*z + 0.73*x + 0.31*s)
                tower.col[i] = tuple(c * shade for c in tower.col[i])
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
        if 'yss' in tag:
            # Cool neutral aggregate compensates the warm evening sun on the exposed deck.
            aggregate = np.stack((asphalt * 1.18, asphalt * 1.29, asphalt * 1.39), axis=-1)
            return np.where((value > 0.5)[..., None], value[..., None], aggregate)
        return np.stack((value * 0.98, value, value * 1.02), axis=-1)

    return texture(tag + '_asphalt', pixels)


def armour_stone(size):
    """Angular limestone with dark interstices and broken faces, tiled over eight metres."""
    def pixels():
        cells = 9
        rng = np.random.default_rng(73)
        seeds = rng.uniform(0.12, 0.88, (cells, cells, 2))
        shades = rng.uniform(0.40, 0.61, (cells, cells))
        y, x = np.mgrid[:size, :size] * (cells / size)
        # Weathered edges interrupt the straight borders between neighbouring stones.
        x += 0.10 * fbm(size, size, 81, 3, 16)
        y += 0.10 * fbm(size, size, 82, 3, 16)
        ix, iy = np.floor(x).astype(int), np.floor(y).astype(int)
        nearest, second = np.full_like(x, np.inf), np.full_like(x, np.inf)
        face = np.zeros_like(x)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                row, col = (iy + dy) % cells, (ix + dx) % cells
                u = ix + dx + seeds[row, col, 0] - x
                v = iy + dy + seeds[row, col, 1] - y
                distance = u*u + v*v
                second = np.minimum(second, np.maximum(nearest, distance))
                face = np.where(distance < nearest, shades[row, col] + 0.09*u - 0.07*v, face)
                nearest = np.minimum(nearest, distance)
        edge = np.clip((second-nearest)*8, 0, 1)
        rock = face * (0.56 + 0.44*edge) + 0.035*fbm(size, size, 83, 3, 48)
        return np.stack((rock*1.04, rock, rock*0.94), axis=-1)

    return texture(f'bs_armour_stone_{size}', pixels)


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
        b[key].tube([foot, foot + direction * length], radius, sides=5 if b.phone else 8, ts=1.2)


def pedestrian_railing():
    """One 2.05 m steel bay. The alpha mask leaves the view through the pickets open."""
    def pixels():
        y, x = np.mgrid[:256, :256] / 256
        metal = (x < 0.028) | ((x * 12 % 1) < 0.105) | (y < 0.034) | (abs(y - 0.89) < 0.011)
        color = np.broadcast_to([0.46, 0.50, 0.52], (256, 256, 3))
        return np.dstack((color, metal))

    return texture('bs_pedestrian_steel', pixels, 'png', alpha=True)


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
    viaduct = int(np.argmin(abs(p.s + 537))) if b.lid == 'bogazici' else 0
    for side in (-1, 1):

        def strip(key, x0, x1, z0, z1, **opts):
            p.strip(b[key], x0 * side, x1 * side, z0, z1, flip=side < 0, **opts)

        strip('road', inner, inner + width, 0, 0, uv='road', ts=48)
        for a, c in [(inner + width, road_edge), (0 if not yss else 6.75, inner)]:
            if c > a:
                strip('concrete', a, c, 0, 0, col=(0.32, 0.33, 0.34))
        strip('concrete', road_edge, wh - 0.32, 0.15, 0.15)
        nose = 'edge' if b.lod < 2 and b.lid in ('fsm', 'yss') else 'paint'
        strip(nose, wh - 0.32, wh, 0.15, -0.38)
        strip(nose, wh, wh - 0.32, -0.38, -0.65)
        shoulder = wh - 0.32
        if b.lid == 'fsm':
            shoulder = 16.9  # 33.8 m steel box beneath the two 2.8 m cantilever walks.
            strip('paint', wh - 0.32, shoulder, -0.65, -0.65, col=(0.57, 0.60, 0.62))
        strip('paint', shoulder, deck.bot_half, -0.65, deck.dz_top - deck.depth,
              col=(0.70, 0.73, 0.75), i0=viaduct)
        if b.lod < 2:
            guardrail(b, p, side * road_edge)
            if yss:
                shaped_barrier(b, p, side * 7.1, h=1.08)
        if b.lod == 0:
            p.rail(b['rail'], side * (wh - 0.38), 0.15, railing_height(b.lid), ts=2.05)
    p.strip(b['paint'], deck.bot_half, -deck.bot_half, deck.dz_top - deck.depth,
            col=(0.69, 0.72, 0.74), ts=7, i0=viaduct)
    if viaduct:
        # Ortaköy composite plate deck. Two box girders leave daylight between their webs.
        p.strip(b['concrete'], wh-0.32, -wh+0.32, -0.23, i1=viaduct)
        for x in (-7, 7):
            # Baş et al., Fig. 3: 3.00 × 3.87 m steel box, 4.20 m overall depth.
            for a, c, za, zc in [(1.5, 1.5, -0.33, -4.2), (1.5,-1.5,-4.2,-4.2),
                                  (-1.5,-1.5,-4.2,-0.33), (-1.5,1.5,-0.33,-0.33)]:
                p.strip(b['paint'], x+a, x+c, za, zc, i1=viaduct)
            if b.lod < 2:
                # The bottom flanges cast a continuous lip along both outer webs.
                for side in (-1, 1):
                    web, lip = x + side*1.5, x + side*1.66
                    p.strip(b['paint'], lip, web, -4.2, flip=side<0, i1=viaduct, col=(0.57, 0.59, 0.59))
                    p.strip(b['paint'], lip, lip, -4.08, -4.2, flip=side<0, i1=viaduct)
                    p.strip(b['paint'], web, lip, -4.08, flip=side<0, i1=viaduct)
            for dx in (-1.5, 1.5):
                p.strip(b['concrete'], x+dx, x+dx, -0.23, -0.33, flip=dx < 0, i1=viaduct)
        if b.lod < 2:
            for s in np.arange(-540, p.s[0], -3 if b.lod == 0 else -12):
                z = deck.top(s)-0.23
                b['paint'].box((-wh+0.5,s-0.08,z-0.7),(wh-0.5,s+0.08,z))
                b['paint'].box((-wh+0.5,s-0.22,z-0.77),(wh-0.5,s+0.22,z-0.7))
                b.cbox((-wh+0.5,s-0.22,z-0.77),(wh-0.5,s+0.22,z))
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
        for s in np.arange(p.s[viaduct] + 12, p.s[-1], 24 if yss else 17.9):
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
            p.strip(b['paint'], x + 0.12, x - 0.12, deck.dz_top - deck.depth - 0.10, ts=3.0, i0=viaduct)


def railing_height(key):
    return 2.95 if key == 'yss' else 1.48


def deck_collision(b, deck, grade_breaks):
    """Longitudinal boxes follow the crest. Separate thin bands follow the sloping wing edges."""
    if not b.meta:
        return
    wh, bh = deck.walk_half, deck.bot_half
    stations = np.linspace(deck.path.s[0], deck.path.s[-1], 1 + int(np.ceil(deck.path.length / 18)))
    stations = np.unique(np.round(np.concatenate((stations, grade_breaks)), 7))
    for a, c in zip(stations[:-1], stations[1:]):
        s = (a + c) / 2
        za, zc = deck.top(a), deck.top(c)
        z = (za + zc) / 2
        grade = (zc - za) / (c - a)
        bottom = z + deck.dz_top - deck.depth

        def slab(x, width, lo, hi):
            # Metadata centres and half extents round separately to millimetres.
            b.meta.obox((x, s, (lo + hi) / 2), (0, 1), width / 2, (c - a) / 2 + 0.001,
                        (hi - lo) / 2, b.name, grade)

        viaduct = b.lid == 'bogazici' and s < -537
        if viaduct:
            slab(0, wh*2, z-0.23, z)
            for x in (-7, 7):
                slab(x, 3.0, z-4.2, z)
        else:
            slab(0, bh * 2, bottom, z)
        barrier = 2.5 if b.lid == 'yss' else 2.7 if b.lid == 'bogazici' else 2.8
        median = (-7.1, 7.1) if b.lid == 'yss' else (0,)
        for x in median:
            slab(x, 0.4, z, z + (1.08 if b.lid == 'yss' else 0.82))
        for side in (-1, 1):
            slab(side * (wh - barrier), 0.30, z, z + 0.82)
            slab(side * (wh - 0.38), 0.11, z + 0.15, z + railing_height(b.lid))
        if viaduct:
            continue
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
        tower = b['tower']
        first_face = len(tower.uv)
        column(
            tower,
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
        if b.lod < 2:
            # Different panels expose different parts of the painted sheet and rain streaks.
            for face in range(first_face, len(tower.uv)):
                phase = a * 0.37 + x * 0.21 + s * 0.17 + face - first_face
                du, dv = 0.43 * math.cos(phase), 0.39 * math.sin(phase)
                tower.uv[face] = [(u + du, v + dv) for u, v in tower.uv[face]]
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
            if not b.phone:
                for sx in (-1, 1):
                    for fy in (-0.30, 0.30):
                        xx, yy = x + sx*w/2, s + depth*fy
                        tower.box((xx-0.12, yy-0.28, a+0.25), (xx+0.12, yy+0.28, a+1.32),
                                  col=(0.70,0.74,0.76))
                        for h in (0.40, 1.10):
                            tower.tube([V(xx,yy,a+h),V(xx+sx*0.17,yy,a+h)], 0.10, sides=6, closed_ends=True)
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
    """Continuous armour stone over the surveyed bank, from the submerged toe to the tower."""
    if b.lod == 3:
        return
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
    # Heights across the upper bank, sampled on the game's L8 triangles at 20 m stations.
    survey_x = [-56, -38, -18, 0, 18, 38, 56]
    survey_s = [648, 660, 680, 700, 709]
    survey = np.array([
        [2.85]*7, [7.3,3.5,2.0,1.2,0.8,0.8,0.8], [19.7,14.8,14.1,9.3,5.4,3.0,3.8],
        [23.9,26.4,26.2,20.9,16.3,15.7,16.9], [24.0,29.9,30.0,26.4,22.8,22.3,23.3],
    ] if west else [
        [2.35]*7, [0.0,1.9,2.5,2.3,1.1,0.8,0.8], [5.5,7.6,9.4,9.2,6.7,3.7,2.1],
        [10.9,15.8,18.8,19.0,16.7,13.2,9.5], [13.3,20.0,23.5,24.0,22.1,18.4,13.7],
    ])
    rng = np.random.default_rng(300 if west else 301)
    spacing = 5.5 if b.phone else (3.4, 8.0, 18.0)[b.lod]
    count = 17 if b.phone else (29, 12, 5)[b.lod]
    stations = np.linspace(rows[0, 0], survey_s[-1], int(np.ceil((survey_s[-1]-rows[0,0])/spacing))+1)
    previous = None
    rock = b['shore' if b.lod < 2 else 'concrete']
    for s in stations:
        left, right, high = [np.interp(s, rows[:, 0], col) for col in rows[:, 1:].T]
        points = []
        for j, u in enumerate(np.linspace(0, 1, count + 1)):
            x = left + (right - left) * u
            if 0 < j < count:
                x += rng.uniform(-0.29, 0.29) * (right - left) / count
            else:
                x += 1.7 * np.sin(s*0.17 + j) + 0.9 * np.cos(s*0.11)
            st = s + rng.uniform(-0.23, 0.23) * spacing
            edge = min(1, min(u, 1 - u) * 13)
            if st >= 648:
                heights = [np.interp(st, survey_s, col) for col in survey.T]
                h = np.interp(x, survey_x, heights)
                # Turn the stonework into the bank at all three landward margins.
                transition = min(1, (st-648)/12)
                h += edge*transition*0.72 - 1.4*(1-edge) - 1.4*max(0, (st-704)/5)
                h -= (1-edge)*(1-transition)*(high-0.7)
            else:
                h = -0.7 + (high+0.7)*edge
            points.append(V(x, np.sign(sc)*st, h + edge*rng.uniform(-0.15, 0.15)))
        if previous is not None:
            for j in range(count):
                a, c = previous[j:j+2]
                d, e = points[j:j+2]
                mid = (a+c+d+e)/4
                mid[2] += rng.uniform(0.06, 0.23)
                tone = 0.82 + rng.uniform(-0.035, 0.035) + 0.08*math.sin(mid[0]*0.11+mid[1]*0.07)
                if b.lod == 2:
                    tone *= 0.20
                for p, q in ((a,c),(c,e),(e,d),(d,a)):
                    uv = [(v[0]/8, (v[1] + 0.4*v[2])/8) for v in (p, q, mid)]
                    rock.tri_facing(p, q, mid, (0,0,1), uv=uv, col=(tone, tone*0.97, tone*0.91))
            if b.meta:
                # Low flats share a central collider. Use shorter cross-slope sections on the hillside.
                stride = 5 if s >= 648 else count-2
                cuts = [0, *range(1, count-1, stride), count-1, count]
                for j, k in zip(cuts, cuts[1:]):
                    a, c, d, e = previous[j], previous[k], points[j], points[k]
                    low_x, high_x = (a[0]+d[0])/2, (c[0]+e[0])/2
                    low_y, high_y = sorted(((a[1]+c[1])/2, (d[1]+e[1])/2))
                    top = np.mean([p[2] for p in previous[j:k+1]+points[j:k+1]]) + 0.18
                    b.cbox((low_x,low_y,-1.8), (high_x,high_y,top))
        previous = points


def guardrail(b, path, x, double=False):
    """Pressed W rail and galvanized I-posts; an open medium strip separates the carriageways."""
    strips = [(0.09, 0.48), (0.19, 0.55), (0.12, 0.64), (0.19, 0.73), (0.09, 0.80)]
    for side in (-1, 1) if double else (-1 if x > 0 else 1,):
        for (d0, h0), (d1, h1) in zip(strips[:-1], strips[1:]):
            path.strip(b['paint'], x + side * d0, x + side * d1, h0, h1, flip=side > 0, ts=4.0)
        path.strip(b['paint'], x + side * 0.15, x + side * 0.15, 0.82, 0.70, flip=side < 0, ts=4.0)
    if b.lod == 0:
        for s in np.arange(path.s[0] + 1.5, path.s[-1], 6.0 if b.phone else 3.0):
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


def anchorage(b, s, ground, cable_x, entry_heights, plan, survey=None):
    """KGM block footprint with the buried mass below the approach and a separate splay chamber per cable."""
    length, width = plan
    sign = -1 if s < 0 else 1
    inner, outer = s - sign * 5, s + sign * (length - 5)
    a, c = sorted((inner, outer))
    lid = min(ground(t) for t in (a, (a + c) / 2, c)) - 0.75
    if survey:
        lid = min(min(ends) for ends in survey) - 2.0
    b['concrete'].box((-width / 2, a, lid - 22), (width / 2, c, lid), faces='xXyYZ')
    b.cbox((-width / 2, a, lid - 22), (width / 2, c, lid))
    for i, side in enumerate((-1, 1)):
        x = side * cable_x
        exposed_top = entry_heights[i]
        tail = survey[i][1] if survey else ground(outer)
        width_head = 3.5 if length < 40 else 4.3
        if b.lid == 'fsm':
            # Exposed headwall of each splay chamber, above the buried gravity block.
            # Keep the road between the two heads clear. Wing dimensions are estimates.
            wx = side*(width/2-2.4)
            y = inner + sign*5
            high = exposed_top - 1.1
            column(b['concrete'], (wx,y,0), 4.8, 10, lid, high, w_top=3.8, chamfer=0.55)
            b.cbox((wx-2.1,y-5,lid),(wx+2.1,y+5,high))
            if b.lod == 0:
                b['concrete'].box((wx-2.1,y-5.1,high),(wx+2.1,y+5.1,high+0.25))
                # Bolted steel collar around the backstay's entry into the chamber.
                dz = (164 - exposed_top) / 210
                entry = V(x, s-sign*1.1/(dz+0.02), exposed_top+1.05)
                b['paint'].tube([entry,entry+V(0,-sign*1.3,dz*1.3)], 0.61, sides=10)
        levels = [
            (inner, exposed_top + 0.95),
            (s + sign * 4, exposed_top + 1.15),
            (s + sign * (length - 11), tail + (0.75 if survey else 1.7)),
            (outer, tail + 0.6),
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


def approach_pier(b, s, feet, soffit):
    """Paired concrete shafts carrying a transverse cap and two steel bearings."""
    concrete = b['concrete']
    # The final western bent is already partly in the rising bank.
    cap_top = soffit - 0.26
    cap_base = cap_top - min(1.65, (cap_top - max(feet)) * 0.65)
    column(concrete, (0, s, 0), 17.2, 3.5, cap_base, cap_top, w_top=19.2, d_top=4.1,
           col=(0.82, 0.81, 0.77))
    concrete.quad((-8.6,s-1.75,cap_base), (-8.6,s+1.75,cap_base),
                  (8.6,s+1.75,cap_base), (8.6,s-1.75,cap_base), col=(0.66,0.66,0.64))
    b.cbox((-8.6, s-1.75, cap_base), (8.6, s+1.75, cap_top))
    for side in (-1, 1):
        b.cbox((side*9.1-0.5, s-1.85, (cap_base+cap_top)/2), (side*9.1+0.5, s+1.85, cap_top))
    for x, g in zip((-7, 7), feet):
        anchor = (x, g, -s)
        concrete.anchor = anchor
        if b.meta:
            b.meta.anchor = anchor
        column(concrete, (x, s, 0), 3.7, 4.4, g-1.1, g+0.28, chamfer=0.14)
        b.cbox((x-1.85, s-2.2, g-1.1), (x+1.85, s+2.2, g+0.28))
        concrete.anchor = None
        if b.meta:
            b.meta.anchor = None
        start = len(concrete.v)
        column(concrete, (x, s, 0), 3.0, 3.6, g, cap_base, chamfer=0.12)
        # Stretch only the bottom course when the terrain LOD changes. The head stays on its bearing.
        for i in range(start, len(concrete.v)):
            if concrete.v[i][2] == g:
                concrete.anc[i] = anchor
        # The shaft's buried continuation covers the runtime anchorShift range.
        b.cbox((x-1.5, s-1.8, g-40), (x+1.5, s+1.8, cap_base))
        b['paint'].box((x-1.35, s-0.95, cap_top), (x+1.35, s+0.95, soffit), col=(0.42, 0.44, 0.43))
        b.cbox((x-1.35, s-0.95, cap_top), (x+1.35, s+0.95, soffit))


def approach_abutment(b, end, half_width, road, survey):
    """Narrow bearing wall across the slope, with two tapered six-metre return walls."""
    direction = np.sign(end)
    left, centre, right, left_tip, right_tip = survey
    concrete = b['concrete']
    seat = road - 0.24
    # Follow the transverse ground line. The narrow seat supports the final road joint.
    for x0, x1, g0, g1 in [(-half_width, 0, left, centre), (0, half_width, centre, right)]:
        near, far = end - direction*0.7, end + direction*0.7
        for y, normal in [(near, -direction), (far, direction)]:
            concrete.quad_facing((x0,y,g0-0.6),(x1,y,g1-0.6),(x1,y,seat),(x0,y,seat),(0,normal,0))
        concrete.quad_facing((x0,near,seat),(x1,near,seat),(x1,far,seat),(x0,far,seat),(0,0,1))
        b.cbox((x0,min(near,far),min(g0,g1)-0.6),(x1,max(near,far),seat))
    for side, ground, tip in [(-1,left,left_tip),(1,right,right_tip)]:
        x = side * (half_width - 0.4)
        a, c = end + direction*0.7, end + direction*6
        h1 = min(seat, tip+0.25)
        for dx in (-0.4, 0.4):
            concrete.quad_facing((x+dx,a,ground-0.6),(x+dx,c,tip-0.6),(x+dx,c,h1),(x+dx,a,seat),(dx,0,0))
        concrete.quad_facing((x-0.4,a,seat),(x+0.4,a,seat),(x+0.4,c,h1),(x-0.4,c,h1),(0,0,1))
        concrete.quad_facing((x-0.4,c,tip-0.6),(x+0.4,c,tip-0.6),(x+0.4,c,h1),(x-0.4,c,h1),(0,direction,0))
        concrete.quad_facing((side*half_width,end-direction*0.7,ground-0.6),(side*half_width,a,ground-0.6),
                             (side*half_width,a,seat),(side*half_width,end-direction*0.7,seat),(side,0,0))
        for i in range(6):
            y0, y1 = a+(c-a)*i/6, a+(c-a)*(i+1)/6
            b.cbox((x-0.4,min(y0,y1),min(ground,tip)-0.6),(x+0.4,max(y0,y1),seat+(h1-seat)*(i+0.5)/6))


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
