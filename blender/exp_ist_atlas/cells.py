"""DENEYSEL İstanbul atlas hücreleri. Katman sırası / adları / W, H, floors canlı atlas.json ile birebir aynı
(şehir karoları katman indeksini taşıyor); yalnızca içerik İstanbul karşılığıyla yeniden boyanıyor.

Her fonksiyon bir Cv (istlib) tuvalini boyar. Koordinat: x sağa, z yukarı (metre), (0,0) hücrenin sol-alt köşesi.
Çatılarda z eğim yukarısı (saçak altta, mahya üstte); düz çatılarda keyfi.
"""
import numpy as np
from istlib import M, C

# ------------------------------------------------------------------------------------------------ ortak malzemeler
PVC = M((236, 236, 232), rough=0.45, noise=0.0)                        # beyaz PVC doğrama
ALU = M((158, 162, 166), rough=0.35, metal=0.7, noise=0.0)             # eloksal alüminyum
ALU_DK = M((62, 64, 68), rough=0.35, metal=0.7, noise=0.0)             # antrasit alüminyum
BRONZE = M((84, 64, 46), rough=0.4, metal=0.6, noise=0.0)              # 80'ler bronz eloksal
WOOD_W = M((228, 224, 214), rough=0.55, noise=0.03, nseed=7)           # boyalı ahşap kasa
IRON = M((34, 34, 34), rough=0.6, metal=0.6, noise=0.02)
MARBLE = M((226, 222, 214), rough=0.4, noise=0.05, nsc=0.08, nseed=12)  # mermer denizlik


def plaster(cv, col, tint=1.0, seed=2, dirt=0.06, streak=0.10, grain=0.012):
    """Sıva: büyük ölçekli leke + ince taneli doku + yağmur izleri (periyodik)."""
    blot = cv.fbm(1.2, seed, 4)
    fine = cv.noise(0.03, seed + 3)
    pat = C(col)[None, None, :] * (1 + dirt * blot + grain * fine)[..., None]
    return M(None, tint=tint, rough=0.92, noise=0.0, pat=pat.astype(np.float32), bump=None,
             streak=streak, nseed=seed)


def concrete(cv, col, tint=0.4, seed=5, joints=None, jd=0.75, stains=0.12):
    blot = cv.fbm(0.8, seed, 4)
    fine = cv.noise(0.03, seed + 2)
    f = 1 + 0.06 * blot + 0.015 * fine
    bump = np.zeros_like(fine)
    if joints:
        jx, jz = joints
        nx = max(1, round(cv.W / jx)); nz = max(1, round(cv.H / jz))
        u = (cv.x[None, :] / (cv.W / nx)) % 1.0
        v = (cv.z[:, None] / (cv.H / nz)) % 1.0
        j = (np.minimum(u, 1 - u) * cv.W / nx < 0.012) | (np.minimum(v, 1 - v) * cv.H / nz < 0.012)
        f = np.where(j, f * jd, f)
        bump = bump - j * 0.006
    pat = C(col)[None, None, :] * f[..., None]
    return M(None, tint=tint, rough=0.9, pat=pat.astype(np.float32), bump=bump.astype(np.float32), streak=stains,
             noise=0.0, nseed=seed)


def stone_blocks(cv, col, bw, bh, tint=0.35, var=0.06, seed=9, mortar=None, rough=0.8, depth=0.01, mw=0.01):
    mortar = mortar or tuple(int(c * 0.82) for c in col)
    pat, bump = cv.bricks(bw, bh, col, mortar, var=var, mw=mw, seed=seed, depth=depth, hue=0.015)
    pat = pat * (1 + 0.04 * cv.fbm(0.5, seed + 1, 3) + 0.015 * cv.noise(0.03, seed + 2))[..., None]
    return M(None, tint=tint, rough=rough, pat=pat.astype(np.float32), bump=bump, noise=0.0, streak=0.06, nseed=seed)


def ext_frame(cv, x0, x1, z0, z1, m, w, h):
    """Dikdörtgen çerçeve (söve) şeridi."""
    cv.rect(x0 - w, x1 + w, z1, z1 + w, m, h)
    cv.rect(x0 - w, x1 + w, z0 - w, z0, m, h)
    cv.rect(x0 - w, x0, z0, z1, m, h)
    cv.rect(x1, x1 + w, z0, z1, m, h)


def louvre_shutter(cv, x0, x1, z0, z1, col, h=0.04, tint=0.25):
    """Ahşap/metal panjur (kepenk) kanadı: yatay ızgara + kasa."""
    m = M(col, tint=tint, rough=0.7, noise=0.05, nseed=33)
    cv.rect(x0, x1, z0, z1, m, h)
    dk = M(tuple(int(c * 0.62) for c in col), tint=tint, rough=0.7, noise=0.0)
    n = max(2, int((z1 - z0) / 0.055))
    for k in range(n):
        z = z0 + 0.05 + k * (z1 - z0 - 0.1) / n
        cv.rect(x0 + 0.04, x1 - 0.04, z, z + 0.014, dk, h - 0.01)
    cv.rect(x0, x1, z0 + (z1 - z0) * 0.5 - 0.02, z0 + (z1 - z0) * 0.5 + 0.02, m, h + 0.005)


def railing(cv, x0, x1, z0, z1, m, h, step=0.11, bar=0.018, top=0.05):
    cv.rect(x0, x1, z1 - top, z1, m, h)
    cv.rect(x0, x1, z0, z0 + 0.03, m, h)
    n = max(1, int(round((x1 - x0) / step)))
    for k in range(n + 1):
        x = x0 + k * (x1 - x0) / n
        cv.rect(x - bar / 2, x + bar / 2, z0, z1, m, h)


def sign_letters(cv, x0, x1, z0, z1, col, h, win=0.9):
    """Tabela yazısı taklidi: rastgele harf blokları (gece ışıklı)."""
    rng = cv.rng
    m = M(col, rough=0.4, noise=0.0, win=win)
    x = x0 + rng.uniform(0.1, 0.4)
    hh = z1 - z0
    while x < x1 - 0.25:
        if rng.random() < 0.15:
            x += 0.22
            continue
        w = rng.uniform(0.14, 0.3) * hh / 0.5
        if x + w > x1 - 0.1:
            break
        kind = rng.integers(4)
        if kind == 0:
            cv.rect(x, x + w, z0, z1, m, h)
            cv.rect(x + w * 0.3, x + w * 0.7, z0 + hh * 0.25, z1 - hh * 0.25, M((0, 0, 0)), h)  # içi boş harf
        elif kind == 1:
            cv.rect(x, x + w * 0.3, z0, z1, m, h); cv.rect(x, x + w, z1 - hh * 0.22, z1, m, h)
            cv.rect(x, x + w * 0.8, z0 + hh * 0.4, z0 + hh * 0.6, m, h)
        elif kind == 2:
            cv.rect(x, x + w * 0.3, z0, z1, m, h); cv.rect(x + w * 0.7, x + w, z0, z1, m, h)
            cv.rect(x, x + w, z0 + hh * 0.4, z0 + hh * 0.6, m, h)
        else:
            cv.rect(x, x + w, z0, z0 + hh * 0.22, m, h); cv.rect(x, x + w, z1 - hh * 0.22, z1, m, h)
            cv.rect(x, x + w * 0.3, z0, z1, m, h)
        x += w + 0.06


# ======================================================================================================== cam / ofis
def glass_blue(cv):
    """Levent-Maslak cam kule: mavi-yeşil reflektif cam, dar alüminyum kayıtlar, opak spandrel."""
    W, H = cv.W, cv.H
    span = M((52, 74, 86), tint=0.0, rough=0.12, metal=0.6, noise=0.03, nsc=0.5)
    cv.fill(ALU)
    fh = H / 2
    for f in range(2):
        z0 = f * fh
        for p in range(4):
            x0 = p * 1.5
            cv.rect(x0, x0 + 1.5, z0, z0 + 0.9, span, -0.02)
            cv.glass(x0, x0 + 1.5, z0 + 0.9, z0 + fh, 'office', -0.02, gcol=(64, 112, 128))
        for p in range(4):
            cv.rect(p * 1.5 - 0.03, p * 1.5 + 0.03, z0, z0 + fh, ALU, 0.1)
        cv.rect(0, W, z0 - 0.025, z0 + 0.025, ALU, 0.06)
        cv.rect(0, W, z0 + 0.88, z0 + 0.92, ALU, 0.05)


def glass_dark(cv):
    """Maslak koyu cam + derin dikey alüminyum lamel."""
    W, H = cv.W, cv.H
    span = M((30, 33, 37), rough=0.2, metal=0.5, noise=0.02)
    fin = M((92, 96, 102), rough=0.3, metal=0.8, noise=0.0)
    fh = H / 2
    cv.fill(span)
    for f in range(2):
        z0 = f * fh
        for p in range(4):
            x0 = p * 1.5
            cv.glass(x0, x0 + 1.5, z0 + 0.6, z0 + fh, 'office', -0.02, gcol=(40, 48, 54))
        for p in range(4):
            cv.rect(p * 1.5 - 0.04, p * 1.5 + 0.04, z0, z0 + fh, fin, 0.35 if p % 2 == 0 else 0.12)
        cv.rect(0, W, z0 - 0.04, z0 + 0.04, fin, 0.08)


def glass_green(cv):
    """2000'ler ofis: yeşil şerit cam + açık gri kompozit panel (alüminyum kompozit) bant."""
    W, H = cv.W, cv.H
    fh = H / 2
    comp = M((176, 180, 182), tint=0.5, rough=0.35, metal=0.35, noise=0.02, nsc=0.8)
    joint = M((110, 112, 114), rough=0.5, metal=0.3, noise=0.0)
    mull = M((120, 126, 124), rough=0.3, metal=0.85, noise=0.0)
    for f in range(2):
        z0 = f * fh
        cv.rect(0, W, z0, z0 + 1.25, comp, 0.08)
        for p in range(4):
            x0 = p * 1.5
            cv.rect(x0 - 0.008, x0 + 0.008, z0, z0 + 1.25, joint, 0.07)
            cv.glass(x0, x0 + 1.5, z0 + 1.25, z0 + fh, 'office', 0.0, gcol=(66, 120, 104))
        for p in range(4):
            cv.rect(p * 1.5 - 0.03, p * 1.5 + 0.03, z0 + 1.25, z0 + fh, mull, 0.05)
        cv.rect(0, W, z0 + 0.62, z0 + 0.635, joint, 0.07)


def office_stone(cv):
    """80'ler han/ofis: traverten kaplama, bronz alüminyum doğrama, duvar kliması."""
    W, H = cv.W, cv.H
    trav = stone_blocks(cv, (214, 198, 170), 0.6, 0.4, tint=0.45, var=0.05, seed=31)
    cv.fill(trav)
    fh = H / 2
    for f in range(2):
        z0 = f * fh
        cv.rect(0, W, z0 + 0.25, z0 + 0.45, M((200, 186, 160), tint=0.4, rough=0.8, noise=0.04), 0.06)
        for bay in range(2):
            x0 = bay * 3.0 + 0.6
            cv.window(x0, x0 + 1.8, z0 + 0.9, z0 + 3.0, trav, BRONZE, kind='res', mull=(2, 1), depth=0.2,
                      sill=MARBLE, transom=0.78, curtain=cv.rng.choice(['none', 'sheer', 'sides']), shutter=0)
        if f == 0:
            cv.ac_unit(2.55, z0 + 1.2)
    cv.rect(0.0, 0.03, 0, H, M((120, 110, 92), rough=0.8, noise=0.0), -0.01)


def office_concrete(cv):
    """70'ler betonarme ofis/han: şerit pencere, seramik mozaik kaplı parapet, beton güneş kırıcı."""
    W, H = cv.W, cv.H
    conc = concrete(cv, (176, 172, 164), tint=0.45, seed=41, stains=0.2)
    mos_pat, mos_b = cv.bricks(0.05, 0.05, (132, 150, 160), (186, 186, 180), var=0.08, mw=0.008, bond=0.0, seed=42,
                              depth=0.002, hue=0.03)
    mosaic = M(None, tint=0.45, rough=0.5, pat=mos_pat, bump=mos_b, noise=0.0, streak=0.12, nseed=43)
    fh = H / 2
    cv.fill(conc)
    for f in range(2):
        z0 = f * fh
        cv.rect(0, W, z0, z0 + 0.3, conc, 0.05)
        cv.rect(0, W, z0 + 0.3, z0 + 1.35, mosaic, 0.0)
        for p in range(4):
            x0 = p * 1.5
            cv.window(x0 + 0.08, x0 + 1.42, z0 + 1.35, z0 + fh - 0.05, conc, ALU, kind='res', mull=(2, 1), depth=0.15,
                      fw=0.05, shutter=0, curtain=cv.rng.choice(['none', 'sides', 'sheer']))
            cv.rect(x0 - 0.09, x0 + 0.09, z0 + 0.3, z0 + fh, conc, 0.3)
        if f == 1:
            cv.ac_unit(3.3, z0 + 0.5, 0.75, 0.5)


def office_granite(cv):
    """90'lar plaza: cilalı kırmızı-kahve granit, bronz reflektif cam."""
    W, H = cv.W, cv.H
    pat, bump = cv.bricks(0.75, 1.9, (98, 60, 52), (70, 50, 46), var=0.06, mw=0.006, bond=0.0, seed=51, depth=0.003)
    speck = cv.noise(0.006, 52)
    pat = pat * (1 + 0.12 * speck)[..., None]
    gran = M(None, tint=0.2, rough=0.25, pat=pat, bump=bump, noise=0.0)
    fh = H / 2
    cv.fill(gran)
    for f in range(2):
        z0 = f * fh
        for bay in range(2):
            x0 = bay * 3.0 + 0.35
            cv.glass(x0, x0 + 2.3, z0 + 1.0, z0 + fh, 'office', -0.12, gcol=(120, 96, 66))
            for m in range(3):
                xm = x0 + m * 2.3 / 2
                cv.rect(xm - 0.03, xm + 0.03, z0 + 1.0, z0 + fh, BRONZE, -0.06)
    for pier in range(2):
        x = pier * 3.0
        cv.rect(x - 0.35, x + 0.35, 0, H, gran, 0.3)


# ======================================================================================================== konut
def apartment_stucco(cv):
    """Sıvalı betonarme apartman (60-90'lar): balkon döşemesi + dolu parapet + alüminyum korkuluk, PVC doğrama,
    panjur kutusu, duvar kliması, kat silmesi."""
    W, H = cv.W, cv.H
    wall = plaster(cv, (238, 226, 204), seed=61, streak=0.12)
    band = plaster(cv, (226, 220, 210), tint=0.7, seed=62)
    slab = concrete(cv, (206, 202, 194), tint=0.3, seed=63)
    box = M((228, 226, 220), rough=0.5, noise=0.0)
    fh = H / 2
    cv.fill(wall)
    rng = cv.rng
    for f in range(2):
        z0 = f * fh
        cv.rect(0, W, z0, z0 + 0.22, band, 0.03)
        # balkon arka duvarı: kapı + pencere
        cv.window(0.6, 1.5, z0 + 0.22, z0 + 2.4, wall, PVC, mull=(1, 2), depth=0.1, transom=0.75, box=box)
        cv.window(1.8, 3.6, z0 + 1.0, z0 + 2.4, wall, PVC, mull=(2, 1), depth=0.1, box=box)
        # balkon: döşeme + dolu parapet + korkuluk
        cv.rect(0.2, 4.2, z0, z0 + 0.2, slab, 1.25)
        cv.rect(0.2, 4.2, z0 + 0.2, z0 + 0.75, wall, 1.2)
        cv.rect(0.2, 4.2, z0 + 0.72, z0 + 0.78, MARBLE, 1.24)
        railing(cv, 0.25, 4.15, z0 + 0.78, z0 + 1.05, ALU, 1.22, step=0.12, bar=0.02, top=0.035)
        if rng.random() < 0.7:   # balkonda saksı / sandalye lekesi
            cv.rect(0.5, 0.8, z0 + 0.78, z0 + 1.0, M((70, 110, 60), rough=0.9, noise=0.2, nsc=0.03), 1.0)
        # sağ pencere + klima
        cv.window(4.8, 6.4, z0 + 0.9, z0 + 2.4, wall, PVC, mull=(2, 1), depth=0.1, sill=MARBLE, box=box)
        if f == 0:
            cv.ac_unit(6.65, z0 + 1.4, 0.75, 0.5)


def apartment_brick(cv):
    """Beyoğlu tipi eski apartman (1890-1930): tuğla duvar, taş söveli uzun pencereler, kat kornişi, ahşap kepenk,
    ortada ferforje balkon."""
    W, H = cv.W, cv.H
    pat, bump = cv.bricks(0.24, 0.075, (150, 82, 60), (176, 166, 150), var=0.1, mw=0.012, seed=71)
    brick = M(None, tint=0.3, rough=0.9, pat=pat * (1 + 0.05 * cv.fbm(1.0, 72))[..., None], bump=bump, noise=0.0,
              streak=0.12, nseed=73)
    stone = M((214, 204, 184), tint=0.25, rough=0.8, noise=0.05, nseed=74, streak=0.15)
    frame = WOOD_W
    fh = H / 2
    cv.fill(brick)
    rng = cv.rng
    for f in range(2):
        z0 = f * fh
        cv.rect(0, W, z0 + 0.0, z0 + 0.28, stone, 0.12)          # kat kornişi
        cv.rect(0, W, z0 + 0.28, z0 + 0.34, stone, 0.06)
        for k in range(3):
            cx = W / 6 + k * W / 3
            x0, x1 = cx - 0.5, cx + 0.5
            zz0, zz1 = z0 + 0.75, z0 + 2.75
            ext_frame(cv, x0, x1, zz0, zz1, stone, 0.14, 0.05)
            cv.rect(cx - 0.12, cx + 0.12, zz1 + 0.0, zz1 + 0.22, stone, 0.09)   # kilit taşı
            cv.rect(x0 - 0.25, x1 + 0.25, zz1 + 0.14, zz1 + 0.24, stone, 0.08)   # alın kornişi
            cv.window(x0, x1, zz0, zz1, brick, frame, mull=(2, 1), depth=0.22, transom=0.75, sill=stone,
                      reveal=stone, shutter=0)
            if rng.random() < 0.7:   # açık kepenk kanatları
                sc = [(70, 92, 70), (96, 70, 52), (60, 76, 90)][rng.integers(3)]
                louvre_shutter(cv, x0 - 0.58, x0 - 0.15, zz0, zz1, sc)
                louvre_shutter(cv, x1 + 0.15, x1 + 0.58, zz0, zz1, sc)
        if f == 1:   # ferforje balkon
            cx = W / 2
            cv.rect(cx - 0.85, cx + 0.85, z0 + 0.6, z0 + 0.75, stone, 0.6)
            railing(cv, cx - 0.82, cx + 0.82, z0 + 0.75, z0 + 1.7, IRON, 0.58, step=0.1, bar=0.02)
            for k in range(8):
                xx = cx - 0.8 + k * 0.2
                cv.disc(xx + 0.1, z0 + 1.2, 0.08, IRON, 0.58)


def modern_midrise(cv):
    """2000'ler konut sitesi: açık sıva, kiremit renkli kompozit/sıva aksan, antrasit doğrama, cam korkuluklu balkon."""
    W, H = cv.W, cv.H
    wall = plaster(cv, (232, 230, 224), tint=0.9, seed=81, streak=0.05)
    accent = plaster(cv, (150, 134, 120), tint=0.7, seed=82, streak=0.04)
    slab = M((236, 236, 232), tint=0.4, rough=0.6, noise=0.02)
    rgl = M((150, 190, 196), rough=0.05, alpha=0.32)
    fh = H / 2
    cv.fill(wall)
    cv.rect(5.9, 7.7, 0, H, accent, 0.06)
    for f in range(2):
        z0 = f * fh
        cv.window(0.6, 3.3, z0 + 0.25, z0 + 2.55, wall, ALU_DK, mull=(3, 1), depth=0.12, transom=0.82, shutter=0)
        cv.window(6.2, 7.4, z0 + 0.9, z0 + 2.4, accent, ALU_DK, mull=(1, 1), depth=0.12, sill=ALU_DK)
        cv.window(4.0, 5.2, z0 + 0.9, z0 + 2.4, wall, ALU_DK, mull=(1, 1), depth=0.12, sill=ALU_DK)
        cv.rect(0.3, 3.6, z0, z0 + 0.18, slab, 1.4)               # balkon döşemesi
        cv.rect(0.32, 3.58, z0 + 0.18, z0 + 1.1, rgl, 1.38)       # cam korkuluk
        cv.rect(0.32, 3.58, z0 + 1.06, z0 + 1.1, ALU, 1.39)
        for x in (0.32, 1.42, 2.5, 3.56):
            cv.rect(x - 0.015, x + 0.015, z0 + 0.18, z0 + 1.1, ALU, 1.39)
        cv.rect(0, W, z0 + fh - 0.12, z0 + fh - 0.02, slab, 0.04)


def highrise_res(cv):
    """TOKİ tipi yüksek konut: boyalı sıva, sık pencere ızgarası, cam balkon (kapatılmış balkon), renk bandı."""
    W, H = cv.W, cv.H
    wall = plaster(cv, (234, 228, 214), seed=91, streak=0.08)
    band = plaster(cv, (178, 158, 138), tint=0.85, seed=92, streak=0.05)   # (tinted per building: a fixed orange band read as one pink district from the air)
    fh = H / 2
    cv.fill(wall)
    for f in range(2):
        z0 = f * fh
        cv.rect(0, 2.9, z0 + 2.55, z0 + fh, band, 0.02)
        cv.window(0.7, 2.2, z0 + 0.95, z0 + 2.45, wall, PVC, mull=(2, 1), depth=0.1, sill=MARBLE,
                  box=M((230, 228, 222), rough=0.5, noise=0.0))
        # kapatılmış balkon: dolu parapet + cam balkon panelleri (girintili loggia)
        cv.rect(3.3, 7.6, z0 + 0.0, z0 + fh, wall, -0.9)
        cv.glass(3.3, 7.6, z0 + 1.0, z0 + fh - 0.05, 'res', -0.85, shutter=0)
        for k in range(8):
            x = 3.3 + k * (4.3 / 7)
            cv.rect(x - 0.012, x + 0.012, z0 + 1.0, z0 + fh, ALU, -0.83)
        cv.rect(3.3, 7.6, z0 + 1.0, z0 + 1.05, ALU, -0.83)
        cv.rect(3.3, 7.6, z0 + 0.05, z0 + 1.0, band, 0.02)
        cv.rect(3.3, 7.6, z0, z0 + 0.06, wall, 0.03)
        cv.ac_unit(2.4, z0 + 1.3, 0.7, 0.48)


def victorian(cv):
    """Cumbalı tarihi apartman (Cihangir / Kurtuluş): renkli sıva, kapalı cumba, söveli ince uzun pencereler,
    ahşap panjurlar, kat silmeleri."""
    W, H = cv.W, cv.H
    wall = plaster(cv, (236, 216, 186), seed=101, streak=0.14, dirt=0.08)
    trim = M((240, 236, 226), tint=0.2, rough=0.8, noise=0.04, nseed=102, streak=0.1)
    cumba = plaster(cv, (232, 214, 186), seed=103, streak=0.1)
    fh = H / 2
    cv.fill(wall)
    rng = cv.rng
    bx0, bx1, pj = 0.4, 4.1, 0.85
    cv.rect(bx0, bx1, 0, H, cumba, pj)
    cv.rect(bx0, bx0 + 0.12, 0, H, trim, pj + 0.03)
    cv.rect(bx1 - 0.12, bx1, 0, H, trim, pj + 0.03)
    for f in range(2):
        z0 = f * fh
        # cumba kat silmesi + pencere altı panoları
        cv.rect(bx0 - 0.08, bx1 + 0.08, z0 + 0.0, z0 + 0.32, trim, pj + 0.1)
        for k in range(3):
            x0 = bx0 + 0.35 + k * 1.05
            cv.rect(x0 + 0.05, x0 + 0.65, z0 + 0.5, z0 + 0.95, trim, pj + 0.03)
            cv.window(x0, x0 + 0.7, z0 + 1.15, z0 + 3.05, cumba, WOOD_W, mull=(1, 1), depth=0.08, transom=0.72,
                      shutter=rng.choice([0, 0, 0.4]), sill=trim)
        # cephe pencereleri: söve + panjur
        for k in range(2):
            x0 = 4.75 + k * 1.45
            x1 = x0 + 0.78
            ext_frame(cv, x0, x1, z0 + 1.0, z0 + 3.05, trim, 0.12, 0.05)
            cv.rect(x0 - 0.22, x1 + 0.22, z0 + 3.17, z0 + 3.3, trim, 0.09)
            cv.window(x0, x1, z0 + 1.0, z0 + 3.05, wall, WOOD_W, mull=(2, 1), depth=0.18, transom=0.74, sill=trim,
                      shutter=0)
            if rng.random() < 0.6:
                louvre_shutter(cv, x0 + 0.02, x1 - 0.02, z0 + 1.02, z0 + 3.0, (98, 112, 84), h=-0.06)
        cv.rect(4.1, W + 0.4, z0 + 0.0, z0 + 0.2, trim, 0.08)
    # cumba altı eli böğründe konsollar (her kat dizisinin dibinde görünen gölge)
    for k in range(4):
        x = bx0 + 0.3 + k * 1.05
        cv.rect(x, x + 0.12, 0.32, 0.5, trim, pj + 0.08)


def edwardian(cv):
    """Ahşap konak (Fener-Balat / Boğaziçi): boyalı ahşap bindirme tahta, köşe pilastrı, yeşil kepenkler."""
    W, H = cv.W, cv.H
    pat, bump = cv.boards(0.16, (226, 208, 182), var=0.05, seed=111)
    wood = M(None, tint=1.0, rough=0.8, pat=pat * (1 + 0.06 * cv.fbm(1.5, 112))[..., None], bump=bump, noise=0.0,
             streak=0.12, nseed=113)
    trim = M((236, 230, 218), tint=0.35, rough=0.7, noise=0.04, nseed=114, streak=0.08)
    fh = H / 2
    cv.fill(wood)
    rng = cv.rng
    cv.rect(-0.12, 0.12, 0, H, trim, 0.05)
    for f in range(2):
        z0 = f * fh
        cv.rect(0, W, z0 + 0.0, z0 + 0.2, trim, 0.06)
        for k in range(3):
            cx = W / 6 + k * W / 3
            x0, x1 = cx - 0.38, cx + 0.38
            ext_frame(cv, x0, x1, z0 + 0.9, z0 + 2.75, trim, 0.1, 0.04)
            cv.rect(x0 - 0.18, x1 + 0.18, z0 + 2.85, z0 + 2.97, trim, 0.08)
            cv.window(x0, x1, z0 + 0.9, z0 + 2.75, wood, WOOD_W, mull=(2, 3), fw=0.05, depth=0.08, shutter=0, sill=trim)
            sc = (64, 96, 74) if rng.random() < 0.7 else (110, 62, 48)
            if rng.random() < 0.75:
                louvre_shutter(cv, x0 - 0.44, x0 - 0.06, z0 + 0.9, z0 + 2.75, sc, h=0.05)
                louvre_shutter(cv, x1 + 0.06, x1 + 0.44, z0 + 0.9, z0 + 2.75, sc, h=0.05)
            else:
                louvre_shutter(cv, x0 + 0.02, x1 - 0.02, z0 + 0.92, z0 + 2.72, sc, h=-0.03)


def sunset_house(cv):
    """2-3 katlı müstakil ev: sıva, panjur kutulu PVC pencere, demir parmaklık, yağmur borusu."""
    W, H = cv.W, cv.H
    wall = plaster(cv, (236, 224, 200), seed=121, streak=0.12)
    band = plaster(cv, (222, 214, 200), tint=0.6, seed=122)
    box = M((226, 224, 218), rough=0.5, noise=0.0)
    cv.fill(wall)
    cv.rect(0, W, 0, 0.2, band, 0.04)
    cv.window(0.9, 2.5, 0.85, 2.3, wall, PVC, mull=(2, 1), depth=0.1, sill=MARBLE, box=box)
    cv.window(4.3, 5.5, 0.85, 2.3, wall, PVC, mull=(1, 1), depth=0.1, sill=MARBLE, box=box)
    for k in range(9):   # demir parmaklık
        x = 4.3 + 0.07 + k * (1.2 - 0.14) / 8
        cv.rect(x - 0.012, x + 0.012, 0.85, 2.3, IRON, 0.05)
    cv.rect(4.3, 5.5, 1.55, 1.58, IRON, 0.05)
    cv.rect(7.1, 7.2, 0, H, M((150, 150, 146), rough=0.4, metal=0.5, noise=0.0), 0.1)
    cv.rect(0, W, H - 0.22, H, band, 0.05)


def house_siding(cv):
    """Gecekondu: yer yer dökülmüş sıva, açıkta yatay delikli tuğla, küçük alüminyum pencere, soba borusu."""
    W, H = cv.W, cv.H
    pat, bump = cv.bricks(0.29, 0.19, (186, 104, 72), (150, 140, 128), var=0.08, mw=0.02, seed=131, depth=0.015)
    brick = M(None, tint=0.1, rough=0.9, pat=pat, bump=bump, noise=0.0, streak=0.1, nseed=132)
    wall = plaster(cv, (226, 216, 196), seed=133, streak=0.15, dirt=0.12)
    cv.fill(brick)
    # sıva yamaları: periyodik gürültü eşiği
    n = cv.fbm(0.9, 134, 4) + (cv.z[:, None] < 2.2) * 0.9
    m = n > 0.0
    ix = np.nonzero(m)
    cv.paint(ix, wall, 0.012)
    cv.window(1.0, 2.0, 0.95, 2.05, wall, ALU, mull=(2, 1), depth=0.06, shutter=0)
    cv.window(5.0, 5.9, 1.0, 1.9, wall, ALU, mull=(1, 1), depth=0.06, shutter=0, curtain='full')
    cv.rect(3.2, 3.32, 1.9, H, M((60, 58, 56), rough=0.5, metal=0.5, noise=0.0), 0.15)   # soba borusu
    cv.rect(3.1, 3.42, 1.8, 1.95, M((60, 58, 56), rough=0.5, metal=0.5, noise=0.0), 0.16)
    cv.rect(0, W, H - 0.15, H, M((170, 166, 158), tint=0.2, rough=0.9, noise=0.06), 0.03)


def brick_warehouse(cv):
    """Haliç / Karaköy taş-tuğla depo: almaşık duvar (taş + tuğla bantları), basık kemerli pencere, demir kepenk."""
    W, H = cv.W, cv.H
    bp, bb = cv.bricks(0.28, 0.07, (156, 84, 58), (190, 178, 158), var=0.1, mw=0.014, seed=141)
    sp, sb = cv.bricks(0.55, 0.36, (196, 182, 156), (170, 160, 142), var=0.06, mw=0.012, seed=142)
    # almaşık: 0.36 taş + 0.36 tuğla (5 sıra) bantları; periyot H'ye uydurulur
    nb = max(1, round(H / 0.72))
    per = H / nb
    band = ((cv.z[:, None] % per) < per * 0.5) * np.ones((1, cv.N), bool)
    pat = np.where(band[..., None], sp, bp) * (1 + 0.05 * cv.fbm(1.2, 143))[..., None]
    bump = np.where(band, sb, bb)
    wall = M(None, tint=0.25, rough=0.9, pat=pat.astype(np.float32), bump=bump.astype(np.float32), noise=0.0,
             streak=0.16, nseed=144)
    stone = M((204, 192, 170), tint=0.2, rough=0.85, noise=0.05, streak=0.12)
    shut = M((70, 84, 78), tint=0.0, rough=0.6, metal=0.4, noise=0.08, nsc=0.3, nseed=145)
    fh = H / 2
    cv.fill(wall)
    rng = cv.rng
    for f in range(2):
        z0 = f * fh
        for bay in range(2):
            x0 = bay * 4.0 + 1.3
            x1 = x0 + 1.4
            zz0, zz1 = z0 + 0.9, z0 + 3.3
            rise = 0.3
            def arch(X, Z, w=x1 - x0, zs=zz1 - zz0 - rise):
                r = (w * w / 4 + rise * rise) / (2 * rise)
                return (Z < zs) | ((X - w / 2) ** 2 + (Z - (zs + rise - r)) ** 2 < r * r)
            # kemer: taş kemer taşı halkası
            cv.rect(x0 - 0.18, x1 + 0.18, zz0, zz1 + 0.22, stone, 0.03,
                    mask=lambda X, Z, a=arch: a(X - 0.18, Z) | ((Z < zz1 - zz0 + 0.22 - 0.0) & (np.abs(X - 0.18 - 0.7) < 0.9)
                                                              & (Z > zz1 - zz0 - rise - 0.05)))
            cv.window(x0, x1, zz0, zz1, wall, IRON, kind='res', mull=(2, 4), fw=0.04, depth=0.3, mask=arch,
                      sill=stone, shutter=0, curtain='none')
            if rng.random() < 0.8:   # açık demir kepenk kanatları
                for xa in (x0 - 0.72, x1 + 0.02):
                    cv.rect(xa, xa + 0.7, zz0, zz1 - rise, shut, 0.05)
                    for zr in (0.15, 1.1, 1.9):
                        cv.rect(xa + 0.05, xa + 0.65, zz0 + zr, zz0 + zr + 0.04, M((50, 56, 52), metal=0.5, rough=0.6), 0.06)
        cv.rect(0, W, z0 + fh - 0.12, z0 + fh + 0.1, stone, 0.1)


def industrial_metal(cv):
    """Sanayi: trapez sac cephe, beton subasman, polikarbon ışık bandı."""
    W, H = cv.W, cv.H
    prof = cv.corrugate(0.25, 0.04)
    rust = np.clip(cv.noise(0.03, 151, sz=0.8), 0, None) * 0.08
    pat = C((214, 216, 214))[None, None, :] * (1 - rust[..., None] * np.array([0.6, 0.9, 1.2], np.float32)) * \
        (0.9 + 0.1 * prof[..., None] / 0.04)
    sheet = M(None, tint=1.0, rough=0.5, metal=0.4, pat=pat.astype(np.float32), bump=prof, noise=0.0)
    base = concrete(cv, (164, 160, 152), tint=0.2, seed=152)
    poly = M((176, 188, 180), rough=0.3, noise=0.05, win=0.5)
    trim = M((96, 98, 102), tint=0.5, rough=0.5, metal=0.6, noise=0.0)
    cv.fill(sheet)
    cv.rect(0, W, 0, 0.8, base, -0.05)
    cv.rect(0, W, 5.6, 6.3, poly, 0.02)
    for k in range(4):
        cv.rect(k * 2.0 - 0.03, k * 2.0 + 0.03, 5.6, 6.3, trim, 0.05)
    cv.rect(0, W, 7.7, 8.0, trim, 0.08)


def industrial_concrete(cv):
    """Prefabrik beton panel fabrika: yatay panel derzleri, boyalı bant, yüksek bant pencere."""
    W, H = cv.W, cv.H
    conc = concrete(cv, (218, 212, 200), tint=1.0, seed=161, joints=(9.0, 2.0), jd=0.6, stains=0.22)
    band = M((52, 92, 140), tint=0.15, rough=0.8, noise=0.05, streak=0.1)
    cv.fill(conc)
    cv.rect(0, W, 6.9, 7.25, band, 0.02)
    for k in range(3):
        x0 = 0.6 + k * 3.0
        cv.window(x0, x0 + 2.2, 4.9, 6.1, conc, ALU, kind='res', mull=(3, 1), depth=0.1, shutter=0, curtain='none')


def parking(cv):
    """Katlı otopark: beton döşeme alınları, karanlık iç, park etmiş araçlar (beyaz, gri, sarı taksi)."""
    W, H = cv.W, cv.H
    conc = concrete(cv, (190, 186, 178), tint=0.5, seed=171, stains=0.25)
    dark = M((14, 14, 15), rough=0.95, noise=0.2, nsc=0.5)
    fh = H / 2
    cols = [(232, 232, 228), (150, 152, 156), (226, 186, 40), (30, 30, 34), (200, 200, 198), (120, 30, 30), (64, 80, 110)]
    rng = cv.rng
    cv.fill(conc)
    for f in range(2):
        z0 = f * fh
        cv.rect(0, W, z0 + 1.05, z0 + fh - 0.35, dark, -2.5)
        for k in range(3):
            if rng.random() < 0.85:
                x = 0.3 + k * 2.6
                ch = rng.uniform(0.35, 0.55)
                cm = M(cols[rng.integers(len(cols))], rough=0.25, metal=0.5, noise=0.0)
                cv.rect(x, x + 2.0, z0 + 1.05, z0 + 1.05 + ch, cm, -2.0)
                cv.rect(x + 0.4, x + 1.6, z0 + 1.05 + ch, z0 + 1.05 + ch + 0.3, M((40, 46, 52), rough=0.1, metal=0.5), -2.1)
        cv.rect(3.8, 4.2, z0 + 1.05, z0 + fh, conc, -0.1)
        cv.rect(0, W, z0, z0 + 1.05, conc, 0.0)


def civic_stone(cv):
    """Kesme taş kamu binası (I. Ulusal Mimarlık): küfeki taş, sivri kemerli pencere, çini alınlık, plastr."""
    W, H = cv.W, cv.H
    wall = stone_blocks(cv, (220, 210, 188), 0.8, 0.45, tint=0.3, seed=181)
    plain = M((222, 212, 192), tint=0.3, rough=0.8, noise=0.05, nseed=182, streak=0.08)
    pat, bump = cv.bricks(0.1, 0.1, (60, 128, 150), (230, 230, 226), var=0.05, mw=0.008, bond=0.0, seed=183, depth=0.002)
    cini = M(None, rough=0.25, pat=pat, bump=bump, noise=0.0)
    fh = H / 2
    cv.fill(wall)
    for f in range(2):
        z0 = f * fh
        for bay in range(2):
            x0 = bay * 4.0 + 1.3
            x1 = x0 + 1.4
            zz0, zz1 = z0 + 0.9, z0 + 3.5
            w = x1 - x0
            def pointed(X, Z, w=w, zs=zz1 - zz0 - 0.75):
                # sivri kemer: iki daire yayının kesişimi (merkezler karşı kenarlarda)
                r = w
                return (Z < zs) | (((X) ** 2 + (Z - zs) ** 2 < r * r) & ((X - w) ** 2 + (Z - zs) ** 2 < r * r) & (Z < zs + 0.9))
            cv.rect(x0 - 0.2, x1 + 0.2, zz0 - 0.1, zz1 + 0.15, plain, 0.06,
                    mask=lambda X, Z, p=pointed: p(X - 0.2, Z - 0.1) | ((X > 0.0) & (Z < 0.1)))
            cv.window(x0, x1, zz0, zz1 - 0.75, wall, IRON, mull=(2, 2), fw=0.05, depth=0.35, sill=plain, shutter=0,
                      reveal=plain)
            cv.rect(x0, x1, zz1 - 0.75, zz1, cini, -0.2, mask=lambda X, Z, p=pointed: p(X, Z + (zz1 - zz0 - 0.75)))
        for bay in range(2):
            x = bay * 4.0
            cv.rect(x - 0.35, x + 0.35, z0, z0 + fh, plain, 0.25)
            cv.rect(x - 0.45, x + 0.45, z0 + fh - 0.3, z0 + fh, plain, 0.32)
        cv.rect(0, W, z0 + fh - 0.2, z0 + fh + 0.1, plain, 0.18)


def blank_stucco(cv):
    """Sağır sıva yan duvar: tamir yamaları, yağmur izleri, eski komşu bina izi, yağmur borusu."""
    W, H = cv.W, cv.H
    wall = plaster(cv, (232, 222, 204), seed=191, streak=0.2, dirt=0.1)
    cv.fill(wall)
    patch = cv.fbm(1.6, 192, 3)
    ix = np.nonzero(patch > 0.9)
    cv.put(ix, cv.alb[ix] * 0.93)
    cv.rect(1.8, 1.9, 0, H, M((150, 150, 146), rough=0.4, metal=0.5, noise=0.0), 0.1)
    # doğalgaz borusu (sarı)
    cv.rect(0, W, 2.6, 2.66, M((214, 170, 40), rough=0.5, noise=0.0), 0.06)


def blank_brick(cv):
    """Betonarme karkas + yatay delikli tuğla dolgu (sıvasız inşaat/yan cephe)."""
    W, H = cv.W, cv.H
    pat, bump = cv.bricks(0.29, 0.19, (190, 104, 70), (156, 148, 136), var=0.09, mw=0.018, seed=201, depth=0.015)
    brick = M(None, tint=0.15, rough=0.9, pat=pat, bump=bump, noise=0.0, streak=0.08, nseed=202)
    conc = concrete(cv, (168, 164, 156), tint=0.3, seed=203, stains=0.2)
    cv.fill(brick)
    fh = H / 2
    for f in range(2):
        cv.rect(0, W, f * fh, f * fh + 0.4, conc, 0.03)
    for k in range(2):
        cv.rect(k * 4.0 - 0.2, k * 4.0 + 0.2, 0, H, conc, 0.03)


def hvac(cv):
    """Çatı klima/havalandırma ünitesi yanı: galvaniz kasa, panjurlu ızgara."""
    W, H = cv.W, cv.H
    body = M((188, 190, 190), tint=0.3, rough=0.45, metal=0.6, noise=0.04)
    cv.fill(body)
    prof = cv.corrugate(0.09, 0.012, axis='z', trapezoid=False)
    louv = M(None, tint=0.3, rough=0.5, metal=0.6, pat=(C((150, 154, 158))[None, None] * (0.75 + 0.25 * prof[..., None] / 0.012)).astype(np.float32),
             bump=prof, noise=0.0)
    cv.rect(0.3, W - 0.3, 0.3, H - 0.8, louv, -0.05)
    cv.rect(0, W, H - 0.15, H, M((150, 152, 154), tint=0.3, rough=0.5, metal=0.6, noise=0.0), 0.04)


# ================================================================================================ zemin katlar
def gf_storefront(cv):
    """Esnaf dükkânı: alüminyum vitrin, kepenk kutusu, yarı inik kepenk, çizgili tente, ışıklı tabela."""
    W, H = cv.W, cv.H
    wall = plaster(cv, (214, 206, 192), tint=0.8, seed=221)
    gran = M((70, 68, 70), rough=0.3, noise=0.08, nsc=0.02, nseed=222)
    rng = cv.rng
    cv.fill(wall)
    signs = [(176, 30, 34), (24, 70, 140), (20, 110, 70), (230, 180, 30), (36, 36, 40), (236, 232, 222), (210, 90, 30)]
    for s in range(2):
        x0 = s * 4.0
        cv.rect(x0, x0 + 4.0, 0, 0.45, gran, 0.03)
        cv.rect(x0 + 0.15, x0 + 3.85, 0.45, 3.0, ALU, -0.15)
        cv.glass(x0 + 0.22, x0 + 2.75, 0.5, 2.95, 'office', -0.2, gcol=(70, 66, 58))
        cv.glass(x0 + 2.85, x0 + 3.78, 0.02, 2.4, 'office', -0.2, gcol=(60, 58, 54))
        # vitrin içi aydınlık
        ix, X, Z = cv.region(x0 + 0.3, x0 + 2.7, 0.6, 2.4)
        cv.put(ix, cv.alb[ix] * 0.5 + C((190, 172, 140)) * 0.25, win=0.95)
        ix, X, Z = cv.region(x0 + 2.9, x0 + 3.74, 0.05, 2.35)
        cv.put(ix, win=0.9)
        for xm in (x0 + 0.22, x0 + 1.5, x0 + 2.78, x0 + 3.78):
            cv.rect(xm - 0.035, xm + 0.035, 0.45, 3.0, ALU, -0.12)
        cv.rect(x0 + 0.15, x0 + 3.85, 2.4, 2.47, ALU, -0.12)
        # kepenk kutusu + yarı inik kepenk
        kep = M((176, 178, 176), rough=0.5, metal=0.5, noise=0.04, pat=None)
        cv.rect(x0 + 0.1, x0 + 3.9, 3.0, 3.25, kep, 0.12)
        if rng.random() < 0.5:
            dn = rng.uniform(0.4, 1.4)
            cv.rect(x0 + 0.18, x0 + 3.82, 3.0 - dn, 3.0, kep, -0.05)
            for k in range(int(dn / 0.08)):
                z = 3.0 - dn + k * 0.08
                cv.rect(x0 + 0.18, x0 + 3.82, z, z + 0.015, M((120, 122, 120), metal=0.5, rough=0.5), -0.05)
            ix, X, Z = cv.region(x0 + 0.18, x0 + 3.82, 3.0 - dn, 3.0)
            cv.put(ix, win=0.0)
        # tabela
        sc = signs[rng.integers(len(signs))]
        cv.rect(x0 + 0.05, x0 + 3.95, 3.3, 4.15, M(sc, rough=0.4, noise=0.03), 0.15)
        lc = (250, 248, 240) if sum(sc) < 500 else (30, 30, 34)
        sign_letters(cv, x0 + 0.25, x0 + 3.75, 3.45, 3.98, lc, 0.17)
        # tente
        if rng.random() < 0.75:
            ca, cb = [((176, 30, 34), (236, 232, 222)), ((20, 100, 60), (236, 232, 222)), ((30, 60, 120), (236, 232, 222)),
                      ((200, 120, 30), (240, 230, 200))][rng.integers(4)]
            def awn(X, Z):
                return np.ones_like(X, bool)
            ix, X, Z = cv.region(x0 + 0.15, x0 + 3.85, 2.55, 3.25)
            stripe = ((X / 0.25) % 1.0) < 0.5
            col = np.where(stripe[..., None], C(ca), C(cb)) * (0.8 + 0.2 * (Z / 0.7))[..., None]
            cv.put(ix, col, 0.0, 0.9, 0.0, 0.0, 0.2 + (0.7 - Z) * 1.4)
            ix, X, Z = cv.region(x0 + 0.15, x0 + 3.85, 2.4, 2.55)
            stripe = ((X / 0.25) % 1.0) < 0.5
            cv.put(ix, np.where(stripe[..., None], C(ca), C(cb)) * 0.75, 0.0, 0.9, 0.0, 0.0, 1.2)
    cv.rect(0, W, H - 0.3, H, wall, 0.06)


def gf_lobby(cv):
    """Apartman / banka girişi: cilalı koyu granit, alüminyum cam kapı, saçak, pirinç numara."""
    W, H = cv.W, cv.H
    pat, bump = cv.bricks(0.6, 0.6, (64, 62, 64), (50, 48, 50), var=0.06, mw=0.004, bond=0.0, seed=231, depth=0.002)
    pat = pat * (1 + 0.15 * cv.noise(0.005, 232))[..., None]
    stone = M(None, tint=0.15, rough=0.2, pat=pat, bump=bump, noise=0.0)
    cv.fill(stone)
    cv.rect(0.5, 5.5, 0.02, 4.2, ALU, -0.35)
    cv.glass(0.56, 5.44, 0.05, 4.14, 'office', -0.4, gcol=(92, 84, 70), win=0.95)
    ix, X, Z = cv.region(0.6, 5.4, 0.1, 2.5)
    cv.put(ix, cv.alb[ix] * 0.6 + C((200, 184, 150)) * 0.2)
    for k in range(5):
        x = 0.5 + k * 1.25
        cv.rect(x - 0.04, x + 0.04, 0.02, 4.2, ALU, -0.3)
    cv.rect(0.5, 5.5, 2.6, 2.68, ALU, -0.3)
    cv.rect(1.9, 4.1, 3.05, 3.25, ALU_DK, 1.2)
    cv.rect(2.5, 3.5, 3.55, 3.75, M((190, 156, 80), rough=0.3, metal=0.9, noise=0.0), 0.03)


def gf_garage(cv):
    """Apartman zemin katı: taş subasman, alüminyum garaj kepengi, demir apartman kapısı, mavi numarataj, parmaklık."""
    W, H = cv.W, cv.H
    wall = plaster(cv, (226, 218, 202), seed=241, streak=0.12)
    base = stone_blocks(cv, (176, 170, 160), 0.5, 0.3, tint=0.15, seed=242, depth=0.02, mw=0.02)
    rng = cv.rng
    cv.fill(wall)
    cv.rect(0, W, 0, 0.6, base, 0.05)
    # garaj kepengi
    cv.rect(0.5, 3.1, 0, 2.3, M((150, 152, 150), rough=0.5, metal=0.5, noise=0.0), -0.12)
    prof = cv.corrugate(0.09, 0.01, axis='z', trapezoid=False)
    pat = (C((196, 198, 196))[None, None] * (0.85 + 0.15 * prof[..., None] / 0.01)).astype(np.float32)
    cv.rect(0.55, 3.05, 0, 2.2, M(None, rough=0.45, metal=0.5, pat=pat, bump=prof, noise=0.0), -0.1)
    # apartman kapısı
    cv.rect(4.1, 5.5, 0, 2.6, M((120, 116, 108), rough=0.8, noise=0.05), -0.05)
    cv.rect(4.2, 5.4, 0.0, 2.45, IRON, -0.18)
    cv.glass(4.32, 5.28, 0.9, 2.3, 'office', -0.2, gcol=(70, 70, 66), win=0.7)
    for k in range(5):
        x = 4.32 + k * 0.24
        cv.rect(x - 0.012, x + 0.012, 0.9, 2.3, IRON, -0.17)
    cv.rect(3.95, 5.65, 2.65, 2.8, concrete(cv, (210, 206, 198), seed=243), 0.6)
    cv.rect(5.6, 5.85, 2.1, 2.26, M((30, 70, 150), rough=0.4, noise=0.0), 0.02)      # mavi numarataj
    cv.rect(5.65, 5.8, 2.14, 2.22, M((236, 236, 236), rough=0.4, noise=0.0), 0.025)
    # parmaklıklı pencere
    cv.window(6.1, 7.2, 1.15, 2.35, wall, PVC, mull=(2, 1), depth=0.1, sill=MARBLE, shutter=rng.choice([0, 0.5]))
    for k in range(7):
        x = 6.12 + k * (1.06 / 6)
        cv.rect(x - 0.012, x + 0.012, 1.15, 2.35, IRON, 0.06)


def gf_victorian(cv):
    """Tarihi yapı zemin katı: rustik kesme taş, kemerli ahşap çift kanat kapı, parmaklıklı pencereler."""
    W, H = cv.W, cv.H
    pat, bump = cv.bricks(0.95, 0.4, (204, 194, 174), (150, 142, 128), var=0.05, mw=0.03, seed=251, depth=0.04)
    rust = M(None, tint=0.35, rough=0.85, pat=pat * (1 + 0.05 * cv.fbm(0.6, 252))[..., None], bump=bump, noise=0.0,
             streak=0.15, nseed=253)
    wood = M((92, 58, 38), rough=0.6, noise=0.08, nsc=0.05)
    cv.fill(rust)
    def arch(X, Z, w=1.5, zs=2.2):
        return (Z < zs) | ((X - w / 2) ** 2 + (Z - zs) ** 2 < (w / 2) ** 2)
    cv.rect(0.55, 2.05, 0, 2.95, M((200, 190, 172), tint=0.3, rough=0.8, noise=0.05), -0.05,
            mask=lambda X, Z: arch(X - 0.0, Z) | (Z < 2.2))
    cv.rect(0.6, 2.0, 0, 2.95, wood, -0.3, mask=lambda X, Z: arch(X, Z, w=1.4))
    cv.glass(0.7, 1.9, 2.2, 2.95, 'res', -0.28, mask=lambda X, Z: (X - 0.6) ** 2 + Z ** 2 < 0.6 ** 2, shutter=0, curtain='none')
    for x in (0.95, 1.3, 1.65):
        cv.rect(x - 0.02, x + 0.02, 0.1, 2.15, M((60, 38, 24), rough=0.6, noise=0.0), -0.28)
    cv.rect(0.3, 2.3, 0, 0.15, MARBLE, 0.2)
    for x0 in (3.2, 5.4):
        cv.window(x0, x0 + 1.0, 0.9, 2.6, rust, WOOD_W, mull=(2, 1), depth=0.3, transom=0.75, shutter=0, sill=MARBLE)
        for k in range(6):
            x = x0 + 0.05 + k * 0.18
            cv.rect(x - 0.012, x + 0.012, 0.9, 2.6, IRON, 0.04)
        cv.rect(x0, x0 + 1.0, 1.6, 1.63, IRON, 0.04)
    cv.rect(0, W, H - 0.2, H, M((214, 206, 190), tint=0.3, rough=0.8, noise=0.04), 0.12)


def gf_warehouse(cv):
    """Sanayi zemini: büyük çelik kepenk, metal servis kapısı, boyalı beton."""
    W, H = cv.W, cv.H
    conc = concrete(cv, (206, 200, 188), tint=1.0, seed=261, joints=(4.5, 4.5), stains=0.22)
    cv.fill(conc)
    prof = cv.corrugate(0.1, 0.012, axis='z', trapezoid=False)
    pat = (C((168, 172, 170))[None, None] * (0.8 + 0.2 * prof[..., None] / 0.012) *
           (1 - 0.08 * np.clip(cv.noise(0.05, 262, sz=0.6), 0, 2))[..., None]).astype(np.float32)
    cv.rect(1.0, 4.8, 0, 3.9, M((90, 92, 94), rough=0.5, metal=0.5, noise=0.0), -0.15)
    cv.rect(1.05, 4.75, 0, 3.6, M(None, rough=0.5, metal=0.5, pat=pat, bump=prof, noise=0.0), -0.12)
    cv.rect(6.3, 7.3, 0, 2.2, M((66, 80, 92), rough=0.5, metal=0.4, noise=0.04), -0.08)
    cv.rect(6.25, 7.35, 2.2, 2.3, M((80, 82, 84), metal=0.5, rough=0.5, noise=0.0), 0.02)
    cv.rect(6.0, 7.6, 3.2, 3.8, M((236, 232, 222), rough=0.4, noise=0.0), 0.04)
    sign_letters(cv, 6.1, 7.5, 3.32, 3.68, (30, 60, 130), 0.05, win=0.0)


# ======================================================================================================== çatılar
def roof_gravel(cv):
    """Mıcır (çakıl) serili düz çatı + süzgeç."""
    a = cv.noise(0.012, 271)
    b = cv.noise(0.03, 272)
    c = cv.fbm(1.5, 273)
    col = C((168, 162, 152))[None, None] * (1 + 0.14 * a + 0.06 * b + 0.05 * c)[..., None]
    hue = np.stack([cv.noise(0.02, 274), cv.noise(0.02, 275), cv.noise(0.02, 276)], -1) * 0.03
    m = M(None, tint=1.0, rough=0.95, pat=(col + hue).astype(np.float32), bump=(a * 0.006).astype(np.float32), noise=0.0)
    cv.fill(m)
    cv.disc(6.0, 6.0, 0.2, M((60, 60, 60), rough=0.5, metal=0.4, noise=0.0), -0.02)


def roof_membrane(cv):
    """Bitümlü membran örtü (arduvaz kaplı) 1 m şeritler, bindirme dikişleri + güneş enerjili su ısıtıcı."""
    W, H = cv.W, cv.H
    stripe = (cv.x[None, :] % 1.0)
    seam = (stripe > 0.94) * np.ones((cv.N, 1))
    gran = cv.noise(0.006, 281)
    blot = cv.fbm(1.2, 282)
    col = C((92, 96, 92))[None, None] * (1 + 0.1 * gran + 0.08 * blot - 0.12 * seam)[..., None]
    rowv = np.random.default_rng(283).normal(0, 0.04, 16)
    col *= (1 + rowv[(cv.x // 1.0).astype(int) % 16])[None, :, None]
    m = M(None, tint=1.0, rough=0.75, pat=col.astype(np.float32), bump=(seam * 0.004 + gran * 0.0008).astype(np.float32),
          noise=0.0)
    cv.fill(m)
    solar_heater(cv, 5.0, 6.0)
    solar_heater(cv, 12.5, 13.0)


def solar_heater(cv, x0, z0):
    """Güneş enerjili su ısıtıcı (tepeden): 2 lacivert kollektör + beyaz yatay depo + çelik ayak."""
    frame = M((170, 172, 174), rough=0.4, metal=0.8, noise=0.0)
    for k in range(2):
        xa = x0 + k * 1.05
        cv.rect(xa, xa + 1.0, z0, z0 + 1.9, frame, lambda X, Z: 0.1 + Z * 0.45)
        cv.rect(xa + 0.04, xa + 0.96, z0 + 0.04, z0 + 1.86, M((30, 46, 82), rough=0.08, metal=0.5, noise=0.04),
                lambda X, Z: 0.12 + (Z + 0.04) * 0.45)
        for j in range(1, 9):
            x = xa + 0.04 + j * 0.92 / 9
            cv.rect(x - 0.006, x + 0.006, z0 + 0.04, z0 + 1.86, frame, lambda X, Z: 0.13 + (Z + 0.04) * 0.45)
    cv.cyl_x(x0 - 0.1, x0 + 2.15, z0 + 2.2, 0.26, M((232, 232, 228), rough=0.4, metal=0.3, noise=0.02), 0.9)


def roof_tar(cv):
    """Bitümlü (zift) düz çatı, gümüş boya yamaları + siyah plastik su depoları + çanak anten."""
    W, H = cv.W, cv.H
    patch = cv.fbm(0.7, 291, 5)
    fine = cv.noise(0.02, 292)
    silver = np.clip((cv.fbm(0.6, 293, 3) - 1.0) * 4, 0, 1)
    col = C((62, 62, 64))[None, None] * (1 + 0.15 * patch + 0.06 * fine)[..., None]
    col = col * (1 - silver[..., None]) + C((168, 170, 170))[None, None] * silver[..., None] * (1 + 0.05 * fine[..., None])
    m = M(None, tint=1.0, rough=0.8, pat=col.astype(np.float32), bump=(fine * 0.002).astype(np.float32), noise=0.0)
    cv.fill(m)
    cv.put(np.nonzero(silver > 0.5), rough=0.5, metal=0.4)
    tank = M((28, 28, 30), rough=0.5, noise=0.03)
    cv.cyl_x(2.0, 3.6, 3.0, 0.55, tank, 0.0)
    cv.cyl_x(2.0, 3.6, 4.3, 0.55, tank, 0.0)
    for zz in (3.0, 4.3):
        for xx in (2.3, 2.8, 3.3):
            cv.rect(xx - 0.03, xx + 0.03, zz - 0.55, zz + 0.55, M((40, 40, 42), rough=0.5), lambda X, Z: np.sqrt(np.clip(0.3 - (Z - 0.55) ** 2, 0, None)) + 0.01)
    cv.disc(8.5, 8.0, 0.75, M((236, 236, 232), rough=0.4, metal=0.2, noise=0.0), 0.3, dome=-0.15)   # vertical tank
    cv.disc(8.5, 8.0, 0.1, M((180, 180, 176), rough=0.4), 0.35)
    cv.disc(10.0, 3.0, 0.45, M((210, 210, 206), rough=0.3, metal=0.4, noise=0.0), 0.5, dome=-0.1, rz=0.35)  # çanak
    cv.rect(9.97, 10.03, 2.0, 3.0, M((60, 60, 60), metal=0.6), 0.4)


def _tile_courses(cv, pitch, tw, base, seed, alaturka=False, var=0.08):
    W, H = cv.W, cv.H
    nz, p = cv._cnt(H, pitch)
    nx, w = cv._cnt(W, tw)
    rng = np.random.default_rng(seed)
    X = cv.x[None, :] * np.ones((cv.N, 1), np.float32)
    col_i = np.floor(X / w).astype(int) % nx
    off = rng.uniform(0, 1, nx) * (1.0 if alaturka else 0.0)          # alaturka: her sütunun sırası kayık
    Zc = cv.z[:, None] / p + (off[col_i] if alaturka else 0.0)
    row = np.floor(Zc).astype(int) % nz
    fz = Zc - np.floor(Zc)
    fu = (X / w) % 1.0
    lum = rng.normal(0, var, (nz, nx)).astype(np.float32)
    hue = rng.normal(0, 0.035, (nz, nx, 3)).astype(np.float32)
    odd = rng.random((nz, nx)) < (0.06 if alaturka else 0.03)
    t = lum[row, col_i]
    h = 0.035 * (1 - fz)                                          # bindirme: alt kenar kalın, üst kenar alttakinin altında
    shade = 0.78 + 0.22 * np.clip(fz * 3, 0, 1)
    if alaturka:
        conc = (col_i % 2 == 0)                                    # kanal (alt) / örtü (üst) kiremit
        prof = np.sin(np.pi * fu)
        h = h + np.where(conc, -0.03 * prof, 0.05 * prof)
        shade = shade * np.where(conc, 0.82 + 0.1 * prof, 0.9 + 0.18 * prof)
    else:   # Marsilya: iki kabartma kanal + yan kenet
        rib = np.exp(-((fu - 0.32) / 0.07) ** 2) + np.exp(-((fu - 0.68) / 0.07) ** 2)
        lock = np.clip(1 - fu / 0.08, 0, 1)
        h = h + 0.012 * rib - 0.01 * lock
        shade = shade * (0.92 + 0.1 * rib) * (1 - 0.25 * lock)
    colr = C(base)[None, None] * ((1 + t) * shade)[..., None] * (1 + hue[row, col_i])
    colr = np.where(odd[row, col_i][..., None], colr * np.array([1.12, 1.05, 0.9], np.float32), colr)
    return colr.astype(np.float32), h.astype(np.float32)


def roof_shingle(cv):
    """Alaturka (oluklu, Türk tipi) kiremit: eski, solmuş, yosun lekeli; kırma çatıda saçağa dik sıralar."""
    col, h = _tile_courses(cv, 0.38, 0.2, (176, 98, 66), 301, alaturka=True, var=0.1)
    moss = np.clip(cv.fbm(0.8, 302, 4) - 0.6, 0, 1) * 0.45
    col = col * (1 - moss[..., None]) + C((88, 92, 64))[None, None] * moss[..., None] * (col.mean(-1, keepdims=True) / 0.45)
    dirt = 1 + 0.08 * cv.fbm(2.0, 303, 3)
    cv.fill(M(None, tint=1.0, rough=0.88, pat=(col * dirt[..., None]).astype(np.float32), bump=h, noise=0.0))


def roof_tile(cv):
    """Marsilya kiremidi: kırmızı-turuncu kenetli kiremit, saçağa paralel sıralar, eğim yönünde kanallar."""
    col, h = _tile_courses(cv, 0.34, 0.222, (164, 97, 70), 311, alaturka=False, var=0.10)   # weathered, not new, tile
    dirt = 1 + 0.07 * cv.fbm(1.5, 312, 4)
    soot = np.clip(cv.fbm(0.5, 313, 3) - 0.8, 0, 1) * 0.3
    col = col * dirt[..., None] * (1 - soot[..., None])
    cv.fill(M(None, tint=1.0, rough=0.72, pat=col.astype(np.float32), bump=h, noise=0.0))


def roof_metal(cv):
    """Trapez sac çatı (sanayi) / kurşun-gri boyalı; eğim yönünde oluklar, vida sıraları, pas izleri."""
    prof = cv.corrugate(0.25, 0.035)
    rust = np.clip(cv.noise(0.05, 321, sz=1.2), 0, None) * 0.07
    col = C((196, 198, 198))[None, None] * (0.88 + 0.12 * prof[..., None] / 0.035) * \
        (1 - rust[..., None] * np.array([0.5, 0.9, 1.3], np.float32)) * (1 + 0.04 * cv.fbm(1.5, 322))[..., None]
    m = M(None, tint=1.0, rough=0.5, metal=0.5, pat=col.astype(np.float32), bump=prof, noise=0.0)
    cv.fill(m)
    for z in (0.0, 2.0, 4.0, 6.0):   # sac bindirme hatları
        cv.rect(0, cv.W, z, z + 0.03, M((150, 152, 152), tint=1.0, rough=0.5, metal=0.5, noise=0.0), 0.04)


def roof_concrete(cv):
    """Beton teras çatı: çimento karo, derz, su depoları (beyaz dik + siyah yatık), güneş ısıtıcısı, anten."""
    W, H = cv.W, cv.H
    pat, bump = cv.bricks(0.4, 0.4, (178, 172, 162), (140, 136, 128), var=0.05, mw=0.012, bond=0.0, seed=331, depth=0.004)
    pat = pat * (1 + 0.08 * cv.fbm(1.2, 332, 4))[..., None]
    cv.fill(M(None, tint=1.0, rough=0.88, pat=pat.astype(np.float32), bump=bump, noise=0.0, streak=0.0))
    white = M((232, 232, 226), rough=0.45, noise=0.02)
    cv.disc(2.5, 9.0, 0.7, white, 0.4, dome=-0.12)
    cv.disc(4.2, 9.0, 0.7, M((70, 110, 170), rough=0.45, noise=0.02), 0.4, dome=-0.12)
    cv.cyl_x(7.5, 9.2, 9.3, 0.55, M((28, 28, 30), rough=0.5, noise=0.03), 0.0)
    solar_heater(cv, 6.5, 2.0)
    cv.disc(2.0, 3.0, 0.45, M((214, 214, 210), rough=0.3, metal=0.4, noise=0.0), 0.5, dome=-0.1, rz=0.35)
    cv.rect(1.97, 2.03, 2.0, 3.0, M((60, 60, 60), metal=0.6), 0.4)


def rear_stucco(cv):
    """Arka cephe: sıva, küçük alüminyum pencereler, sarı doğalgaz borusu, çamaşır askısı, klima, yağmur borusu."""
    W, H = cv.W, cv.H
    wall = plaster(cv, (230, 220, 202), seed=341, streak=0.18, dirt=0.1)
    gas = M((214, 172, 36), rough=0.5, noise=0.0)
    fh = H / 2
    cv.fill(wall)
    rng = cv.rng
    clothes = [(200, 40, 40), (240, 240, 236), (40, 80, 160), (230, 200, 60), (60, 60, 64), (120, 170, 90), (230, 150, 160)]
    for f in range(2):
        z0 = f * fh
        cv.window(1.0, 1.9, z0 + 1.0, z0 + 2.2, wall, ALU, mull=(1, 1), depth=0.08, shutter=0, curtain='full')
        cv.window(3.8, 5.4, z0 + 0.9, z0 + 2.3, wall, ALU, mull=(2, 1), depth=0.08, sill=MARBLE)
        # çamaşır teli + çamaşırlar
        cv.rect(3.7, 5.5, z0 + 0.72, z0 + 0.74, IRON, 0.5)
        if rng.random() < 0.8:
            x = 3.8
            while x < 5.3:
                w = rng.uniform(0.15, 0.45)
                if rng.random() < 0.7:
                    cv.rect(x, min(5.45, x + w), z0 + 0.72 - rng.uniform(0.25, 0.6), z0 + 0.74,
                            M(clothes[rng.integers(len(clothes))], rough=0.9, noise=0.06, nsc=0.05), 0.48)
                x += w + 0.05
        cv.rect(0.3, W - 0.2, z0 + 2.9, z0 + 2.96, gas, 0.06)
        if f == 1:
            cv.ac_unit(6.0, z0 + 1.2, 0.75, 0.5)
    cv.rect(0.3, 0.36, 0, H, gas, 0.06)
    cv.rect(7.1, 7.2, 0, H, M((150, 150, 146), rough=0.4, metal=0.5, noise=0.0), 0.1)


# ------------------------------------------------------------------------------------- g2c: semt cephe sınıfları
# Sultanahmet denemesi (docs/map/harita-v2.md "Semte göre cephe dokuları"): 3 sınıf × 4 varyant, canlı atlasın 35
# katmanının ARKASINA eklenir (yalnız assets/ist/_exp/atlas_c/; canlı katman sırası değişmez).
AHSAP = [((214, 170, 112), (64, 96, 74)), ((150, 74, 56), (236, 228, 210)), ((176, 190, 168), (92, 70, 52)),
         ((150, 136, 118), (70, 66, 60))]   # (tahta, kepenk): aşı boyası, Osmanlı kırmızısı, açık yeşil, boyasız eskimiş


def ahsap(cv, v):
    """Ahşap cumbalı ev (Tarihi Yarımada, Kuzguncuk): bindirme tahta, üst katta kapalı cumba (konsollu), kafesli ya da
    kepenkli ince uzun pencereler, köşe pilastrı. v: renk / düzen varyantı."""
    W, H = cv.W, cv.H
    wc, sc = AHSAP[v]
    pat, bump = cv.boards(0.15 + 0.02 * (v % 2), wc, var=0.07 if v == 3 else 0.05, seed=300 + v)
    wood = M(None, tint=0.15, rough=0.85, pat=pat * (1 + 0.08 * cv.fbm(1.2, 310 + v))[..., None],
             bump=bump, noise=0.0, streak=0.18 if v == 3 else 0.1, nseed=320 + v)
    trim = M((232, 226, 212) if v != 3 else (170, 160, 146), tint=0.3, rough=0.75, noise=0.05, nseed=330 + v, streak=0.1)
    fh = H / 2
    cv.fill(wood)
    rng = cv.rng
    cv.rect(-0.1, 0.1, 0, H, trim, 0.05)                    # köşe pilastrı (sarma: iki kenarda yarım)
    # cumba: üst kat, cephenin bir kısmı; alt katta yalnız konsollar görünür
    bx0, bx1 = (0.6, 4.4) if v % 2 == 0 else (2.8, 6.8)
    pj = 0.7
    cv.rect(bx0, bx1, fh, H, wood, pj)
    cv.rect(bx0, bx1, fh, fh + 0.2, trim, pj + 0.05)
    for k in range(5):
        x = bx0 + 0.15 + k * (bx1 - bx0 - 0.3) / 4
        cv.rect(x - 0.06, x + 0.06, fh - 0.55, fh, trim, 0.3 + 0.1 * (k % 2))   # eli böğründe
    for f in range(2):
        z0 = f * fh
        cv.rect(0, W, z0, z0 + 0.16, trim, 0.06)
        xs = [bx0 + 0.3 + k * (bx1 - bx0 - 0.6) / 3 for k in range(3)] if f == 1 else [0.7 + k * 2.2 for k in range(3)]
        others = [x for x in (0.7, 5.3, 6.8) if not (bx0 - 0.5 < x < bx1 + 0.2)] if f == 1 else []
        for k, x0 in enumerate(xs + others):
            onb = f == 1 and k < 3
            x1 = x0 + 0.68
            zz0, zz1 = z0 + 0.85, z0 + 2.7
            hb = pj + 0.02 if onb else 0.0
            if onb:
                cv.rect(x0 - 0.08, x1 + 0.08, zz0 - 0.08, zz1 + 0.1, trim, pj + 0.03)
            else:
                ext_frame(cv, x0, x1, zz0, zz1, trim, 0.09, 0.04)
            cv.window(x0, x1, zz0, zz1, wood, WOOD_W, mull=(2, 3), fw=0.05, depth=0.07, shutter=0, transom=0.78)
            if (v == 1 and f == 1) or rng.random() < 0.15:     # ahşap kafes
                kz = M(tuple(int(c * 0.55) for c in wc), tint=0.2, rough=0.8, noise=0.05)
                for q in range(9):
                    zq = zz0 + 0.1 + q * (zz1 - zz0 - 0.2) / 8
                    cv.rect(x0 + 0.04, x1 - 0.04, zq, zq + 0.02, kz, hb + 0.02)
                for q in range(5):
                    xq = x0 + 0.05 + q * (x1 - x0 - 0.1) / 4
                    cv.rect(xq, xq + 0.02, zz0 + 0.05, zz1 - 0.05, kz, hb + 0.02)
            elif rng.random() < 0.7:
                louvre_shutter(cv, x0 + 0.02, x1 - 0.02, zz0 + 0.03, zz0 + (zz1 - zz0) * rng.uniform(0.3, 1.0), sc,
                               h=hb - 0.02, tint=0.15)


def kagir(cv, v):
    """Tarihi kagir (han, medrese, 19. yy kagir): v0 kesme taş + sivri kemer, v1 almaşık (taş + tuğla hatıl),
    v2 tuğla + taş söve, v3 sıvalı kagir + kat kornişi + alınlıklı pencereler."""
    W, H = cv.W, cv.H
    fh = H / 2
    rng = cv.rng
    stone = M((214, 204, 182), tint=0.25, rough=0.8, noise=0.05, nseed=410, streak=0.1)
    if v == 0:
        wall = stone_blocks(cv, (206, 194, 170), 0.9, 0.42, tint=0.25, seed=411)
    elif v == 1:
        sb = stone_blocks(cv, (198, 186, 160), 0.7, 0.45, tint=0.25, seed=412)
        pat, bump = cv.bricks(0.28, 0.05, (164, 86, 62), (196, 184, 166), var=0.08, mw=0.012, seed=413)
        br = M(None, tint=0.25, rough=0.9, pat=pat, bump=bump, noise=0.0, streak=0.08, nseed=414)
        wall = sb
    elif v == 2:
        pat, bump = cv.bricks(0.23, 0.07, (156, 78, 58), (180, 168, 150), var=0.1, seed=415)
        wall = M(None, tint=0.25, rough=0.9, pat=pat * (1 + 0.05 * cv.fbm(1.0, 416))[..., None], bump=bump, noise=0.0,
                 streak=0.14, nseed=417)
    else:
        wall = plaster(cv, (224, 196, 150), seed=418, streak=0.16, dirt=0.1)
        stone = M((236, 228, 210), tint=0.2, rough=0.8, noise=0.04, nseed=419, streak=0.1)
    cv.fill(wall)
    if v == 1:   # almaşık: her 0,9 m'de üç sıra tuğla hatıl + taşların arasında dikey tuğla
        for k in range(int(H / 0.9)):
            z = k * 0.9
            cv.rect(0, W, z, z + 0.17, br, 0.005)
    for f in range(2):
        z0 = f * fh
        cv.rect(0, W, z0, z0 + 0.3, stone, 0.1 if v != 1 else 0.04)
        nb = 2 if v in (0, 1) else 3
        for b in range(nb):
            w = 1.3 if nb == 2 else 0.9
            x0 = (b + 0.5) * W / nb - w / 2
            x1 = x0 + w
            zz0, zz1 = z0 + 1.0, z0 + (3.3 if v in (0, 1) else 3.1)
            if v in (0, 1):   # sivri / yuvarlak kemer: tepe yarım daire + tuğla kemer taşı
                r = w / 2
                arch = lambda X, Z, r=r, h=zz1 - zz0 - r: (Z < h) | ((X - r) ** 2 + (Z - h) ** 2 < r * r)
                cv.rect(x0 - 0.15, x1 + 0.15, zz0 - 0.1, zz1 + 0.15, br if v == 1 else stone, 0.05,
                        mask=lambda X, Z, a=arch: a(X - 0.15, Z - 0.1) | (Z < 0.1))
                cv.window(x0, x1, zz0, zz1, wall, IRON, mull=(2, 3), fw=0.05, depth=0.35, sill=stone, shutter=0,
                          reveal=stone, mask=arch)
            else:
                ext_frame(cv, x0, x1, zz0, zz1, stone, 0.15, 0.06)
                cv.rect(x0 - 0.3, x1 + 0.3, zz1 + 0.15, zz1 + 0.3, stone, 0.1)
                if v == 3 and b == 1:   # üçgen alınlık
                    cv.rect(x0 - 0.2, x1 + 0.2, zz1 + 0.3, zz1 + 0.6, stone, 0.08,
                            mask=lambda X, Z, w=w + 0.4: Z < 0.3 * (1 - abs(X / w * 2 - 1)))
                cv.window(x0, x1, zz0, zz1, wall, WOOD_W if v == 3 else IRON, mull=(2, 1), depth=0.25, transom=0.75,
                          sill=stone, reveal=stone, shutter=0)
                if v == 2 and rng.random() < 0.5:   # demir kepenk (han tipi)
                    louvre_shutter(cv, x0 + 0.03, x1 - 0.03, zz0 + 0.03, zz1 - 0.03, (70, 60, 52), h=-0.15, tint=0.05)


APT = [(232, 220, 196), (214, 196, 176), (226, 210, 168), (206, 204, 196)]


def apt6090(cv, v):
    """1960–90 betonarme yap-sat apartman: v0 açık balkon + dolu parapet, v1 PVC ile kapatılmış balkon, v2 alt kat
    mozaik/fayans + sürekli balkon bandı, v3 boyalı sıva + çıkma (kapalı çıkıntı) + panjurlu pencereler."""
    W, H = cv.W, cv.H
    wall = plaster(cv, APT[v], seed=500 + v, streak=0.16, dirt=0.09)
    slab = concrete(cv, (200, 196, 188), tint=0.3, seed=510 + v)
    box = M((226, 224, 218), rough=0.5, noise=0.0)
    fh = H / 2
    cv.fill(wall)
    rng = cv.rng
    if v == 2:
        pat, bump = cv.bricks(0.05, 0.05, (176, 170, 160), (150, 146, 140), var=0.18, mw=0.006, bond=0.0, seed=520,
                              depth=0.002)
        moz = M(None, tint=0.15, rough=0.4, pat=pat, bump=bump, noise=0.0)
    for f in range(2):
        z0 = f * fh
        cv.rect(0, W, z0, z0 + 0.2, slab, 0.04)
        if v == 0:
            cv.window(0.5, 1.4, z0 + 0.2, z0 + 2.4, wall, PVC, mull=(1, 2), depth=0.1, box=box)
            cv.window(1.7, 3.4, z0 + 1.0, z0 + 2.4, wall, PVC, mull=(2, 1), depth=0.1, box=box)
            cv.rect(0.1, 3.8, z0, z0 + 0.18, slab, 1.2)
            cv.rect(0.1, 3.8, z0 + 0.18, z0 + 1.0, wall, 1.15)
            cv.window(4.6, 6.6, z0 + 0.9, z0 + 2.4, wall, PVC, mull=(2, 1), depth=0.1, sill=MARBLE, box=box)
        elif v == 1:   # balkon PVC ile kapatılmış: çıkıntının üstü baştan başa pencere
            cv.rect(0.2, 4.4, z0, z0 + 0.95, wall, 1.2)
            cv.window(0.25, 4.35, z0 + 0.95, z0 + 2.65, wall, PVC, mull=(4, 1), depth=-1.1, fw=0.07)
            cv.window(5.0, 6.8, z0 + 0.9, z0 + 2.4, wall, PVC, mull=(2, 1), depth=0.1, sill=MARBLE, box=box)
        elif v == 2:
            if f == 0:
                cv.rect(0, W, 0, fh, moz, 0.01)
            cv.window(0.5, 2.3, z0 + 1.0, z0 + 2.4, moz if f == 0 else wall, ALU, mull=(2, 1), depth=0.1, box=box)
            cv.window(2.8, 3.7, z0 + 0.2, z0 + 2.4, moz if f == 0 else wall, ALU, mull=(1, 2), depth=0.1, box=box)
            cv.window(4.4, 6.6, z0 + 1.0, z0 + 2.4, moz if f == 0 else wall, ALU, mull=(2, 1), depth=0.1, box=box)
            cv.rect(0, W, z0 + 0.2, z0 + 0.35, slab, 1.0)                     # sürekli balkon döşemesi
            railing(cv, 0, W, z0 + 0.35, z0 + 1.2, IRON if rng.random() < 0.5 else ALU, 0.98, step=0.13, bar=0.02)
        else:
            cv.rect(3.2, W - 0.2, z0, z0 + fh, wall, 0.6)                    # çıkma
            cv.rect(3.2, W - 0.2, z0, z0 + 0.15, slab, 0.65)
            for x0 in (0.6, 3.8, 5.6):
                hh = 0.6 if x0 > 3 else 0.0
                cv.window(x0, x0 + 1.4, z0 + 0.95, z0 + 2.4, wall, PVC, mull=(2, 1), depth=0.1 - hh, sill=MARBLE, box=box,
                          shutter=rng.choice([0, 0.3, 0.6, 1.0]))
        if rng.random() < 0.5:
            cv.ac_unit(W - 0.95, z0 + 1.5, 0.7, 0.45)


def _mk(fn, v): return lambda cv: fn(cv, v)


CLASS_LAYERS = ([(f'ahsap_{v}', 'facade', 7.6, 6.8, 2) for v in range(4)] +
                [(f'kagir_{v}', 'facade', 8.0, 9.0, 2) for v in range(4)] +
                [(f'apt6090_{v}', 'facade', 7.6, 6.2, 2) for v in range(4)])


# katman sırası canlı atlas.json ile aynı olmalı
BUILDERS = {
    'glass_blue': glass_blue, 'glass_dark': glass_dark, 'glass_green': glass_green, 'office_stone': office_stone,
    'office_concrete': office_concrete, 'office_granite': office_granite, 'apartment_stucco': apartment_stucco,
    'apartment_brick': apartment_brick, 'modern_midrise': modern_midrise, 'highrise_res': highrise_res,
    'victorian': victorian, 'edwardian': edwardian, 'sunset_house': sunset_house, 'house_siding': house_siding,
    'brick_warehouse': brick_warehouse, 'industrial_metal': industrial_metal, 'industrial_concrete': industrial_concrete,
    'parking': parking, 'civic_stone': civic_stone, 'blank_stucco': blank_stucco, 'blank_brick': blank_brick,
    'hvac': hvac, 'gf_storefront': gf_storefront, 'gf_lobby': gf_lobby, 'gf_garage': gf_garage,
    'gf_victorian': gf_victorian, 'gf_warehouse': gf_warehouse, 'roof_gravel': roof_gravel,
    'roof_membrane': roof_membrane, 'roof_tar': roof_tar, 'roof_shingle': roof_shingle, 'roof_tile': roof_tile,
    'roof_metal': roof_metal, 'roof_concrete': roof_concrete, 'rear_stucco': rear_stucco,
}
for _v in range(4):
    BUILDERS[f'ahsap_{_v}'] = _mk(ahsap, _v); BUILDERS[f'kagir_{_v}'] = _mk(kagir, _v); BUILDERS[f'apt6090_{_v}'] = _mk(apt6090, _v)
