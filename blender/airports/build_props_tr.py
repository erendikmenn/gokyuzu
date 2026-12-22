"""Parked aircraft of the small and military fields of Türkiye -> assets/tr/airports/props.glb

Run: Blender -b -P blender/airports/build_props_tr.py -- [--render out.png]

Generic types only, no maker's design: two light singles, a small business jet, a tandem trainer, a four-engined
transport, and the family car of the car parks. Same frame, material and naming as build_props.py: origin at the nose-wheel contact, '<name>_tail' is tinted.
"""
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', 'common')]
import build_props as P  # noqa: E402
from build_props import BELLY, DARK, HUB, METAL, NACELLE, TYRE, WHITE, WIN, WINGG, finish, new_root  # noqa: E402
from props_geom import MB, add_lin, box, cylinder, ellipse, fin_section, loft, mirror_x, wheel, wing_section  # noqa: E402
from util import REPO, export_glb, reset_scene  # noqa: E402

OUT = os.path.join(REPO, 'assets', 'tr', 'airports', 'props.glb')


def body(mb, rows, color, n=12):
    """rows: (y, half width, half height, centre z), nose first."""
    loft(mb, [ellipse(0, y, z, rx, rz, n, phase=-math.pi / 2) for y, rx, rz, z in rows], color, True, True, True)


def both(mb, half):
    add_lin(mb, half)
    add_lin(mb, mirror_x(half))


def leg(mb, wheel_at, top, r, w=.16):
    wheel(mb, (wheel_at[0], wheel_at[1], r), r, w, 8, TYRE, HUB)
    cylinder(mb, (wheel_at[0], wheel_at[1], r), top, .045 if r < .4 else .13, None, 5, METAL)


def propeller(mb, y, z, r, blades=2, x=0.0, turn=.5):
    cylinder(mb, (x, y + .28, z), (x, y - .12, z), .05, .15, 8, METAL)
    for k in range(blades):
        a = turn + 2 * math.pi * k / blades
        c, s = math.cos(a), math.sin(a)
        w = r * .085
        mb.poly([(x + c * .1 - s * w, y + .05, z + s * .1 + c * w), (x + c * r - s * w * .6, y + .02, z + s * r + c * w * .6),
                 (x + c * r + s * w * .6, y - .02, z + s * r - c * w * .6), (x + c * .1 + s * w, y - .05, z + s * .1 - c * w)], DARK)


def ga_high(loc):
    root, mb, half, tail = new_root('ga_high', loc), MB(), MB(), MB()
    glass = lambda c, k, i: WIN if -1.95 < c.y < .1 and c.z > 1.52 and abs(c.x) > .1 or -.25 < c.y < .3 and c.z > 1.45 else WHITE
    body(mb, [(.95, .22, .2, 1.18), (.75, .42, .36, 1.2), (.05, .5, .48, 1.24), (-.45, .55, .62, 1.38), (-1.1, .57, .66, 1.42), (-2.0, .52, .58, 1.42),
              (-3.3, .3, .34, 1.42), (-5.0, .15, .2, 1.45), (-6.2, .05, .1, 1.5)], glass)
    propeller(mb, .98, 1.18, .95)
    loft(half, [wing_section(0, -.55, 1.62, 2.08, .2), wing_section(2.7, -.55, 1.62, 2.12, .2), wing_section(5.5, -.72, 1.12, 2.2, .1)], WHITE, False)
    cylinder(half, (.5, -.95, 1.0), (2.6, -1.1, 2.05), .05, None, 5, WHITE)
    loft(half, [wing_section(.05, -5.15, .95, 1.52, .09), wing_section(1.72, -5.4, .7, 1.52, .05)], WHITE, False)
    leg(half, (1.25, -1.75), (.35, -1.5, .95), .22)
    both(mb, half)
    leg(mb, (0, 0), (0, .1, .95), .19, .13)
    loft(tail, [fin_section(1.5, -4.55, 1.55, 0, .1), fin_section(2.7, -5.65, .72, 0, .05)], WHITE, False)
    box(tail, (0, -2.6, 1.42), (.86, 1.5, .12), WHITE)
    return finish(root, [('_body', mb, P.PAINT), ('_tail', tail, P.PAINT)])


def ga_low(loc):
    root, mb, half, tail = new_root('ga_low', loc), MB(), MB(), MB()
    glass = lambda c, k, i: WIN if -2.35 < c.y < -.2 and c.z > 1.32 else WHITE
    body(mb, [(.8, .2, .19, 1.0), (.6, .42, .33, 1.02), (-.2, .52, .42, 1.04), (-.75, .56, .6, 1.17), (-1.5, .57, .66, 1.2), (-2.4, .48, .5, 1.16),
              (-3.6, .27, .3, 1.14), (-5.0, .13, .16, 1.18), (-5.7, .05, .08, 1.22)], glass)
    propeller(mb, .82, 1.0, .92, turn=1.1)
    loft(half, [wing_section(.35, -.7, 1.65, .82, .22), wing_section(5.3, -.95, 1.05, 1.28, .1)], WHITE, False)
    loft(half, [wing_section(.05, -4.75, .85, 1.22, .08), wing_section(1.65, -4.95, .6, 1.25, .04)], WHITE, False)
    leg(half, (1.5, -1.65), (1.5, -1.55, .85), .21)
    both(mb, half)
    leg(mb, (0, 0), (0, .05, .8), .18, .13)
    loft(tail, [fin_section(1.2, -4.2, 1.4, 0, .1), fin_section(2.3, -5.1, .68, 0, .05)], WHITE, False)
    box(tail, (0, -2.95, 1.05), (.8, 1.7, .1), WHITE)
    return finish(root, [('_body', mb, P.PAINT), ('_tail', tail, P.PAINT)])


def bizjet(loc):
    root, mb, half, tail = new_root('bizjet', loc), MB(), MB(), MB()
    def skin(c, k, i):
        if .15 < c.y < .95 and c.z > 2.02:
            return WIN
        return WIN if -6.6 < c.y < -1.2 and 1.98 < c.z < 2.3 and k % 2 == 0 and abs(c.x) > .7 else WHITE if c.z > 1.45 else BELLY
    ys = [-1.0 - .55 * k for k in range(12)]
    body(mb, [(2.0, .05, .05, 1.55), (1.5, .4, .36, 1.6), (.9, .66, .58, 1.7), (.1, .82, .84, 1.85)] + [(y, .9, .93, 1.9) for y in ys]
         + [(-8.6, .72, .74, 2.05), (-10.6, .42, .42, 2.3), (-12.2, .12, .12, 2.5)], skin, 16)
    loft(half, [wing_section(.6, -3.6, 3.4, 1.15, .32), wing_section(7.6, -7.0, 1.2, 1.55, .1)], WINGG, False)
    loft(half, [wing_section(7.6, -7.0, 1.2, 1.55, .1), wing_section(7.95, -7.7, .55, 2.35, .05)], WHITE, False)
    loft(half, [ellipse(1.42, y, 2.42, r, r, 12) for y, r in ((-7.1, .46), (-7.5, .54), (-9.3, .5), (-10.1, .34))], NACELLE, True, True, True, DARK)
    box(half, (.95, -8.6, 2.4), (.5, 1.5, .14), WHITE)
    leg(half, (1.3, -6.0), (1.2, -5.9, 1.1), .34, .24)
    both(mb, half)
    leg(mb, (0, 0), (0, .1, 1.1), .24, .2)
    loft(tail, [fin_section(2.5, -8.9, 3.2, 0, .26), fin_section(5.1, -11.4, 1.9, 0, .14)], WHITE, False)
    top = MB()
    loft(top, [wing_section(.05, -11.5, 1.45, 5.12, .12), wing_section(2.9, -12.6, .75, 5.12, .05)], WHITE, False)
    both(mb, top)
    return finish(root, [('_body', mb, P.PAINT), ('_tail', tail, P.PAINT)])


def trainer(loc):
    root, mb, half, tail = new_root('trainer', loc), MB(), MB(), MB()
    red, white = (.72, .07, .06), (.9, .9, .9)
    def skin(c, k, i):
        if -3.7 < c.y < -.5 and c.z > 2.02:
            return WIN
        return DARK if .9 < c.y < 1.5 and c.z > 1.75 else red if c.z < 1.35 or c.y > 1.55 else white
    body(mb, [(1.9, .24, .24, 1.55), (1.5, .4, .4, 1.55), (.4, .47, .52, 1.56), (-.45, .5, .6, 1.62), (-1.2, .5, .86, 1.78), (-2.6, .5, .92, 1.83), (-3.7, .46, .62, 1.68),
              (-5.6, .3, .38, 1.65), (-7.6, .1, .14, 1.72)], skin)
    propeller(mb, 1.95, 1.55, 1.2, 4, turn=.75)
    loft(half, [wing_section(.4, -1.2, 2.1, 1.18, .28), wing_section(5.2, -1.65, 1.1, 1.6, .12)], white, False)
    loft(half, [wing_section(4.3, -1.55, 1.3, 1.53, .16), wing_section(5.25, -1.63, 1.12, 1.62, .13)], red, False)
    loft(half, [wing_section(.05, -6.3, 1.25, 1.75, .12), wing_section(2.0, -6.7, .8, 1.78, .05)], white, False)
    leg(half, (1.45, -2.2), (1.35, -2.1, 1.2), .3, .2)
    both(mb, half)
    leg(mb, (0, 0), (0, .1, 1.15), .24, .16)
    loft(tail, [fin_section(1.8, -5.5, 2.2, 0, .16), fin_section(3.6, -7.0, .95, 0, .07)], red, False)
    return finish(root, [('_body', mb, P.PAINT), ('_fin', tail, P.PAINT)])


def transport(loc):
    root, mb, half = new_root('transport', loc), MB(), MB()
    up, low, glass = (.38, .41, .42), (.5, .53, .54), WIN
    def skin(c, k, i):
        return glass if 1.9 < c.y < 3.3 and 3.75 < c.z < 4.75 else (.09, .1, .1) if c.y > 4.6 else up if c.z > 3.1 else low
    body(mb, [(5.3, .1, .1, 2.6), (4.8, .75, .7, 2.65), (3.4, 1.6, 1.45, 2.85), (1.8, 2.1, 2.05, 3.05), (0, 2.15, 2.15, 3.1), (-6, 2.15, 2.15, 3.1), (-13, 2.15, 2.15, 3.1),
              (-17, 1.75, 1.7, 3.7), (-21, 1.05, .95, 4.6), (-24.3, .2, .25, 5.3)], skin, 18)
    loft(half, [wing_section(0, -5.4, 4.9, 5.25, .75), wing_section(7.5, -5.5, 4.7, 5.32, .65), wing_section(20.1, -6.7, 2.5, 5.75, .25)], up, False)
    for x, z in ((4.95, 4.95), (10.2, 5.1)):
        loft(half, [ellipse(x, y, z + dz, rx, rz, 10) for y, rx, rz, dz in ((-2.5, .42, .5, 0), (-3.4, .55, .7, -.05), (-6.4, .5, .65, 0), (-8.8, .2, .25, .2))], up, True, True, True, DARK)
        propeller(half, -2.35, z, 2.05, 4, x=x, turn=.4 + x)
    loft(half, [wing_section(.05, -20.2, 3.7, 5.45, .4), wing_section(8.0, -21.2, 1.9, 5.5, .15)], up, False)
    loft(half, [ellipse(2.25, y, 1.55, r, r * 1.15, 10) for y, r in ((-6.2, .25), (-7.4, .8), (-11.6, .8), (-13.2, .2))], low, True)
    for y in (-8.8, -10.6):
        wheel(half, (2.15, y, .68), .68, .5, 10, TYRE, HUB)
    both(mb, half)
    for x in (-.32, .32):
        wheel(mb, (x, 0, .48), .48, .28, 8, TYRE, HUB)
    cylinder(mb, (0, 0, .48), (0, 0, 1.4), .12, None, 6, METAL)
    loft(mb, [fin_section(5.0, -17.6, 6.4, 0, .6), fin_section(7.0, -19.4, 4.7, 0, .5), fin_section(11.6, -21.4, 2.8, 0, .22)], up, False)
    return finish(root, [('_body', mb, P.PAINT)])


def family_car(loc):
    root, mb, paint = new_root('family_car', loc), MB(), MB()
    ring = lambda y, w, low, waist, top: [(-w * .92, y, low), (w * .92, y, low), (w, y, waist), (w * .9, y, top), (-w * .9, y, top), (-w, y, waist)]
    loft(paint, [ring(2.2, .7, .3, .48, .64), ring(2.05, .84, .24, .55, .76), ring(1.0, .89, .22, .6, .93), ring(-1.55, .89, .22, .62, .97), ring(-2.05, .85, .26, .62, .93),
                 ring(-2.18, .76, .34, .6, .8)], (.95, .95, .95), False)
    low, high = [(-.8, .98, .92), (.8, .98, .92), (.8, -1.8, .95), (-.8, -1.8, .95)], [(-.6, .12, 1.43), (.6, .12, 1.43), (.6, -1.2, 1.43), (-.6, -1.2, 1.43)]
    loft(mb, [low, high], WIN, False, False, False)
    loft(paint, [high, [(x * .97, y * .97, z + .035) for x, y, z in high]], (.95, .95, .95), False, False, True)
    P.wheels4(mb, 4.4, 1.76, .31, 1.35, -1.28, .2, 7)
    for sx in (-1, 1):
        box(mb, (sx * .58, 2.13, .6), (.3, .16, .1), (.8, .82, .84))
        box(mb, (sx * .62, -2.12, .74), (.26, .14, .12), (.45, .03, .03))
    return finish(root, [('_body', mb, P.PAINT), ('_tail', paint, P.PAINT)])


def main():
    reset_scene()
    P.PAINT, P.LAMP = P.make_materials()
    x, total = 0.0, 0
    for fn, gap in ((ga_high, 14), (ga_low, 16), (bizjet, 18), (trainer, 34), (transport, -40), (family_car, 0)):
        total += fn((x, 0, 0))
        x += gap
    import bpy
    export_glb(OUT + '.new.glb', objects=list(bpy.context.scene.objects))
    os.replace(OUT + '.new.glb', OUT)
    print('total tris', total, OUT, os.path.getsize(OUT) // 1024, 'KB')
    if '--render' in sys.argv:
        from util import add_camera, add_sun, nishita_sky, render_still, setup_cycles
        setup_cycles(samples=24, width=1600, height=700)
        nishita_sky(35, 140, 0.25)
        add_sun(35, 140, 3.0)
        bpy.context.scene.view_settings.exposure = -1.0
        bpy.ops.mesh.primitive_plane_add(size=600)
        add_camera((38, 52, 17), (42, -6, 2), 30)
        render_still(sys.argv[sys.argv.index('--render') + 1])


if __name__ == '__main__':
    main()
