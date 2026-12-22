// UTM (WGS 84, northern hemisphere) for src/geo.js on maps other than San Francisco: the transverse Mercator series of
// Krüger (1912) in the third flattening, to the sixth order. Under a millimetre across the whole of Türkiye, up to 18°
// from the central meridian (checked against pyproj in tests/tr-grid.test.mjs). Part of the map modules' lazy chunks.
const k0 = 0.9996, a = 6378137, f = 1 / 298.257223563, n = f / (2 - f), e = Math.sqrt(f * (2 - f));
const A = k0 * a / (1 + n) * (1 + n ** 2 / 4 + n ** 4 / 64 + n ** 6 / 256);
const alpha = [
  n / 2 - 2 * n ** 2 / 3 + 5 * n ** 3 / 16 + 41 * n ** 4 / 180 - 127 * n ** 5 / 288,
  13 * n ** 2 / 48 - 3 * n ** 3 / 5 + 557 * n ** 4 / 1440 + 281 * n ** 5 / 630,
  61 * n ** 3 / 240 - 103 * n ** 4 / 140 + 15061 * n ** 5 / 26880,
  49561 * n ** 4 / 161280 - 179 * n ** 5 / 168,
  34729 * n ** 5 / 80640,
];
const beta = [
  n / 2 - 2 * n ** 2 / 3 + 37 * n ** 3 / 96 - n ** 4 / 360 - 81 * n ** 5 / 512,
  n ** 2 / 48 + n ** 3 / 15 - 437 * n ** 4 / 1440 + 46 * n ** 5 / 105,
  17 * n ** 3 / 480 - 37 * n ** 4 / 840 - 209 * n ** 5 / 4480,
  4397 * n ** 4 / 161280 - 11 * n ** 5 / 504,
  4583 * n ** 5 / 161280,
];
const RAD = Math.PI / 180;
/** tan of the conformal latitude, from the tan of the geodetic one */
const conformal = (t) => { const s = Math.sinh(e * Math.atanh(e * t / Math.hypot(1, t))); return t * Math.hypot(1, s) - s * Math.hypot(1, t); };

/** Projection of a region.json crs 'EPSG:326NN' (zone NN, central meridian 6·NN − 183°): { fwd(lon, lat) → [e, n], inv(e, n) → { lon, lat } }. */
export function createUtm(crs) {
  const zone = Number((/^EPSG:326(\d\d)$/.exec(crs || '') || [])[1]) || 10;
  const lon0 = (zone * 6 - 183) * RAD;
  /** [easting, northing] of lon/lat (deg), northern hemisphere. */
  function fwd(lon, lat) {
    const t = conformal(Math.tan(lat * RAD)), d = lon * RAD - lon0;
    const xi = Math.atan2(t, Math.cos(d)), eta = Math.asinh(Math.sin(d) / Math.hypot(t, Math.cos(d)));
    let x = eta, y = xi;
    for (let j = 1; j <= 5; j++) {
      x += alpha[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
      y += alpha[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
    }
    return [500000 + A * x, A * y];
  }
  /** lon/lat (deg) of an easting / northing. */
  function inv(east, north) {
    const Y = north / A, X = (east - 500000) / A;
    let xi = Y, eta = X;
    for (let j = 1; j <= 5; j++) {
      xi -= beta[j - 1] * Math.sin(2 * j * Y) * Math.cosh(2 * j * X);
      eta -= beta[j - 1] * Math.cos(2 * j * Y) * Math.sinh(2 * j * X);
    }
    const c = Math.sinh(eta), t1 = Math.sin(xi) / Math.hypot(c, Math.cos(xi));
    let t = t1;
    for (let k = 0; k < 3; k++) {   // Newton: the geodetic latitude of a conformal one
      const at = conformal(t);
      t += (t1 - at) / Math.hypot(1, at) * (1 + (1 - e * e) * t * t) / ((1 - e * e) * Math.hypot(1, t));
    }
    return { lon: (lon0 + Math.atan2(c, Math.cos(xi))) / RAD, lat: Math.atan(t) / RAD };
  }
  return { fwd, inv };
}
