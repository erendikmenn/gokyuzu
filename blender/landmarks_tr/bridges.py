"""The two great suspension bridges outside İstanbul: Osmangazi (İzmit bay) and 1915 Çanakkale (Dardanelles).

Run:  blender --factory-startup -b --python-exit-code 1 -P blender/landmarks_tr/bridges.py [-- osmangazi canakkale1915]
Axis, deck ends and ground: data/tr/bridges.json (tools/geo/tr/towns/bridges.py: OSM + the map's own height tiles).
Frame: origin = middle of the main span at sea level, +Y along the axis, +X to the right, +Z up (m MSL).
Both have three suspended spans, so the side spans hang too (unlike the Bosphorus bridges of landmarks_ist/bridges.py).

Published figures
  Osmangazi 2016: spans 566 + 1550 + 566 m, transition spans 120 / 105 m; saddles at 252.0 m, tower feet at 10.075 m, steel
    towers of 236.4 m, legs leaning 1:80, 7–8 m along and 5–6 m across the bridge, two cross beams (113.6 m, 245.5 m);
    cables 30.1 m apart, low point 80.33 m, 57.5 m at the side span piers; girder 4.75 m deep, 30.1 m wide and two 2.75 m
    walks; its level 77.08 m in the middle, 63.06 m at the side span piers, grades 2 %; blocks (hangers) every 25 m.
    IHI Engineering Review, "Design for Izmit Bay Bridge", fig. 13, 17, 21; IOP Conf. Ser. 419 (2018) 012023, fig. 5.
  Osmangazi, south approach: 1378.92 m, 35.93 m wide, 11 steel piers. World of Nurol 27, p. 15.
  1915 Çanakkale 2022: spans 770 + 2023 + 770 m; cable intersection point at 318 m, tower with its top 334 m, three cross
    beams 4.0 m wide and 5.0 m (middle) to 8.0 m (legs) deep, legs 11.0 × 10.5 m at the foot and 8.0 × 7.5 m under the
    saddles; cables 869 mm; twin box girder 45.06 m wide and 3.5 m deep; clearance 70 m.
    IABSE Symposium İstanbul 2023, p. 392 (cables), p. 501 (towers); Wikipedia, "1915 Çanakkale Bridge".
Measured in photographs of the 1915 bridge (scale: the 334 m tower): cross beams at 123, 215 and 306 m, leg spacing at the foot
  1.35 times that at the top, red legs, grey beams, white pointed caps, cables still above the road at the side span piers.
  1915 Çanakkale Bridge - 21.9.25f.jpg, Onur, CC BY-SA 4.0 https://commons.wikimedia.org/wiki/File:1915_%C3%87anakkale_Bridge_-_21.9.25f.jpg
  1915 Canakkale Bridge 20241025.jpg, InterEdit88, CC0 https://commons.wikimedia.org/wiki/File:1915_Canakkale_Bridge_20241025.jpg
  Osman Gazi Köprüsü, Dilovası'dan Altınova yönüne.jpg, VikiPicture, CC BY-SA 4.0 (Wikimedia Commons)
ESTIMATES (no published figure found): gap of the twin boxes 9 m, cable planes, sag 1:9 and hanger step 24 m of the 1915
bridge, its vertical curve, pier spacing of the viaducts, all anchor blocks. The south viaduct of the Osmangazi bridge comes down
to the ground at its end; the real one ends on an embankment about 13 m high, which the map's ground does not have.
"""
import json
import math
from pathlib import Path
import sys

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO/'blender/landmarks_ist'))
import istkit as kit  # noqa: E402
from istkit import Build, V, lin, material, np  # noqa: E402
from bridgekit import DeckPath, column  # noqa: E402

OUT = REPO/'assets/tr/landmarks'
kit.lmkit.OUT = kit.OUT = str(OUT)
kit.lmkit.TEX = str(OUT/'_tex')
kit.URL = 'assets/tr/landmarks/'
SITES = json.loads((REPO/'data/tr/bridges.json').read_text())['bridges']

SPECS = {
    'osmangazi': dict(
        half=775., side=566., mid=77.08, curve=64000., grade=.02, depth=4.75, box=15.05, walk=17.97, gap=0., lanes=3, lane=3.65,
        foot=10.075, top=252., cap=4., legs=((6., 8.), (5., 7.)), lean=1/80, cable_x=15.05, beams=((109.6, 117.6), (238., 245.5)), butterfly=0.,
        low=80.33, side_end=57.5, wire=.39, hanger=25., paint='#D9DCDB', accent='#D9DCDB', anchor=(80., 105.), first=(105., 120.), pier_step=(1379/12, 45.)),
    'canakkale1915': dict(
        half=1011.5, side=770., mid=73.6, curve=70000., grade=.021, depth=3.5, box=22.53, walk=22.53, gap=9., lanes=3, lane=3.75,
        foot=8., top=318., cap=16., legs=((10.5, 11.), (7.5, 8.)), lean=1/41, cable_x=22., beams=((121., 129.), (213., 221.), (305., 313.)), butterfly=3.,
        low=93.2, side_end=None, wire=.4345, hanger=24., paint='#B4383A', accent='#D8D8D3', anchor=(235., 235.), first=(45., 45.), pier_step=(45., 45.)),
}


class Bridge:
    def __init__(self, key, lod):
        self.key, self.lod, self.sp, self.br = key, lod, SPECS[key], SITES[key]
        self.b = b = Build(key, self.br['name'], lod)
        b.M = b.M.copy()
        tag = f'tb_{key}_{lod}'
        for name, colour, rough, extra in (
                ('tower', self.sp['paint'], .62, dict(emissive=lin(self.sp['paint']), emissive_strength=.05)),
                ('accent', self.sp['accent'], .6, dict(emissive=lin(self.sp['accent']), emissive_strength=.06)),
                ('girder', '#C9CDCC', .66, {}), ('asphalt', '#4A4C4E', .94, {}), ('marking', '#E8E8E2', .8, {}),
                ('cable', '#CDD0CE', .74, dict(emissive=lin('#C8CCC8'), emissive_strength=.08)), ('block', '#B9B5AB', .9, {})):
            suffix = {'tower': '_tower_bridgeled', 'accent': '_accent_bridgeled', 'cable': '_main_cable'}.get(name, '_'+name)
            b.M[name] = material(tag+suffix, color=lin(colour), rough=rough, **extra)
        b.M['rope'] = material(tag+'_rope', color=lin('#BFC4C4'), rough=.9, double_sided=True)
        self.ground = np.array(self.br['ground'], float)
        end = self.sp['half']+self.sp['side']
        self.side_end = self.sp['side_end'] or self.road(end)+6.

        self.bend = np.array(self.br.get('bend') or [[0., 0.]], float)

    def at(self, s, x=0.):
        """Place x metres right of the middle of the road at s, and the road's direction there."""
        c = lambda v: float(np.interp(v, self.bend[:, 0], self.bend[:, 1]))
        d = np.array([c(s+5)-c(s-5), 10.])
        d /= np.linalg.norm(d)
        return c(s)+x*d[1], s-x*d[0], d

    def land(self, s):
        return float(np.interp(s, self.ground[:, 0], self.ground[:, 1]))

    # ---- road and cables ------------------------------------------------------------------------------------------------
    def road(self, s):
        """Crest curve, then straight grades; the viaducts run down to the ground at the deck ends."""
        sp, a = self.sp, abs(s)
        bend = min(sp['grade']*sp['curve'], sp['half']+sp['side'])
        z = sp['mid']-min(a, bend)**2/(2*sp['curve'])-max(0., a-bend)*sp['grade']
        end = sp['half']+sp['side']
        if a <= end:
            return z
        last = self.br['s0'] if s < 0 else self.br['s1']
        k = (a-end)/max(1., abs(last)-end)
        first = sp['mid']-bend**2/(2*sp['curve'])-(end-bend)*sp['grade']
        return first*(1-k)+(max(self.land(last), 0)+1.2)*k

    def cable(self, s):
        """Main span: parabola to the low point. Side spans: parabola of the same curvature, so the tower carries no bend."""
        sp, a = self.sp, abs(s)
        c = (sp['top']-sp['low'])/sp['half']**2
        if a <= sp['half']:
            return sp['low']+c*a*a
        t = (a-sp['half'])/sp['side']
        chord = sp['top']*(1-t)+self.side_end*t
        return chord-c*sp['side']**2*t*(1-t)*.88

    # ---- parts ----------------------------------------------------------------------------------------------------------
    def deck(self):
        b, sp, lod = self.b, self.sp, self.lod
        s0, s1 = self.br['s0'], self.br['s1']
        step = (12., 36., 90.)[lod]
        s = np.unique(np.round(np.concatenate([np.linspace(s0, s1, int((s1-s0)/step)+2), [-sp['half'], 0, sp['half']]]), 2))
        path = DeckPath([(self.at(v)[0], v, self.road(v)) for v in s])
        path.s = path.s+path.p[0][1]
        self.path = path
        wh, bw, g, d = sp['walk'], sp['box'], sp['gap']/2, sp['depth']
        top = lambda key, x0, x1, z=0.: path.strip(b[key], x0, x1, z, ts=8.)
        for side in (-1, 1):
            flip = side < 0
            q = lambda key, x0, x1, z0, z1, **o: path.strip(b[key], side*x0, side*x1, z0, z1, flip=flip, ts=8., **o)
            q('asphalt', g+.4, g+1.6+sp['lanes']*sp['lane']+2.2, 0., 0.)
            edge = g+1.6+sp['lanes']*sp['lane']+2.2
            q('girder', edge, wh, .12, .12)
            if g:
                q('girder', g, g+.4, .1, .1)
                q('girder', g, g, -d*.75, .1)
            # wind nose, sloping web, soffit
            q('girder', wh, wh+.02, .12, -.7)
            q('girder', wh, bw*.98 if wh > bw else wh-.9, -.7, -1.1, col=(.8, .8, .82))
            q('girder', bw*.98 if wh > bw else wh-.9, bw*.62, -1.1, -d, col=(.62, .63, .66))
            q('girder', bw*.62, g+.6 if g else 0., -d, -d, col=(.5, .51, .54))
            if g:
                q('girder', g+.6, g, -d, -d*.75, col=(.5, .51, .54))
            if lod == 0:
                for x in [g+1.6+k*sp['lane'] for k in range(sp['lanes']+1)]:
                    path.strip(b['marking'], side*(x-.09), side*(x+.09), .03, .03, flip=flip, ts=8.)
                for x, h in ((edge, .9), (wh-.15, 1.25), (g+.45, .9)):
                    path.strip(b['girder'], side*x, side*x, 0., h, ts=8.)
                    path.strip(b['girder'], side*x, side*x, h, 0., ts=8.)
        if g:                                                   # cross girders between the boxes
            end = sp['half']+sp['side']
            for v in np.arange(-end, end+1, sp['hanger']*(1 if lod == 0 else 2)):
                if lod < 2:
                    z = self.road(v)
                    b['girder'].box((-g-.2, v-1.2, z-d*.75), (g+.2, v+1.2, z-.35))
        if b.meta:
            for a, c in zip(s[::3], [*s[3::3], s[-1]]):
                if c > a:
                    za, zc = self.road(a), self.road(c)
                    xa, xc = self.at(a)[0], self.at(c)[0]
                    long = math.hypot(xc-xa, c-a)
                    b.meta.obox(((xa+xc)/2, (a+c)/2, (za+zc)/2-d/2+.3), ((xc-xa)/long, (c-a)/long), wh, long/2, d/2+.6, b.name, (zc-za)/long)

    def towers(self):
        b, sp, lod = self.b, self.sp, self.lod
        (wx, wy), (tx, ty) = sp['legs']
        H, top, foot = sp['half'], sp['top'], sp['foot']
        out = lambda z: sp['cable_x']+(top-z)*sp['lean']
        levels = np.linspace(foot, top, {0: 13, 1: 7, 2: 3}[lod])
        for sc in (-H, H):
            for sx in (-1, 1):
                for a, c in zip(levels[:-1], levels[1:]):
                    ka, kc = (a-foot)/(top-foot), (c-foot)/(top-foot)
                    wa, wc = wx+(tx-wx)*ka, wx+(tx-wx)*kc
                    da, dc = wy+(ty-wy)*ka, wy+(ty-wy)*kc
                    # every course is a prism of its own: the leaning leg follows in steps of centimetres
                    x = sx*out((a+c)/2)
                    column(b['tower'], (x, sc, 0), wa, da, a, c, w_top=wc, d_top=dc,
                           chamfer=.9 if lod < 2 else 0, top=c == top)
                    b.cbox((x-wa/2, sc-da/2, a), (x+wa/2, sc+da/2, c))
                x = sx*sp['cable_x']
                if self.key == 'canakkale1915':                 # the white shells: a collar, then a point
                    column(b['accent'], (x, sc, 0), tx*1.12, ty*1.15, top-7, top+6, w_top=tx*1.02, d_top=ty*1.05, chamfer=.9 if lod < 2 else 0)
                    column(b['accent'], (x, sc, 0), tx*.92, ty*.95, top+6, top+sp['cap'], w_top=tx*.3, d_top=ty*.3, chamfer=.5 if lod < 2 else 0)
                else:
                    column(b['tower'], (x, sc, 0), tx*.95, ty*1.2, top-1, top+sp['cap'], w_top=tx*.75, d_top=ty*.8, chamfer=.8 if lod < 2 else 0)
                b.cbox((x-tx/2, sc-ty*.6, top), (x+tx/2, sc+ty*.6, top+sp['cap']))
                for sy in (-1, 1):
                    b.light((x, sc+sy*ty*.3, top+sp['cap']+1.2), size=5.5, period=1.5)
                    b.light((sx*out(top*.5), sc+sy*wy*.5, top*.5), size=3.5, period=1.5)
            for z0, z1 in sp['beams']:
                xi = out((z0+z1)/2)
                n, f = (6 if lod == 0 else 4 if lod == 1 else 2), sp['butterfly']
                xs = np.linspace(-xi, xi, n+1)
                dy = 2. if self.key == 'canakkale1915' else 2.6
                lo = lambda x: z0+f*(1-abs(x)/xi)               # butterfly: deep at the legs, slim in the middle
                for p, q in zip(xs[:-1], xs[1:]):
                    m = b['accent' if self.key == 'canakkale1915' else 'tower']
                    for y, turn in ((sc-dy, False), (sc+dy, True)):
                        v = [(p, y, lo(p)), (q, y, lo(q)), (q, y, z1), (p, y, z1)]
                        m.quad(*(V(*w) for w in (v[::-1] if turn else v)))
                    m.quad(V(p, sc-dy, z1), V(q, sc-dy, z1), V(q, sc+dy, z1), V(p, sc+dy, z1))
                    m.quad(V(p, sc+dy, lo(p)), V(q, sc+dy, lo(q)), V(q, sc-dy, lo(q)), V(p, sc-dy, lo(p)))
                b.cbox((-xi, sc-dy, z0), (xi, sc+dy, z1))
            # foundation: a pier table on two shafts, standing in the sea
            span = out(foot)+wx/2+4
            b['block'].box((-span, sc-wy/2-4, foot-4), (span, sc+wy/2+4, foot))
            for sx in (-1, 1):
                b['block'].cylinder((sx*(span-9), sc, -14), 9, foot+10, sides=20 if lod == 0 else 10)
            b.cbox((-span, sc-wy/2-4, -10), (span, sc+wy/2+4, foot))

    def cables(self):
        b, sp, lod = self.b, self.sp, self.lod
        end = sp['half']+sp['side']
        r = (sp['wire'], sp['wire'], 1.1)[lod]
        step = (12.5, 38., 96.)[lod]
        s = np.unique(np.round(np.concatenate([np.linspace(-end, end, int(2*end/step)+1), [-sp['half'], sp['half']]]), 2))
        for sx in (-1, 1):
            x = sx*sp['cable_x']
            pts = [V(x, v, self.cable(v)) for v in s]
            tails = []
            for k, v in ((-1, -end), (1, end)):                 # behind the side span pier down into the anchor block
                far = v+k*(sp['anchor'][0 if k < 0 else 1]-20)
                tails.append(V(x, far, max(self.land(far), 0)+7))
            pts = [tails[0], *pts, tails[1]]
            first = len(b['cable'].f)
            b['cable'].tube(pts, r, sides=(10, 6, 3)[lod])
            for i in range(first, len(b['cable'].f)):           # the kit winds tubes inward
                b['cable'].f[i] = b['cable'].f[i][::-1]
                b['cable'].uv[i].reverse()
            if b.meta:
                idx = [*range(0, len(pts)-1, 4), len(pts)-1]
                for i, j in zip(idx[:-1], idx[1:]):
                    b.ccap(pts[i], pts[j], r)
            hang = sp['hanger']*(1, 1, 3)[lod]
            for v in np.arange(-math.floor(end/hang)*hang, end, hang):
                if min(abs(abs(v)-sp['half']), abs(abs(v)-end)) < hang*.6:
                    continue
                lo, hi = self.road(v)+.2, self.cable(v)
                if hi-lo < 1.5:
                    continue
                w = (.085, .13, .7)[lod]
                b['rope'].quad(V(x-w, v, lo), V(x+w, v, lo), V(x+w, v, hi), V(x-w, v, hi))
                b['rope'].quad(V(x, v-w, lo), V(x, v+w, lo), V(x, v+w, hi), V(x, v-w, hi))
                b.ccap(V(x, v, lo), V(x, v, hi), .09)
                if b.meta and int(round(v/sp['hanger'])) % 2 == 0:
                    b.light((sx*sp['walk'], v, self.road(v)-.3), '#ffd9a0', size=1.6, period=0, kind='lamp')

    def shores(self):
        """Side span piers, anchor blocks and viaduct piers."""
        b, sp, lod = self.b, self.sp, self.lod
        end = sp['half']+sp['side']
        for k, last in ((-1, self.br['s0']), (1, self.br['s1'])):
            s = k*end
            z, g = self.road(s)-sp['depth'], self.land(s)
            for sx in (-1, 1):
                column(b['block'], (sx*sp['cable_x']*.78, s, 0), 6.5, 5., min(g, 0)-6, z, chamfer=.6 if lod < 2 else 0)
                b.cbox((sx*sp['cable_x']*.78-3.3, s-2.5, min(g, 0)-6), (sx*sp['cable_x']*.78+3.3, s+2.5, z))
            b['block'].box((-sp['cable_x']-3, s-2.6, z-3.6), (sp['cable_x']+3, s+2.6, z))
            a = s+k*sp['anchor'][0 if k < 0 else 1]             # anchor block: a wedge half in the ground
            g = max(self.land(a), 0)
            lo, hi = sorted((a-k*24, a+k*24))
            w = sp['cable_x']+7
            face, back = (lo, hi) if k > 0 else (hi, lo)
            m, h0, h1 = b['block'], g+9., g+16.
            h1 = min(h1, self.road(a)-sp['depth']-1)
            h0 = min(h0, h1)
            q = [V(-w, face, g-8), V(w, face, g-8), V(w, face, h0), V(-w, face, h0)]
            r = [V(-w, back, g-8), V(w, back, g-8), V(w, back, h1), V(-w, back, h1)]
            for f in ((q[0], q[1], q[2], q[3]), (r[1], r[0], r[3], r[2]), (q[1], r[1], r[2], q[2]), (r[0], q[0], q[3], r[3]), (q[3], q[2], r[2], r[3])):
                m.quad(*(f if k > 0 else f[::-1]))
            b.cbox((-w, lo, g-8), (w, hi, h1))
            v = s+k*sp['first'][0 if k < 0 else 1]
            while abs(v) < abs(last)-12:
                z, g = self.road(v)-sp['depth']*.9, self.land(v)
                if z-g > 3.5:
                    straight = abs(self.at(v)[0]) < .5
                    for sx in (-1, 1):
                        x, y, _ = self.at(v, sx*sp['walk']*.52)
                        wide, long = (5.2, 2.6) if straight else (4.2, 4.2)     # square where the road turns
                        column(b['block' if straight else 'girder'], (x, y, 0), wide, long, min(g, 0)-4, z, chamfer=.4 if lod == 0 else 0)
                        b.cbox((x-wide/2, y-long/2, min(g, 0)-4), (x+wide/2, y+long/2, z))
                    if lod < 2 and straight:
                        b['block'].box((-sp['walk']*.8, v-1.5, z-1.6), (sp['walk']*.8, v+1.5, z))
                v += k*sp['pier_step'][0 if k < 0 else 1]

    def traffic(self):
        b, sp = self.b, self.sp
        if not b.meta:
            return
        s = np.linspace(self.br['s0'], self.br['s1'], int((self.br['s1']-self.br['s0'])/20))
        for k in range(sp['lanes']):
            x = sp['gap']/2+1.6+sp['lane']*(k+.5)
            b.meta.lane([(*self.at(v, x)[:2], self.road(v)) for v in s], speed=30-2*k)
            b.meta.lane([(*self.at(v, -x)[:2], self.road(v)) for v in s[::-1]], speed=30-2*k)
        for v in np.arange(self.br['s0']+20, self.br['s1'], 48.):
            for sx in (-1, 1):
                (x, y, _), (u, w, _) = self.at(v, sx*(sp['walk']-.6)), self.at(v, sx*(sp['walk']-3))
                z = self.road(v)
                b['girder'].tube([V(x, y, z), V(x, y, z+10), V(u, w, z+10.6)], .11, sides=5)
                b.light((u, w, z+10.3), '#ffdca8', size=1.7, period=0, kind='lamp')

    def build(self):
        self.deck()
        self.towers()
        self.cables()
        self.shores()
        self.traffic()
        return self.b


def publish(names):
    kit.reset_scene()
    for key in names or SPECS:
        r = SITES[key]
        kit.export_landmark(key, r['name'], lambda lod: Bridge(key, lod).build(), (r['x'], r['z']), r['heading'], base='absolute',
                            footprint=[(0., 0.)], dists=(2600, 9000), draco_bits=18)


if __name__ == '__main__':
    publish(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else [])
