"""Layer streets, village roofs, orchards and beaches onto the optical composite."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache, partial
import json
import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
import shapely as sh

from features import catalogue, nearby
from quarters import shade
from relief import G, NORTH, mask
from shoreline import sea
from surface import FOREST, PARK, ORCHARD, PLAZA, PATH, SERVICE, STREET, ROAD, EXPRESS, RAIL, ROOF
from sector import TERRAIN, META
from quadtree import bounds

N = 1024
OVER = 32
WIDTH = N+2*OVER
PARKS = {FOREST: (42, 77, 46, 52), ORCHARD: (99, 113, 52, 48), PARK: (102, 144, 78, 135),
         PLAZA: (169, 166, 151, 138), 'quay': (148, 140, 121, 252),
         'lawn': (94, 136, 59, 223), 'plaza': (209, 189, 163, 238),
         'play': (94, 131, 135, 241), 'flower': (69, 111, 65, 231)}
STREETS = {PATH: (188, 177, 154, 139), SERVICE: (148, 144, 135, 190), STREET: (129, 128, 122, 216),
           ROAD: (98, 100, 99, 232), EXPRESS: (87, 90, 91, 246), RAIL: (102, 88, 79, 240)}
TILE = [(161, 92, 76), (151, 81, 63), (167, 105, 81), (141, 80, 66), (177, 99, 76), (137, 86, 75)]
FLAT = [(178, 173, 162), (145, 142, 136), (177, 168, 156), (151, 151, 143), (190, 182, 159)]
FARM = [(179, 191, 187), (171, 182, 173), (199, 205, 194)]
LOTS = [(100, 128, 65), (156, 155, 106), (153, 157, 109), (107, 134, 79),
        (129, 133, 90), (155, 147, 103), (83, 116, 68)]


@lru_cache(None)
def array(kind):
    return G.array(kind)


def sample(a, x0, z0, step):
    """A filtered halo keeps grading, lane strokes and sharpening continuous."""
    x, z = (x0-G.x)/G.pixel, (z0-G.z)/G.pixel
    d = WIDTH*step/G.pixel
    i, j = max(0, int(x)-6), max(0, int(z)-6)
    piece = Image.fromarray(np.asarray(a[j:math.ceil(z+d)+6, i:math.ceil(x+d)+6]))
    return piece.transform((WIDTH, WIDTH), Image.Transform.EXTENT, (x-i, z-j, x-i+d, z-j+d),
                           Image.Resampling.BICUBIC)


def composite(img, layer):
    img.paste(layer, mask=layer.getchannel('A'))


def ground(x0, z0, step):
    rgb = sample(array('rgb')[:, :, :3], x0, z0, step)
    img = rgb.filter(ImageFilter.UnsharpMask(radius=5.7/step, percent=99, threshold=3))
    if step > 2 or z0 < NORTH:
        return img
    cover = np.asarray(sample(array('veg'), x0, z0, step), np.float32)
    h = np.asarray(sample(array('height'), x0, z0, step))
    # Satsuma rows in the Gümüldür lowlands. Draw through NDVI and elevation
    # so the pattern cannot continue over the barren hills or the bay.
    px = (np.arange(WIDTH, dtype=np.float32)+.5)*step
    x, z = x0+px[None, :], z0+px[:, None]
    trees = np.clip((cover-87)/47, 0, 1)
    orchard = (np.clip((56-h)/28, 0, 1) * np.clip((x+168500)/1200, 0, 1)
               * np.clip((-160400-x)/1300, 0, 1) * np.clip((z-324000)/1300, 0, 1))
    u, v = x*.952+z*.304, z*.952-x*.304
    angle = np.sin(np.floor(u/176)*3.71+np.floor(v/115)*8.11)*.41
    rows = np.cos((u % 176+(v % 115)*angle)*.905) + np.cos((v % 115-(u % 176)*angle)*1.03)
    texture = np.sin(.57*x+.28*z) * np.sin(.83*z-.25*x)
    gain = 1 + trees*(.034*texture+orchard*(.069*rows-.016))
    pixels = np.asarray(img).astype('float32')*gain[:, :, None]
    pixels[:, :, 1] += 5*trees
    return Image.fromarray(np.clip(pixels, 0, 255).astype('uint8'))


def coast(img, groups, x, z, step, project):
    square = sh.box(x, z, x+WIDTH*step, z+WIDTH*step)
    sea_mask = sea().intersection(square)
    lakes = [sh.Polygon(poly).buffer(0) for poly, _ in groups['water']]
    shapes = lakes + ([] if sea_mask.is_empty else [sea_mask])
    if not shapes and not groups['beach']:
        return None
    wet = mask(shapes, (WIDTH, WIDTH), x, z, step) if shapes else None
    if groups['beach'] and (wet is None or not wet.all()):
        pad = 48
        first = int(math.floor((x-G.x)/G.dem))
        top = int(math.floor((z-G.z)/G.dem))
        i, j = max(0, first-pad), max(0, top-pad)
        span = math.ceil(WIDTH*step/G.dem)+pad
        little = array('water')[j:top+span, i:first+span]
        if little.any():
            metres = nd.distance_transform_edt(~little.view(bool)).astype('float32')*G.dem
            px = (np.arange(WIDTH, dtype=np.float32)+.5)*step
            a, b = (x-G.x+px)/G.dem-i, (z-G.z+px)/G.dem-j
            d = nd.map_coordinates(metres, np.broadcast_arrays(b[:, None], a[None, :]), order=1, mode='nearest')
            sand = Image.new('L', img.size)
            paint = ImageDraw.Draw(sand)
            for polygon, _ in groups['beach']:
                paint.polygon(project(polygon), fill=255)
            east = x+px[None, :]
            south = z+px[:, None]
            opacity = np.asarray(sand.filter(ImageFilter.GaussianBlur(.61/step)), np.float32)*.94
            streaks = 2.9*np.sin(.9*east+.23*south) + 2.1*np.cos(1.26*south-.31*east)
            tone = np.clip(d/6, 0, 1)*34 + 3*np.sin(d*.51) + streaks
            colour = np.clip(tone[:, :, None]+np.array([178, 158, 121], np.float32), 0, 255)
            img.paste(Image.fromarray(colour.astype('uint8')), mask=Image.fromarray(opacity.astype('uint8')))
    return Image.fromarray((~wet).astype('uint8')*255) if wet is not None else None


def dashes(draw, path, px):
    period, on, dist = 10/px, 4/px, 0
    for (ax, az), (bx, bz) in zip(path, path[1:]):
        dx, dz = bx-ax, bz-az
        length = math.hypot(dx, dz)
        if length <= 0:
            continue
        t = -dist
        while t < length:
            a, b = max(t, 0)/length, min(t+on, length)/length
            if b > a:
                draw.line([(ax+dx*a, az+dz*a), (ax+dx*b, az+dz*b)], (233, 226, 206, 212))
            t += period
        dist = (dist+length) % period


def pitch(pen, path, sport, step):
    soccer = sport in ('soccer', 'football')
    colour = (66, 128, 88, 239) if soccer else (105, 145, 139, 234)
    pen.polygon(path, fill=colour, outline=(197, 205, 189, 247))
    if step > 1 or len(path) != 5 or not soccer:
        return
    pts = np.asarray(path[:4])
    if math.dist(*pts[:2]) < math.dist(*pts[1:3]):
        pts = np.roll(pts, 1, axis=0)
    centre = pts.mean(axis=0)
    x, z = (pts[1]-pts[0])*.44, (pts[-1]-pts[0])*.432

    def trace(uv):
        pen.line([tuple(centre+x*u+z*v) for u, v in uv], fill=(227, 228, 206, 245))

    trace([(-1, -1), (1, -1), (1, 1), (-1, 1), (-1, -1)])
    trace([(0, -1), (0, 1)])
    for d in (-1, 1):
        trace([(d, -.53), (.64*d, -.53), (.64*d, .53), (d, .53)])
        trace([(d, -.24), (.87*d, -.24), (.87*d, .24), (d, .24)])
    r = math.hypot(*z)*.28
    pen.ellipse(tuple(centre-r)+tuple(centre+r), outline=(215, 221, 207, 241))


def streets(img, shapes, step):
    def penwidth(width):
        return max(1, round(width/step))

    layer = Image.new('RGBA', img.size)
    pen = ImageDraw.Draw(layer)
    if step <= 2:
        # Driveways and walled villa gardens sit below roads and shared parks.
        # Keep the vegetation colour tied to the same stable house seed.
        for path, (kind, _, _, seed) in shapes[ROOF]:
            if kind not in ('hotel', 'house'):
                continue
            shade = LOTS[int(seed*len(LOTS)) % len(LOTS)]
            pen.line(path+[path[0]], fill=(*shade, 163), width=penwidth(6+seed*5), joint='curve')
        for path, (kind, _, _, _) in shapes[ROOF]:
            if kind in ('hotel', 'house'):
                pen.line(path+[path[0]], fill=(205, 195, 173, 192), width=penwidth(2.63), joint='curve')
    for key, colour in PARKS.items():
        for path, _ in shapes[key]:
            pen.polygon(path, fill=colour)
    for key, colour in STREETS.items():
        if key >= STREET:
            for p, width in shapes[key]:
                pen.line(p, fill=(192, 182, 161, 201), width=penwidth(width+2.65), joint='curve')
        for p, width in shapes[key]:
            pen.line(p, fill=colour, width=penwidth(width), joint='curve')
        if key in (ROAD, EXPRESS) and step <= 1:
            for p, _ in shapes[key]:
                dashes(pen, p, step)
    for path, sport in shapes['court']:
        pitch(pen, path, sport, step)
    for path, w in shapes['walk']:
        pen.line(path, fill=(143, 127, 105, 246), width=penwidth(w+1.4), joint='curve')
        pen.line(path, fill=(217, 208, 186, 249), width=penwidth(w), joint='curve')
        if step <= .5:
            pen.line(path, fill=(184, 171, 151, 211), width=penwidth(.36), joint='curve')
    composite(img, layer)


@lru_cache(None)
def objects():
    rows = list(shade())
    return sh.STRtree([sh.Polygon(p) for p, _ in rows]), rows


def roofs(img, shapes, step):
    layer = Image.new('RGBA', img.size)
    paint = ImageDraw.Draw(layer)
    for pts, h in shapes.get('contact', ()):
        d = .51*h/step
        paint.polygon([(u+d, v-d*.26) for u, v in pts], fill=(31, 36, 37, 88))
        paint.polygon(pts, fill=(34, 34, 37, 119))
    for pts, (kind, shape, height, seed) in shapes[ROOF]:
        if kind == 'greenhouse':
            continue
        d = min(12, height*.6)/step
        paint.polygon([(u+d, v-.26*d) for u, v in pts], fill=(28, 33, 37, 87))
        paint.line(pts+[pts[0]], fill=(56, 49, 40, 91), width=max(1, round(1.6/step)), joint='curve')
    composite(img, layer.filter(ImageFilter.GaussianBlur(.82/step)))
    layer = Image.new('RGBA', img.size)
    paint = ImageDraw.Draw(layer)
    for pts, (kind, shape, height, seed) in shapes[ROOF]:
        palette = FARM if kind == 'greenhouse' else (TILE if shape != 'flat' else FLAT)
        colour = palette[int(seed*len(palette)) % len(palette)]
        paint.polygon(pts, fill=(*colour, 232))
        if step <= 2 and len(pts) == 4 and shape != 'flat':
            centre = tuple(sum(p[i] for p in pts)/4 for i in (0, 1))
            for i, (u, v) in enumerate(pts):
                if .5*(u+pts[i-1][0]) > centre[0]:
                    paint.polygon([pts[i-1], (u, v), centre], fill=(*(int(a*.84) for a in colour), 230))
    for path, _ in shapes['pool']:
        if step <= 1:
            for width, tone in [(4.7, (222, 211, 181, 213)), (1.76, (229, 226, 211, 249))]:
                paint.line(path+[path[0]], fill=tone, width=max(1, round(width/step)), joint='curve')
        paint.polygon(path, fill=(44, 162, 197, 251), outline=(83, 201, 214, 246), width=max(1, round(.95/step)))
    composite(img, layer)


def direct(key):
    x, z, size = bounds(*key)
    step = size/N
    x0, z0 = x-OVER*step, z-OVER*step

    def project(poly):
        return [((a-x0)/step, (b-z0)/step) for a, b in poly]

    groups = nearby(x, z, size, pad=max(40, OVER*step+16))
    if step <= 1:
        tree, objects_by_id = objects()
        extent = sh.box(x0-4, z0-4, x0+WIDTH*step+4, z0+WIDTH*step+4)
        groups['contact'] = [objects_by_id[i] for i in sorted(tree.query(extent))]
    shapes = {k: [(project(pts), t) for pts, t in rows] for k, rows in groups.items()}
    for k in (*PARKS, *STREETS, 'court', ROOF, 'pool', 'walk'):
        shapes.setdefault(k, [])
    img = ground(x0, z0, step)
    alpha = coast(img, groups, x0, z0, step, project)
    streets(img, shapes, step)
    roofs(img, shapes, step)
    if alpha is not None:
        img.putalpha(alpha)
    img = img.crop((OVER, OVER, N+OVER, N+OVER))
    return img.resize((512, 512), Image.Resampling.LANCZOS)


def path(k):
    level, i, j = k
    return TERRAIN / f'img/{level}/{i}_{j}.webp'


def tile(key, keys):
    level, i, j = key
    children = [(level+1, 2*i+u, 2*j+v) for v in range(2) for u in range(2)]
    if all(k in keys for k in children):
        m = Image.new('RGBA', (1024, 1024))
        for k in children:
            with Image.open(path(k)) as child:
                m.paste(child, (512*(k[1]%2), 512*(k[2]%2)))
        img = m.resize((512, 512), Image.Resampling.BOX)
    else:
        img = direct(key)
    if img.mode == 'RGBA' and img.getchannel('A').getextrema() == (255, 255):
        img = img.convert('RGB')
    img.save(path(key), 'WEBP', method=3, quality=87 if level >= 9 else 83)
    return path(key).stat().st_size


def main(jobs):
    keys = {tuple(k) for k in json.loads(META.read_text())['photos']}
    catalogue()
    objects()
    sea()
    with ThreadPoolExecutor(max_workers=jobs) as pool:
        for level in sorted({k[0] for k in keys}, reverse=True):
            (TERRAIN/'img'/str(level)).mkdir(exist_ok=True, parents=True)
            sizes = list(pool.map(partial(tile, keys=keys), sorted(k for k in keys if k[0] == level)))
            print('L', level, len(sizes), 'photos', round(sum(sizes)/1e6, 2), 'MB', flush=True)


if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--jobs', type=int, default=4)
    main(p.parse_args().jobs)
