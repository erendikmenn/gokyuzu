"""Windows whose land/water or road mask changed with the draft inputs (water: v2_pbf_water.py, base layers outside
the core: v2_pbf_osm.py), for re-generation.

    .venv/bin/python tools/mapexp/v2_rewater.py --ring <region> [--apply]

Run the draft command first: ensure_cell() moves a cell drafted with other water to cell_old/<stamp>/ and re-drafts it.
Each finished window records the water it was generated against (st['water']; none = the game's 32 m mask, before
water.wkb). For each window of the ring this compares the water mask of its 512 m rectangle in that draft (the
cell_old/<stamp>/ archive, or cell/ where the cell still has that water) with the current one. A window changes when
more than PCT of its water or road pixels flip or the thickest flipped water band is wider than BAND_M: a G2 image drawn against the old
coast would put quays or sea in the wrong place there.
Without --apply only the list and the counts are printed. With --apply (refused while a run is active) changed windows
go back to pending, their earlier record moving to st['prev'] (output images are never overwritten: run_window picks
the next free file index); unchanged windows get the current water id, which assemble requires.
"""
import argparse
import json
import subprocess
import time

import numpy as np
from scipy import ndimage

import v2_city as vc

PCT, BAND_M = 0.005, 8.0
VIS = (4, 5, 6, 7, 8, 10, 16)   # area classes v2_draft paints (residential 1 left out: it covers whole districts)


def mask_crop(stamp, x0, z0, key):
    """Window mask (water, road > 0, or the cls class map) from the drafts made with inputs `stamp`."""
    n = vc.WPX
    out = None
    for c in vc.cells_of_rect(x0, z0, x0 + vc.WM, z0 + vc.WM):
        d = vc.CITY / 'cell' / f'{c[0]}_{c[1]}'
        if not vc.cell_in_core(*c) and vc.water_stamp(d) != stamp:
            d = vc.cell_old_dir(stamp, *c)
            if not (d / 'masks.npz').exists(): raise SystemExit(f'no draft of cell {c} with inputs {stamp}')
        m = np.load(d / 'masks.npz')[key]
        m = m if key == 'cls' else m > 0
        cx0, cz0 = c[0] * vc.CELL, c[1] * vc.CELL
        ax0, az0 = max(x0, cx0), max(z0, cz0)
        ax1, az1 = min(x0 + vc.WM, cx0 + vc.CELL), min(z0 + vc.WM, cz0 + vc.CELL)
        si, sj = int(round((ax0 - (cx0 - vc.MARGIN)) / vc.RES)), int(round((az0 - (cz0 - vc.MARGIN)) / vc.RES))
        di, dj = int(round((ax0 - x0) / vc.RES)), int(round((az0 - z0) / vc.RES))
        w, h = int(round((ax1 - ax0) / vc.RES)), int(round((az1 - az0) / vc.RES))
        if out is None: out = np.zeros((n, n), m.dtype)
        out[dj:dj + h, di:di + w] = m[sj:sj + h, si:si + w]
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--ring', required=True)
    ap.add_argument('--apply', action='store_true')
    a = ap.parse_args()
    a.pilot = False
    wid = vc.water_id()
    if wid is None: raise SystemExit('no water.wkb: run v2_pbf_water.py --extract --build first')
    if a.apply and subprocess.run(['pgrep', '-f', '[v]2_city.py run'], capture_output=True).returncode == 0:
        raise SystemExit('a v2_city.py run is active: it would overwrite the reset states; stop it first')
    wins = vc.windows_of(vc.select(a))
    lack = [c for c in vc.cells_needed(wins) if not vc.cell_current(*c)]
    if lack: raise SystemExit(f'cells not re-drafted yet {lack}: run the draft command first')
    changed, same, rows = [], [], []
    for w in wins:
        st = vc.wstate(w)
        if st['state'] == 'pending' or st.get('water') == wid:   # nothing to compare / already against this water
            rows.append({'win': list(w), 'state': st['state'], 'current': True}); continue
        x0, z0 = w[0] * vc.SM, w[1] * vc.SM
        gen = st.get('water_gen', st.get('water'))   # the water the image was made on (not a later sub-threshold stamp)
        diff = mask_crop(gen, x0, z0, 'water') != mask_crop(wid, x0, z0, 'water')
        rdiff = float((mask_crop(gen, x0, z0, 'road') != mask_crop(wid, x0, z0, 'road')).mean())
        ca, cb = mask_crop(gen, x0, z0, 'cls'), mask_crop(wid, x0, z0, 'cls')
        ca, cb = np.where(np.isin(ca, VIS), ca, 0), np.where(np.isin(cb, VIS), cb, 0)
        cdiff = float((ca != cb).mean())
        pct = max(float(diff.mean()), rdiff, cdiff)
        band = float(ndimage.distance_transform_edt(diff).max()) * 2 * vc.RES if diff.any() else 0.0
        rows.append({'win': list(w), 'state': st['state'], 'from': gen, 'pct': round(pct, 5), 'road_pct': round(rdiff, 5), 'cls_pct': round(cdiff, 5), 'water_pct': round(float(diff.mean()), 5), 'band_m': round(band, 1)})
        why = '/'.join(k for k, hit in (('water', diff.mean() > PCT or band > BAND_M), ('road', rdiff > PCT), ('cls', cdiff > PCT)) if hit)
        (changed if pct > PCT or band > BAND_M else same).append((w, st, pct, band, why))
    from collections import Counter
    print(f'{len(wins)} windows, {len(changed)} changed (>{PCT:.1%} pixels or band >{BAND_M} m):',
          dict(Counter(st['state'] for _, st, _, _, _ in changed)), f'{len(same)} unchanged')
    for w, st, pct, band, why in changed: print(f'  {w[0]}_{w[1]} {st["state"]:8s} {pct:6.2%} band {band:5.1f} m  {why}')
    (vc.CITY / 'review').mkdir(exist_ok=True)
    (vc.CITY / 'review' / f'rewater_{a.ring}.json').write_text(json.dumps(rows))
    if a.apply:
        for w, st, pct, band, _ in changed:
            vc.wsave(w, {'state': 'pending', 'attempts': [], 'prev': st,
                         'rewater': {'from': st.get('water_gen', st.get('water')), 'to': wid, 't': round(time.time()), 'pct': round(pct, 5), 'band_m': round(band, 1)}})
        for w, st, _, _, _ in same:
            st.setdefault('water_gen', st.get('water')); st['water'] = wid; vc.wsave(w, st)
        print(f'{len(changed)} windows back to pending, {len(same)} stamped {wid}')


if __name__ == '__main__':
    main()
