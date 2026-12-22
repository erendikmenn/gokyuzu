"""Soft highlights for the İstanbul ground imagery (assets/ist/terrain/img, Sentinel-2).

White roofs and concrete are single bright 4 m pixels in the photograph; magnified under a low flight they lie on the ground as
glowing white pools beside the modelled buildings (Beşiktaş quay, Kalamış, Başakşehir). Above KNEE the brightness is compressed,
hue and coverage (alpha) stay. Reads the pristine tiles, writes levels 4-6, repeatable.

  python tools/geo/terrain_soften_ist.py --base <pristine assets/ist/terrain/img> [--jobs 6]
"""
import argparse
import filecmp
import glob
import os
import shutil
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'ist', 'terrain', 'img')
KNEE, SLOPE = 160.0, 0.4


def restore(src, dst):
    """A tile no rule touches (any more) is the pristine one again."""
    if not os.path.exists(dst) or not filecmp.cmp(src, dst, shallow=False):
        shutil.copyfile(src, dst + '.new')
        os.replace(dst + '.new', dst)


def soften(job):
    src, dst = job
    im = Image.open(src)
    a = np.asarray(im)
    rgb = a[..., :3].astype(np.float32)
    lum = rgb @ np.array([0.299, 0.587, 0.114], np.float32)
    if not (lum > KNEE).any():
        restore(src, dst)
        return 0, 0
    k = np.where(lum > KNEE, (KNEE + (lum - KNEE) * SLOPE) / np.maximum(lum, 1), 1.0)[..., None]
    out = a.copy()
    out[..., :3] = np.clip(np.round(rgb * k), 0, 255).astype(np.uint8)
    Image.fromarray(out, im.mode).save(dst + '.new', 'WEBP', quality=86, method=6, exact=True)
    os.replace(dst + '.new', dst)
    return os.path.getsize(src), os.path.getsize(dst)


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--base', required=True)
    ap.add_argument('--jobs', type=int, default=6)
    a = ap.parse_args()
    assert not os.path.samefile(a.base, OUT), 'the base must be a pristine copy, not the published tiles'
    for lv in (4, 5, 6):
        jobs = [(p, os.path.join(OUT, str(lv), os.path.basename(p))) for p in sorted(glob.glob(os.path.join(a.base, str(lv), '*.webp')))]
        with ProcessPoolExecutor(a.jobs) as ex:
            r = [x for x in ex.map(soften, jobs, chunksize=8) if x[0]]
        print(f'level {lv}: {len(r)} of {len(jobs)} tiles, {sum(x[0] for x in r) / 1e6:.2f} -> {sum(x[1] for x in r) / 1e6:.2f} MB')
