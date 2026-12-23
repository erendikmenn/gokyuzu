"""Original shallow stone friezes at the sides of the ceremonial stair.

Carve into a single height field per wall. The low-frequency shape is real
geometry, finer folds and incisions share a two-panel stone atlas.
"""
from math import sin, cos
import numpy as np
from istkit import srgb, material, texture


def relief_field(side, width):
    u, v = np.meshgrid((np.arange(width)+.5)/width, (np.arange(width//4)+.5)/(width//4))
    x = (u if side > 0 else 1-u) * 18
    y = (1-v)*4
    field = np.zeros_like(x)

    def stroke(x0, y0, x1, y1, radius, end=None, depth=.11, level=.02):
        nonlocal field
        # Work in a tight crop for the many short creases in clothing and foliage.
        end = radius if end is None else end
        ex = max(radius, end)
        a, c = (min(x0,x1)-ex)/18, (max(x0,x1)+ex)/18
        if side < 0:
            a, c = 1-c, 1-a
        i0, i1 = max(0, int(a*width)), min(width, int(c*width)+1)
        j0 = max(0, int((1-(max(y0,y1)+ex)/4)*width/4))
        j1 = min(width//4, int((1-(min(y0,y1)-ex)/4)*width/4)+1)
        if i1 <= i0 or j1 <= j0:
            return
        block = (slice(j0,j1),slice(i0,i1))
        dx, dy = x[block]-x0, y[block]-y0
        rx, ry = x1-x0, y1-y0
        t = np.clip((dx*rx+dy*ry)/max(rx*rx+ry*ry, 1.e-5),0.,1.)
        dist = ((dx-rx*t)**2+(dy-ry*t)**2)/(radius+(end-radius)*t)**2
        relief = (level + depth*np.sqrt(np.maximum(1-dist,0))) * np.clip((1-dist)*3.2,0,1)
        field[block] = np.maximum(field[block], relief)

    # Recurring mountain profiles in a lower, flatter register.
    for i in range(21):
        def line(j):
            return .94+.53*sin(j*1.1+side)+.42*cos(.72*j+.30)
        stroke(i*.9, line(i)+.92, (i+1)*.9, line(i+1)+.92, .08, depth=.046, level=.015)
    for i in range(4):
        stroke(.18,.19-.042*i,17.82,.19-.042*i,.025,depth=.14-i*.018)

    def person(x0, h, lean, stride, reach, level):
        base = .28
        def p(u, v):
            return x0+(u+lean*v)*h, base+v*h
        def piece(u, v, r, s, a, c, depth=.134, mod=0):
            stroke(*p(u,v),*p(r,s),a*h,c*h,depth,level+mod)
        for sign in (-1,1):
            leg = stride*sign
            piece(sign*.041,.49,leg*.54,.25,.076,.059)
            piece(leg*.54,.25,leg,.045,.065,.044,.123)
            piece(leg,.042,leg+.061,.026,.039,.032,.13)
        piece(0,.71,-.018,.394,.147,.122,.105)
        piece(0,.783,-.01,.524,.147,.084,.18)
        for i in range(-3,4):
            a = i*.034
            piece(a*.81,.553,1.54*a-.018,.324-.029*cos(i),.018,.033,.125,.008)
        piece(0,.787,.015,.891,.046,.044)
        piece(.013,.893,.032,.959,.068,.061,.168)
        piece(.087,.933,.097,.917,.015,.009,.148)
        piece(-.03,.958,.072,.98,.039,.026,.154)
        # Different silhouettes and overlapping arms give the two walls a direction.
        piece(-.09,.77,-.18-stride*.21,.596,.059,.045,.15)
        piece(-.18-stride*.21,.596,-.10,.48,.045,.03,.16,.015)
        piece(.09,.768,.186,.683+reach*.205,.056,.046,.163,.01)
        piece(.186,.683+reach*.205,.266,.56+reach*.473,.043,.023,.166,.018)
        piece(.266,.56+reach*.473,.286,.56+reach*.535,.03,.022,.163,.023)

    for i, xp in enumerate([.9,2.09,3.33,4.61,5.92,7.51,8.53,9.89,11.07,12.12,13.37,14.6,15.72,16.93]):
        h = 2.46+.43*sin(i*1.09+side)
        if i in (3,7,10):
            h += .58
        if i == 6 and side < 0:
            h = 1.52
        if i in (1,8,11):
            h *= .75
        person(xp, h, .052+.106*cos(i*1.61+side), .125+.065*sin(2.1*i),
               .463+.44*cos(i*2.26+side), .058+.047*(i%2))
    # Cascading stone fold with two narrow tubular hems on one side.
    for i in range(7):
        for j in range(24):
            def xy(k):
                t = k/24
                return 6.45+4.25*t, 3.62-.112*i-.63*t+.24*sin(6.3*t+.106*i)
            stroke(*xy(j), *xy(j+1), .096, depth=.086+.018*cos(i), level=.043)
    # A stylised ear of wheat and leaves at each end.
    for i in (-1,1):
        a = 9+8.61*i
        stroke(a,.16,a,3.48,.044,depth=.17)
        for j in range(8):
            f = .60+j*.378
            stroke(a,f,a-i*.41,f+.39,.104,.019,.136,.084)
            stroke(a,f+.04,a+i*.26,f+.33,.091,.019,.115,.086)
    return field


def build_relief_maps(b):
    size = 768
    panels = [relief_field(s, size) for s in (-1,1)]
    field = np.vstack(panels)
    dv, du = np.gradient(field)
    n = np.dstack((-du*size/18, dv*size/16, np.ones_like(field)))
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    soft = field.copy()
    for _ in range(5):
        soft = (soft*3+sum(np.roll(soft,d,axis=a) for d in (-2,2) for a in (0,1)))/7
    shade = .88+np.clip((field-soft)*1.5,-.27,.14)+.10*n[:,:,1]-.066*n[:,:,0]
    shade += np.random.default_rng(1923).normal(0,.022,shade.shape)
    surface = texture('memorial_relief', lambda: shade[...,None]*srgb('#e1c29a'))
    normal = texture('memorial_relief_n', lambda: n*.5+.5, ext='png', colorspace='Non-Color')
    light = texture('memorial_relief_l', lambda: shade[...,None]*srgb('#f4a956'))
    b.M['relief'] = material('memorial_relief_emit', albedo=surface, rough=.84, normal=normal,
                              normal_strength=.74, emissive_img=light, emissive_strength=.5)
    return panels


def panel(b, x, y, z, side):
    if not hasattr(b, 'relief_fields'):
        b.relief_fields = build_relief_maps(b)
    field = b.relief_fields[int(side>0)]
    ny, nx = field.shape
    m = b['relief']
    steps, rows = 84, 19
    v0 = .5 if side < 0 else 0
    for j in range(rows+1):
        v = j/rows
        row = []
        for i in range(steps+1):
            u = i/steps
            r = min(ny-1, round((1-v)*ny))
            c = min(nx-1, round(u*nx))
            relief = field[max(0,r-4):r+5,max(0,c-4):c+5].mean()
            row.append((x+18.12*(u-.5), y-.151-relief*.83, z+.118+4.08*v))
        k = m.add_verts(row)
        if j == 0:
            continue
        for i in range(steps):
            a, c = k+i-steps-1, k+i
            p, q = i/steps, (i+1)/steps
            lo, hi = v0+.015+.47*(j-1)/rows, v0+.015+.47*v
            m.face((a,a+1,c+1,c), [(p,lo),(q,lo),(q,hi),(p,hi)], smooth=True)
