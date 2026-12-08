"""DENEYSEL İstanbul cephe/çatı atlası: prosedürel 2.5B boyama kütüphanesi (numpy).

Her hücre metre cinsinden W x H boyutunda periyodik (sarmalı) bir tuvaldir. Tüm çizimler koordinatları W/H'ye göre
mod alarak yapılır, gürültüler FFT ile süzülmüş beyaz gürültüdür (periyodik); yani her hücre tanım gereği dikişsizdir.
Tuval katmanları: albedo (sRGB 0..1), tint maskesi, roughness, metalness, pencere maskesi, yükseklik (m, duvar = 0,
çıkıntı +, girinti -). Son adımda yükseklikten normal haritası, boşluk gölgesi (AO) ve üstten gelen gök ışığının
çıkıntı gölgesi hesaplanıp albedoya pişirilir (orijinal Cycles hücreleri de gök örtülmesini albedoya pişiriyor).
"""
import numpy as np

SS = 1024          # hücre içi süper örnekleme çözünürlüğü (çıktı 512'ye 2x2 kutu ortalamasıyla iner; sarma korunur)


def C(rgb):
    """0..255 sRGB -> 0..1 dizi."""
    return np.asarray(rgb, np.float32) / 255.0


class M:
    """Malzeme: renk (0..255 ya da tuval boyu (N,N,3) 0..1 desen), tint, roughness, metal, pencere, gürültü, kabartma."""

    def __init__(self, col, tint=0.0, rough=0.85, metal=0.0, win=0.0, noise=0.04, nsc=0.25, nseed=1, pat=None,
                 bump=None, alpha=1.0, streak=0.0):
        self.col, self.tint, self.rough, self.metal, self.win = col, tint, rough, metal, win
        self.noise, self.nsc, self.nseed, self.pat, self.bump, self.alpha = noise, nsc, nseed, pat, bump, alpha
        self.streak = streak


class Cv:
    def __init__(self, W, H, kind, seed, N=SS):
        self.W, self.H, self.kind, self.N = float(W), float(H), kind, N
        self.x = ((np.arange(N) + 0.5) / N * W).astype(np.float32)            # sütun -> metre (sağa)
        self.z = (H - (np.arange(N) + 0.5) / N * H).astype(np.float32)        # satır -> metre (yukarı; satır 0 = üst)
        self.dx, self.dz = W / N, H / N
        self.alb = np.zeros((N, N, 3), np.float32)
        self.tint = np.zeros((N, N), np.float32)
        self.rough = np.full((N, N), 0.85, np.float32)
        self.metal = np.zeros((N, N), np.float32)
        self.win = np.zeros((N, N), np.float32)
        self.h = np.zeros((N, N), np.float32)
        self.rng = np.random.default_rng(seed)
        self._noise = {}
        kx = np.fft.fftfreq(N, d=W / N)
        kz = np.fft.fftfreq(N, d=H / N)
        self._kx2, self._kz2 = (kx ** 2)[None, :], (kz ** 2)[:, None]

    # ----------------------------------------------------------------------------------------------- periyodik alanlar
    def filt(self, a, sx, sz=None):
        """Periyodik Gauss bulanıklığı (sigma metre; sx yatay, sz dikey)."""
        sz = sx if sz is None else sz
        g = np.exp(-2 * np.pi ** 2 * (self._kx2 * sx * sx + self._kz2 * sz * sz))
        return np.real(np.fft.ifft2(np.fft.fft2(a) * g)).astype(np.float32)

    def noise(self, sx, seed=1, sz=None):
        k = (round(sx, 4), seed, None if sz is None else round(sz, 4))
        if k not in self._noise:
            w = np.random.default_rng(seed * 7919 + 17).standard_normal((self.N, self.N)).astype(np.float32)
            f = self.filt(w, sx, sz)
            f -= f.mean()
            self._noise[k] = f / max(1e-6, f.std())
        return self._noise[k]

    def fbm(self, sx, seed=1, octaves=4):
        out = np.zeros((self.N, self.N), np.float32)
        a, s, tot = 1.0, sx, 0.0
        for o in range(octaves):
            out += a * self.noise(s, seed + o * 31)
            tot += a
            a *= 0.5
            s *= 0.5
        return out / tot

    # ----------------------------------------------------------------------------------------------------- bölgeler
    def cols(self, x0, x1):
        w = x1 - x0
        if w >= self.W:
            return np.arange(self.N)
        return np.nonzero(((self.x - x0) % self.W) < w)[0]

    def rows(self, z0, z1):
        h = z1 - z0
        if h >= self.H:
            return np.arange(self.N)
        return np.nonzero(((self.z - z0) % self.H) < h)[0]

    def region(self, x0, x1, z0, z1, mask=None):
        c, r = self.cols(x0, x1), self.rows(z0, z1)
        X = ((self.x[c] - x0) % self.W)[None, :]
        Z = ((self.z[r] - z0) % self.H)[:, None]
        X, Z = np.broadcast_arrays(X, Z)
        R, Cc = np.meshgrid(r, c, indexing='ij')
        if mask is not None:
            m = mask(X, Z)
            R, Cc, X, Z = R[m], Cc[m], X[m], Z[m]
        return (R, Cc), X, Z

    # ------------------------------------------------------------------------------------------------------ boyama
    def put(self, ix, col=None, tint=None, rough=None, metal=None, win=None, h=None, alpha=1.0):
        if col is not None:
            col = np.asarray(col, np.float32)
            if alpha < 1.0:
                self.alb[ix] = self.alb[ix] * (1 - alpha) + col * alpha
            else:
                self.alb[ix] = col
        for arr, v in ((self.tint, tint), (self.rough, rough), (self.metal, metal), (self.win, win), (self.h, h)):
            if v is not None:
                arr[ix] = v

    def paint(self, ix, m, h=0.0):
        if m.pat is not None:
            col = m.pat[ix]
        else:
            col = np.broadcast_to(C(m.col), ix[0].shape + (3,)).copy()
        if m.noise:
            col = col * (1 + m.noise * self.noise(m.nsc, m.nseed)[ix])[..., None]
        if m.streak:   # yağmur izi: dikey uzamış gürültü, yalnız kararır
            s = self.noise(0.12, m.nseed + 5, sz=1.2)[ix]
            col = col * (1 - 0.6 * m.streak * np.clip(s - 0.3, 0, 2.5)[..., None] / 2.5)
        hh = h if m.bump is None else h + m.bump[ix]
        if m.alpha < 1.0:
            self.put(ix, col, alpha=m.alpha, rough=m.rough)
        else:
            self.put(ix, col, m.tint, m.rough, m.metal, m.win, hh)

    def rect(self, x0, x1, z0, z1, m, h=0.0, mask=None):
        ix, X, Z = self.region(x0, x1, z0, z1, mask)
        if ix[0].size:
            hv = h(X, Z) if callable(h) else h
            self.paint(ix, m, hv)
        return ix

    def fill(self, m, h=0.0):
        self.rect(0, self.W, 0, self.H, m, h)

    def disc(self, cx, cz, r, m, h=0.0, dome=0.0, rz=None):
        rz = r if rz is None else rz
        def mk(X, Z):
            return ((X - r) / r) ** 2 + ((Z - rz) / rz) ** 2 < 1
        def hf(X, Z):
            d = np.clip(1 - ((X - r) / r) ** 2 - ((Z - rz) / rz) ** 2, 0, 1)
            return h + dome * np.sqrt(d)
        return self.rect(cx - r, cx + r, cz - rz, cz + rz, m, hf, mask=mk)

    def cyl_x(self, x0, x1, cz, r, m, h=0.0):
        """Yatay (x yönünde) yatan silindir, tepeden/önden: yüksekliği yarım daire profil."""
        return self.rect(x0, x1, cz - r, cz + r, m, lambda X, Z: h + np.sqrt(np.clip(r * r - (Z - r) ** 2, 0, None)))

    def cyl_z(self, cx, z0, z1, r, m, h=0.0):
        return self.rect(cx - r, cx + r, z0, z1, m, lambda X, Z: h + np.sqrt(np.clip(r * r - (X - r) ** 2, 0, None)))

    # --------------------------------------------------------------------------------------------------- desenler
    def _cnt(self, L, p, even=False):
        n = max(1, int(round(L / p)))
        if even and n % 2:
            n += 1
        return n, L / n

    def bricks(self, bw, bh, base, mortar, var=0.12, mw=0.012, bond=0.5, seed=3, depth=0.008, hue=0.012, rows_even=True):
        """Periyodik tuğla/blok deseni -> (renk (N,N,3), kabartma (N,N))."""
        nx, bw = self._cnt(self.W, bw)
        nz, bh = self._cnt(self.H, bh, even=rows_even)
        rng = np.random.default_rng(seed)
        Z = (self.z / bh)[:, None]
        row = np.floor(Z).astype(int) % nz
        fz = Z - np.floor(Z)
        U = self.x[None, :] / bw + (row % 2) * bond
        col_i = np.floor(U).astype(int) % nx
        fu = U - np.floor(U)
        du = np.minimum(fu, 1 - fu) * bw
        dz = np.minimum(fz, 1 - fz) * bh
        mort = (du < mw / 2) | (dz < mw / 2)
        lum = rng.normal(0, var, (nz, nx)).astype(np.float32)
        hv = rng.normal(0, hue, (nz, nx, 3)).astype(np.float32)
        colr = C(base)[None, None, :] * (1 + lum[row, col_i][..., None] + hv[row, col_i])
        colr = np.where(mort[..., None], C(mortar)[None, None, :], colr)
        bump = np.where(mort, -depth, 0.0).astype(np.float32)
        edge = np.clip(np.minimum(du, dz) / 0.02, 0, 1)            # hafif yuvarlatılmış kenar
        bump = bump + (~mort) * (edge - 1) * depth * 0.4
        return colr.astype(np.float32), bump.astype(np.float32)

    def boards(self, bh, base, var=0.05, seed=4, depth=0.012):
        """Yatay ahşap kaplama tahtası (bindirmeli)."""
        nz, bh = self._cnt(self.H, bh)
        rng = np.random.default_rng(seed)
        Z = (self.z / bh)[:, None]
        row = np.floor(Z).astype(int) % nz
        fz = Z - np.floor(Z)
        lum = rng.normal(0, var, nz).astype(np.float32)
        grain = self.noise(0.6, seed + 1, sz=0.01) * 0.035
        shade = 0.82 + 0.18 * np.clip(fz * 4, 0, 1)                 # alt kenarın gölgesi
        colr = C(base)[None, None, :] * ((1 + lum[row]) * shade * np.ones((1, self.N)) + grain)[..., None]
        bump = (depth * fz * np.ones((1, self.N))).astype(np.float32)
        return colr.astype(np.float32), bump

    def corrugate(self, period, amp, axis='x', trapezoid=True):
        n, p = self._cnt(self.W if axis == 'x' else self.H, period)
        t = ((self.x[None, :] if axis == 'x' else self.z[:, None]) / p) % 1.0
        if trapezoid:
            prof = np.clip(np.abs(t - 0.5) * 4 - 0.5, 0, 1)        # trapez sac: düz tepe + eğik kenar
        else:
            prof = 0.5 + 0.5 * np.cos(2 * np.pi * t)
        return (amp * prof * np.ones((self.N, self.N))).astype(np.float32)

    # --------------------------------------------------------------------------------------------------- pencereler
    def glass(self, x0, x1, z0, z1, kind='res', h=-0.1, mask=None, win=None, shutter=None, curtain=None, gcol=None):
        ix, X, Z = self.region(x0, x1, z0, z1, mask)
        if not ix[0].size:
            return
        rng = self.rng
        w, hh = x1 - x0, z1 - z0
        U, V = X / w, Z / hh
        wv = rng.uniform(0.25, 1.0) if win is None else win
        if kind == 'res':
            base = C((40, 46, 52)) * rng.uniform(0.75, 1.25)
            col = base[None] + (0.05 + 0.10 * V)[..., None] * C((150, 170, 190))[None]
            ct = rng.choice(['none', 'sides', 'sheer', 'full', 'sheer']) if curtain is None else curtain
            ccol = C([(222, 212, 190), (232, 230, 222), (190, 160, 125), (205, 195, 175)][rng.integers(4)]) * 0.62
            if ct == 'sides':
                a = rng.uniform(0.15, 0.35)
                m = (U < a) | (U > 1 - a)
                col[m] = ccol
            elif ct == 'sheer':
                col = col * 0.55 + ccol[None] * 0.45
            elif ct == 'full':
                col = col * 0.25 + ccol[None] * 0.75
            sh = (rng.choice([0, 0, 0, 0.3, 0.5, 0.8, 1.0]) if shutter is None else shutter)
            rough = np.full(U.shape, 0.06, np.float32)
            metal = np.full(U.shape, 0.25, np.float32)
            wm = np.full(U.shape, wv, np.float32)
            if sh > 0:   # plastik / alüminyum panjur yukarıdan inmiş
                ms = V > 1 - sh
                slat = (((Z / 0.045) % 1.0) < 0.2)
                scol = C([(214, 212, 204), (200, 196, 186), (170, 172, 172), (196, 184, 160)][rng.integers(4)])
                col[ms] = scol * np.where(slat[ms], 0.8, 1.0)[..., None]
                rough[ms], metal[ms], wm[ms] = 0.55, 0.05, 0.0
        else:   # office / cam cephe
            g = C(gcol if gcol is not None else (70, 100, 112))
            col = g[None] * (0.75 + 0.45 * V[..., None]) * rng.uniform(0.85, 1.15)
            if rng.random() < 0.35:   # içeriden jaluzi
                bl = V > rng.uniform(0.4, 0.9)
                col[bl] = col[bl] * 0.6 + C((190, 192, 190)) * 0.4 * (0.9 + 0.1 * (((Z[bl] / 0.05) % 1) < 0.5))[..., None]
            rough = np.full(U.shape, 0.04, np.float32)
            metal = np.full(U.shape, 0.55, np.float32)
            wm = np.full(U.shape, wv, np.float32)
        self.put(ix, col, 0.0, rough, metal, wm, h)

    def window(self, x0, x1, z0, z1, wall, frame, kind='res', mull=(1, 1), fw=0.06, depth=0.12, sill=None,
               box=None, shutter=None, curtain=None, mask=None, gcol=None, transom=None, reveal=None):
        """Duvara gömülü pencere: söve boşluğu (girinti), cam, kasa + kayıtlar, denizlik, panjur kutusu."""
        self.rect(x0, x1, z0, z1, reveal or wall, -depth, mask=mask)
        self.glass(x0 + fw, x1 - fw, z0 + fw, z1 - fw, kind, -depth + 0.01, mask=None if mask is None else
                   (lambda X, Z: mask(X + fw, Z + fw)), shutter=shutter, curtain=curtain, gcol=gcol)
        fd = -depth + 0.035
        self.rect(x0, x1, z0, z0 + fw, frame, fd)
        self.rect(x0, x0 + fw, z0, z1, frame, fd, mask=mask)
        self.rect(x1 - fw, x1, z0, z1, frame, fd, mask=None if mask is None else (lambda X, Z: mask(X + (x1 - fw - x0), Z)))
        if mask is None:
            self.rect(x0, x1, z1 - fw, z1, frame, fd)
        nx, nz = mull
        bw = fw * 0.7
        for k in range(1, nx):
            xm = x0 + (x1 - x0) * k / nx
            self.rect(xm - bw / 2, xm + bw / 2, z0, z1, frame, fd + 0.005, mask=None if mask is None else
                      (lambda X, Z, o=xm - bw / 2 - x0: mask(X + o, Z)))
        for k in range(1, nz):
            zm = z0 + (z1 - z0) * k / nz
            self.rect(x0, x1, zm - bw / 2, zm + bw / 2, frame, fd + 0.005)
        if transom:
            zt = z0 + (z1 - z0) * transom
            self.rect(x0, x1, zt - bw / 2, zt + bw / 2, frame, fd + 0.005)
        if sill is not None:
            self.rect(x0 - 0.06, x1 + 0.06, z0 - 0.06, z0 + 0.01, sill, 0.05)
        if box is not None:   # panjur kutusu (sıva üstü)
            self.rect(x0 - 0.02, x1 + 0.02, z1, z1 + 0.2, box, 0.03)

    def ac_unit(self, x0, z0, wdt=0.8, hgt=0.55):
        """Duvar klima dış ünitesi: beyaz kasa, dairesel fan ızgarası, askı konsolu."""
        body = M((222, 222, 216), rough=0.5, noise=0.02, nseed=91)
        grill = M((70, 72, 74), rough=0.6, noise=0.0)
        self.rect(x0, x0 + wdt, z0, z0 + hgt, body, 0.3)
        r = hgt * 0.36
        cx, cz = x0 + wdt * 0.38, z0 + hgt * 0.5
        self.disc(cx, cz, r, grill, 0.28)
        ring = M((150, 150, 148), rough=0.5, noise=0.0)
        for k in range(-3, 4):
            zz = cz + k * r / 4
            self.rect(cx - r, cx + r, zz - 0.006, zz + 0.006, ring, 0.29,
                      mask=lambda X, Z, zz=zz: (X - r) ** 2 + (Z + zz - 0.006 - cz) ** 2 < (r * 0.95) ** 2)
        self.rect(x0 + 0.05, x0 + 0.09, z0 - 0.12, z0, grill, 0.2)
        self.rect(x0 + wdt - 0.09, x0 + wdt - 0.05, z0 - 0.12, z0, grill, 0.2)

    # ---------------------------------------------------------------------------------------------------- bitirme
    def finish(self, shadow=0.5, ao=0.35, nstrength=0.7, light_len=1.0, side=0.25):
        h = self.filt(self.h, self.dx * 0.9, self.dz * 0.9)
        # normal (x sağa, y yukarı); satır artınca z azalır
        gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * self.dx)
        gz = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) / (2 * self.dz)
        n = np.stack([-gx * nstrength, -gz * nstrength, np.ones_like(h)], -1)
        n /= np.linalg.norm(n, axis=-1, keepdims=True)
        # boşluk gölgesi
        cav = np.clip((self.filt(h, 0.25) - h) / 0.25, 0, 1)
        occ = 1 - ao * cav
        # üstten gök ışığı ile çıkıntı gölgesi (45 derece): üstteki yüksek pikseller aşağıya gölge düşürür
        if shadow > 0:
            K = int(light_len / self.dz)
            best = np.zeros_like(h)
            step = max(1, K // 120)
            for k in range(step, K + 1, step):
                d = np.roll(h, k, 0) - h - k * self.dz
                np.maximum(best, d, out=best)
            sh = self.filt(np.clip(best / 0.12, 0, 1), 0.02)
            occ *= 1 - shadow * sh
        if side > 0:   # sol-üstten gelen zayıf ışık: çıkıntılar sağa gölge düşürür (cumba, pilastr okunur)
            K = int(light_len * 0.7 / self.dx)
            best = np.zeros_like(h)
            step = max(1, K // 100)
            for k in range(step, K + 1, step):
                d = np.roll(h, k, 1) - h - k * self.dx
                np.maximum(best, d, out=best)
            occ *= 1 - side * self.filt(np.clip(best / 0.12, 0, 1), 0.02)
        self.alb *= occ[..., None]
        self.normal = n

    def out(self):
        """2x2 kutu ortalamasıyla 512'ye indir -> (albedo, mat, nrm) 0..1 float (H,W,3)."""
        def d(a):
            if a.ndim == 2:
                return a.reshape(self.N // 2, 2, self.N // 2, 2).mean((1, 3))
            return a.reshape(self.N // 2, 2, self.N // 2, 2, a.shape[2]).mean((1, 3))
        alb = np.clip(d(self.alb), 0, 1)
        mat = np.stack([d(self.tint), d(self.rough), d(self.win)], -1)
        n = d(self.normal)
        n /= np.linalg.norm(n, axis=-1, keepdims=True)
        nrm = np.stack([n[..., 0] * 0.5 + 0.5, n[..., 1] * 0.5 + 0.5, d(self.metal)], -1)
        return alb, np.clip(mat, 0, 1), np.clip(nrm, 0, 1)
