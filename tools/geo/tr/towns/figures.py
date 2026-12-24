"""Bronze figures for the monuments, modelled as smooth volumes: bones, muscles and cloth as distance functions that melt into each
other, turned into a mesh and thinned out for its level. Two poses of Atatürk, after the statues' photographs (Wikimedia Commons, looked
at, not used):
  kocatepe    walking in thought: fur kalpak, bowed head, left hand at the chin, right hand in the pocket, right leg in front
  conkbayiri  standing upright: sun helmet (kabalak), field glasses in the right hand, the left behind the back
Units: a man of 1.8 with his hat; axes u (forward), v (to his right), y (up), his soles at y = 0. No model or picture of others is in here."""
from functools import lru_cache
import math

import numpy as np

A = np.asarray
SIZE = 1.07                                         # of the heads


# ---- distance functions; P (n, 3) as u, v, y
def ball(P, c, r):
    return np.linalg.norm(P-A(c), axis=1)-r


def egg(P, c, r, turn=None):
    """Ellipsoid with the radii r along u, v, y; `turn`: 3 × 3, its own axes as rows."""
    q = P-A(c)
    if turn is not None:
        q = q@A(turn).T
    a = np.linalg.norm(q/A(r), axis=1)
    b = np.linalg.norm(q/A(r)**2, axis=1)
    return a*(a-1)/np.maximum(b, 1e-6)


def limb(P, a, b, ra, rb, flat=1.):
    """From a to b, getting thinner from ra to rb; `flat` < 1: lower than wide."""
    a, b = A(a, float), A(b, float)
    q, d = P-a, b-a
    t = np.clip(q@d/(d@d), 0, 1)
    e = q-t[:, None]*d
    if flat != 1.:
        e = e*A((1, 1, 1/flat))
    return np.linalg.norm(e, axis=1)-(ra+(rb-ra)*t)


def box(P, c, r, round_=.006, turn=None):
    q = P-A(c)
    if turn is not None:
        q = q@A(turn).T
    q = np.abs(q)-(A(r)-round_)
    return np.linalg.norm(np.maximum(q, 0), axis=1)+np.minimum(q.max(1), 0)-round_


def loft(P, keys, p=2.3, cut=.012):
    """Body with a (super)ellipse as cross-section: keys (y, middle u, middle v, half depth, half width), smooth between them."""
    K = A(keys, float)
    K = K[np.argsort(K[:, 0])]
    y = np.clip(P[:, 2], K[0, 0], K[-1, 0])
    i = np.clip(np.searchsorted(K[:, 0], y, 'right')-1, 0, len(K)-2)
    h = K[i+1, 0]-K[i, 0]
    t = (y-K[i, 0])/h
    m = np.gradient(K[:, 1:], K[:, 0], axis=0)
    h, t = h[:, None], t[:, None]
    c = (2*t**3-3*t**2+1)*K[i, 1:]+(t**3-2*t**2+t)*h*m[i]+(3*t**2-2*t**3)*K[i+1, 1:]+(t**3-t**2)*h*m[i+1]
    a, b = np.abs(P[:, 0]-c[:, 0])/c[:, 2], np.abs(P[:, 1]-c[:, 1])/c[:, 3]
    r = (a**p+b**p)**(1/p)
    d = (r-1)*np.minimum(c[:, 2], c[:, 3])
    e = np.maximum(P[:, 2]-K[-1, 0], K[0, 0]-P[:, 2])
    return most(d, e, cut)


def least(a, b, k=.02):
    """Union that melts together over k."""
    h = np.maximum(k-np.abs(a-b), 0)/k
    return np.minimum(a, b)-h*h*k/4


def most(a, b, k=.01):
    return -least(-a, -b, k)


def cloth(P, size=1.):
    """Folds without a rhythm, about -1 .. 1."""
    q = P*size
    return (np.sin(q[:, 2]*47+4*np.sin(q[:, 0]*13)+3*np.sin(q[:, 1]*11))+.7*np.sin(q[:, 2]*83+q[:, 0]*39+5*np.sin(q[:, 1]*17))+.6*np.sin(q[:, 1]*71-q[:, 2]*29+3*np.sin(q[:, 0]*19)))/2.3


def turned(pitch, yaw=0., roll=0.):
    """Rows: forward, right, up of something that nods by pitch (down), turns by yaw (right) and tilts by roll, degrees."""
    p, y, r = (math.radians(a) for a in (pitch, yaw, roll))
    f = A((math.cos(p)*math.cos(y), math.cos(p)*math.sin(y), -math.sin(p)))
    s = A((-math.sin(y), math.cos(y), 0.))
    u = np.cross(f, s)*1.
    u = u if u[2] > 0 else -u
    return A((f, s*math.cos(r)-u*math.sin(r), u*math.cos(r)+s*math.sin(r)))


def head(P, c, turn):
    """The head round its middle c. Lean face: high cheekbones, straight nose, strong brows, clipped moustache."""
    Q = (P-A(c))@turn.T/SIZE
    d = egg(Q, (-.012, 0, .03), (.098, .078, .1))
    d = least(d, egg(Q, (.018, 0, -.045), (.071, .061, .075)), .03)
    d = least(d, egg(Q, (.062, 0, -.1), (.022, .026, .02)), .025)
    for s in (-1, 1):
        d = least(d, egg(Q, (.05, s*.042, -.016), (.032, .024, .022)), .02)                  # cheekbone
        d = most(d, -egg(Q, (.1, s*.031, .005), (.02, .02, .0115)), .014)                 # socket
        d = least(d, egg(Q, (.0745, s*.031, .004), (.013, .0155, .0085)), .005)                  # eye
        d = least(d, limb(Q, (.0875, s*.013, .02), (.068, s*.054, .023), .0105, .008), .012)   # brow
        d = least(d, egg(Q, (-.008, s*.079, -.003), (.021, .009, .033)), .008)               # ear
        d = least(d, egg(Q, (.103, s*.0095, -.024), (.012, .0072, .007)), .007)                 # nostril
        d = most(d, -egg(Q, (.08, s*.057, -.056), (.028, .011, .028)), .024)                   # hollow cheek
    d = least(d, limb(Q, (.077, 0, .026), (.09, 0, -.016), .0095, .014), .012)
    d = least(d, limb(Q, (.086, 0, .022), (.1125, 0, -.017), .0072, .0098), .012)               # nose
    for s in (-1, 1):                                                                         # moustache, clipped, its ends a little down
        d = least(d, limb(Q, (.0868, s*.004, -.0435), (.0775, s*.0245, -.0495), .0072, .0048), .006)
    d = most(d, -np.minimum(limb(Q, (.093, 0, -.0575), (.082, .021, -.06), .003, .002), limb(Q, (.093, 0, -.0575), (.082, -.021, -.06), .003, .002)), .004)      # mouth
    return least(d, egg(Q, (.0785, 0, -.0665), (.01, .0145, .0055)), .008)*SIZE


def kalpak(P, c, turn):
    """Fur hat, wider at the top; the cloth crown shows above it."""
    Q = (P-A(c))@turn.T/SIZE
    fur = loft(Q, [(.03, -.008, 0, .112, .096), (.08, -.012, 0, .117, .108), (.13, -.016, 0, .123, .121), (.172, -.018, 0, .127, .128)], 2.25, .022)
    return np.minimum(fur-.0012*cloth(Q, 2.2), egg(Q, (-.018, 0, .166), (.108, .108, .022)))*SIZE


def helmet(P, c, turn):
    """Kabalak: wound cloth over a cork helmet, the brim lower at the back and the sides."""
    Q = (P-A(c))@turn.T/SIZE-A((0, 0, .012))
    crown = loft(Q, [(.045, -.012, 0, .128, .108), (.085, -.014, 0, .12, .1), (.125, -.016, 0, .1, .083), (.155, -.018, 0, .07, .057), (.17, -.018, 0, .035, .03)], 2.1, .02)
    lines = np.abs(((Q[:, 2]+.35*np.abs(Q[:, 1])-.1*Q[:, 0])*28) % 1-.5)                      # the wound bands
    crown = crown+.0035*np.maximum(0, 1-lines*6)
    R = Q.copy()
    R[:, 2] += .3*np.maximum(0, -Q[:, 0]-.02)+.12*np.abs(Q[:, 1])
    crown = least(crown, loft(R, [(.03, -.018, 0, .134, .113), (.1, -.016, 0, .121, .1)], 2.1, .01), .012)
    brim = loft(R, [(.022, -.022, 0, .163, .141), (.04, -.02, 0, .146, .125), (.06, -.015, 0, .13, .11)], 2.1, .008)
    inside = loft(R, [(-.05, -.02, 0, .166, .144), (.022, -.02, 0, .15, .128), (.036, -.016, 0, .122, .1)], 2.1, .01)
    return least(crown, most(brim, -inside, .006), .012)*SIZE


def hand(P, wrist, knuckles, across, curl, r=.0215):
    """A closed or half closed hand: the back from the wrist to the knuckles, four fingers bent along `curl`, the thumb beside."""
    w, k, a, c = (A(x, float) for x in (wrist, knuckles, across, curl))
    a = a/np.linalg.norm(a)
    d = 9.
    for i, s in enumerate((-1.5, -.5, .5, 1.5)):
        q = k+a*s*.021
        m = q+c*.55
        e = m+c*.25+(w-k)*.32
        d = least(d, least(limb(P, w+a*s*.012, q, r*1.02, r*.86), least(limb(P, q, m, r*.62, r*.54), limb(P, m, e, r*.54, r*.45), .006), .012), .006)
    t = w+(k-w)*.35-a*.034
    return least(d, limb(P, t, k-a*.036+c*.5, r*.68, r*.5), .012)


def ring(P, keys, y0, y1, grow, p=2.3):
    """A band round a body: the same keys, a little wider, between two heights."""
    K = [(y, u, v, a+grow, b+grow) for y, u, v, a, b in keys]
    return most(loft(P, K, p), np.maximum(P[:, 2]-y1, y0-P[:, 2]), .004)


def glasses(P, c, turn):
    """Field glasses, the eyepieces up."""
    Q = (P-A(c))@turn.T
    d = 9.
    for s in (-1, 1):
        d = np.minimum(d, limb(Q, (0, s*.031, -.052), (0, s*.03, -.004), .027, .022))
        d = np.minimum(d, limb(Q, (0, s*.03, .0), (0, s*.026, .045), .017, .016))
    return least(d, box(Q, (0, 0, -.008), (.015, .03, .02)), .008)


def boot(P, knee, ankle, heel, toe):
    k, a = A(knee, float), A(ankle, float)
    back = A((-.014, 0, 0.))
    m = k+(a-k)*.34+back
    d = least(limb(P, k+(a-k)*.05, m, .07, .073), limb(P, m, a, .073, .05), .02)          # the leg gets thinner below the calf
    h, t = A(heel, float), A(toe, float)
    d = least(d, limb(P, h, t, .046, .041, .85), .03)
    d = least(d, ball(P, t-(t-h)*.18+A((0, 0, .008)), .045), .02)
    n = (a-k)/np.linalg.norm(a-k)
    along = (P-k)@n
    d = least(d, most(limb(P, k, m, .085, .085), np.abs(along-.05)-.016, .006), .006)            # the rim below the knee
    for i in range(5):                                                                         # laced in front
        q = k+(a-k)*(.42+.13*i)+A((.0, 0, 0))
        d = least(d, egg(P, q+A((.045-.004*i, 0, 0)), (.016, .032, .009)), .006)
    f = (t-h)/np.linalg.norm(t-h)
    f = turned(math.degrees(math.asin(-f[2])), math.degrees(math.atan2(f[1], f[0])))
    d = least(d, box(P, (h+t)/2+A((.004, 0, 0))-f[2]*.036, (np.linalg.norm(t-h)/2+.045, .047, .011), .009, f), .004)      # sole
    return least(d, box(P, h-f[2]*.05, (.036, .04, .014), .006, f), .004)


def breeches(P, hip, knee, out):
    h, k = A(hip, float), A(knee, float)
    d = limb(P, h, k, .112, .074)
    d = least(d, egg(P, h+(k-h)*.52+A((0, out*.04, 0)), (.112, .09, .17)), .04)                # full at the thigh, as riding breeches are
    return d-.011*cloth(P, .55)*np.clip(1-np.abs(P[:, 2]-k[2]-.12)/.17, 0, 1)                   # folds above the knee


def skirt(P, leg):
    """The tunic's skirt over a thigh that comes forward or goes back: it lies on the breeches down to its hem."""
    return most(leg-.015-.008*np.clip((.66-P[:, 2])/.06, 0, 1), np.abs(P[:, 2]-.72)-.115, .008)


def coat(P, keys, lean):
    """Tunic down to the middle of the thigh: hem, front edge with its buttons, pockets with flaps, stand-up collar."""
    lo = keys[0]
    keys = [(lo[0]-.075, lo[1]-.002, lo[2], lo[3]+.004, lo[4]+.002), *keys]
    d = loft(P, keys, 2.35, .008)-.0065*cloth(P, .45)*np.clip((1.36-P[:, 2])/.1, 0, 1)
    fall = np.clip((.93-P[:, 2])/.2, 0, 1)                                                      # the skirt falls in folds, slit behind
    d = d-.009*fall*np.sin(np.arctan2(P[:, 1], P[:, 0]-lo[1])*9)
    d = np.maximum(d, -np.maximum(np.maximum(np.abs(P[:, 1])-.007, P[:, 0]-lo[1]+.06), P[:, 2]-.82))
    up = lambda y, j: float(np.interp(y, [k[0] for k in keys], [k[j] for k in keys]))
    front = lambda y, v: up(y, 1)+up(y, 3)*(1-min(1, abs(v)/up(y, 4))**2.35)**(1/2.35)
    for s in (-1, 1):
        for y, w, h in ((1.235, .052, .05), (.8, .062, .062)):                               # pockets on the chest and the skirt
            v = s*(.09 if y > 1 else .118)
            t = turned(-lean if y > 1 else 0, s*(22 if y > 1 else 33))
            d = least(d, box(P, (front(y, v)-.002, v, y), (.02, w, h), .006, t), .003)
            d = least(d, box(P, (front(y, v)+.006, v, y+h*.7), (.022, w*1.08, h*.34), .005, t), .002)
    x = np.interp(P[:, 2], [k[0] for k in keys], [k[1]+k[3] for k in keys])
    seam = np.maximum(np.abs(P[:, 1]+.03)-.005, np.abs(P[:, 0]-x)-.012)                        # the edge it is buttoned at
    d = np.where(P[:, 2] < keys[-2][0], np.maximum(d, -seam), d)
    for y in (.74, .86, 1.06, 1.15, 1.24, 1.33):
        d = np.minimum(d, ball(P, (front(y, 0)+.002, 0, y), .0135))
    return d


def belt(P, keys):
    """Broad belt with its buckle."""
    x = float(np.interp(.968, [k[0] for k in keys], [k[1]+k[3] for k in keys]))
    return np.minimum(ring(P, keys, .935, 1., .017, 2.35), box(P, (x+.014, 0, .968), (.012, .036, .04), .006))


class Parts:
    """What each place of a figure is made of: the nearest piece decides."""
    NAMES = ('cloth', 'skin', 'leather', 'hat', 'ground')

    def __init__(self):
        self.d = {}

    def __call__(self, name, piece):
        self.d[name] = np.minimum(self.d[name], piece) if name in self.d else piece
        return piece

    def of(self):
        return np.argmin(np.stack([self.d[n] if n in self.d else np.full(len(self.d['cloth']), 9.) for n in self.NAMES], 1), 1)


def kocatepe(P, tag=lambda name, piece: piece):
    keys = [(.65, -.032, 0, .172, .216), (.8, -.012, 0, .148, .186), (.95, 0, 0, .118, .156), (1.08, .02, 0, .125, .17), (1.22, .045, 0, .135, .186),
            (1.33, .064, 0, .122, .178), (1.4, .078, 0, .095, .13), (1.45, .092, 0, .066, .078)]
    d = tag('cloth', coat(P, keys, 9))
    d = np.minimum(d, tag('leather', belt(P, keys)))
    for s in (-1, 1):                                                                         # shoulders
        d = least(d, limb(P, (.075, s*.09, 1.388), (.066, s*.168, 1.352), .06, .064), .035)
    turn = turned(27, -9)
    c = A((.2, -.008, 1.562))
    d = least(d, tag('skin', limb(P, (.1, 0, 1.42), (.165, -.004, 1.5), .056, .053)), .012)
    d = np.minimum(d, tag('cloth', ring(P, [(1.4, .085, 0, .08, .086), (1.475, .125, 0, .073, .077), (1.52, .135, 0, .071, .075)], 1.405, np.where(P[:, 0] < .13, 1.508, 1.478), .0)))          # collar
    d = least(d, tag('skin', head(P, c, turn)), .008)
    d = np.minimum(d, tag('hat', kalpak(P, c, turn)))
    # right arm: the hand in the trouser pocket, the sleeve wide at the elbow
    e, w = (-.015, .283, 1.07), (.1, .195, .905)
    arm = least(limb(P, (.062, .178, 1.345), e, .064, .056), limb(P, e, w, .054, .046), .02)
    d = least(d, tag('cloth', arm-.004-.0075*cloth(P, .7)), .012)
    d = least(d, egg(P, (.125, .175, .85), (.045, .055, .065)), .03)
    # left arm: the elbow at the side, the hand at the chin
    e, w = (.13, -.246, 1.1), (.236, -.088, 1.318)
    arm = least(limb(P, (.062, -.178, 1.345), e, .064, .056), limb(P, e, w, .054, .038), .02)
    d = least(d, tag('cloth', arm-.004-.0075*cloth(P, .7)), .012)
    d = np.minimum(d, tag('cloth', limb(P, A(w)-(A(w)-A(e))*.24, A(w)-(A(w)-A(e))*.04, .056, .054)))                                # cuff
    d = least(d, tag('skin', hand(P, (.243, -.074, 1.338), (.283, -.024, 1.396), (.72, .1, -.6), (-.012, .05, .022))), .008)
    d = np.minimum(d, tag('skin', limb(P, (.284, -.022, 1.41), (.298, .002, 1.455), .0135, .011)))                              # the forefinger at the lips
    # field glasses on the chest, the holster at the right hip, straps
    d = np.minimum(d, tag('leather', glasses(P, (.19, -.035, 1.13), turned(-8, -4))))
    d = np.minimum(d, tag('leather', box(P, (.118, .098, .925), (.024, .034, .06), .012, turned(0, 38))))
    for a, b in (((.152, .062, 1.4), (.193, .04, 1.29)), ((.193, .04, 1.29), (.196, -.012, 1.175)), ((.152, -.062, 1.4), (.193, -.055, 1.29)), ((.193, -.055, 1.29), (.196, -.058, 1.175))):
        d = np.minimum(d, tag('leather', limb(P, a, b, .0115, .0115)))
    # legs
    leg = breeches(P, (.0, .092, .8), (.145, .092, .505), 1)
    d = np.minimum(least(d, tag('cloth', skirt(P, leg)), .03), tag('cloth', leg))
    d = np.minimum(d, tag('leather', boot(P, (.142, .092, .5), (.118, .088, .1), (.095, .088, .042), (.27, .102, .034))))
    leg = breeches(P, (-.02, -.092, .8), (-.1, -.105, .49), -1)
    d = np.minimum(least(d, tag('cloth', skirt(P, leg)), .03), tag('cloth', leg))
    d = np.minimum(d, tag('leather', boot(P, (-.105, -.105, .485), (-.33, -.1, .15), (-.375, -.1, .115), (-.255, -.108, .035))))
    # the rock under him
    e = np.hypot((P[:, 0]+.06)/.5, P[:, 1]/.34)
    return np.minimum(d, tag('ground', box(P, (-.06, 0, -.07), (.47, .31, .078), .05)-.014*cloth(P, .35)+.05*np.clip(e-.7, 0, 1)))


def conkbayiri(P, tag=lambda name, piece: piece):
    keys = [(.69, -.014, 0, .166, .236), (.84, -.004, 0, .138, .19), (.98, .004, 0, .112, .152), (1.12, .012, 0, .122, .172), (1.26, .018, 0, .133, .19),
            (1.36, .01, 0, .118, .18), (1.43, .002, 0, .09, .13), (1.475, .002, 0, .064, .076)]
    d = tag('cloth', coat(P, keys, 0))
    d = np.minimum(d, tag('leather', belt(P, keys)))
    for s in (-1, 1):
        d = least(d, limb(P, (.0, s*.09, 1.41), (-.004, s*.182, 1.382), .056, .062), .035)
        d = least(d, box(P, (-.004, s*.15, 1.447), (.032, .058, .009), .005, turned(0, 0, s*17)), .003)            # epaulettes
    turn = turned(3, -7)
    c = A((.036, 0, 1.6))
    d = least(d, tag('skin', limb(P, (.0, 0, 1.44), (.018, 0, 1.53), .057, .055)), .012)
    d = np.minimum(d, tag('cloth', ring(P, [(1.43, .002, 0, .078, .086), (1.5, .012, 0, .072, .077)], 1.425, 1.503, .0)))
    d = least(d, tag('skin', head(P, c, turn)), .008)
    d = np.minimum(d, tag('hat', helmet(P, c, turned(1, -7))))
    # right arm: the glasses before the chest
    e, w = (-.022, .305, 1.115), (.165, .15, 1.175)
    arm = least(limb(P, (-.004, .2, 1.37), e, .064, .056), limb(P, e, w, .054, .04), .02)
    d = least(d, tag('cloth', arm-.004-.0075*cloth(P, .7)), .012)
    d = np.minimum(d, tag('cloth', limb(P, A(w)-(A(w)-A(e))*.26, A(w)-(A(w)-A(e))*.04, .057, .055)))
    d = least(d, tag('skin', hand(P, (.178, .13, 1.182), (.222, .066, 1.2), (.1, .1, 1), (-.02, -.052, .0))), .008)
    d = np.minimum(d, tag('leather', glasses(P, (.188, .012, 1.2), turned(-6, -3))))
    # left arm: behind the back
    e, w = (-.1, -.292, 1.105), (-.172, -.1, .99)
    arm = least(limb(P, (-.004, -.2, 1.37), e, .064, .056), limb(P, e, w, .054, .04), .02)
    d = least(d, tag('cloth', arm-.004-.0075*cloth(P, .7)), .012)
    d = least(d, tag('skin', hand(P, (-.176, -.085, .984), (-.182, -.01, .955), (0, .1, 1), (.02, .03, .0))), .008)
    # straps, medals on the left, holster at the right
    for a, b in (((.098, .064, 1.43), (.143, .045, 1.33)), ((.143, .045, 1.33), (.186, .036, 1.24)), ((.098, -.064, 1.43), (.143, -.04, 1.33)), ((.143, -.04, 1.33), (.186, -.012, 1.24))):
        d = np.minimum(d, tag('leather', limb(P, a, b, .0115, .0115)))
    d = least(d, egg(P, (.138, -.095, 1.268), (.02, .02, .02)), .003)
    d = np.minimum(d, tag('leather', box(P, (.118, .078, .945), (.024, .032, .062), .012, turned(0, 32))))
    # legs, the left foot turned out
    leg = breeches(P, (.0, .098, .82), (.03, .118, .51), 1)
    d = np.minimum(least(d, tag('cloth', skirt(P, leg)), .03), tag('cloth', leg))
    d = np.minimum(d, tag('leather', boot(P, (.03, .118, .505), (-.006, .122, .1), (-.03, .122, .04), (.15, .145, .034))))
    leg = breeches(P, (.0, -.098, .82), (.018, -.126, .51), -1)
    d = np.minimum(least(d, tag('cloth', skirt(P, leg)), .03), tag('cloth', leg))
    d = np.minimum(d, tag('leather', boot(P, (.018, -.126, .505), (-.016, -.136, .1), (-.038, -.13, .04), (.125, -.205, .034))))
    return np.minimum(d, tag('ground', box(P, (.03, -.01, -.035), (.24, .3, .04), .015)))


POSES = {'kocatepe': (kocatepe, (-.62, -.42, -.14), (.52, .44, 1.84)), 'conkbayiri': (conkbayiri, (-.36, -.42, -.09), (.4, .44, 1.84))}


# ---- from the distance function to a mesh
def field(f, P, n=60000):
    return np.concatenate([f(P[i:i+n]) for i in range(0, len(P), n)])


def slope(f, P, e=.002):
    g = np.stack([field(f, P+A(d)*e)-field(f, P-A(d)*e) for d in np.eye(3)], 1)
    return g/np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


@lru_cache(None)
def skin(pose, step=.0075):
    """(vertices, triangles): one vertex in every cell the surface goes through, moved onto it."""
    f, lo, hi = POSES[pose]
    ax = [np.arange(a, b, step) for a, b in zip(lo, hi)]
    n = [len(a) for a in ax]
    wide = 5                                        # first a coarse look: only what lies near the surface is worked out finely
    big = [np.arange(a, b+step*wide, step*wide) for a, b in zip(lo, hi)]
    rough = field(f, np.stack(np.meshgrid(*big, indexing='ij'), -1).reshape(-1, 3)).reshape([len(a) for a in big])
    at = [np.clip(np.rint((a-l)/(step*wide)).astype(int), 0, len(q)-1) for a, l, q in zip(ax, lo, big)]
    D = rough[np.ix_(*at)]
    close = np.argwhere(np.abs(D) < step*wide*1.7)
    D[tuple(close.T)] = field(f, np.stack([ax[k][close[:, k]] for k in range(3)], 1))
    S = D < 0
    count, total = np.zeros([k-1 for k in n]), np.zeros([k-1 for k in n]+[3])
    sl = lambda o: tuple(slice(o[k], n[k]-1+o[k]) for k in range(3))
    corners = [(a, b, c) for a in (0, 1) for b in (0, 1) for c in (0, 1)]
    for o in corners:
        for k in range(3):
            if o[k]:
                continue
            q = tuple(o[j]+(j == k) for j in range(3))
            a, b = D[sl(o)], D[sl(q)]
            hit = (a < 0) != (b < 0)
            t = np.where(hit, a/np.where(hit, a-b, 1), 0)
            p = np.zeros(hit.shape+(3,))+A(o)
            p[..., k] += t
            total += np.where(hit[..., None], p, 0)
            count += hit
    cell = np.argwhere(count > 0)
    where = np.full(count.shape, -1)
    where[count > 0] = np.arange(len(cell))
    P = A(lo)+(cell+total[count > 0]/count[count > 0][:, None])*step
    quads = []
    for k in range(3):
        i, j = [q for q in range(3) if q != k]
        a = S[tuple(slice(0, n[q]-1) if q == k else slice(1, n[q]-1) for q in range(3))]
        b = S[tuple(slice(1, n[q]) if q == k else slice(1, n[q]-1) for q in range(3))]
        for sign in (True, False):
            e = np.argwhere((a != b) & (a == sign))
            e[:, i] += 1
            e[:, j] += 1
            c = []
            for di, dj in ((1, 1), (0, 1), (0, 0), (1, 0)):
                m = e.copy()
                m[:, i] -= di
                m[:, j] -= dj
                c.append(where[m[:, 0], m[:, 1], m[:, 2]])
            c = np.stack(c, 1)
            quads.append(c if sign == (k != 1) else c[:, ::-1])
    Q = np.concatenate(quads)
    T = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]])
    for _ in range(2):
        P = P-slope(f, P)*np.clip(field(f, P), -step, step)[:, None]*.8
    return P, T


@lru_cache(None)
def figure(pose, triangles):
    """(vertices u, v, y; normals; light in the folds 0..1; triangles; what each vertex is made of: Parts.NAMES) with about that many
    triangles. A triangle is of one stuff; the vertices along a border are there twice."""
    import meshoptimizer as mo
    f = POSES[pose][0]
    P, T = skin(pose)
    V = P.astype(np.float32)
    face = V[:, 2] > 1.4                            # the head keeps three times the detail
    idx = np.ascontiguousarray(T.reshape(-1), np.uint32)
    W = V.copy()
    W[face] = (V[face]-A((0, 0, 1.4), np.float32))*(1.9 if triangles > 1000 else 1.2)+A((0, 0, 1.4), np.float32)
    out = np.zeros(len(idx), np.uint32)
    k = mo.simplify(out, idx, W, len(idx), len(V), 12, triangles*3, 1.)
    k = k[0] if isinstance(k, tuple) else k
    out = out[:k]
    use, back = np.unique(out, return_inverse=True)
    P, T = P[use], back.reshape(-1, 3)
    N = slope(f, P, .004)
    light = np.ones(len(P))
    for h, w in ((.012, .35), (.035, .4), (.09, .3)):
        light -= w*np.clip((h-field(f, P+N*h))/h, 0, 1)
    tag = Parts()
    f(P[T].mean(1), tag)
    both, T = np.unique(T.astype(np.int64)*8+tag.of()[:, None], return_inverse=True)
    return P[both//8], N[both//8], np.clip(light, 0, 1)[both//8], T.reshape(-1, 3), both % 8
