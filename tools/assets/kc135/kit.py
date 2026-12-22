"""Mesh helpers in the game's frame on top of the 737 builder's numpy kit (blender/aircraft/b737/mk.py)."""
import math
import os
import sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
for p in (HERE, os.path.join(REPO, 'blender', 'common')):
    sys.path.insert(0, p)
sys.path.append(os.path.join(REPO, 'blender', 'aircraft', 'b737'))
import mk                                                   # noqa: E402
from mk import MeshData                                     # noqa: E402
import atlas                                                # noqa: E402

G2B = np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1]], float)
B2G = np.linalg.inv(G2B)
A, B = 0, 1                                                 # material slots = texture sheets


class Shell:
    """Face collector with shared vertices: smooth across texture seams, sharp where the angle says so."""

    def __init__(self):
        self.v, self.f, self.uv, self.mi, self.flat = [], [], [], [], []

    def verts(self, P):
        """Add an array of points, return their indices in the same shape."""
        P = np.asarray(P, float)
        k = np.arange(np.prod(P.shape[:-1], dtype=int)).reshape(P.shape[:-1]) + len(self.v)
        self.v.extend(P.reshape(-1, 3))
        return k

    def face(self, idx, uv, mat, flat=False):
        self.f.append([int(i) for i in idx]); self.uv.extend(map(tuple, uv)); self.mi.append(mat); self.flat.append(flat)

    def quads(self, I, UV, mat, flip=False, skip=None, flat=False):
        """Grid of indices (n, m) with matching UV (n, m, 2)."""
        n, m = I.shape
        for i in range(n - 1):
            for j in range(m - 1):
                if skip is not None and skip(i, j):
                    continue
                q = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)]
                if flip:
                    q = q[::-1]
                ids = [I[a] for a in q]
                uv = [UV[a] for a in q]
                keep = [k for k in range(4) if ids[k] != ids[k - 1]]
                if len(keep) > 2:
                    self.face([ids[k] for k in keep], [uv[k] for k in keep], mat, flat)

    def plain(self, I, sheet, name, mat, flip=False, skip=None, flat=False):
        self.quads(I, np.broadcast_to(np.array(atlas.swatch(sheet, name)), I.shape + (2,)), mat, flip, skip, flat)

    def mesh(self):
        m = MeshData()
        m.v = np.array(self.v, float).reshape(-1, 3)
        m.f, m.uv, m.mi, m.sharp = self.f, self.uv, self.mi, self.flat
        return m


def tint(md, sheet, name):
    """All of a primitive in one flat colour of a sheet."""
    md.uv = [atlas.swatch(sheet, name)] * len(md.uv)
    md.mi = [A if sheet == 'a' else B] * len(md.f)
    return md


def part(kind, *args, sheet='b', col='gloss', **kw):
    return tint(getattr(mk, kind)(*args, **kw), sheet, col)


def join(*mds):
    out = MeshData()
    for m in mds:
        if m is not None and len(m.f):
            out.merge(m)
    return out


def mirror(md):
    m = md.copy()
    m.mirror_x()
    return m


def frame(origin, xdir=(1, 0, 0), up=(0, 1, 0)):
    """Node matrix with its x along the hinge."""
    x = np.asarray(xdir, float); x = x / np.linalg.norm(x)
    y = np.asarray(up, float); y = y - x * np.dot(x, y); y /= np.linalg.norm(y)
    M = np.eye(4)
    M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = x, y, np.cross(x, y), origin
    return M


class Scene:
    """Collects nodes; every mesh is given in model space and stored in the frame of its node."""

    def __init__(self, mats):
        self.mats, self.nodes = mats, {}

    def node(self, name, md=None, M=None, parent=None, sharp=35):
        M = np.eye(4) if M is None else np.asarray(M, float)
        Mb = G2B @ M @ B2G
        par = self.nodes[parent] if parent else None
        if md is None:
            o = mk.empty(name, None, matrix=Mb, parent=par)
        else:
            m = md.copy()
            m.v = np.asarray(m.v) @ G2B[:3, :3].T
            used = sorted(set(m.mi))
            m.mi = [used.index(k) for k in m.mi]
            o = mk.obj(name, m, [self.mats[k] for k in used], parent=par, matrix=Mb, sharp_angle=sharp)
        self.nodes[name] = o
        return o



def section_tube(rings, uv_ring, mat, close=(False, False), flip=False):
    """Loft of closed rings (n, m, 3); uv_ring(i) gives (m + 1, 2)."""
    R = np.asarray(rings, float)
    s = Shell()
    flip = not flip                                          # rings run aft, top to +x: this way round faces outward
    I = s.verts(R)
    I = np.concatenate([I, I[:, :1]], 1)
    UV = np.stack([uv_ring(i) for i in range(len(R))])
    s.quads(I, UV, mat, flip)
    m = s.mesh()
    for end, on in zip((0, len(R) - 1), close):
        if on:
            c = len(m.v)
            m.v = np.vstack([m.v, R[end].mean(0)[None]])
            uvc = UV[end].mean(0)
            for j in range(R.shape[1]):
                f, u = [I[end, j], I[end, j + 1], c], [UV[end, j], UV[end, j + 1], uvc]
                if (end == 0) != flip:
                    f, u = f[::-1], u[::-1]
                m.f.append([int(k) for k in f]); m.uv.extend(map(tuple, u)); m.mi.append(mat); m.sharp.append(False)
    return m


def ring(c, rx, ry, n, power=2.0, twist=0.0):
    """Superellipse ring in the xy plane round c, starting at the top and turning to +x."""
    a = np.linspace(0, 2 * math.pi, n, endpoint=False) + twist
    e = 2 / power
    x = np.sign(np.sin(a)) * np.abs(np.sin(a)) ** e * rx
    y = np.sign(np.cos(a)) * np.abs(np.cos(a)) ** e * ry
    return np.stack([c[0] + x, c[1] + y, np.full(n, c[2])], -1)
