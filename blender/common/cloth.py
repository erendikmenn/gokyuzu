"""ck_cloth.png: the weave of a crew's clothes (airline_crew.py). For the painters outside Blender: numpy and PIL only."""
import math

import numpy as np
from PIL import Image


def cloth(size=256, mean=.80, seed=5):
    """Weave of the crew's clothes, grey, repeats in both directions: twill lines, uneven threads, soft creases. The mean is `mean` (linear) and
    the corner holds a plain spot of it for everything that is not cloth (PLAIN in airline_crew.py)."""
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:size, 0:size] / size
    fy, fx = np.meshgrid(np.fft.fftfreq(size) * size, np.fft.fftfreq(size) * size, indexing='ij')

    def noise(low, high, stretch=1.0):                                 # (band of waves per tile, so it repeats)
        f = np.hypot(fx * stretch, fy)
        n = np.fft.ifft2(np.fft.fft2(rng.standard_normal((size, size))) * np.exp(-(f / high) ** 2) * (1 - np.exp(-(f / low) ** 2))).real
        return n / n.std()
    k, tau = 28, 2 * math.pi
    twill = np.sin(tau * k * (x + y) + .5 * noise(3, 12))
    thread = np.sin(tau * 2 * k * (x - y))
    v = 1 + .105 * np.clip(twill * 1.3, -1, 1) + .035 * thread + .045 * noise(20, 90) + .060 * noise(1.5, 7, .55)
    v *= mean / v.mean()
    v[:12, :12] = mean
    v = np.clip(v, 0, 1)
    v = np.where(v <= .0031308, v * 12.92, 1.055 * np.power(v, 1 / 2.4) - .055)
    return Image.fromarray((v * 255).round().astype(np.uint8)).convert('RGB')
