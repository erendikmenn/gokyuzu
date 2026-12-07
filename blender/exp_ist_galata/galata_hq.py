"""EXPERIMENTAL high-detail Galata Kulesi (Blender 5.2, headless, fully procedural). Not wired into the game.

Run:  timeout 900 blender -b --factory-startup -P blender/exp_ist_galata/galata_hq.py [-- --out <dir>] [--lods 0,1,2]
Out:  assets/ist/_exp/landmarks/galata_kulesi{,_lod1,_lod2}.glb (+ galata_kulesi.json, _tex/ build inputs)
      Textures are embedded as JPEG / PNG; build.sh converts them to KTX2 with tools/assets/textures.mjs.

Same frame / origin / heading as the current model (blender/landmarks_ist/monuments.py build_galata): Blender +X right,
+Y forward (= Three -Z), +Z up; z = 0 at the lowest ground under the footprint, foundations to -6 m.
Figures (CONTRACTS-IST.md §6.L): roof tip 62.59 m, finial 66.9 m, Ø16.45 m, gallery 51.65 m, roof 10.94 m.

Masonry shaft with a 96 × 1 m grid (large-scale weathering in vertex colours), window / door openings cut with exact
booleans (reveals in dressed stone, glass / door at the back), stone surrounds, string courses, corbel ring with
arches, balcony slab with iron railing (posts + rails as geometry, balusters alpha-clipped), glazed top floor,
belled lead cone, finial. Materials follow the İstanbul kit's runtime naming (src/world-sf/landmarks.js):
`*_emit` = night-scaled emission (floodlit stone, lit windows), `*_clip` = alpha-tested double-sided.
"""
import json
import math
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import galata_tex as T  # noqa: E402

REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(REPO, 'assets', 'ist', '_exp', 'landmarks')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(name, default):
    return ARGS[ARGS.index(name) + 1] if name in ARGS else default


OUT = os.path.abspath(arg('--out', OUT))
TEX = os.path.join(OUT, '_tex')
LODS = [int(x) for x in arg('--lods', '0,1,2').split(',')]
LID = 'galata_kulesi'
URL = 'assets/ist/_exp/landmarks/'
TAU = 2 * math.pi

# ------------------------------------------------------------------------------------------------ dimensions
R = 16.45 / 2            # shaft radius 8.225
Z_UP0 = 44.0             # cornice under the upper (arched-window) storey
Z_CORB = 50.0            # corbel ring springs
Z_GAL = 51.65            # gallery (balcony) floor
Z_TOPW = 54.45           # top-floor wall head / eave
Z_TIP = 62.59            # roof tip
Z_ALEM = 66.9            # finial top
R_BAL = R + 1.40         # balcony outer edge
R_TOP = R - 0.60         # top-floor wall (set back behind the balcony: ≈2 m walkway)


def lin(hexstr):
    c = T.srgb(hexstr)
    return tuple(float(x) for x in np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4))


# ------------------------------------------------------------------------------------------------ mesh accumulator
class G:
    """Polygons with a material key per face."""

    def __init__(self):
        self.v, self.f, self.m = [], [], []

    def add(self, pts, key):
        i0 = len(self.v)
        self.v.extend([tuple(map(float, p)) for p in pts])
        self.f.append(tuple(range(i0, i0 + len(pts))))
        self.m.append(key)

    def grid(self, rows, key, closed=True, flip=False):
        """rows: list of point rings (same length); quads between consecutive rings (shared vertices)."""
        n = len(rows[0])
        i0 = len(self.v)
        for rw in rows:
            self.v.extend([tuple(map(float, p)) for p in rw])
        for j in range(len(rows) - 1):
            for i in range(n if closed else n - 1):
                a, b = i0 + j * n + i, i0 + j * n + (i + 1) % n
                c, d = b + n, a + n
                self.f.append((a, d, c, b) if flip else (a, b, c, d))
                self.m.append(key)
        return i0

    def lathe(self, prof, n, key, a0=0.0, cap_top=False, cap_bottom=False):
        """Surface of revolution of profile [(r, z)…] bottom → top, outward normals."""
        rows = [[(r * math.cos(a0 + TAU * i / n), r * math.sin(a0 + TAU * i / n), z) for i in range(n)] for r, z in prof]
        self.grid(rows, key)
        if cap_bottom and prof[0][0] > 0:
            self.add(rows[0][::-1], key)
        if cap_top and prof[-1][0] > 0:
            self.add(rows[-1], key)

    def box(self, c, ax, ay, az, hx, hy, hz, key, faces='xXyYzZ'):
        c, ax, ay, az = map(np.asarray, (c, ax, ay, az))
        P = lambda sx, sy, sz: c + ax * sx * hx + ay * sy * hy + az * sz * hz
        if 'X' in faces:
            self.add([P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), P(1, -1, 1)], key)
        if 'x' in faces:
            self.add([P(-1, 1, -1), P(-1, -1, -1), P(-1, -1, 1), P(-1, 1, 1)], key)
        if 'Y' in faces:
            self.add([P(1, 1, -1), P(-1, 1, -1), P(-1, 1, 1), P(1, 1, 1)], key)
        if 'y' in faces:
            self.add([P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1)], key)
        if 'Z' in faces:
            self.add([P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1)], key)
        if 'z' in faces:
            self.add([P(-1, 1, -1), P(1, 1, -1), P(1, -1, -1), P(-1, -1, -1)], key)

    def merge(self, o):
        i0 = len(self.v)
        self.v += o.v
        self.f += [tuple(i + i0 for i in f) for f in o.f]
        self.m += o.m

    def tris(self):
        return sum(len(f) - 2 for f in self.f)

    def to_object(self, name, M):
        keys = sorted(set(self.m))
        me = bpy.data.meshes.new(name)
        me.from_pydata(self.v, [], self.f)
        for k in keys:
            me.materials.append(M[k])
        me.polygons.foreach_set('material_index', [keys.index(k) for k in self.m])
        me.validate()
        me.update()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


def frame(phi):
    """Tangent frame on the shaft at angle phi: outward n, horizontal tangent t (counter-clockwise), up."""
    n = np.array([math.cos(phi), math.sin(phi), 0.0])
    t = np.array([-math.sin(phi), math.cos(phi), 0.0])
    return n, t, np.array([0.0, 0.0, 1.0])


def arch_outline(w, z0, zs, seg=8, pointed=0.0):
    """Opening outline (s, z) CCW seen from outside: sill z0, springing zs, semicircular (or slightly pointed) head."""
    h = w / 2
    pts = [(-h, z0), (h, z0), (h, zs)]
    for k in range(1, seg):
        a = math.pi * k / seg
        s, z = h * math.cos(a), h * math.sin(a) * (1 + pointed)
        pts.append((s, zs + z))
    pts.append((-h, zs))
    return pts


def offset_outline(pts, d):
    """Offset of an arch outline outwards by d (jambs / sill move by d, the head grows by d)."""
    out = []
    zs = pts[2][1]
    for s, z in pts:
        if z > zs + 1e-6:
            # point on the arch: radial from the springing centre
            ln = math.hypot(s, z - zs)
            out.append((s * (ln + d) / ln, zs + (z - zs) * (ln + d) / ln))
        else:
            out.append((s + math.copysign(d, s), z - d if z < zs - 1e-6 else z))
    return out


def place(phi, rr, pts2, depth=0.0):
    n, t, _ = frame(phi)
    o = n * (rr + depth)
    return [o + t * s + np.array([0, 0, z]) for s, z in pts2]


def cutter(g, phi, rr, outline, depth, back_key, side_key='trim', out=0.6):
    """Closed prism through the wall at angle phi: outline from rr+out (outside) to rr-depth; back face = back_key."""
    front = place(phi, rr, outline, out)
    back = place(phi, rr, outline, -depth)
    n = len(outline)
    g.add(front, side_key)                                   # outward-facing cap (removed by the boolean)
    g.add(back[::-1], back_key)                              # inner cap -> becomes the visible glass / door
    for i in range(n):
        j = (i + 1) % n
        g.add([back[i], back[j], front[j], front[i]], side_key)


def surround(g, phi, rr, outline, band, proj, key='trim', sill=True, sink=0.12):
    """Stone frame around an opening: flat band of width `band` standing `proj` proud of the wall (tangent plane)."""
    inner = [outline[1]] + outline[2:] + [outline[0]]        # right sill → right jamb → head → left jamb → left sill
    outer = offset_outline(inner, band)
    if not sill:
        inner, outer = inner[1:-1], outer[1:-1]
    fi, fo = place(phi, rr, inner, proj), place(phi, rr, outer, proj)
    bo = place(phi, rr, outer, -sink)
    for i in range(len(inner) - 1):
        g.add([fi[i], fo[i], fo[i + 1], fi[i + 1]], key)     # face
        g.add([fo[i], bo[i], bo[i + 1], fo[i + 1]], key)     # outer side
    bi = place(phi, rr, inner, -sink)
    for i in range(len(inner) - 1):                          # inner side (visible in the reveal's front lip)
        g.add([fi[i + 1], bi[i + 1], bi[i], fi[i]], key)
    if sill:                                                 # ends of the band at the sill
        g.add([fi[0], bi[0], bo[0], fo[0]], key)
        g.add([fo[-1], bo[-1], bi[-1], fi[-1]], key)


# ------------------------------------------------------------------------------------------------ materials
def save_img(name, arr, kind):
    """Write a texture under _tex (albedo JPEG q95, data / RGBA PNG) and load it as a Blender image."""
    os.makedirs(TEX, exist_ok=True)
    ext = 'jpg' if kind == 'color' else 'png'
    path = os.path.join(TEX, f'{name}.{ext}')
    h, w = arr.shape[:2]
    a = arr if arr.shape[2] == 4 else np.concatenate([arr, np.ones((h, w, 1), np.float32)], 2)
    img = bpy.data.images.new(name, w, h, alpha=arr.shape[2] == 4)
    img.pixels.foreach_set(np.ascontiguousarray(np.flipud(np.clip(a, 0, 1))).astype(np.float32).ravel())
    img.filepath_raw = path
    img.file_format = 'JPEG' if ext == 'jpg' else 'PNG'
    if ext == 'jpg':
        bpy.context.scene.render.image_settings.quality = 95
    img.save()
    img.source = 'FILE'
    img.filepath = path
    img.reload()
    img.colorspace_settings.name = 'sRGB' if kind in ('color', 'rgba') else 'Non-Color'
    return img


def gltf_output_group():
    ng = bpy.data.node_groups.get('glTF Material Output')
    if ng:
        return ng
    ng = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
    ng.interface.new_socket(name='Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    ng.nodes.new('NodeGroupInput')
    return ng


def material(name, color=(0.8, 0.8, 0.8), rough=0.8, metal=0.0, albedo=None, normal=None, orm=None, normal_strength=1.0,
             emissive=None, emissive_img=None, emissive_strength=1.0, alpha_img=False, double_sided=False,
             metal_from_orm=False):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*color, 1.0)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal

    def tex(img, y):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = img
        t.location = (-700, y)
        return t
    if albedo is not None:
        t = tex(albedo, 400)
        nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
        if alpha_img:
            # glTF MASK: the exporter recognises alpha → Math(Greater Than, 0.5) → BSDF Alpha
            gt = nt.nodes.new('ShaderNodeMath')
            gt.operation = 'GREATER_THAN'
            gt.inputs[1].default_value = 0.5
            nt.links.new(t.outputs['Alpha'], gt.inputs[0])
            nt.links.new(gt.outputs[0], b.inputs['Alpha'])
            try:
                m.surface_render_method = 'DITHERED'
            except Exception:
                pass
    if orm is not None:
        t = tex(orm, 0)
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        sep.location = (-400, 0)
        nt.links.new(t.outputs['Color'], sep.inputs['Color'])
        nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
        if metal_from_orm:
            nt.links.new(sep.outputs['Blue'], b.inputs['Metallic'])
        go = nt.nodes.new('ShaderNodeGroup')
        go.node_tree = gltf_output_group()
        go.location = (0, -400)
        nt.links.new(sep.outputs['Red'], go.inputs['Occlusion'])
    if normal is not None:
        t = tex(normal, -400)
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.inputs['Strength'].default_value = normal_strength
        nt.links.new(t.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    if emissive is not None:
        b.inputs['Emission Color'].default_value = (*emissive, 1.0)
        b.inputs['Emission Strength'].default_value = emissive_strength
    if emissive_img is not None:
        t = tex(emissive_img, -800)
        nt.links.new(t.outputs['Color'], b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = emissive_strength
    m.use_backface_culling = not double_sided
    return m


FLOOD = 0.28             # floodlit masonry (kit: *_emit with the albedo as emission map, night-scaled at runtime)


def make_materials(lod):
    p = f'galx{lod}_'
    if lod == 2:
        def flat(n, c, **k):
            return material(p + n, color=lin(c), **k)
        return {
            'masonry': flat('masonry_emit', '#8E8577', rough=0.9, emissive=lin('#FFD9A8'), emissive_strength=0.25),
            'trim': flat('trim_emit', '#BDB39E', rough=0.8, emissive=lin('#FFD9A8'), emissive_strength=0.25),
            'lead': flat('lead', '#6E767A', rough=0.55, metal=0.2),
            'glass': flat('glass_emit', '#2E3944', rough=0.2, emissive=lin('#FFC07A'), emissive_strength=0.6),
            'iron': flat('iron', '#2A2D2F', rough=0.5, metal=0.6),
            'alem': flat('alem', '#B89A55', rough=0.35, metal=0.9),
            'door': flat('door', '#3A2A1E', rough=0.7),
        }
    sc = 1 if lod == 0 else 4
    tx = T.galata_set(sc)
    I = {}
    for k, (a, kind) in tx.items():
        if lod > 0 and k not in ('masonry_a', 'trim_a', 'lead_a', 'glass_a', 'glass_e', 'rail'):
            continue
        if k.endswith('_n'):
            # normal maps at half the colour resolution (UASTC: 2048² would be ~4 MB of the file on its own)
            a = T.downsample(a * 2 - 1, 2)
            a = a / np.linalg.norm(a, axis=2, keepdims=True) * 0.5 + 0.5
        I[k] = save_img(f'galx{lod}_{k}', a, kind)
    full = lod == 0
    M = {
        'masonry': material(p + 'masonry_emit', albedo=I['masonry_a'], normal=I.get('masonry_n'), rough=0.9,
                            orm=I.get('masonry_orm') if full else None, normal_strength=1.0,
                            emissive_img=I['masonry_a'], emissive_strength=FLOOD),
        'trim': material(p + 'trim_emit', albedo=I['trim_a'], normal=I.get('trim_n'), orm=I.get('trim_orm'), rough=0.78,
                         emissive_img=I['trim_a'], emissive_strength=FLOOD),
        'lead': material(p + 'lead', albedo=I['lead_a'], normal=I.get('lead_n'), orm=I.get('lead_orm'), rough=0.55,
                         metal=0.25, metal_from_orm=full),
        'glass': material(p + 'glass_emit', albedo=I['glass_a'], orm=I.get('glass_orm'), rough=0.1,
                          emissive_img=I['glass_e'], emissive_strength=1.0),
        'rail': material(p + 'rail_clip', albedo=I['rail'], alpha_img=True, rough=0.5, metal=0.6, double_sided=True),
        'iron': material(p + 'iron', color=lin('#2A2D2F'), rough=0.5, metal=0.6),
        'alem': material(p + 'alem', color=lin('#B89A55'), rough=0.35, metal=0.9),
        'door': material(p + 'door', color=lin('#3A2A1E'), rough=0.7),
    }
    return M


# ------------------------------------------------------------------------------------------------ layout
def shaft_windows(seed=7):
    """Small arched openings of the stair / floors: 8 columns, spiral offset, a few omitted (seeded)."""
    r = np.random.default_rng(seed)
    out = []
    bands = [(15.3, 16.0), (30.3, 31.0)]                       # string courses (keep clear)
    for k in range(8):
        phi = math.radians(22.5 + 45 * k)
        for j in range(9):
            z0 = 5.2 + 4.3 * j + 0.54 * k
            if z0 + 2.0 > Z_UP0 - 0.6:
                continue
            if any(z0 - 0.5 < b1 and z0 + 2.3 > b0 for b0, b1 in bands):
                continue
            if r.uniform() < 0.22:
                continue
            out.append((phi, z0))
    return out


SW_W, SW_H = 0.78, 1.35          # shaft window: width, height to the springing (head r = w/2)
UP_N, UP_W, UP_Z0, UP_ZS = 16, 1.30, 45.4, 47.9      # upper storey arched windows
TOP_N, TOP_W, TOP_Z0, TOP_ZS = 16, 1.55, 52.05, 53.35  # top floor
DOOR_PHI, DOOR_W, DOOR_ZS = math.pi / 2, 2.0, 2.55      # entrance (north, +Y), sill 0.30


# ------------------------------------------------------------------------------------------------ LOD0
def build_lod0(M):
    N = 96
    parts = []

    # ---- shaft (grid for the vertex-colour weathering) + every opening through it
    sh = G()
    zs = list(np.arange(1.0, Z_GAL - 0.2, 0.9)) + [Z_GAL - 0.2]
    rows = [[(R * math.cos(TAU * i / N), R * math.sin(TAU * i / N), z) for i in range(N)] for z in zs]
    sh.grid(rows, 'masonry')
    sh.add(rows[-1], 'masonry')
    sh.add(rows[0][::-1], 'masonry')
    cut = G()
    det = G()
    wins = shaft_windows()
    for phi, z0 in wins:
        ol = arch_outline(SW_W, z0, z0 + SW_H, seg=8)
        cutter(cut, phi, R, ol, 0.95, 'glass')
        surround(det, phi, R, ol, 0.16, 0.06)
        det.box(frame(phi)[0] * (R + 0.08) + np.array([0, 0, z0 - 0.06]), frame(phi)[1], frame(phi)[0], (0, 0, 1),
                SW_W / 2 + 0.22, 0.16, 0.07, 'trim', faces='xXyYZz')     # sill
    for k in range(UP_N):
        phi = TAU * (k + 0.5) / UP_N
        ol = arch_outline(UP_W, UP_Z0, UP_ZS, seg=10)
        cutter(cut, phi, R, ol, 0.6, 'glass')
        surround(det, phi, R, ol, 0.24, 0.10)
        n, t, _ = frame(phi)
        det.box(n * (R + 0.12) + np.array([0, 0, UP_Z0 - 0.09]), t, n, (0, 0, 1), UP_W / 2 + 0.3, 0.22, 0.09, 'trim')
        # keystone
        det.box(n * (R + 0.14) + np.array([0, 0, UP_ZS + UP_W / 2 + 0.16]), t, n, (0, 0, 1), 0.13, 0.12, 0.2, 'trim',
                faces='xXyYZz')
    dol = arch_outline(DOOR_W, 0.30, DOOR_ZS, seg=12)
    cutter(cut, DOOR_PHI, R, dol, 2.2, 'door', out=1.0)
    surround(det, DOOR_PHI, R, dol, 0.45, 0.22, sill=False, sink=0.4)
    n, t, _ = frame(DOOR_PHI)
    det.box(n * (R + 0.12) + np.array([0, 0, DOOR_ZS + DOOR_W / 2 + 1.05]), t, n, (0, 0, 1), 1.0, 0.12, 0.38, 'trim')  # tablet
    for s in range(3):                                         # steps down to the plaza
        det.box(n * (R + 0.55 + 0.38 * s) + np.array([0, 0, 0.30 - 0.1 * (s + 1) - 0.4]), t, n, (0, 0, 1),
                DOOR_W / 2 + 0.7 - 0.0 * s, 0.19 + 0.0, 0.4 + 0.0, 'trim', faces='xXyYZ')
    o_sh = sh.to_object('shaft', M)
    o_cut = cut.to_object('shaft_cut', M)
    boolean(o_sh, o_cut)
    parts.append(o_sh)

    # ---- plinth (battered, dressed stone) with the door cut through
    pl = G()
    pl.lathe([(R + 0.75, -6.0), (R + 0.48, 0.0), (R + 0.45, 1.05), (R + 0.30, 1.22), (R + 0.30, 1.32), (R - 0.05, 1.5)],
             N, 'trim', cap_top=True, cap_bottom=True)
    o_pl = pl.to_object('plinth', M)
    dc = G()
    cutter(dc, DOOR_PHI, R, dol, 2.2, 'door', out=1.4)
    boolean(o_pl, dc.to_object('plinth_cut', M))
    parts.append(o_pl)

    # ---- plaza on the hill: setts sloping away, skirt down to the foundations
    pz = G()
    pz.lathe([(12.6, -3.0), (12.6, -0.14), (11.0, -0.08), (R + 0.5, 0.02)], N, 'trim')
    # ---- string courses, cornice under the upper storey
    for zc in (15.35, 30.35):
        det.lathe([(R - 0.05, zc), (R + 0.10, zc + 0.04), (R + 0.14, zc + 0.12), (R + 0.14, zc + 0.30), (R + 0.06, zc + 0.36),
                   (R - 0.05, zc + 0.40)], N, 'trim')
    det.lathe([(R - 0.05, Z_UP0 - 0.35), (R + 0.08, Z_UP0 - 0.3), (R + 0.12, Z_UP0 - 0.12), (R + 0.30, Z_UP0 + 0.05),
               (R + 0.34, Z_UP0 + 0.25), (R + 0.30, Z_UP0 + 0.32), (R - 0.05, Z_UP0 + 0.4)], N, 'trim')

    # ---- corbel ring + small arches between the corbels + balcony slab
    NC = 32
    for k in range(NC):
        phi = TAU * k / NC
        n, t, up = frame(phi)
        for s in range(4):
            reach = 0.35 + 0.33 * s
            z0 = Z_CORB + 0.38 * s
            det.box(n * (R - 0.2 + reach / 2 + 0.1) + up * (z0 + 0.19), t, n, up, 0.24 + 0.02 * s, (reach + 0.2) / 2, 0.19,
                    'trim', faces='xXYzZ')
    span_out = R_BAL - 0.12
    for k in range(NC):
        a0, a1 = TAU * k / NC, TAU * (k + 1) / NC
        # arch between corbel tops: thin curtain panel at r = span_out
        m = 10
        top, bot, top_i, bot_i = [], [], [], []
        half = (a1 - a0) / 2
        cw = 0.26 / span_out                                     # corbel half width (angle)
        for i in range(m + 1):
            a = a0 + cw + (a1 - a0 - 2 * cw) * i / m
            x = (a - (a0 + half)) / (half - cw)                  # -1 … 1
            zb = Z_CORB + 1.05 + 0.42 * math.sqrt(max(0.0, 1 - x * x))
            c, s_ = math.cos(a), math.sin(a)
            top.append((span_out * c, span_out * s_, Z_GAL - 0.25))
            bot.append((span_out * c, span_out * s_, zb))
            top_i.append(((span_out - 0.2) * c, (span_out - 0.2) * s_, Z_GAL - 0.25))
            bot_i.append(((span_out - 0.2) * c, (span_out - 0.2) * s_, zb))
        for i in range(m):
            det.add([bot[i], bot[i + 1], top[i + 1], top[i]], 'trim')
            det.add([bot_i[i + 1], bot_i[i], top_i[i], top_i[i + 1]], 'trim')
            det.add([bot_i[i], bot_i[i + 1], bot[i + 1], bot[i]], 'trim')
    det.lathe([(R - 0.1, Z_GAL - 0.25), (R_BAL - 0.05, Z_GAL - 0.25), (R_BAL + 0.05, Z_GAL - 0.18), (R_BAL + 0.05, Z_GAL - 0.04),
               (R_BAL, Z_GAL), (R_TOP, Z_GAL)], N, 'trim')

    # ---- iron railing: posts over the corbels, top / bottom rails, alpha-clipped balusters
    for k in range(NC):
        phi = TAU * k / NC
        n, t, up = frame(phi)
        det.box(n * (R_BAL - 0.12) + up * (Z_GAL + 0.55), t, n, up, 0.035, 0.035, 0.55, 'iron', faces='xXyYZ')
    for zr, hh in ((Z_GAL + 1.08, 0.035), (Z_GAL + 0.06, 0.03)):
        rr = R_BAL - 0.12
        det.lathe([(rr - 0.03, zr - hh), (rr + 0.03, zr - hh), (rr + 0.03, zr + hh), (rr - 0.03, zr + hh), (rr - 0.03, zr - hh)],
                  N, 'iron')
    rail = G()
    rail.lathe([(R_BAL - 0.12, Z_GAL + 0.04), (R_BAL - 0.12, Z_GAL + 1.08)], N, 'rail')

    # ---- top floor: set-back wall with 16 glazed arches
    tw = G()
    zr = [Z_GAL - 0.3, Z_GAL + 0.4, TOP_Z0, (TOP_Z0 + TOP_ZS) / 2, TOP_ZS, Z_TOPW - 0.4, Z_TOPW]
    rows = [[(R_TOP * math.cos(TAU * i / N), R_TOP * math.sin(TAU * i / N), z) for i in range(N)] for z in zr]
    tw.grid(rows, 'trim')
    tw.add(rows[-1], 'trim')
    tw.add(rows[0][::-1], 'trim')
    tcut = G()
    for k in range(TOP_N):
        phi = TAU * (k + 0.5) / TOP_N
        ol = arch_outline(TOP_W, TOP_Z0, TOP_ZS, seg=10)
        cutter(tcut, phi, R_TOP, ol, 0.30, 'glass')
        surround(det, phi, R_TOP, ol, 0.14, 0.05, sill=False)
    o_tw = tw.to_object('topwall', M)
    boolean(o_tw, tcut.to_object('top_cut', M))
    parts.append(o_tw)

    # ---- eave + belled lead cone
    rf = G()
    prof = [(R_TOP - 0.05, Z_TOPW - 0.05), (R_TOP + 0.55, Z_TOPW - 0.02), (R_TOP + 0.62, Z_TOPW + 0.08),
            (R_TOP + 0.58, Z_TOPW + 0.2), (R_TOP + 0.42, Z_TOPW + 0.42)]
    za, ra = Z_TOPW + 0.42, R_TOP + 0.42
    zt, rt = Z_TIP - 0.32, 0.36
    for i in range(1, 15):
        f = i / 14
        fz = f ** 0.93                                            # faintly concave (bell) slope
        prof.append((ra + (rt - ra) * f, za + (zt - za) * fz))
    prof += [(rt + 0.04, zt + 0.02), (0.30, Z_TIP - 0.1), (0.0, Z_TIP)]
    rf.lathe(prof, N, 'lead')
    # ---- finial (alem)
    al = G()
    ap = [(0.0, Z_TIP - 0.3), (0.34, Z_TIP - 0.25), (0.36, Z_TIP + 0.05), (0.22, Z_TIP + 0.15)]
    for c, rr, lo, hi in ((Z_TIP + 0.62, 0.42, -0.85, 0.9), (Z_TIP + 1.45, 0.30, -0.85, 0.9), (Z_TIP + 2.05, 0.18, -0.85, 0.9)):
        for i in range(9):
            a = math.asin(lo) + (math.asin(hi) - math.asin(lo)) * i / 8
            ap.append((rr * math.cos(a), c + rr * math.sin(a)))
        ap.append((0.07, c + rr + 0.08))
    ap += [(0.06, Z_TIP + 2.6), (0.035, Z_ALEM - 0.9), (0.06, Z_ALEM - 0.75), (0.035, Z_ALEM - 0.6), (0.0, Z_ALEM)]
    al.lathe(ap, 20, 'alem')

    misc = G()
    for g in (pz, det, rail, rf, al):
        misc.merge(g)
    parts.append(misc.to_object('details', M))
    return parts


# ------------------------------------------------------------------------------------------------ LOD1 / LOD2
def pane(g, phi, rr, outline, key='glass', d=0.03):
    """Flat window decal just proud of the wall (LOD1), triangulated as a fan from the sill centre."""
    pts = place(phi, rr, [outline[0], outline[1], outline[2]] + outline[3:], d)
    g.add(pts, key)


def build_lod1(M):
    N = 32
    g = G()
    zs = [1.0] + list(np.arange(4.0, Z_CORB + 0.81, 4.0)) + [Z_CORB + 0.8]
    g.lathe([(R, z) for z in zs], N, 'masonry')
    g.lathe([(R + 0.75, -6.0), (R + 0.48, 0.0), (R + 0.45, 1.05), (R + 0.30, 1.32), (R - 0.05, 1.5)], N, 'trim')
    g.lathe([(12.6, -3.0), (12.6, -0.14), (R + 0.5, 0.02)], N, 'trim')
    for zc in (15.35, 30.35):
        g.lathe([(R - 0.02, zc), (R + 0.14, zc + 0.08), (R + 0.14, zc + 0.30), (R - 0.02, zc + 0.4)], N, 'trim')
    g.lathe([(R - 0.02, Z_UP0 - 0.3), (R + 0.32, Z_UP0 + 0.05), (R + 0.32, Z_UP0 + 0.28), (R - 0.02, Z_UP0 + 0.4)], N, 'trim')
    for phi, z0 in shaft_windows():
        pane(g, phi, R, arch_outline(SW_W, z0, z0 + SW_H, seg=4))
    for k in range(UP_N):
        pane(g, TAU * (k + 0.5) / UP_N, R, arch_outline(UP_W, UP_Z0, UP_ZS, seg=4))
    pane(g, DOOR_PHI, R, arch_outline(DOOR_W, 0.3, DOOR_ZS, seg=4), key='door', d=0.04)
    # corbel ring as a stepped flare, slab, railing, top floor, cone, finial
    g.lathe([(R - 0.02, Z_CORB), (R + 0.35, Z_CORB), (R + 0.35, Z_CORB + 0.38), (R + 0.68, Z_CORB + 0.38),
             (R + 0.68, Z_CORB + 0.76), (R + 1.01, Z_CORB + 0.76), (R + 1.01, Z_CORB + 1.14), (R_BAL - 0.05, Z_GAL - 0.25),
             (R_BAL + 0.05, Z_GAL - 0.04), (R_BAL, Z_GAL), (R_TOP, Z_GAL)], N, 'trim')
    g.lathe([(R_BAL - 0.12, Z_GAL + 0.04), (R_BAL - 0.12, Z_GAL + 1.08)], N, 'rail')
    g.lathe([(R_TOP, Z_GAL), (R_TOP, Z_TOPW)], N, 'trim')
    for k in range(TOP_N):
        pane(g, TAU * (k + 0.5) / TOP_N, R_TOP, arch_outline(TOP_W, TOP_Z0, TOP_ZS, seg=4))
    za, ra = Z_TOPW + 0.42, R_TOP + 0.42
    g.lathe([(R_TOP - 0.05, Z_TOPW - 0.05), (R_TOP + 0.55, Z_TOPW - 0.02), (R_TOP + 0.62, Z_TOPW + 0.08), (ra, za), (ra + (0.36 - ra) * 0.5, za + (Z_TIP - 0.32 - za) * 0.5), (0.36, Z_TIP - 0.32), (0.0, Z_TIP)], N, 'lead')
    g.lathe([(0.0, Z_TIP - 0.3), (0.36, Z_TIP), (0.42, Z_TIP + 0.62), (0.07, Z_TIP + 1.1), (0.30, Z_TIP + 1.45),
             (0.06, Z_TIP + 2.3), (0.0, Z_ALEM)], 8, 'alem')
    return [g.to_object('lod1', M)]


def build_lod2(M):
    N = 16
    g = G()
    g.lathe([(R + 0.6, -6.0), (R + 0.45, 1.2), (R, 1.5), (R, 22.0), (R, Z_UP0 - 0.3), (R + 0.3, Z_UP0 + 0.1), (R, Z_UP0 + 0.4)],
            N, 'masonry')
    g.lathe([(R, Z_UP0 + 0.4), (R, Z_CORB)], N, 'masonry')
    g.lathe([(R, Z_CORB), (R_BAL, Z_GAL - 0.25), (R_BAL, Z_GAL), (R_TOP, Z_GAL)], N, 'trim')
    g.lathe([(R_TOP, Z_GAL), (R_TOP, Z_TOPW)], N, 'glass')
    g.lathe([(R_TOP, Z_TOPW - 0.05), (R_TOP + 0.62, Z_TOPW + 0.08), (R_TOP + 0.42, Z_TOPW + 0.42), (0.0, Z_TIP)], N, 'lead')
    g.lathe([(0.3, Z_TIP - 0.2), (0.3, Z_TIP + 1.5), (0.0, Z_ALEM)], 4, 'alem')
    return [g.to_object('lod2', M)]


# ------------------------------------------------------------------------------------------------ booleans, UVs, colours
def boolean(target, cutter_ob):
    mod = target.modifiers.new('cut', 'BOOLEAN')
    mod.operation = 'DIFFERENCE'
    mod.object = cutter_ob
    mod.solver = 'EXACT'
    try:
        mod.material_mode = 'TRANSFER'
    except Exception:
        pass
    bpy.context.view_layer.objects.active = target
    for o in bpy.context.view_layer.objects:
        o.select_set(o is target)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter_ob, do_unlink=True)


TILE = {'masonry': 4.0, 'trim': 2.0, 'iron': 1.0, 'alem': 1.0, 'door': 1.0}


def mat_key(name):
    for k in ('masonry', 'trim', 'lead', 'glass', 'rail', 'iron', 'alem', 'door'):
        if f'_{k}' in name:
            return k
    return 'trim'


def compute_uvs(ob):
    me = ob.data
    uvl = me.uv_layers.new(name='UVMap') if not me.uv_layers else me.uv_layers[0]
    co = np.array([v.co[:] for v in me.vertices])
    keys = [mat_key(s.material.name) for s in ob.material_slots]
    uv = np.zeros((len(me.loops), 2))
    lv = np.zeros(len(me.loops), int)
    me.loops.foreach_get('vertex_index', lv)
    for p in me.polygons:
        k = keys[p.material_index]
        li = np.arange(p.loop_start, p.loop_start + p.loop_total)
        P = co[lv[li]]
        nrm = np.array(p.normal[:])
        cen = P.mean(axis=0)
        if k == 'glass' or k == 'door':
            # 0..1 over the opening (its back face / pane)
            nh = np.array([nrm[0], nrm[1], 0.0])
            nh = nh / (np.linalg.norm(nh) + 1e-9)
            t = np.array([-nh[1], nh[0], 0.0])
            s = P @ t
            z = P[:, 2]
            uv[li, 0] = (s - s.min()) / max(1e-6, s.max() - s.min())
            uv[li, 1] = (z - z.min()) / max(1e-6, z.max() - z.min())
            continue
        th = np.arctan2(P[:, 1], P[:, 0])
        thc = math.atan2(cen[1], cen[0])
        th = thc + (th - thc + math.pi) % TAU - math.pi             # unwrap around the face centre
        rc = math.hypot(cen[0], cen[1])
        if k == 'rail':
            n_t = max(1, round(TAU * rc / 2.2))
            uv[li, 0] = th / TAU * n_t
            uv[li, 1] = (P[:, 2] - (Z_GAL + 0.04)) / 1.04
            continue
        if k == 'lead':
            # cone: seams converge to the tip (16 tiles × 6 seams), v along the slant (≈ 2 m per tile)
            uv[li, 0] = th / TAU * 16
            uv[li, 1] = (P[:, 2] - Z_TOPW) / 1.6
            continue
        tile = TILE.get(k, 2.0)
        if abs(nrm[2]) > 0.7:
            uv[li, 0], uv[li, 1] = P[:, 0] / tile, P[:, 1] / tile
            continue
        nh = np.array([nrm[0], nrm[1]])
        nh = nh / (np.linalg.norm(nh) + 1e-9)
        radial = abs(nh[0] * cen[0] + nh[1] * cen[1]) / (rc + 1e-9)
        if radial > 0.9 and rc > 0.5:
            n_t = max(1, round(TAU * rc / tile))
            uv[li, 0] = th / TAU * n_t
        else:
            t = np.array([-nh[1], nh[0]])
            uv[li, 0] = (P[:, 0] * t[0] + P[:, 1] * t[1]) / tile
        uv[li, 1] = P[:, 2] / tile
    uvl.data.foreach_set('uv', uv.ravel())


def vnoise(p, seed=0):
    """Cheap smooth 3D noise in [-1, 1] (sum of random sines)."""
    r = np.random.default_rng(seed)
    out = np.zeros(len(p))
    for k in range(6):
        d = r.normal(size=3)
        d /= np.linalg.norm(d)
        f = 0.12 * 1.9 ** k
        out += np.sin(p @ d * f + r.uniform(0, TAU)) / (1.6 ** k)
    return out / 2.2


def vertex_colours(ob, wins=(), lod=0):
    """Large-scale weathering: damp / dark base, rain streaks under openings and ledges, patchy repairs."""
    me = ob.data
    co = np.array([v.co[:] for v in me.vertices])
    z = co[:, 2]
    c = np.ones(len(co))
    c *= 1 - 0.28 * np.clip((3.5 - z) / 3.5, 0, 1)                         # damp base
    c *= 1 + 0.07 * vnoise(co, 3) + 0.04 * vnoise(co * 3.0, 4)
    for zl in (Z_UP0 - 0.35, 15.35, 30.35, Z_CORB):                          # drip shadows under ledges
        dz = zl - z
        c *= 1 - 0.10 * np.where((dz > 0) & (dz < 2.5), (1 - dz / 2.5), 0) * (0.6 + 0.4 * vnoise(co * 2, 5))
    th = np.arctan2(co[:, 1], co[:, 0])
    rr = np.hypot(co[:, 0], co[:, 1])
    for phi, z0 in wins:                                                     # streaks under window sills
        ds = np.abs((th - phi + math.pi) % TAU - math.pi) * rr
        dz = z0 - z
        m = (ds < SW_W / 2 + 0.35) & (dz > 0) & (dz < 4.0) & (rr > R - 0.3)
        c[m] *= 1 - 0.16 * (1 - dz[m] / 4.0) * (1 - ds[m] / (SW_W / 2 + 0.35))
    # colour: slightly warmer low down, cooler / greyer high up
    warm = np.clip(1 - z / 40, 0, 1)
    rgb = np.stack([c * (1 + 0.03 * warm), c, c * (1 - 0.03 * warm)], axis=1)
    keys = [mat_key(s.material.name) for s in ob.material_slots]
    # non-stone materials keep white (only stone gets weathering)
    stone_v = np.zeros(len(co), bool)
    lv = np.zeros(len(me.loops), int)
    me.loops.foreach_get('vertex_index', lv)
    for p in me.polygons:
        if keys[p.material_index] in ('masonry', 'trim'):
            stone_v[lv[p.loop_start:p.loop_start + p.loop_total]] = True
    rgb[~stone_v] = 1.0
    at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    at.data.foreach_set('color', np.concatenate([np.clip(rgb, 0, 1.2), np.ones((len(co), 1))], 1).ravel())
    me.color_attributes.active_color = at
    try:
        me.color_attributes.render_color_index = me.color_attributes.active_color_index
    except Exception:
        pass


def finish(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    # weld coincident vertices of the lathe seams etc. (not across materials' sharp edges: smooth-by-angle handles those)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=0.0005)
    bpy.ops.object.mode_set(mode='OBJECT')
    return ob


def export(ob, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True,
        export_texcoords=True, export_normals=True, export_materials='EXPORT', export_cameras=False, export_lights=False,
        export_animations=False, export_extras=False, export_image_format='AUTO', export_attributes=False,
        export_vertex_color='ACTIVE', export_tangents=False,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
        export_draco_position_quantization=16, export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=14, export_draco_color_quantization=8,
    )


def tri_count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    res = {}
    bounds = None
    for lod in LODS:
        M = make_materials(lod)
        objs = {0: build_lod0, 1: build_lod1, 2: build_lod2}[lod](M)
        name = LID + ('' if lod == 0 else f'_lod{lod}')
        ob = finish(objs, name)
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(35 if lod == 0 else 40), keep_sharp_edges=True)
        compute_uvs(ob)
        vertex_colours(ob, shaft_windows() if lod == 0 else (), lod)
        path = os.path.join(OUT, name + '.glb')
        export(ob, path)
        res[lod] = tri_count(ob)
        print(f'{name}: {res[lod]} tris, {os.path.getsize(path) / 1e6:.2f} MB', flush=True)
        if lod == 0:
            vs = np.array([v.co[:] for v in ob.data.vertices])
            mn, mx = vs.min(0), vs.max(0)
            bounds = {'min': [round(float(mn[0]), 2), round(float(mn[2]), 2), round(float(-mx[1]), 2)],
                      'max': [round(float(mx[0]), 2), round(float(mx[2]), 2), round(float(-mn[1]), 2)]}
        ob.hide_set(True)
        ob.hide_render = True
    if 0 in res:
        meta = {
            'id': LID, 'name': 'Galata Kulesi', 'experimental': True,
            'note': 'blender/exp_ist_galata/galata_hq.py; same origin / heading / base / collision as assets/ist/landmarks',
            'origin': {'x': 3.71, 'z': -8.77}, 'heading': 0.0, 'base': 'terrain',
            'lods': [{'url': URL + LID + ('' if k == 0 else f'_lod{k}') + '.glb', 'dist': d}
                     for k, d in zip(sorted(res), (1500, 7000, 1e9))],
            'tris': {str(k): v for k, v in res.items()}, 'bounds': bounds,
            'collision': [
                {'t': 'box', 'c': [0.0, 22.4, -0.0], 'h': [8.73, 28.4, 8.73], 'n': 'Galata Kulesi'},
                {'t': 'box', 'c': [0.0, 53.4, -0.0], 'h': [9.53, 2.6, 9.53], 'n': 'Galata Kulesi'},
                {'t': 'cap', 'a': [0.0, 56.0, 0.0], 'b': [0.0, 62.6, 0.0], 'r': 5.0, 'g': 1, 'n': 'Galata Kulesi'},
                {'t': 'cap', 'a': [0.0, 62.6, 0.0], 'b': [0.0, 66.9, 0.0], 'r': 0.6, 'g': 1, 'n': 'Galata Kulesi'}],
            'lights': [{'p': [0.0, 67.2, 0.0], 'c': '#ff2a14', 's': 3.0, 'per': 0, 'duty': 0.5, 'ph': 0.0, 'i': 1.0, 'k': 'warn'}],
            'footprint': [[round(8.7 * math.cos(TAU * i / 8), 2), round(-8.7 * math.sin(TAU * i / 8), 2)] for i in range(8)] + [[0.0, 0.0]],
        }
        with open(os.path.join(OUT, LID + '.json'), 'w') as f:
            json.dump(meta, f, indent=1)
    print('done', res, flush=True)


if __name__ == '__main__':
    main()
