"""The seat of the F-22 as its pilot sees it when looking aside: a sewn cover on the plain back cushion of cockpit._seat, threads on its headrest,
fittings and placards on the metal round them. Drawn with the crew's cloth (blender/common/crew_seat.py), after the bake: the atlas
has one texel for every 2 mm there, and the eye is a hand's breadth away.

Seat axes: x right, y out of the back (d), z up along it (h), from the joint of back and cushion (cockpit._seat, SB). The eye is at
d 0.20, h 0.72 when it looks aside."""
import bmesh
import numpy as np
from mathutils import Matrix, Vector

import cklayout as L
from ckgeo import W
from cksides import sill
from crew_seat import BLACK, FRAME, STEEL, Seat

BACK, PIPE, RED = (0.098, 0.100, 0.078), (0.150, 0.152, 0.118), (0.40, 0.028, 0.020)
PLATE, BOX = -0.040, 0.050                         # fronts of the back plate and of the headbox (d)


def _frame():
    return Matrix.Translation(W(0, *L.SEAT_BASE)) @ Matrix.Rotation(L.SEAT_RECLINE, 4, 'X')


def strip(ob):
    """The plain back cushion below its cover and the buckles behind the pilot's back, which shine past the shoulder, go from the cockpit file (the exterior's stand-in keeps them)."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    into = _frame().inverted() @ ob.matrix_world
    boxes = (((-0.191, 0.191), (-0.036, 0.0262), (0.339, 0.761)), ((-0.115, 0.115), (0.0530, 0.0610), (0.480, 0.540)))
    inside = lambda p: any(all(a <= c <= b for c, (a, b) in zip(p, box)) for box in boxes)
    gone = [f for f in bm.faces if all(inside(into @ v.co) for v in f.verts)]
    print(f'[f22] seat: {len(gone)} faces under the covers out', flush=True)
    bmesh.ops.delete(bm, geom=gone, context='FACES')
    # the headrest gives way by 2 cm at its front, or the near plane cuts it when the pilot looks back and up
    out = into.inverted()
    for v in bm.verts:
        p = into @ v.co
        if abs(p.x) < 0.131 and 0.0365 < p.y < 0.1035 and 0.829 < p.z < 1.011:
            v.co = out @ Vector((p.x, 0.0375 + (p.y - 0.0375) * 0.69, p.z))
    bm.to_mesh(ob.data)
    bm.free()


def build(material):
    M = Seat()
    M.cushion((-0.1940, 0.1940), (0.3360, 0.7660), -0.034, 0.0430, BACK, across=(-0.082, 0.082), along=(0.655,), piping=PIPE, crown=0.003, thread=0.58)
    for x in (-0.0434, 0.0434):                                          # seams of the headrest (cockpit._seat, thinned below) and the threads beside them
        M.quad([(x - 0.0014, 0.0832, 0.856), (x + 0.0014, 0.0832, 0.856), (x + 0.0014, 0.0832, 0.984), (x - 0.0014, 0.0832, 0.984)], BLACK)
        for d in (-0.0085, 0.0085):
            M._stitch([Vector((x + d, 0.0832, z)) for z in np.arange(0.860, 0.982, 0.009)], (1, 0, 0))
    for s in (-1, 1):
        # the plate beside the cushion: a doubler with its rivets, a bracket under the headbox
        M.plate((s * 0.2115, PLATE + 0.0015, 0.560), (0.024, 0.005, 0.400), FRAME)
        for z in np.linspace(0.460, 0.730, 4):
            M.rivet((s * 0.2115, PLATE + 0.004, z), 0.0036)
        M.plate((s * 0.1750, PLATE + 0.008, 0.808), (0.092, 0.018, 0.050), FRAME, 0.004)
        for x in (0.146, 0.204):
            M.bolt((s * x, PLATE + 0.0168, 0.808), 0.0090)
        M.plain(M.tube, [Vector((s * 0.2185, PLATE + 0.012, z)) for z in (0.590, 0.782)], 0.0055, STEEL, 8)      # line to the handle of the reel
        M.plate((s * 0.2185, PLATE + 0.010, 0.690), (0.017, 0.018, 0.012), BLACK, 0.002)
        M.rivet((s * 0.178, BOX, 1.075), 0.0038)
        M.plate((s * 0.0880, 0.0125, 0.5480), (0.062, 0.009, 0.013), STEEL)                    # guide of the harness, above its webbing
    M.label((0.2030, 0.2200), (0.480, 0.545), PLATE + 0.004, RED, 2)
    M.stripes((-0.2200, -0.2030), (0.480, 0.545), PLATE + 0.004, 4)
    into = _frame().inverted()
    # the canopy's seal before and behind the rail (cksides.rails): without it the day shines in under the frame
    for s in (-1, 1):
        for way in ((2.50, 2.62, 2.75, 2.90, 3.10, 3.35, 3.60, 3.80), (5.13, 5.38, 5.62)):
            M.plain(M.tube, [into @ sill(s, y, 0.034, 0.001) for y in way], 0.0085, BLACK, 6)
    return M.build('crew_seat', material, _frame())
