"""Draws the flags of the installed city tiles again after turkish() in kit.py changed, everything else in the tiles untouched.

  python tools/geo/tr/towns/flags.py l0/160_52 l1/80_26 ...     tiles with a flag of an earlier build in them

Flags out of OpenStreetMap and rows without an id cannot be named to add.py. A flag is found by its red on the panel layer; its
pole, height and bearing are read off it, pole and cloth go, and the row is drawn anew. The near tiles come first: only
their vertices know the pole. Flags in the present cloth are not found and stay.
"""
import sys

import numpy as np

from add import CITY, arrays, pick, tile        # (first: it sets the region)
import city_ist as city
import city_mesh as mesh

RED, PANEL = (230, 15, 20), mesh.LAYER['panel']


def old_red(a):
    return (np.abs(a[5][:, :3].astype(int)-RED).max(1) < 3) & (a[4][:, 0] == PANEL)


def centre(level, name):
    i, j = map(int, name.split('_'))
    size = city.T1*(.5, 1, 2, 2)[level]
    return ((i+.5)*size, (j+.5)*size) if level else ((i//2+.5)*city.T1, (j//2+.5)*city.T1)


def poles(name):
    """The rows of the old flags in a near tile."""
    a, c = arrays(CITY / f'l0/{name}.glb'), centre(0, name)
    red, out = old_red(a), []
    for x, z in np.unique(a[3][red].round(2), axis=0):
        P = a[0][red & (np.hypot(a[3][:, 0]-x, a[3][:, 1]-z) < .1)]
        d = np.hypot(P[:, 0]-x, P[:, 2]-z)
        end = P[d > d.max()-.05].mean(0)
        out.append(dict(k='flag', o=[float(x+c[0]), float(z+c[1])], h=round(float(P[:, 1].max())+.3, 2),
                        b=round(float(np.degrees(np.arctan2(end[0]-x, z-end[2])))+1.7, 1)))           # (1.7: the wave's own turn at the free end)
    return out


def main(tiles):
    todo = [(int(t[1]), t[3:]) for t in sorted(tiles)]
    near = {name: poles(name) for level, name in todo if level == 0}
    rows = sum(near.values(), [])
    for level, name in todo:
        c = centre(level, name)
        half = city.T1*(.5, .5, 1, 1)[level]
        here = [r for r in rows if abs(r['o'][0]-c[0]) <= half and abs(r['o'][1]-c[1]) <= half] if level else near[name]

        def without(a, c):
            red, gone = old_red(a), np.zeros(len(a[0]), bool)
            white = (a[4][:, 0] == PANEL) & (a[5][:, :3].min(1) > 250)
            for r in here:
                d = np.hypot(a[0][:, 0]+c[0]-r['o'][0], a[0][:, 2]+c[1]-r['o'][1])
                by = d < r['h']*.4
                y = a[0][:, 1]
                if not (red & by).any():
                    raise SystemExit(f'l{level}/{name}: no flag at {r["o"]}')
                low = y[red & by].min()
                own = np.hypot(a[3][:, 0]+c[0]-r['o'][0], a[3][:, 1]+c[1]-r['o'][1]) < .1 if level == 0 else True
                gone |= own & ((red & by) | (white & by & (y > low)) | (white & (d < .8)))
            print(f'l{level}/{name}: {len(here)} flags, {gone.sum()} vertices out, {(old_red(a) & ~gone).sum()} of the old red left')
            return pick(a, ~gone)
        tile(level, name, here, (), without)


if __name__ == '__main__':
    main(sys.argv[1:])
