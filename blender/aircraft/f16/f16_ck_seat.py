"""The upper seat of the F-16C as its pilot sees it beside the shoulders: headbox with its frame, headrest, fittings and placards,
sewn back pads. The plain blocks of f16_ck_geom.build_seat stand there in the bake and in interior_lite; the cockpit file gets this
instead (strip, then build), drawn with the crew's cloth (blender/common/crew_seat.py).

Seat axes: x right, y out of the back (d), z up along it (h), from the hip point; the eye is at d 0.20, h 0.71, 11 cm from a headrest
at d 0 when it looks aside."""
import bmesh
import numpy as np
from mathutils import Matrix, Vector

from crew_seat import BLACK, FRAME, STEEL, Seat

PAD, LINING, REST, DARK = (0.082, 0.092, 0.066), (0.130, 0.138, 0.104), (0.060, 0.066, 0.058), (0.048, 0.052, 0.052)
RED = (0.40, 0.028, 0.020)
BACK, FACE = -0.160, -0.040                       # the panel behind it all, the face of the headbox (d)
# (the headrest stays 11 cm from the eye that looks back over the shoulder, d 0.035: closer, the near plane cuts it open)


def strip(ob, frame):
    """The faces of the plain blocks go: cushions, their back plate, the front of the headbox."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    into = frame.inverted() @ ob.matrix_world
    inside = lambda p: abs(p.x) < 0.238 and -0.127 < p.y < 0.032 and -0.02 < p.z < 0.888
    gone = [f for f in bm.faces if all(inside(into @ v.co) for v in f.verts)]
    print(f'[f16] seat: {len(gone)} plain faces out', flush=True)
    bmesh.ops.delete(bm, geom=gone, context='FACES')
    bm.to_mesh(ob.data)
    bm.free()


def _headbox(M):
    z0, z1 = 0.600, 0.884
    M.rim([(0.2150, z0, z1 + 0.001, FACE - 0.012), (0.2080, z0 + 0.004, z1 - 0.003, FACE), (0.1890, z0 + 0.018, z1 - 0.020, FACE), (0.1860, z0 + 0.020, z1 - 0.023, FACE - 0.004),
           (0.1860, z0 + 0.020, z1 - 0.023, BACK)], ('front', 'front', 'front', 'in'), FRAME)
    M.cushion((-0.118, 0.118), (0.686, 0.822), BACK, 0.074, REST, across=(-0.040, 0.040), piping=PAD, crown=0.004)
    # the lining above the headrest leans forward from the back wall: under the roof, level, it would face away from the cabin's lamp
    slope = Matrix.Translation((0, BACK + 0.004, 0.778)) @ Matrix(((1, 0, 0), (0, 0.82, 0.572), (0, -0.572, 0.82))).to_4x4()
    M.turned(slope, M.cushion, (-0.184, 0.184), (0.0, 0.106), -0.006, 0.013, LINING, across=(-0.110, -0.037, 0.037, 0.110), r=0.008, groove=0.005)
    # the lid of the headbox from below: a head pushed back brings the near plane into it
    M.plain(M.grid, [[Vector((x, d, 0.904)) for x in (-0.218, 0.218)] for d in (-0.212, -0.038)], DARK, False, None, (0, -0.12, 1.5))
    for s in (-1, 1):
        for z in np.linspace(0.640, 0.850, 5):
            M.rivet((s * 0.1985, FACE, z), 0.0032)
        # the reveal is lined: a quilted strip on each side
        side = Matrix.Translation((s * 0.1862, 0, 0)) @ Matrix(((0, -s, 0), (s, 0, 0), (0, 0, 1))).to_4x4()
        M.turned(side, M.cushion, sorted((s * (BACK + 0.012), s * (FACE - 0.012))), (0.626, 0.856), 0.0, 0.013, PAD, across=(s * (BACK + FACE) / 2,), r=0.008, groove=0.004)
        # beside the headrest: bracket, the tube of the drogue gun in its clamps
        M.plate((s * 0.148, BACK + 0.006, 0.745), (0.044, 0.012, 0.212), DARK)
        M.plain(M.tube, [Vector((s * 0.148, BACK + 0.030, z)) for z in (0.6505, 0.654, 0.842, 0.8455)], (0.0125, 0.0155, 0.0155, 0.0125), STEEL, 10)
        for z in (0.690, 0.800):
            M.plate((s * 0.148, BACK + 0.030, z), (0.038, 0.037, 0.015), BLACK, 0.003)
            for dx in (-0.0158, 0.0158):
                M.rivet((s * 0.148 + dx, BACK + 0.0485, z), 0.0024, n=5)
        # the slot of the harness reel; the webbing of the vest comes out of it
        M.plate((s * 0.088, BACK + 0.005, 0.660), (0.070, 0.014, 0.012), STEEL)
        M.quad([(s * 0.088 + dx, BACK + 0.0015, 0.636 + dz) for dx, dz in ((-0.028, -0.019), (0.028, -0.019), (0.028, 0.019), (-0.028, 0.019))], BLACK)
    for x in np.linspace(-0.150, 0.150, 5):
        M.rivet((x, FACE, z1 - 0.0115), 0.0030)
    M.label((0.1915, 0.2055), (0.694, 0.742), FACE, RED, 2)
    M.stripes((-0.2055, -0.1915), (0.694, 0.742), FACE, 4)


def _back(M):
    n, rows = 8, []
    for z in (-0.020, 0.300, 0.590, 0.640, 0.690, 0.780, 0.865, 0.884):
        rows.append([Vector((x, BACK, z)) for x in np.linspace(-0.232, 0.232, n)])
    M.plain(M.grid, rows, DARK, False, None, (0, BACK - 1, 0.4))
    for s in (-1, 1):
        x = sorted((s * 0.092, s * 0.206))
        M.cushion(x, (0.090, 0.592), BACK, 0.130, PAD, along=(0.470,), crown=0.0)
        M.plate((s * 0.221, -0.080, 0.300), (0.026, 0.092, 0.580), FRAME, 0.003)
        for z in (0.480, 0.565):
            M.rivet((s * 0.221, -0.034, z), 0.0036)


def build(material, frame):
    M = Seat()
    _back(M)
    _headbox(M)
    return M.build('crew_seat', material, frame)
