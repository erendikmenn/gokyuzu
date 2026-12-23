"""Blender smoke check. Run with -b --factory-startup --python-exit-code 1 -P blender/landmarks_tr/test_occlusion.py."""
import sys
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent))
from occlusion import bake_ao


def panel(z, x=0, colour=(1., .6, .23)):
    return SimpleNamespace(v=[(x+u, v, z) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))],
                           f=[(0, 1, 2, 3)], col=[colour]*4)


def sample():
    meshes = dict(room=panel(0.), sky=panel(.11), open=panel(0., 4.), lamp=panel(.07))
    mats = {k: SimpleNamespace(use_backface_culling=True) for k in meshes}
    b = SimpleNamespace(mb=meshes, M=mats)
    assert bake_ao(b, skip={'lamp'}) is b
    return {k: m.col for k, m in meshes.items()}


a = sample()
assert a == sample(), 'non-deterministic ambient occlusion'
assert a['sky'] == a['open'] == a['lamp'] == panel(0).col
assert all(.2 < colour[0] < .91 for colour in a['room'])
assert all(abs(c[1]/c[0]-.6) < 1e-6 for c in a['room'])
print('PASS vertex visibility, tint preservation, excluded lights and deterministic output')
