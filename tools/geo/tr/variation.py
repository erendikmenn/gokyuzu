"""Compass variation on the game grid: magnetic declination (NOAA/BGS World Magnetic Model 2025) minus grid convergence.

Prints the polynomial for src/maps/tr-grid.js and the check values of tests/tr-grid.test.mjs.
  .venv/bin/python tools/geo/tr/variation.py [year]
"""
import math
import sys
import zipfile

import numpy as np
from pyproj import Proj, Transformer

from common import CACHE, CRS, E0, N0

YEAR = float(sys.argv[1]) if len(sys.argv) > 1 else 2027.0
A, B, RE = 6378.137, 6356.7523142, 6371.2


def coefficients():
    with zipfile.ZipFile(CACHE/'wmm'/'w.zip') as z:
        rows = z.read('WMM2025COF/WMM.COF').decode().splitlines()
    epoch, c = float(rows[0].split()[0]), {}
    for r in rows[1:]:
        p = r.split()
        if len(p) == 6:
            n, m = int(p[0]), int(p[1])
            c[n, m] = [float(v) for v in p[2:]]
    return epoch, c


EPOCH, COF = coefficients()


def declination(lon, lat, h=0.0, year=YEAR):
    """degrees east, h km above the ellipsoid"""
    la, lo = math.radians(lat), math.radians(lon)
    e2 = 1-(B/A)**2
    rc = A/math.sqrt(1-e2*math.sin(la)**2)
    p, z = (rc+h)*math.cos(la), (rc*(1-e2)+h)*math.sin(la)
    r = math.hypot(p, z)
    ph = math.asin(z/r)
    s, c = math.sin(ph), math.cos(ph)
    # Schmidt semi-normalised associated Legendre functions and their derivative with respect to latitude
    P, D = {(0, 0): 1.0}, {(0, 0): 0.0}
    for n in range(1, 13):
        for m in range(n+1):
            if n == m:
                k = math.sqrt((2*n-1)/(2*n)) if n > 1 else 1.0
                P[n, m] = k*c*P[n-1, m-1]
                D[n, m] = k*(c*D[n-1, m-1]-s*P[n-1, m-1])
            else:
                k = math.sqrt(n*n-m*m)
                q = math.sqrt((n-1)**2-m*m) if n-1 > m else 0.0
                P[n, m] = ((2*n-1)*s*P[n-1, m]-q*P.get((n-2, m), 0))/k
                D[n, m] = ((2*n-1)*(s*D[n-1, m]+c*P[n-1, m])-q*D.get((n-2, m), 0))/k
    x = y = zz = 0.0
    for (n, m), (g, hh, gd, hd) in COF.items():
        g, hh, f = g+(year-EPOCH)*gd, hh+(year-EPOCH)*hd, (RE/r)**(n+2)
        a, b = math.cos(m*lo), math.sin(m*lo)
        x -= f*(g*a+hh*b)*D[n, m]
        y += f*m*(g*b-hh*a)*P[n, m]/c
        zz -= f*(n+1)*(g*a+hh*b)*P[n, m]
    d = ph-la
    return math.degrees(math.atan2(y, x*math.cos(d)-zz*math.sin(d)))


def check():
    """The model's own published test values."""
    with zipfile.ZipFile(CACHE/'wmm'/'w.zip') as z:
        rows = [r.split() for r in z.read('WMM2025COF/WMM2025_TestValues.txt').decode().splitlines() if r and r[0] != '#']
    worst = max(abs((declination(float(r[3]), float(r[2]), float(r[1]), float(r[0]))-float(r[4])+180) % 360-180) for r in rows)
    print(f'{len(rows)} published test values, worst difference {worst:.4f} deg')
    assert worst < .006


if __name__ == '__main__':
    check()
    proj, inv = Proj(CRS), Transformer.from_crs(CRS, 'EPSG:4326', always_xy=True)

    def variation(x, z):
        lon, lat = inv.transform(E0+x, N0-z)
        return declination(lon, lat)-proj.get_factors(lon, lat).meridian_convergence
    X, Z = np.meshgrid(np.linspace(-3e5, 1.445e6, 45), np.linspace(-2.05e5, 7.3e5, 25))
    V = np.vectorize(variation)(X, Z)
    u, v = X.ravel()/1e6, Z.ravel()/1e6
    terms = [(i, j) for i in range(4) for j in range(4-i)]
    k = np.linalg.lstsq(np.stack([u**i*v**j for i, j in terms], 1), V.ravel(), rcond=None)[0]
    k = np.round(k, 4)
    fit = sum(c*u**i*v**j for c, (i, j) in zip(k, terms))
    print('terms x^i z^j (1000 km):', [[i, j, float(c)] for c, (i, j) in zip(k, terms)])
    print(f'fit error max {np.abs(fit-V.ravel()).max():.3f} deg; range {V.min():.2f}..{V.max():.2f}')
    fwd = Transformer.from_crs('EPSG:4326', CRS, always_xy=True)
    for name, lon, lat in [('Galata', 28.974167, 41.025556), ('Edirne', 26.5557, 41.6771), ('Ankara', 32.8537, 39.9208), ('Izmir', 27.1287, 38.4189), ('Ercan', 33.4961, 35.1547), ('Trabzon', 39.7897, 40.9951), ('Igdir', 43.8767, 39.9766), ('Yuksekova', 44.2333, 37.5497), ('Dilucu', 44.8167, 39.6583)]:
        e, n = fwd.transform(lon, lat)
        f = proj.get_factors(lon, lat)
        print(f"  ['{name}', {lon}, {lat}, {e:.4f}, {n:.4f}, {f.meridian_convergence:.4f}, {declination(lon, lat):.3f}],")
