"""Repair the land fraction of a baked World survey using aligned ESA WorldCover.

The annual Sentinel-2 mosaic can end halfway across open water. Colour alone
cannot distinguish the remaining bright sea from a roof. The nearest-neighbour
WorldCover classes are categorical. Natural Earth corroborates broad water,
while small shorelines are kept on the finer grid. No extra in-flight lookup.
"""
import io
import struct
import numpy as np
from PIL import Image
from scipy.ndimage import uniform_filter, minimum_filter

WATER, BUILDING, BORDER = 80, 50, 3
CLASSES = np.zeros(256, bool)
CLASSES[[0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 100]] = True


def classified_alpha(pixels, landcover, water, *, surround=None):
    """Return a new alpha plane. Water=0 and land=255, like native_imagery."""
    if (pixels.ndim != 3 or pixels.shape[2] != 4 or pixels.dtype != np.uint8 or
            landcover.shape != pixels.shape[:2] or water.shape != landcover.shape or
            landcover.dtype != np.uint8 or water.dtype != np.uint8 or not CLASSES[landcover].all()):
        raise ValueError('Expected matching opaque coverage, WorldCover classes and RGBA')
    if surround is None:
        surround, centre = landcover, np.s_[:, :]
    else:
        centre = np.s_[BORDER:-BORDER, BORDER:-BORDER]
        if (surround.shape != tuple(v + 2 * BORDER for v in landcover.shape) or
                surround.dtype != np.uint8 or not CLASSES[surround].all() or
                not np.array_equal(surround[centre], landcover)):
            raise ValueError('Misregistered WorldCover border')
    alpha = pixels[:, :, 3].copy()
    wet = landcover == WATER
    if np.any(wet & (alpha != 0)):
        # Keep the original alpha on mixed land. Feather only into pixels
        # themselves classified as water. In a channel without coarse
        # corroboration ask for a wider, more consistent body of water.
        support = (surround == WATER).astype('f4')
        near = 1 - uniform_filter(support, 3, mode='nearest')[centre]
        wide = 1 - uniform_filter(support, 2 * BORDER + 1, mode='nearest')[centre]
        edge = np.where(water >= 128, 2 * near, np.maximum(4 * near, 2 * wide))
        maximum = np.rint(np.clip(edge, 0, 1) * 255).astype('u1')
        np.minimum(alpha, maximum, out=alpha, where=wet)

    # A mapped built-up area can contain canals. Require an unbroken
    # neighbourhood and a recorded, dark, near-neutral pixel before
    # recovering a roof in shadow. Never invent RGB in a nodata hole.
    built = landcover == BUILDING
    suspect = built & (alpha > 0) & (alpha < 255)
    if suspect.any():
        suspect &= minimum_filter(surround == BUILDING, 5, mode='constant')[centre]
        rgb = pixels[suspect, :3]
        high, low = rgb.max(axis=1), rgb.min(axis=1)
        shadow = (low >= 25) & (high <= 130) & (high - low <= 24)
        alpha[suspect] = np.where(shadow, 255, alpha[suspect])
    return alpha


def _chunks(blob):
    """Only the still WebP layouts written by native_imagery and glacier."""
    if (len(blob) < 20 or blob[:4] != b'RIFF' or blob[8:12] != b'WEBP' or
            struct.unpack_from('<I', blob, 4)[0] != len(blob) - 8):
        raise ValueError('Invalid survey container')
    chunks = {}
    i = 12
    while i < len(blob):
        if i + 8 > len(blob):
            raise ValueError('Incomplete survey chunk')
        tag, length = struct.unpack_from('<4sI', blob, i)
        end = i + 8 + length + (length & 1)
        if end > len(blob) or tag in chunks:
            raise ValueError('Bad or repeated survey chunk')
        chunks[tag] = blob[i:end]
        i = end
    if tuple(chunks) not in ((b'VP8L',), (b'VP8 ',), (b'VP8X', b'ALPH', b'VP8 ')):
        raise ValueError('Unexpected survey image layout')
    return chunks


def replace_alpha(source, alpha):
    """Preserve the VP8 colour payload exactly. For a VP8L page stay lossless."""
    chunks = _chunks(source)
    with Image.open(io.BytesIO(source)) as im:
        if alpha.ndim != 2 or alpha.dtype != np.uint8 or alpha.shape != im.size[::-1]:
            raise ValueError('Mask size or type mismatch')
        rgba = im.convert('RGBA')
    if np.array_equal(np.asarray(rgba.getchannel('A')), alpha):
        return source
    data = io.BytesIO()
    if b'VP8L' in chunks:
        rgba.putalpha(Image.fromarray(alpha))
        rgba.save(data, 'WEBP', lossless=True, method=4, exact=True)
        return data.getvalue()
    # Let the same WebP encoder write the canvas header and lossless
    # alpha subchunk for this grid. Keep the original lossy colour chunk.
    payload = chunks[b'VP8 ']
    if np.any(alpha != 255):
        plane = Image.new('RGBA', rgba.size)
        plane.putalpha(Image.fromarray(alpha))
        plane.save(data, 'WEBP', quality=75, method=2, exact=True)
        fresh = _chunks(data.getvalue())
        payload = fresh[b'VP8X'] + fresh[b'ALPH'] + payload
    return b'RIFF' + struct.pack('<I', 4 + len(payload)) + b'WEBP' + payload
