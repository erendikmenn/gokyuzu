"""Original glazing, night windows and folded sheet-metal finishes for Mistral İzmir."""
import numpy as np

from istkit import lin, material
from lmkit import texture


def glazing(office, lod):
    """One repeating elevation per tower. Shader nightK illuminates the same panes as in daylight."""
    side = 'facets' if office else 'terraces'
    name = f'mistral_{side}_{lod}'
    cols, rows = (24, 12) if office else (16, 8)
    size = (512 if office else 256) >> lod
    n = np.random.default_rng(623 if office else 617)
    # Evaluate the small middle tier at high resolution too. Averaging the fine
    # mullions avoids one whole run of frames disappearing on the distant tower.
    y, x = np.indices((512, 512), dtype=np.float32) + .5
    x *= cols/512
    y = rows - y*(rows/512)
    i, j = x.astype(int), y.astype(int)
    u, v = x-i, y-j

    def cells():
        return n.random((rows, cols))[j, i]

    # Alternating reflective panes, deep sill, roll-down blinds and a fine
    # silver edge on the sun-facing side of each graphite mullion.
    cast = .84 + .29*cells() + .045*np.sin(2*np.pi*(x/cols + 3*y/rows))
    shade = (v > .49 + .66*cells()) & (cells() < .34)
    light = np.where(shade, .74, 1.)
    sill = v < (.165 if office else .105)
    glass = np.array([82, 163, 188] if office else [78, 109, 119])
    rgb = (cast*light*(.80+.20*v))[..., None]*glass
    rgb[sill] *= [.68, .74, .79]
    rgb[(v > .93) & (v < .973)] *= .74
    post = (u < .030) | (u > .970) | (v < .017) | (v > .983)
    rgb[post] = [22, 48, 58]
    rgb[(u >= .030) & (u < .064)] = [92, 142, 154]
    rgb[(v > .955) & (v <= .976)] = [90, 138, 153]
    # Neighbouring panes share an interior. Some rooms have low blinds,
    # and the blue contour lights follow the folded outer office skin.
    room = n.random((rows, cols//2))[j, i//2]
    warm = room < (.04 if office else .19)
    cool = (room > .8) & (room <= (.866 if office else .89))
    lit = (~sill & ~post & (v < .93)) * light * (.61 + .35*cells())
    night = (lit*warm)[..., None]*[237, 174, 94] + (lit*cool)[..., None]*[163, 202, 218]
    night[(v > .78) & (v < .82) & cool & ~post] *= 1.35
    if office:
        # Pair half-width sills around alternating folds. Keeping the diode
        # strip in the mip chain avoids tiny bright polygons on phone displays.
        night *= .72
        half = (i % 6 < 3) == ((i//6 + j//4) % 2 == 0)
        strip = half & (v > .04) & (v < (.12 if not lod else .15))
        blue = np.stack([71 + 42*np.sin(2*np.pi*y/rows), 153 + 41*np.cos(2*np.pi*x/cols),
                         np.full_like(x, 251)], axis=-1)
        night[strip] = blue[strip]
    else:
        # A smoked-glass parapet with a bronze handrail at the apartment edge.
        rgb[v < .39] *= [.57, .64, .67]
        rgb[(v > .366) & (v < .394)] = [174, 153, 131]
        night[v < .39] *= .28

    def sheet(kind, data):
        span = 512 // size
        px = data.reshape(size, span, size, span, 3).mean(axis=(1, 3))/255.
        return texture(name+'_'+kind, lambda: px, ext='png')

    return material(name+'_emit', albedo=sheet('day', rgb), emissive_img=sheet('light', night),
                    rough=.21 if office else .36, metal=.24 if office else .19,
                    emissive_strength=2.35 if office else 1.14)


def prepare(b):
    # A single vertex-coloured batch for concrete, deck, planting and opaque
    # trim. Thin two-sided sheet strips describe the actual open crown trusses.
    b.M['fabric'] = material('mistral_fabric', color=(1, 1, 1), rough=.64, metal=.08)
    if b.lod == 2:
        # The untextured landmark pass folds both into the fabric draw.
        for key, tint in [('office', '#4369C3'), ('residence', '#BCB7AA')]:
            b.M[key] = material(f'mistral_skyline_{key}_emit', color=(1, 1, 1), rough=.38,
                                metal=.2, emissive=lin(tint), emissive_strength=.20)
        return
    b.M['veil'] = material('mistral_veil', color=(1, 1, 1), rough=.4, metal=.36, double_sided=True)
    b.M['silver'] = material('mistral_silver_emit', color=(1, 1, 1), rough=.38, metal=.23,
                             emissive=lin('#D6E7FF'), emissive_strength=.32)
    b.M['porcelain'] = material('mistral_porcelain_emit', color=(1, 1, 1), rough=.51,
                                emissive=lin('#B1CAFB'), emissive_strength=.22, double_sided=True)
    b.M['led'] = material('mistral_led_emit', color=lin('#A6C3CC'), rough=.33,
                          emissive=lin('#6AC3FF'), emissive_strength=3.15, double_sided=True)
    b.M['amber'] = material('mistral_amber_emit', color=lin('#A99878'), rough=.42,
                            emissive=lin('#FFD191'), emissive_strength=1.6, double_sided=True)
    b.M['office'] = glazing(True, b.lod)
    b.M['residence'] = glazing(False, b.lod)
