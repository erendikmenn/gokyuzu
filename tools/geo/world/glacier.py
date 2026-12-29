"""Recover high-altitude Sentinel gaps offline, without replacing actual water.

Inputs are pixel-aligned, north-up crops. ESA WorldCover 2021 v200 provides
an independent surface classification. Preserve source pixels and lake edges
wherever possible. Optional 2020 RGBNIR observations precede any estimate
from neighbouring snow and the measured GLO-90 slopes. No runtime blending.
"""
import io
import math
from pathlib import Path
import sys

import numpy as np
from PIL import Image
from scipy import ndimage

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from imagery_grade import grade

ICE = 70
WATER = 80
BARE = 60
MOSS = 100


def grid(dem, level, x, y, side):
    """Resample metres at the centres of the imagery pixels, including gutters."""
    if level not in (1, 4, 20, 50) or not (0 <= x < level and 0 <= y < level):
        raise ValueError('Outside DEM degree')
    if dem.shape != (1200, 1200) or not np.isfinite(dem).all():
        raise ValueError('Expected finite GLO-90 grid')
    u = (np.arange(side, dtype=np.float32)+.5)/side
    xx, yy = np.meshgrid((x+u)*(1200/level)-.5, (y+u)*(1200/level)-.5)
    return ndimage.map_coordinates(dem, [yy, xx], order=1, mode='nearest', output=np.float32)


def _texture(snow, rgb, heights, metres, latitude):
    # Directional modulation only in missing observations. Slope and
    # aspect come from Copernicus. Keep snow detail below the peak of
    # the existing daylight tone curve even if the local median clips.
    rise_y, rise_x = np.gradient(heights, metres, metres*max(.13, math.cos(math.radians(latitude))))
    slope = np.hypot(rise_y, rise_x)
    # The nominal morning sun is equatorward in each hemisphere. The
    # actual 3-D sun, fog and cast shadows remain the renderer's job.
    incidence = (.82-.39*rise_x-(.42 if latitude >= 0 else -.42)*rise_y)/np.sqrt(1+slope*slope)
    lit = np.clip(incidence, -.35, 1.)
    white = np.clip(np.median(rgb[snow, 1]) if np.any(snow) else 234., 213., 241.)
    value = white + 62*(lit-.79) - 30*np.clip(slope-.46, 0., 1.7)
    return np.stack([value-7., value-1., value+5.], axis=2)


def _interpolate(base, colours, observed, missing):
    # Fit a local reflectance correction to the topographic estimate.
    # Normalised filtering avoids carrying blue lakes and dark water
    # fringes into the interpolation. Use progressively wider supports.
    if not observed.any() or not missing.any():
        return base
    residual = np.clip(colours - base, -68., 34.)
    out = base.copy()
    for radius in (16, 5, 2):
        weight = ndimage.uniform_filter(observed.astype('f4'), size=2*radius+1, mode='reflect')
        mean = ndimage.uniform_filter(residual*observed[..., None], size=(2*radius+1, 2*radius+1, 1), mode='reflect')
        # A small prior damps isolated bright and dark edge pixels.
        gain = np.clip(weight*5, 0, 1)[..., None]
        out += gain*(base + mean/(weight[..., None]+.03) - out)
    return out


def recover(rgba, cover, height, latitude, level, second=None):
    """Return a new RGBA array and counts for a single 512px page.

    second, if present, is the same crop of the previous year's median
    reflectance in 1/10000 units, band-first R,G,B,NIR. No-data is zero.
    """
    if (rgba.shape != (512,512,4) or rgba.dtype != np.uint8 or
            cover.shape != rgba.shape[:2] or cover.dtype != np.uint8 or
            height.shape != cover.shape or not np.isfinite(height).all() or
            not -90 <= latitude <= 90 or level not in (1,4,20,50)):
        raise ValueError('Incompatible georeferenced pages')
    if second is not None and (second.shape != (4,512,512) or not np.isfinite(second).all()):
        raise ValueError('Incompatible RGBNIR page')
    old = rgba[:,:,3]
    metres = 111195./(512*level)
    # Exclude the ocean and the coast around sea-level glaciers even
    # where classification is imprecise. No extrapolation on level water.
    high = height > 160
    ice = (cover == ICE) & high
    wet = old < 245
    candidates = ice & wet
    result = rgba.copy()
    stats = {'observed':0,'estimated':0,'rock':0}
    if not np.any(candidates):
        return result, stats
    # Bare cliff no-data slivers follow the ice boundary. Require both
    # positive land classification and proximity to snow. Exclude other
    # land uses, permanent water, wetlands, clouds and unknown classes.
    close = ndimage.distance_transform_edt(~ice, sampling=(metres, metres*max(.13, math.cos(math.radians(latitude))))) < 180.
    rock = ((cover == BARE)|(cover == MOSS)) & wet & close & high
    valid = candidates | rock
    if second is not None:
        r,g,b,nir = second
        measured = (nir > 580) & (r > 400) & (g > 500) & (b > 460) & (g < 2.2*nir)
        use = valid & measured
        if np.any(use):
            result[use,:3] = grade(second[:3].astype('f4')*.0001)[use]
            stats['observed'] = int(use.sum())
            valid &= ~use
    # Preserve the original colours of already opaque observations. A
    # partially transparent pixel lives on the margin of the real mask.
    rgb = result[:,:,:3].astype('f4')
    if valid.any():
        observed = ((old>=245)|((candidates|rock)&~valid)) & (rgb.min(axis=2)>75)
        seen = observed & ice
        approx = _texture(seen, rgb, height.astype('f4'), metres, latitude)
        value = _interpolate(approx, rgb, seen, valid & ice)
        cliff = valid & rock
        if cliff.any():
            soil = observed & ((cover==BARE)|(cover==MOSS))
            stone = approx*.72 + np.array([8., 5., 1.], dtype='f4')
            edge = _interpolate(stone, rgb, soil, cliff)
            value[cliff] = edge[cliff]
        result[valid,:3] = np.rint(value[valid]).clip(0,255).astype('u1')
        stats['estimated'] = int(valid.sum())
    stats['rock'] = int(rock.sum())
    result[candidates | rock,3] = 255
    return result, stats


def encode(pixels):
    """Avoid a second lossy encode of adjacent roads, ice, and lake pixels."""
    result = io.BytesIO()
    image = Image.fromarray(pixels)
    image.save(result, format='WEBP', lossless=True, method=4, exact=True)
    return result.getvalue()
