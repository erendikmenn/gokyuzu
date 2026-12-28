"""Shared Sentinel-2 display transform for local mosaics and streamed tiles."""
import numpy as np

# ---------------------------------------------------------------- grade
# Display transform matched to the San Francisco imagery (graded NAIP, assets/sf/terrain/img L6 land pixels: luminance
# p5/p25/p50/p75/95 = 62/88/116/146/181, mean saturation 0.17). Sentinel-2 L2A is atmospherically corrected (no haze
# offset). A plain sRGB encode of reflectance x GAIN gives İstanbul land luminance 77/85/106/134/171 (the dark end is
# mostly forest, compressed); the tone curve below moves those quantiles ~60-80 % of the way to San Francisco's with a
# local slope <= 1.9 (forest texture is not blown up into noise); colour ratios are kept, then saturation is scaled.
GAIN = 2.35          # reflectance multiplier before the sRGB transfer
TONE = [(0, 0), (60, 44), (77, 66), (85, 81), (106, 112), (134, 141), (171, 177), (215, 218), (255, 255)]
SAT = 0.85           # saturation relative to the plain encode (red roofs and summer greens are stronger than NAIP's)
SHARP = (1.2, 0.55)  # unsharp mask sigma (px of the output canvas), amount (core 4 m canvas)
_TONE_LUT = None


def srgb(x):
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(np.maximum(x, 0.0031308), 1 / 2.4) - 0.055)


def tone_lut():
    global _TONE_LUT
    if _TONE_LUT is None:
        from scipy.interpolate import PchipInterpolator
        xs, ys = zip(*TONE)
        _TONE_LUT = PchipInterpolator(np.array(xs) / 255.0, np.array(ys) / 255.0)(np.linspace(0, 1, 4096)).astype(np.float32)
    return _TONE_LUT


def grade(refl):
    """(3, h, w) float32 surface reflectance -> (h, w, 3) uint8 display colour (row chunks, bounded memory)."""
    out = np.empty(refl.shape[1:] + (3,), np.uint8)
    lut = tone_lut()
    for r in range(0, refl.shape[1], 1024):
        v = srgb(np.clip(refl[:, r:r + 1024] * GAIN, 0, 1)).astype(np.float32)
        lum = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]
        new = lut[np.clip((lum * 4095).astype(np.int32), 0, 4095)]
        v = v * (new / np.maximum(lum, 1e-4))[None]
        v = new[None] + (v - new[None]) * SAT
        out[r:r + 1024] = np.clip(np.moveaxis(v, 0, -1) * 255 + 0.5, 0, 255).astype(np.uint8)
    return out


def unsharp(img, sigma, amount):
    from scipy import ndimage
    f = img.astype(np.float32)
    blur = np.stack([ndimage.gaussian_filter(f[..., c], sigma) for c in range(3)], -1)
    return np.clip(f + (f - blur) * amount + 0.5, 0, 255).astype(np.uint8)
