"""Pedestal controls and side walls of the A320 flight deck: thrust quadrant with its trim wheels, thrust, speedbrake, flap and gear
levers, padded window sills and stowage at the pilots' elbows. Shapes after photographs of real decks (sources: ref/flightdeck/
SOURCES.txt); lever angles from cockpit_layout (QUAD, TLA)."""
import math
import numpy as np

import cockpit_layout as CL
import geo
import layout as LY

B = CL.B
Q = CL.QUAD
WHEEL = dict(x=0.082, R=0.132, r=0.0115, below=0.062, marks=9)         # rim centre line; axis below the panel, on the drum's station


def rounded(c, u, v, w, d, n=5.0, m=16):
    """Section of a rounded block: w along u, d along v."""
    a = np.linspace(0, 2 * math.pi, m, endpoint=False)
    ca, sa = np.cos(a), np.sin(a)
    x, y = np.sign(ca) * np.abs(ca) ** (2 / n), np.sign(sa) * np.abs(sa) ** (2 / n)
    return c + np.outer(x * w / 2, u) + np.outer(y * d / 2, v)


def block(name, secs, u, v, col, mat, n=5.0, m=16):
    """Loft of rounded sections (centre, width along u, depth along v)."""
    return geo.grid_mesh(name, np.array([rounded(c, u, v, w, d, n, m) for c, w, d in secs]), closed=True, col=col, mat=mat, cap0=True, cap1=True)


def bar(name, a, b, r, col, mat, n=20, lip=0.12):
    """Round handle with rolled ends."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    d = (b - a) / np.linalg.norm(b - a)
    e = r * lip
    p = [a, a + d * e * 0.3, a + d * e, b - d * e, b - d * e * 0.3, b]
    return geo.tube(name, p, [r * 0.80, r * 0.93, r, r, r * 0.93, r * 0.80], n=n, col=col, mat=mat)


def drum(fr, cx, acc, uv):
    """Quadrant: a cylinder sector about the lever axis with two sunk lever tracks; outside the lever part the fixed trim scales.
    uv(x, row): atlas position for x (0..1 across) and row (0..1, front to aft)."""
    R, depth, yc, hw, am = (Q[k] for k in ('R', 'depth', 'yc', 'half_w', 'a_max'))
    half = [(0.0, 0.0), (0.0082, 0.0), (0.0096, -0.0042), (0.0344, -0.0042), (0.0358, 0.0), (0.0572, 0.0), (0.0582, -0.0022), (hw, -0.0022)]
    prof = [(-x, h) for x, h in reversed(half[1:])] + half
    ang = np.linspace(-am, am, 27)
    rows = [[fr.p(cx + x, yc + (R + h) * math.sin(t), (R + h) * math.cos(t) - depth) for x, h in prof] for t in ang]
    axis = fr.p(cx, yc, -depth)
    for i in range(len(ang) - 1):
        r0, r1 = i / (len(ang) - 1), (i + 1) / (len(ang) - 1)
        for j in range(len(prof) - 1):
            q = [rows[i][j], rows[i + 1][j], rows[i + 1][j + 1], rows[i][j + 1]]
            x0, x1 = (prof[j][0] + hw) / (2 * hw), (prof[j + 1][0] + hw) / (2 * hw)
            acc.poly(q, [uv(x0, r0), uv(x0, r1), uv(x1, r1), uv(x1, r0)], want=np.mean(q, 0) - (axis + fr.U * ((x0 + x1) / 2 - 0.5) * 2 * hw))


def trim_wheels(fr, cx, col, mats):
    """Both pitch trim wheels, one part on the common axis: glossy rims with white bars, so that the turning can be seen."""
    c = fr.p(cx, Q['yc'], -WHEEL['below'])
    n, R, r = WHEEL['marks'], WHEEL['R'], WHEEL['r']
    step = 2 * math.pi / n
    # one long bar and five plain steps per period
    ang = np.concatenate([k * step + np.array([0, .26, .408, .556, .704, .852]) * step for k in range(n)])
    white = np.tile([True] + [False] * 5, n)
    parts = []
    for s in (-1, 1):
        o = c + fr.U * s * WHEEL['x']
        ring = []
        for a in ang:
            e = fr.N * math.cos(a) + fr.V * math.sin(a)
            ring.append([o + e * (R + 1.15 * r * math.cos(b)) + fr.U * r * math.sin(b) for b in np.linspace(0, 2 * math.pi, 9, endpoint=False)])
        ring = np.array(ring + ring[:1])
        rim = geo.grid_mesh('tw', ring, closed=True, col=col, mat=mats['gloss'], auto_orient=False)
        rim.data.update()
        f0 = rim.data.polygons[0]
        if np.dot(np.array(f0.normal), np.array(f0.center) - (o + (np.array(f0.center) - o) * R / np.linalg.norm(np.array(f0.center) - o))) < 0:
            geo.flip_normals(rim)
        rim.data.materials.append(mats['white'])
        idx = []
        for f in rim.data.polygons:                                  # the bar wraps the outer half of the rim only
            p = np.array(f.center) - o
            a = math.atan2(p @ fr.V, p @ fr.N) % (2 * math.pi)
            k = int(np.searchsorted(ang, a + 1e-6)) - 1
            idx.append(1 if white[k] and np.hypot(p @ fr.V, p @ fr.N) > R + r * 0.15 else 0)
        rim.data.polygons.foreach_set('material_index', np.array(idx, np.int32))
        parts.append(rim)
        a27 = np.linspace(0, 2 * math.pi, 27, endpoint=False)
        for d in (-1, 1):                                            # web between rim and hub
            web = [[o + fr.U * d * w + (fr.N * math.cos(a) + fr.V * math.sin(a)) * q for a in a27] for q, w in ((R - r * 0.7, 0.005), (0.050, 0.006), (0.0, 0.006))]
            w = geo.grid_mesh('tww', np.array(web), closed=True, col=col, mat=mats['rubber'], auto_orient=False)
            w.data.update()
            if np.dot(np.array(w.data.polygons[0].normal), fr.U * d) < 0:
                geo.flip_normals(w)
            parts.append(w)
    o = geo.join(parts, 'ck_trimwheels')
    geo.set_origin(o, c)
    return o


def thrust_levers(fr, cx, col, mats):
    """Two black levers: roller at the track, square column, cranked neck, a round bar across with the red autothrust button at its
    outer end, the reverse latch in front of it. Built standing on the panel's normal (lever angle QUAD['tla0'])."""
    U, V, N, R = fr.U, fr.V, fr.N, Q['R']
    piv0 = fr.p(cx, Q['yc'], -Q['depth'])
    gl = mats['gloss']
    out = []
    for i, s in ((1, -1), (2, 1)):
        o = piv0 + U * s * 0.022
        h = lambda z, x=0.0, y=0.0: o + N * (R + z) + U * s * x + V * y
        parts = [bar('ro', h(0.010) - U * 0.0135, h(0.010) + U * 0.0135, 0.0125, col, gl, n=16),
                 block('co', [(h(-0.006), .014, .020), (h(0.016), .0245, .030), (h(0.020), .026, .0325), (h(0.072), .0245, .0300), (h(0.076), .0225, .0270)], U, V, col, gl),
                 block('ne', [(h(0.074), .0165, .0210), (h(0.090), .0140, .0190), (h(0.106, .003), .0125, .0180), (h(0.122, .0055), .0125, .0180),
                              (h(0.136, .0065), .0150, .0190)], U, V, col, gl, n=3.2, m=12)]
        c = h(0.146, 0.0068)
        parts.append(bar('ha', c - U * 0.0272, c + U * 0.0272, 0.0165, col, gl, n=22))
        for x in (-0.0205, 0.0205):                                   # collars of the grip
            parts.append(geo.cylinder('hc', c + U * (x - .0012), c + U * (x + .0012), 0.0171, n=22, col=col, mat=gl))
        e = c + U * s * 0.0272
        parts.append(geo.cylinder('bt', e - U * s * .001, e + U * s * 0.0032, 0.0085, 0.0078, n=14, col=col, mat=mats['red']))
        parts.append(block('re', [(c - V * .0215 - N * .030, .030, .006), (c - V * .0225 - N * .008, .036, .0075), (c - V * .0220 + N * .002, .038, .0060)], U, V, col, gl, m=12))
        ob = geo.join(parts, f'ck_thr_{i}')
        geo.set_origin(ob, piv0)
        out.append(ob)
    return out


def slot_levers(fr, W, cw0, cw1, col, mats):
    """Speedbrake (left) and flap lever (right) of the pedestal, standing at the middle of their slots."""
    U, V, N = fr.U, fr.V, fr.N
    gl, me = mats['gloss'], mats['metal']
    out = []
    for name, lv, x in (('ck_sb_lever', CL.SB_LEVER, cw0 + CL.SB_LEVER['x']), ('ck_flap_lever', CL.FLAP_LEVER, cw1 - CL.FLAP_LEVER['x'])):
        p = fr.p(x, lv['rest'], 0.0)
        piv = p - N * lv['below']
        h = lambda z: p + N * z
        if name == 'ck_sb_lever':
            parts = [block('st', [(h(-.03), .0060, .011), (h(.050), .0070, .012)], U, V, col, gl, m=10),
                     block('hd', [(h(.044), .0145, .0175), (h(.058), .0185, .0200), (h(.074), .0300, .0235), (h(.080), .0345, .0250), (h(.086), .0345, .0245),
                                  (h(.089), .0290, .0190)], U, V, col, gl)]
        else:
            parts = [block('st', [(h(-.03), .0060, .011), (h(.030), .0065, .012), (h(.072), .0085, .0130)], U, V, col, gl, m=10),
                     geo.superellipsoid('co', h(.032), (.036, .034, .0050), n=(2.4, 2.2), seg=(20, 6), rot=np.stack([U, V, N], 1), col=col, mat=gl),
                     block('nk', [(h(.052), .0155, .0165), (h(.066), .0165, .0175)], U, V, col, gl, m=12),
                     geo.superellipsoid('hd', h(.076), (.046, .030, .0125), n=(2.6, 2.6), seg=(22, 8), rot=np.stack([U, V, N], 1), col=col, mat=gl)]
        o = geo.join(parts, name)
        geo.set_origin(o, piv)
        out.append(o)
    return out


def gear_lever(frc, w, col, mats):
    """Landing gear lever on the centre panel: arm from a pivot behind the slot, wheel-shaped knob (modelled in the UP position)."""
    piv = frc.p(w - 0.188 + 0.036, 0.263, -0.02)
    a = math.radians(32)
    d = frc.N * math.cos(a) - frc.V * math.sin(a)
    tip = piv + d * 0.056
    parts = [geo.cylinder('ga', piv, tip, 0.0050, n=10, col=col, mat=mats['gloss']),
             bar('gw', tip - frc.U * 0.0095, tip + frc.U * 0.0095, 0.0165, col, mats['gloss'], n=24, lip=0.22),
             geo.cylinder('gwh', tip - frc.U * 0.0102, tip + frc.U * 0.0102, 0.0085, n=14, col=col, mat=mats['knob_lt'])]
    o = geo.join(parts, 'ck_gear_lever')
    geo.set_origin(o, piv)
    return o


# ------------------------------------------------------------------------------------------------ side walls

def sill_line(side, down=0.0):
    """(s, theta) of the lower edge of the side windows, `down` metres below it, carried on to the bulkhead."""
    e = [LY.ck_window_edge(w, 0, 1, side, n) for w, n in (('slide', 12), ('fixed', 7))]
    p = np.vstack(e + [[[3.35, e[1][-1][1]]], [[4.40, e[1][-1][1]]]])
    p = p[np.argsort(p[:, 0])]
    p[:, 1] = np.where(p[:, 1] > math.pi, p[:, 1] - 2 * math.pi, p[:, 1])      # (negative on the left, so that "down" has a sign)
    p[:, 1] += np.sign(p[:, 1]) * down / 1.93                          # (fuselage radius less the lining)
    return p


def side_walls(col, mats, lining, off):
    """Padded sill under the side windows, wall joints, a chart pocket and the hand microphone on both sides."""
    out = []
    for side in (-1, 1):
        def at(s, th, down, d):
            return lining(np.atleast_1d(s), np.atleast_1d(th) + np.sign(np.atleast_1d(th)) * down / 1.93, off + d)
        e = sill_line(side)
        e = e[e[:, 0] < 3.4]
        prof = ((.003, .000), (.001, .013), (.004, .022), (.013, .027), (.040, .027), (.058, .021), (.066, .012), (.068, .000))
        k = np.clip(np.minimum((e[:, 0] - 1.80) / .10, 1), .35, 1)          # thinner where it meets the panel return
        P = np.stack([at(e[:, 0], e[:, 1], dn, 0.0) + (at(e[:, 0], e[:, 1], dn, 1.0) - at(e[:, 0], e[:, 1], dn, 0.0)) * (d * k)[:, None] for dn, d in prof], 1)
        pad = geo.grid_mesh('sillpad', P, closed=False, col=col, mat=mats['leather'], auto_orient=False)
        pad.data.update()
        f = pad.data.polygons[len(pad.data.polygons) // 2 + 1]
        if np.array(f.normal)[0] * side > 0:
            geo.flip_normals(pad)
        out.append(pad)
        th = lambda s, z: LY.theta_at(s, z, side)
        def wall(s, z, d):
            return lining(np.array([s]), np.array([th(s, z)]), off + d)[0]
        for s in (2.36, 2.98):                                              # joints between the wall panels
            zz = np.linspace(.235, -.03, 7)
            a = [wall(s - .002, z, .0015) for z in zz]
            b = [wall(s + .002, z, .0015) for z in zz]
            j = geo.grid_mesh('joint', np.stack([a, b], 1), closed=False, col=col, mat=mats['rubber'], auto_orient=False)
            j.data.update()
            if np.array(j.data.polygons[0].normal)[0] * side > 0:
                geo.flip_normals(j)
            out.append(j)
        # chart pocket: open box on the wall with two binders
        w0, w1 = wall(2.62, .11, .0), wall(2.90, .11, .0)
        along = (w1 - w0) / np.linalg.norm(w1 - w0)
        inn = np.cross(along, (0, 0, 1.0))
        inn *= -side * np.sign(inn[0])
        up = np.array([0, 0, 1.0])
        c = (w0 + w1) / 2
        M = np.stack([along, inn, up], 1)
        out.append(geo.box('pocket', tuple(c + inn * .050 - up * .02), (.300, .006, .150), col=col, mat=mats['bluegrey'], rot=M, bevel=.002))
        for t in (-1, 1):
            out.append(geo.box('pocketend', tuple(c + along * t * .147 + inn * .018 - up * .02), (.006, .066, .150), col=col, mat=mats['bluegrey'], rot=M))
        out.append(geo.box('pocketrim', tuple(c + inn * .051 + up * .056), (.304, .010, .008), col=col, mat=mats['dark'], rot=M, bevel=.002))
        for x, h, m in ((-.055, .062, 'knob_lt'), (.060, .044, 'placard')):
            out.append(geo.box('binder', tuple(c + along * x + inn * .026 + up * (h - .055)), (.165, .026, .150), col=col, mat=mats[m], rot=M, bevel=.002))
        # hand microphone in its clip, coiled cord down to the console
        m0 = wall(2.20, .150, .022)
        t = wall(2.205, .080, .022) - m0
        t /= np.linalg.norm(t)
        n = np.cross(t, (0, 1.0, 0))
        n *= -side * np.sign(n[0])
        a = np.cross(n, t)
        out.append(block('mic', [(m0 - t * .034, .034, .020), (m0 - t * .030, .042, .026), (m0 + t * .004, .042, .028), (m0 + t * .034, .030, .022), (m0 + t * .038, .024, .016)],
                         a, n, col, mats['knob'], n=4))
        out.append(geo.box('clip', tuple(m0 - n * .013), (.030, .012, .030), col=col, mat=mats['metal'], rot=np.stack([a, n, t], 1)))
        q0 = m0 + t * .038
        q1 = wall(2.33, .02, .035)
        L = np.linspace(0, 1, 97)
        core = q0 + np.outer(L, q1 - q0) + np.outer(np.sin(L * math.pi) * -.030, up)
        turn = L * 2 * math.pi * 16
        core += .0052 * (np.outer(np.cos(turn), n) + np.outer(np.sin(turn), up))
        out.append(geo.tube('cord', core, .0017, n=3, col=col, mat=mats['knob']))
        out.append(geo.cylinder('jack', wall(2.33, .02, -.004), wall(2.33, .02, .006), .017, .016, n=14, col=col, mat=mats['metal']))
        out.append(geo.cylinder('plug', wall(2.33, .02, .004), wall(2.33, .02, .042), .0085, .0070, n=12, col=col, mat=mats['knob']))
    return out
