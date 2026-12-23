"""Tile of flight-suit cloth for crew_dress.py (project venv): python crew_cloth.py <out.png> [size]; 1.5 texels per mm
Twill, slubs and soft creases that run round the limb; grey, it multiplies the crew's vertex colours. Repeats on all sides."""
import sys

import numpy as np
from PIL import Image


def periodic(n, seed, stretch, low, high, slope=1.0):
    """Tileable noise, 0 +- 1: a band of wavelengths (cycles per tile), `stretch` times longer along u than along v."""
    rng = np.random.default_rng(seed)
    f = np.fft.fftfreq(n) * n
    fu, fv = np.meshgrid(f, f)
    r = np.hypot(fu * stretch, fv)
    amp = np.where((r >= low) & (r <= high), 1 / np.maximum(r, 1) ** slope, 0)
    x = np.fft.ifft2(np.fft.fft2(rng.standard_normal((n, n))) * amp).real
    return x / x.std()


def main(out, n=256):
    y, x = np.mgrid[0:n, 0:n]
    crease = periodic(n, 4, 2.6, 2, 14, 1.4)
    slope = np.roll(crease, n // 100, 0) - np.roll(crease, -(n // 100), 0)             # lit from one side: folds, not blots
    slope /= slope.std()
    ridge = 1 - np.minimum(1, np.abs(periodic(n, 9, 2.2, 2, 9, 1.2)) * 1.5)      # a few sharp creases
    k = n // 128
    twill = np.sin(2 * np.pi * (x + y) * 26 * k / n / k * 3) * 0.6 + np.sin(2 * np.pi * (x - y) * 78 / n) * 0.4
    slub = periodic(n, 21, 0.12, 12, 90, 0.4) + periodic(n, 22, 9.0, 12, 90, 0.4)
    v = 0.74 + 0.135 * np.clip(slope, -2, 1.7) + 0.030 * np.clip(crease, -2, 2) - 0.05 * ridge ** 5 + 0.075 * twill + 0.030 * slub + 0.018 * periodic(n, 33, 1, 40, 250, 0)
    v = np.clip(v, 0.35, 1.0)
    rgb = np.stack([v, v * 0.995, v * 0.97], -1)
    srgb = 1.055 * rgb ** (1 / 2.4) - 0.055
    Image.fromarray(np.uint8(srgb * 255 + 0.5)).save(out)


if __name__ == '__main__':
    main(sys.argv[1], *(int(a) for a in sys.argv[2:]))
