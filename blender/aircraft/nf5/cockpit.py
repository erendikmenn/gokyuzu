"""NF-5A detailed cockpit (second GLB, root empty 'interior', same frame as the exterior).

Geometry in the design frame (s aft of the pitot, y right, z above ground), built around the pilot's eye
(eye_pilot: airframe.EYE, s 5.72 / z 2.30) inside the canopy rim (geom.rim, CK_S0..CK_S1):
  tub: side walls under the sill, side consoles (top 1.72 m, s 4.92-6.20), floor, footwell, aft bulkhead
  main instrument panel (s ~4.78, tilted 8 deg, analog dials with raised bezels), centre pedestal, glareshield hood
  HUD body + wide combiner glass (separate transparent object 'ck_sight_glass'), ejection seat (pan, back,
  headrest, rails, yellow-black handles), centre stick, two throttles on the left console, rudder pedals, gear handle,
  canopy sill rails, three rear-view mirrors on the windscreen bow
Texturing: the panel and console tops sample the PIL art of cockpit_art.py (planar UV 'UVMap'); every other face is a
flat material colour. bake() renders albedo and the soft light entering through the canopy into one atlas
(UV1, smart-projected, panel island enlarged) -> assets/aircraft/nf5/tex/nf5_cockpit.jpg (+ _lite 1024), and
finalize() leaves one baked material 'ck_baked' on UV 'UVMap'.
"""
import os
import math
import time
import numpy as np
import bpy
import bmesh

import geom as G
import bpyutil as U
import util

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
ART = os.path.join(REPO, 'assets', 'aircraft', 'nf5', '_build')
TEX = os.path.join(REPO, 'assets', 'aircraft', 'nf5', 'tex')

# art mapping (must match cockpit_art.py)
PANEL_Y = (-0.32, 0.32)
PANEL_Z = (2.02, 1.58)
CON_S = (4.60, 6.30)
CON_Y = (-0.46, 0.46)

PANEL_S = 4.78            # panel face station at its bottom edge (z 1.62)
PANEL_TILT = math.radians(8)
CONSOLE_Z = 1.72
CONSOLE_S = (4.92, 6.20)
FLOOR_Z = 1.40
CON_IN = 0.25             # console inner edge (|y|)

# slot: (name, linear colour, roughness, metallic)
MATS = [
    ('ck_tub', (0.20, 0.21, 0.215), 0.75, 0.0),            # mid grey structure; panels / dials black
    ('ck_dark', (0.016, 0.017, 0.018), 0.7, 0.0),
    ('ck_panel', (0.02, 0.02, 0.02), 0.6, 0.0),
    ('ck_console', (0.02, 0.02, 0.02), 0.6, 0.0),
    ('ck_seat', (0.055, 0.065, 0.048), 0.7, 0.0),
    ('ck_cushion', (0.035, 0.032, 0.026), 0.9, 0.0),
    ('ck_yellow', (0.70, 0.45, 0.02), 0.5, 0.0),
    ('ck_metal', (0.30, 0.31, 0.32), 0.4, 0.6),
    ('ck_rubber', (0.008, 0.008, 0.008), 0.9, 0.0),
    ('ck_white', (0.70, 0.70, 0.68), 0.5, 0.0),
    ('ck_mirror', (0.035, 0.06, 0.11), 0.1, 0.0),           # mirror glass: reads as reflected sky (no real reflection)
]
TUB, DARK, PANEL, CONSOLE, SEAT, CUSHION, YELLOW, METAL, RUBBER, WHITE, MIRROR = range(11)


def panel_s(z):
    """Station of the (tilted) panel face at height z: the top leans forward."""
    return PANEL_S - (z - 1.62) * math.tan(PANEL_TILT)


def rot_sz(md, pivot, ang):
    """Rotate an MD about the y axis through pivot (s, z): positive = top toward -s (forward)."""
    def fn(V):
        V = V.copy()
        ds, dz = V[:, 0] - pivot[0], V[:, 2] - pivot[1]
        c, s_ = math.cos(ang), math.sin(ang)
        V[:, 0] = pivot[0] + ds * c - dz * s_
        V[:, 2] = pivot[1] + ds * s_ + dz * c
        return V
    return md.transformed(fn)


def ring_bezel(y, z, r, w=0.006, h=0.006, n=24):
    """Raised bezel ring around a dial on the panel face (outer wall, top, inner wall)."""
    a = np.linspace(0, 2 * math.pi, n, endpoint=False)
    rows = []
    for rr, dd in ((r + w, 0.0), (r + w, h), (r, h), (r, 0.0)):
        pts = []
        for t in a:
            yy, zz = y + rr * math.cos(t), z + rr * math.sin(t)
            pts.append((panel_s(zz) - dd, yy, zz))
        rows.append(pts)
    return G.grid(np.array(rows), wrap=True)


def tub():
    md = G.MD()
    S = np.concatenate([np.linspace(G.CK_S0 + 0.02, CONSOLE_S[0] - 0.01, 5), [CONSOLE_S[0] - 0.002, CONSOLE_S[0] + 0.002],
                        np.linspace(CONSOLE_S[0] + 0.05, CONSOLE_S[1] - 0.05, 6), [CONSOLE_S[1] - 0.002, CONSOLE_S[1] + 0.002],
                        np.linspace(CONSOLE_S[1] + 0.05, G.CK_S1 - 0.02, 3)])
    walls, tops, inner = [], [], []
    for s in S:
        ry, rz = G.rim(s)
        ry -= 0.014
        con = CONSOLE_S[0] <= s <= CONSOLE_S[1]
        yc = CON_IN if con else ry - 0.035
        # right side profile from the sill down (mirrored for the left)
        walls.append([(s, ry, rz - 0.004), (s, ry - 0.02, CONSOLE_Z + 0.06), (s, ry - 0.035, CONSOLE_Z)])
        tops.append([(s, ry - 0.035, CONSOLE_Z), (s, yc, CONSOLE_Z)])
        inner.append([(s, yc, CONSOLE_Z), (s, yc, FLOOR_Z + 0.06), (s, yc * 0.75, FLOOR_Z)])
    for sd in (1, -1):
        for rows, mat in ((walls, TUB), (tops, CONSOLE), (inner, TUB)):
            R = np.array(rows)
            R[..., 1] *= sd
            md.add(G.grid(R, flip=sd > 0).set_mat(mat))
    # floor
    fl = np.array([[(s, -0.75 * (CON_IN if CONSOLE_S[0] <= s <= CONSOLE_S[1] else G.rim(s)[0] - 0.049), FLOOR_Z),
                    (s, 0.75 * (CON_IN if CONSOLE_S[0] <= s <= CONSOLE_S[1] else G.rim(s)[0] - 0.049), FLOOR_Z)] for s in S])
    md.add(G.grid(fl, flip=True).set_mat(DARK))
    # console end caps (front / aft vertical faces) are the grid's degenerate-free steps above; aft bulkhead + footwell
    # front wall
    for s, flip in ((G.CK_S1 - 0.02, False), (G.CK_S0 + 0.02, True)):
        ry, rz = G.rim(s)
        ry -= 0.014
        poly = [(-ry, rz + 0.05), (-ry, FLOOR_Z + 0.06), (-ry * 0.75, FLOOR_Z), (ry * 0.75, FLOOR_Z), (ry, FLOOR_Z + 0.06),
                (ry, rz + 0.05)]
        md.add(G.box_poly_extrude(poly, s - 0.01, s + 0.01, axis='s').set_mat(TUB if not flip else DARK))
    return md


def panel():
    md = G.MD()
    outline = [(-0.32, 1.62), (0.32, 1.62), (0.32, 1.99), (0.27, 2.02), (-0.27, 2.02), (-0.32, 1.99)]
    face = G.box_poly_extrude(outline, PANEL_S - 0.03, PANEL_S, axis='s')
    face = rot_sz(face, (PANEL_S, 1.62), PANEL_TILT)
    # face material: the +s face is the art face; the others dark
    mats = []
    for f in face.faces:
        P = face.verts[list(f)]
        mats.append(PANEL if np.allclose(P[:, 0], panel_s(P[:, 2]), atol=2e-3) else DARK)
    face.mat = mats
    md.add(face)
    import importlib.util
    spec = importlib.util.spec_from_file_location('ck_art', os.path.join(HERE, 'cockpit_art.py'))
    art = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(art)
    for y, z, r, kind, _ in art.DIALS:
        md.add(ring_bezel(y, z, r * 1.06, w=r * 0.12, h=0.006, n=28 if r > 0.04 else 20).set_mat(DARK))
    # centre pedestal below the panel, glareshield hood above it
    md.add(G.box_poly_extrude([(-0.08, FLOOR_Z), (0.08, FLOOR_Z), (0.08, 1.62), (-0.08, 1.62)],
                              PANEL_S - 0.02, PANEL_S + 0.10, axis='s').set_mat(DARK))
    rows = []
    s0 = 4.34
    for s in np.linspace(s0, panel_s(2.02) + 0.05, 6):
        ry, rz = G.rim(min(s, G.CK_S1))
        hw = min(0.33, ry - 0.02)
        top = 2.015 + 0.022 * (1 - ((s - s0) / (panel_s(2.02) + 0.05 - s0)) ** 2)
        rows.append([(s, -hw, 1.985), (s, -hw * 0.6, top), (s, hw * 0.6, top), (s, hw, 1.985)])
    rows = np.array(rows)
    md.add(G.grid(rows).set_mat(DARK))
    md.add(G.grid(rows - np.array([0, 0, 0.012]), flip=True).set_mat(DARK))
    lip = rows[-1]
    md.add(G.grid(np.array([lip, lip - np.array([0, 0, 0.012])]), flip=True).set_mat(DARK))
    # gear handle (lower left of the panel)
    gs = panel_s(1.67)
    md.add(G.cylinder((gs, -0.257, 1.67), (gs + 0.07, -0.257, 1.665), 0.006, n=8).set_mat(METAL))
    md.add(G.revolve([(0, 0.0), (0, 0.014), (0.002, 0.019), (0.012, 0.019), (0.014, 0.014), (0.014, 0.0)],
                     (gs + 0.07, -0.264, 1.665), axis=(0, 1, 0), n=18).set_mat(WHITE))   # wheel-shaped knob
    return md


def gunsight():
    """NF-5A 2000 head-up display: projector body on the glareshield and a wide combiner glass in a frame (no
    symbology: the game draws its own HUD)."""
    md = G.MD()
    md.add(G.box((4.64, 0, 2.065), (0.20, 0.17, 0.06)).set_mat(DARK))
    md.add(G.box((4.70, 0, 2.105), (0.08, 0.14, 0.03)).set_mat(DARK))
    s0, z0, s1, z1, hw = 4.71, 2.11, 4.65, 2.245, 0.085
    for sd in (1, -1):
        md.add(G.cylinder((s0, sd * (hw + 0.006), z0 - 0.01), (s1, sd * (hw + 0.006), z1 + 0.006), 0.006, n=6).set_mat(DARK))
    md.add(G.cylinder((s1, -hw - 0.006, z1 + 0.006), (s1, hw + 0.006, z1 + 0.006), 0.006, n=6).set_mat(DARK))
    glass = G.MD(np.array([(s0, -hw, z0), (s0, hw, z0), (s1, hw, z1), (s1, -hw, z1)]), [(0, 1, 2, 3), (3, 2, 1, 0)])
    return md, glass


def seat():
    md = G.MD()
    # bucket: pan, back (reclined ~15 deg), headrest, side rails / frame
    md.add(G.box((5.78, 0, 1.58), (0.44, 0.44, 0.10)).set_mat(SEAT))
    md.add(G.box((5.76, 0, 1.655), (0.40, 0.38, 0.05)).set_mat(CUSHION))
    back = G.box((6.00, 0, 2.00), (0.08, 0.44, 0.72))
    md.add(rot_sz(back, (6.00, 1.64), math.radians(15)).set_mat(SEAT))
    cush = G.box((5.95, 0, 1.97), (0.04, 0.36, 0.58))
    md.add(rot_sz(cush, (6.00, 1.64), math.radians(15)).set_mat(CUSHION))
    head = G.box((5.86, 0, 2.38), (0.10, 0.28, 0.20))
    md.add(head.set_mat(CUSHION))
    md.add(G.box((5.92, 0, 2.40), (0.06, 0.34, 0.26)).set_mat(SEAT))
    for sd in (1, -1):
        rail = G.box((6.05, sd * 0.235, 2.02), (0.06, 0.03, 0.92))
        md.add(rot_sz(rail, (6.05, 1.56), math.radians(15)).set_mat(METAL))
        md.add(G.box((5.78, sd * 0.235, 1.62), (0.46, 0.03, 0.16)).set_mat(SEAT))
        # arm rests / ejection handles on the seat sides (yellow-black)
        md.add(G.box((5.70, sd * 0.222, 1.74), (0.22, 0.026, 0.03)).set_mat(SEAT))   # (inboard of the consoles, y 0.25)
        # ejection handgrips at the front of the arm rests: yellow with black bands
        for k in range(4):
            z0 = 1.70 + k * 0.025
            md.add(G.cylinder((5.56, sd * 0.215, z0), (5.56, sd * 0.215, z0 + 0.025), 0.016, n=10).set_mat(
                YELLOW if k % 2 == 0 else RUBBER))
        md.add(G.cylinder((5.56, sd * 0.215, 1.80), (5.62, sd * 0.215, 1.80), 0.010, n=8).set_mat(YELLOW))
    # face-curtain style handle loop on top of the headrest box
    md.add(G.cylinder((5.84, -0.07, 2.50), (5.84, 0.07, 2.50), 0.01, n=8).set_mat(YELLOW))
    # parachute / survival pack edge under the pan
    md.add(G.box((5.80, 0, 1.49), (0.40, 0.40, 0.08)).set_mat(RUBBER))
    return md


def controls():
    md = G.MD()
    # centre stick: boot, shaft, grip (tilted 10 deg aft), trigger, top hat
    md.add(G.revolve([(0, 0.075), (0.04, 0.06), (0.09, 0.03), (0.10, 0.0)], (5.24, 0, FLOOR_Z), axis=(0, 0, 1),
                     n=16).set_mat(RUBBER))
    md.add(G.cylinder((5.24, 0, FLOOR_Z + 0.08), (5.28, 0, 1.79), 0.013, n=10).set_mat(METAL))
    grip = G.revolve([(0, 0.020), (0.03, 0.024), (0.09, 0.022), (0.12, 0.018), (0.13, 0.0)], (5.28, 0, 1.79),
                     axis=(0.17, 0, 0.985), n=14)
    md.add(grip.set_mat(DARK))
    md.add(G.box((5.27, 0, 1.86), (0.02, 0.012, 0.03)).set_mat(DARK))
    md.add(G.box((5.31, 0.012, 1.905), (0.012, 0.012, 0.012)).set_mat(METAL))
    # throttles: two levers in the left-console slot, handles at ~80 %
    for k, y in enumerate((-0.286, -0.310)):
        p0 = (5.40, y, CONSOLE_Z)
        p1 = (5.34, y, CONSOLE_Z + 0.10)
        md.add(G.cylinder(p0, p1, 0.006, n=8).set_mat(METAL))
        md.add(G.box((5.335, y, CONSOLE_Z + 0.115), (0.06, 0.020, 0.045)).set_mat(DARK))
        md.add(G.box((5.31, y, CONSOLE_Z + 0.135), (0.012, 0.016, 0.010)).set_mat(WHITE))
    # rudder pedals
    for sd in (1, -1):
        y = sd * 0.13
        pedal = G.box((4.44, y, 1.52), (0.025, 0.09, 0.16))
        md.add(rot_sz(pedal, (4.44, 1.44), math.radians(-18)).set_mat(METAL))
        md.add(G.cylinder((4.40, y, FLOOR_Z + 0.06), (4.20, y, FLOOR_Z + 0.06), 0.012, n=8).set_mat(DARK))
    return md


def frame():
    """Canopy sill rails (inner lips) and rear-view mirrors on the windscreen bow."""
    md = G.MD()
    for sd in (1, -1):
        pts = []
        for s in np.linspace(G.CK_S0 + 0.05, G.CK_S1 - 0.03, 14):
            ry, rz = G.rim(s)
            pts.append((s, sd * (ry - 0.008), rz - 0.006))
        from airframe import tube
        md.add(tube(np.array(pts), 0.012, n=8).set_mat(TUB))
    for y in (-0.16, 0.0, 0.16):
        sec = G.canopy_section(G.WS_BOW)
        k = int(np.argmin(np.abs(sec[:, 1] - y)))
        z = sec[k, 2] - 0.05
        md.add(G.box((G.WS_BOW + 0.02, y, z), (0.015, 0.09, 0.045)).set_mat(DARK))
        md.add(G.box((G.WS_BOW + 0.028, y, z), (0.002, 0.08, 0.036)).set_mat(MIRROR))
    return md


def materials():
    out = []
    for name, col, rough, metal in MATS:
        m = U.principled(name, col, rough, metal)
        if name in ('ck_panel', 'ck_console'):
            nt = m.node_tree
            b = nt.nodes['Principled BSDF']
            t = nt.nodes.new('ShaderNodeTexImage')
            t.image = bpy.data.images.load(os.path.join(ART, 'ck_panel.png' if name == 'ck_panel' else 'ck_console.png'),
                                           check_existing=True)
            uv = nt.nodes.new('ShaderNodeUVMap')
            uv.uv_map = 'UVMap'
            nt.links.new(uv.outputs['UV'], t.inputs['Vector'])
            nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
        out.append(m)
    return out


def art_uv(obj):
    """Planar art UVs (UV map 'UVMap') for the panel face and the console tops; other faces get (0, 0)."""
    me = obj.data
    uvl = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    inv = np.array(obj.matrix_world)
    for poly in me.polygons:
        for li in poly.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            # Blender (X=y, Y=CG_S-s, Z=z-CG_Z) -> design
            s, y, z = G.CG_S - v.y, v.x, v.z + G.CG_Z
            if poly.material_index == PANEL:
                u = (y - PANEL_Y[0]) / (PANEL_Y[1] - PANEL_Y[0])
                w = 1 - (PANEL_Z[0] - z) / (PANEL_Z[0] - PANEL_Z[1])
            elif poly.material_index == CONSOLE:
                u = (y - CON_Y[0]) / (CON_Y[1] - CON_Y[0])
                w = 1 - (s - CON_S[0]) / (CON_S[1] - CON_S[0])
            else:
                u = w = 0.0
            uvl.data[li].uv = (u, w)


def build(M_ext=None):
    """Build the cockpit under the empty 'interior'. Returns (root, mesh object, sight glass object)."""
    root = U.empty('interior', (0, 0, 0), size=0.3)
    md = G.MD()
    for part in (tub(), panel(), seat(), controls(), frame()):
        md.add(part)
    gs, glass = gunsight()
    md.add(gs)
    mats = materials()
    ob = U.mesh_object(md, 'ck_mesh', mats, auto_angle=35)
    art_uv(ob)
    U.parent_keep(ob, root)
    gm = U.principled('ck_sight_glass', (0.30, 0.50, 0.42), 0.02, 0.0, alpha=0.14)
    go = U.mesh_object(glass, 'ck_sight_glass', [gm], smooth=False, merge=0)
    U.parent_keep(go, root)
    return root, ob, go


# ------------------------------------------------------------------------------------------------ bake
def atlas_uv(obj):
    """UV1: smart projection of the whole cockpit, the panel / console art islands enlarged before packing."""
    me = obj.data
    uv1 = me.uv_layers.get('UV1') or me.uv_layers.new(name='UV1')
    me.uv_layers.active = uv1
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(55), island_margin=0.002, area_weight=0.0, correct_aspect=True,
                             scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    bm = bmesh.new()
    bm.from_mesh(me)
    lay = bm.loops.layers.uv['UV1']
    for mat, k in ((PANEL, 3.2), (CONSOLE, 1.8)):
        faces = [f for f in bm.faces if f.material_index == mat]
        if not faces:
            continue
        P = np.array([l[lay].uv[:] for f in faces for l in f.loops])
        c = P.mean(0)
        for f in faces:
            for l in f.loops:
                l[lay].uv = tuple(c + (np.array(l[lay].uv[:]) - c) * k)
    bm.to_mesh(me)
    bm.free()
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(margin=0.003, rotate=True, scale=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    me.uv_layers.active = me.uv_layers['UVMap']


def _blur(a, r):
    k = 2 * r + 1
    c = np.cumsum(np.pad(a, ((r + 1, r), (0, 0)), mode='edge'), axis=0)
    a = (c[k:] - c[:-k]) / k
    c = np.cumsum(np.pad(a, ((0, 0), (r + 1, r)), mode='edge'), axis=1)
    return (c[:, k:] - c[:, :-k]) / k


def bake(obj, size=4096, samples=128):
    """Albedo (DIFFUSE colour) x soft interior light (DIFFUSE direct+indirect from a uniform white sky through the
    transparent canopy) -> tex/nf5_cockpit.jpg + nf5_cockpit_lite.jpg (1024)."""
    sc = bpy.context.scene
    util.setup_cycles(samples=samples, width=64, height=64, gpu=True)
    sc.cycles.use_denoising = False
    sc.cycles.max_bounces = 4
    sc.cycles.diffuse_bounces = 3
    old_world = sc.world
    w = bpy.data.worlds.new('ck_bake_sky')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 1.0
    sc.world = w
    hidden = []
    for o in sc.objects:
        if o.type == 'MESH' and not o.hide_render and (o.name.startswith(('pilot', 'ck_sight', 'interior_lite',
                                                                           'lod')) or o.name in ('canopy_glass',
                                                                                                 'windscreen')):
            o.hide_render = True
            hidden.append(o)
    saved_metal = {}
    for m in obj.data.materials:
        b = m.node_tree.nodes.get('Principled BSDF')
        saved_metal[m.name] = b.inputs['Metallic'].default_value
        b.inputs['Metallic'].default_value = 0.0

    def target(name, is_float):
        if name in bpy.data.images:
            bpy.data.images.remove(bpy.data.images[name])
        im = bpy.data.images.new(name, size, size, alpha=True, float_buffer=is_float)
        im.colorspace_settings.name = 'Non-Color' if is_float else 'sRGB'
        im.generated_color = (0, 0, 0, 0)
        for m in obj.data.materials:
            nt = m.node_tree
            n = nt.nodes.get('ck_bake_target') or nt.nodes.new('ShaderNodeTexImage')
            n.name = 'ck_bake_target'
            n.image = im
            for x in nt.nodes:
                x.select = False
            n.select = True
            nt.nodes.active = n
        return im

    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    sc.render.bake.margin = 6
    sc.render.bake.use_selected_to_active = False
    t0 = time.time()
    alb = target('ck_albedo', False)
    sc.cycles.samples = 16
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, uv_layer='UV1', margin=6, use_clear=True)
    lig = target('ck_light', True)
    sc.cycles.samples = samples
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, uv_layer='UV1', margin=6, use_clear=True)
    print(f'[nf5] cockpit baked {time.time() - t0:.1f}s', flush=True)
    A = np.empty(size * size * 4, np.float32)
    alb.pixels.foreach_get(A)
    A = A.reshape(size, size, 4)
    Lp = np.empty(size * size * 4, np.float32)
    lig.pixels.foreach_get(Lp)
    Lp = Lp.reshape(size, size, 4)
    mask = (Lp[..., 3] > 0.5).astype(np.float32)
    lum = Lp[..., :3].mean(-1) * mask
    lb = _blur(lum, 2) / np.maximum(_blur(mask, 2), 1e-4)
    ref = float(np.percentile(lb[mask > 0.5], 96))
    f = np.clip(0.30 + 0.82 * np.power(np.clip(lb / ref, 0, 4), 0.7), 0.30, 1.10)
    lin = np.where(A[..., :3] <= 0.04045, A[..., :3] / 12.92, ((A[..., :3] + 0.055) / 1.055) ** 2.4)
    out = lin * f[..., None]
    srgb = np.clip(np.where(out <= 0.0031308, out * 12.92, 1.055 * np.power(np.clip(out, 0, None), 1 / 2.4) - 0.055), 0, 1)
    os.makedirs(TEX, exist_ok=True)
    fin = bpy.data.images.new('nf5_cockpit', size, size, alpha=False)
    fin.pixels.foreach_set(np.concatenate([srgb, np.ones((size, size, 1), np.float32)], -1).astype(np.float32).ravel())
    path = os.path.join(TEX, 'nf5_cockpit.jpg')
    fin.filepath_raw = path
    fin.file_format = 'JPEG'
    sc.render.image_settings.quality = 92
    fin.save()
    lite = fin.copy()
    lite.scale(1024, 1024)
    lpath = os.path.join(TEX, 'nf5_cockpit_lite.jpg')
    lite.filepath_raw = lpath
    lite.file_format = 'JPEG'
    lite.save()
    for o in hidden:
        o.hide_render = False
    for m in obj.data.materials:
        b = m.node_tree.nodes.get('Principled BSDF')
        b.inputs['Metallic'].default_value = saved_metal[m.name]
        n = m.node_tree.nodes.get('ck_bake_target')
        if n is not None:
            m.node_tree.nodes.remove(n)
    sc.world = old_world
    print('[nf5] cockpit atlas ->', path, os.path.getsize(path) // 1024, 'KB', flush=True)
    return path


def finalize(obj, atlas_path):
    """One baked material on the atlas UV (renamed 'UVMap', the only UV map)."""
    im = bpy.data.images.load(atlas_path, check_existing=True)
    m = bpy.data.materials.new('ck_baked')
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = 0.6
    t = m.node_tree.nodes.new('ShaderNodeTexImage')
    t.image = im
    m.node_tree.links.new(t.outputs['Color'], b.inputs['Base Color'])
    me = obj.data
    me.materials.clear()
    me.materials.append(m)
    me.polygons.foreach_set('material_index', [0] * len(me.polygons))
    me.uv_layers.remove(me.uv_layers['UVMap'])
    me.uv_layers['UV1'].name = 'UVMap'
    me.uv_layers.active = me.uv_layers['UVMap']
    return m
