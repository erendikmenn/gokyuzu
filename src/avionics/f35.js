// The F-35A's two live displays: the panoramic touch display across the panel, with a status strip above three portals
// and a row of small ones below, and the symbols in the helmet that stand in for a head-up display.
// All readings come from the same civil flight state as in the other aircraft. The layout follows photographs of the
// real display (one strip, portals side by side, smaller ones at their feet); its pages are our own.
import { DEG, NM, clamp, circle, font, line, num, pad, poly, stroke, text, wrap360, nightOf, nightVeil } from './core.js';
import { LocalRelief, MapView, bearingTo, distTo, ilsFor, nearestAirport, routeIdent } from './nav.js';
import { storesPage } from '../aircraft/display-options.js';
import { shortName } from './stores-page.js';
import { drawReturnBug, returnCue } from './return-cue.js';
import { detectDevice } from '../core/gpu-device.js';
import { Euler, NormalBlending, Quaternion, Vector3 } from 'three';
import { $t } from '../i18n/index.js';

const ink = '#05090f', slab = '#0d1520', edge = '#2f4352', faint = '#9db3bf';
const white = '#eef4f6', cyan = '#6fdcf5', green = '#7df59a', amber = '#ffc860', red = '#ff6a3d', violet = '#f08cf0';
const own = '#dfe7ea';

const fill = (g, x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
const say = (g, s, x, y, size, color = white, align = 'center') => text(g, String(s), x, y, color, align, font(size));
const shape = (g, points, color) => { g.fillStyle = color; poly(g, points); g.fill(); };

// ---------------------------------------------------------------- panoramic display
const VW = 1250, VH = 500, TOP = 50, FOOT = 376;
const MAP = [0, 470], ATT = [470, 392], JET = [862, 388];

/** Status strip: what a pilot checks at a glance, the same on every page. */
function strip(g, s, small) {
  fill(g, 0, 0, VW, TOP, slab);
  const size = small ? 31 : 26, y = 35;
  const engine = s.engines[0] || {}, n1 = num(engine.n1);
  say(g, $t('MOT'), 20, y, size - 4, cyan, 'left');
  say(g, n1.toFixed(0) + '%', small ? 158 : 142, y, size, n1 > 101 || engine.running === false ? red : engine.ab > .02 ? amber : green, 'right');
  say(g, $t('YAKIT'), small ? 176 : 166, y, size - 4, cyan, 'left');
  say(g, Math.round(s.fuel), small ? 354 : 318, y, size, s.warn.lowFuel ? red : white, 'right');
  // Three wheels: hollow when up, amber on the way, green when locked.
  const x = small ? 392 : 366;
  for (const [dx, dy] of [[0, 15], [-15, 35], [15, 35]]) {
    circle(g, x + dx, dy, 7);
    if (s.gearUp) { stroke(g, faint, 2.5); g.stroke(); } else { g.fillStyle = s.gearDown ? green : amber; g.fill(); }
  }
  const alarm = s.warn.pullUp ? $t('YÜKSEL') : s.warn.stall ? 'STALL' : s.warn.overspeed ? $t('HIZ SINIRI') : s.warn.gear ? $t('TAKIM')
    : s.warn.lowFuel ? $t('YAKIT AZ') : '';
  fill(g, 470, 5, 392, 40, alarm ? '#b3261c' : '#0a121b');
  stroke(g, alarm ? '#ff9b86' : edge, 1.5); g.strokeRect(470, 5, 392, 40);
  say(g, alarm || (s.ap.on ? $t('OTOPİLOT') : s.onGround ? $t('YERDE') : $t('UYARI YOK')), 666, 35, size, alarm ? white : s.ap.on ? cyan : green);
  say(g, 'M ' + s.mach.toFixed(2), small ? 890 : 884, y, size, white, 'left');
  say(g, s.g.toFixed(1) + ' G', small ? 1130 : 1096, y, size, white, 'right');
  const mode = s.brakes > .5 || s.parkingBrake ? $t('FREN') : s.speedbrake > .05 ? $t('HAVA F.') : '';
  if (mode) say(g, mode, 1238, y, size - 3, amber, 'right');
}

const rangeOf = s => (s.onGround ? 3 : s.agl < 5000 ? 12 : 40);

/** Tactical situation page: the map from above, nose up, with our aircraft below the middle. */
function situation(g, s, nav, map, relief) {
  const [x0, w] = MAP, cx = x0 + w / 2, cy = 262, R = 170, range = rangeOf(s);
  map.set(cx, cy, s.x, s.z, s.hdg, R / (range * NM));
  g.save();
  g.beginPath(); g.rect(x0, TOP, w, FOOT - TOP); g.clip();
  if (relief?.shown) {
    g.save(); map.apply(g); relief.draw(g); g.restore();
    fill(g, x0, TOP, w, FOOT - TOP, '#04121f40');
  }
  stroke(g, '#a9c6cf8c', 2);
  for (const r of [R / 2, R]) { circle(g, cx, cy, r); g.stroke(); }
  g.save(); g.translate(cx, cy); g.rotate(-s.hdg * DEG);
  for (let i = 0; i < 36; i++) {
    stroke(g, i % 9 ? '#91b8c6' : white, i % 3 ? 2 : 4);
    line(g, 0, -R, 0, i % 3 ? -R + 8 : -R + 14);
    if (!(i % 9)) say(g, 'NESW'[i / 9], 0, -R + 38, 25, cyan);
    g.rotate(10 * DEG);
  }
  g.restore();
  if (s.route) {
    stroke(g, violet, 4); g.beginPath(); g.moveTo(cx, cy);
    const points = s.route.waypoints;
    for (let i = s.route.active; i < points.length; i++) { map.project(points[i].x, points[i].z); g.lineTo(map.px, map.py); }
    g.stroke();
  }
  for (const airport of nav.airports) {
    map.project(airport.x, airport.z);
    const x = map.px, y = map.py;
    if (x < x0 - 20 || x > x0 + w + 20 || y < TOP - 20 || y > FOOT + 20) continue;
    stroke(g, cyan, 3);
    if (range === 3) {
      for (const rw of airport.runways) {
        map.project(rw.x0, rw.z0);
        const ax = map.px, ay = map.py;
        map.project(rw.x1, rw.z1);
        line(g, ax, ay, map.px, map.py);
      }
      continue;
    }
    if (Math.hypot(x - cx, y - cy) < 24) continue;
    circle(g, x, y, 7); g.stroke();
    const tx = clamp(x, x0 + 42, x0 + w - 42), ty = clamp(y + (y < cy ? 32 : -15), TOP + 26, FOOT - 8);
    fill(g, tx - 36, ty - 21, 72, 26, '#051320c4');
    say(g, airport.icao, tx, ty, 22);
  }
  // Where the aircraft really goes, against where its nose points.
  const drift = s.drift * DEG;
  stroke(g, green, 2.6);
  line(g, cx + 24 * Math.sin(drift), cy - 24 * Math.cos(drift), cx + (R - 4) * Math.sin(drift), cy - (R - 4) * Math.cos(drift));
  g.save(); g.translate(cx, cy); g.scale(2.7, 2.7); planform(g); g.fillStyle = own; g.fill(); stroke(g, ink, .5); g.stroke(); g.restore();
  fill(g, x0 + 8, TOP + 8, 104, 34, '#051320c4');
  say(g, range + ' NM', x0 + 60, TOP + 33, 25);
  g.restore();
}

// Plan view of the F-35A in metres about its middle: from the model's own stations.
const HALF = [[0, -7.8], [.42, -6.6], [.95, -4.7], [1.2, -3.1], [1.62, -2.3], [2.0, -1.2], [5.28, 1.35], [5.33, 2.35], [2.3, 2.9],
  [2.15, 3.6], [2.5, 4.2], [3.4, 5.0], [3.45, 5.75], [1.55, 6.55], [1.1, 6.2], [.66, 6.9], [0, 7.05]];
const OUTLINE = [...HALF, ...HALF.slice(1, -1).reverse().map(([x, y]) => [-x, y])].flat();
const planform = g => poly(g, OUTLINE);
const SURFACES = {
  lef: [[2.05, -1.12], [5.26, 1.36], [5.26, 1.62], [2.05, -.72]],
  flaperon: [[2.35, 2.22], [4.86, 1.78], [4.9, 2.42], [2.35, 2.86]],
  tail: [[2.2, 4.0], [3.38, 5.02], [3.42, 5.7], [1.62, 6.42]],
};

/** Aircraft page: what moves, what burns and what is left in the tanks. */
function aircraft(g, s, flight, small) {
  const [x0, w] = JET, cx = x0 + 128, cy = 214, k = 18.6;
  const c = flight?.visual || {}, roll = num(c.aileron), pull = num(c.elevator), yaw = num(c.rudder);
  g.save(); g.translate(cx, cy); g.scale(k, k);
  planform(g); g.fillStyle = '#16222d'; g.fill(); stroke(g, '#8ba3af', .11); g.stroke();
  stroke(g, '#3c5160', .07);
  line(g, 0, -7.7, 0, -5.1); line(g, 1.2, -3, 1.2, 3.6); line(g, -1.2, -3, -1.2, 3.6);
  circle(g, 0, -3.9, .5); g.stroke();
  const panel = (points, side, amount) => {
    shape(g, points.flatMap(([x, y]) => [x * side, y]), Math.abs(amount) < .04 ? '#2c4250' : amount > 0 ? cyan : amber);
    stroke(g, '#8ba3af', .06); g.stroke();
  };
  for (const side of [-1, 1]) {
    panel(SURFACES.lef, side, s.slats);
    panel(SURFACES.flaperon, side, s.flaps - .8 * roll * side - .9 * s.speedbrake);
    panel(SURFACES.tail, side, -pull - .2 * roll * side);
    stroke(g, Math.abs(yaw) < .04 && s.speedbrake < .04 ? '#8ba3af' : cyan, .17);
    const lean = .5 * yaw + .4 * side * s.speedbrake;
    line(g, side * 1.75 - lean * .3, 3.2, side * 1.95 + lean, 5.1);
  }
  // Gear legs where they stand, burner where it burns.
  if (!s.gearUp) for (const [x, y] of [[0, -4.6], [-1.75, 1.3], [1.75, 1.3]]) shape(g, [x - .2, y - .45, x + .2, y - .45, x + .2, y + .45, x - .2, y + .45], s.gearDown ? green : amber);
  const ab = num(s.engines[0]?.ab);
  if (ab > .02) shape(g, [-.5, 7.1, .5, 7.1, 0, 7.4 + 1.5 * ab], amber);
  g.restore();
  // Engine: speed around the dial, thrust lever as the outer mark.
  const e = s.engines[0] || {}, n1 = num(e.n1), ex = x0 + 316, ey = 128, r = 56, from = 135 * DEG, sweep = 270 * DEG;
  const arc = (a, b, rr = r) => { g.beginPath(); g.arc(ex, ey, rr, from + a * sweep, from + b * sweep); g.stroke(); };
  stroke(g, '#24343f', 12); arc(0, 1);
  stroke(g, n1 > 101 ? red : ab > .02 ? amber : green, 12); arc(0, clamp(n1 / 110, .001, 1));
  const lever = from + clamp(s.throttle, 0, 1) * sweep;
  stroke(g, white, 5); line(g, ex + 50 * Math.cos(lever), ey + 50 * Math.sin(lever), ex + 68 * Math.cos(lever), ey + 68 * Math.sin(lever));
  say(g, n1.toFixed(0), ex, ey + 14, 40);
  say(g, ab > .02 ? $t('ART YAKICI') : 'N1 %', ex, ey + 60, ab > .02 ? 19 : 22, ab > .02 ? amber : cyan);
  // Fuel as a column of the tanks' capacity.
  const full = num(s.spec?.mass?.fuelCapacity, 0), part = full ? clamp(s.fuel / full, 0, 1) : 0;
  fill(g, x0 + 248, 218, 128, 26, '#1a2732');
  fill(g, x0 + 251, 221, 122 * part, 20, s.warn.lowFuel ? red : green);
  say(g, Math.round(s.fuel) + ' KG', x0 + 312, 276, 28, s.warn.lowFuel ? red : white);
  say(g, Math.round(num(e.ff)) + $t(' KG/SA'), x0 + 312, 310, small ? 25 : 22, faint);
  say(g, $t('GAZ ') + Math.round(s.throttle * 100) + '%', x0 + 312, 352, 27, cyan);
}

/** Attitude page between the other two: horizon, speed, height and heading. */
function attitude(g, s, world) {
  const [x0, w] = ATT, cx = x0 + w / 2, cy = 226, ppd = 6.6;
  g.save();
  g.beginPath(); g.rect(x0, TOP, w, FOOT - TOP); g.clip();
  g.translate(cx, cy); g.rotate(-s.roll * DEG);
  g.save(); g.translate(0, s.pitch * ppd);
  fill(g, -420, -1400, 840, 1400, '#1c3d5e'); fill(g, -420, 0, 840, 1400, '#46382f');
  fill(g, -420, -44, 840, 44, '#2a5478'); fill(g, -420, 0, 840, 34, '#5a4a3e');
  nightVeil(g, world, .2, -420, -1400, 840, 2800);
  stroke(g, white, 3); line(g, -420, 0, 420, 0);
  const first = Math.round(s.pitch / 5);
  for (let i = first - 4; i <= first + 4; i++) {
    const degree = i * 5, y = -degree * ppd, half = i % 2 ? 26 : 54;
    // (nothing under the bank pointer)
    if (!degree || Math.abs(degree) > 90 || y + s.pitch * ppd < -98) continue;
    line(g, -half, y, half, y);
    if (!(i % 2)) for (const d of [-1, 1]) say(g, Math.abs(degree), d * 76, y + 8, 22);
  }
  g.restore();
  shape(g, [0, -117, -10, -101, 10, -101], amber);
  g.restore();
  g.save(); g.translate(cx, cy);
  stroke(g, white, 3);
  for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
    const r = a ? a % 30 ? 126 : 132 : 122;
    line(g, 118 * Math.sin(a * DEG), -118 * Math.cos(a * DEG), r * Math.sin(a * DEG), -r * Math.cos(a * DEG));
  }
  for (const [color, width] of [[ink, 12], [amber, 6]]) {
    stroke(g, color, width);
    for (const d of [-1, 1]) { poly(g, [d * 88, 0, d * 40, 0, d * 40, 13], false); g.stroke(); }
    line(g, -3, 0, 3, 0);
  }
  g.restore();
  const box = (x, y, bw, value, unit, color = green) => {
    fill(g, x, y - 25, bw, 50, '#050b12f2');
    stroke(g, color, 3); g.strokeRect(x, y - 25, bw, 50);
    say(g, value, x + bw / 2, y + 14, String(value).length > 4 ? 35 : 39, color);
    say(g, unit, x + bw / 2, y + 52, 21, white);
  };
  box(x0 + 5, cy, 92, Math.round(s.ias), 'KT', s.warn.overspeed || s.warn.stall ? red : green);
  box(x0 + w - 113, cy, 108, Math.round(s.alt), 'FT');
  box(cx - 46, TOP + 28, 92, pad(Math.round(s.hdg) % 360, 3), '', white);
}

/** The row of small portals: navigation, wind, climb, angle of attack, flaps and brakes. */
function feet(g, s, nav, small) {
  const y = FOOT + 26, big = FOOT + 78, low = FOOT + 112;
  const cell = (x, w, title, value, note = '', color = white) => {
    say(g, title, x + w / 2, y, small ? 26 : 23, cyan);
    say(g, value, x + w / 2, big, 40, color);
    if (note) say(g, note, x + w / 2, low, small ? 28 : 26, faint);
  };
  const goal = s.route?.waypoints[s.route.active], ap = goal || nearestAirport(nav, s.x, s.z);
  if (ap) {
    const d = distTo(s.x, s.z, ap.x, ap.z) / NM, b = Math.round(bearingTo(s.x, s.z, ap.x, ap.z)) % 360;
    cell(0, 250, goal ? $t('ROTA') : $t('EN YAKIN'), goal ? String(routeIdent(s.route, goal)).slice(0, 9) : ap.icao, pad(b, 3) + '°  ' + (d < 100 ? d.toFixed(1) : d.toFixed(0)) + ' NM', goal ? violet : green);
  } else cell(0, 250, $t('EN YAKIN'), '—');
  cell(250, 220, $t('YER HIZI', 'short'), Math.round(s.gs), $t`İZ ${pad(Math.round(s.track) % 360, 3)}°`);
  const climb = Math.round(s.vs / 50) * 50;
  cell(470, 196, $t('TIRMANMA'), (climb > 0 ? '+' : '') + climb, $t('FT/DK'), climb < -4000 && s.agl < 3000 ? amber : white);
  cell(666, 196, $t('YERDEN'), Math.round(s.agl < 1000 ? s.agl : Math.round(s.agl / 10) * 10), 'FT');
  cell(862, 194, $t('HÜCUM'), s.aoa.toFixed(0) + '°', $t('EN ÇOK 50°'), s.aoa > 40 ? amber : white);
  cell(1056, 194, 'FLAP', Math.round(s.flaps * 100) + '%', s.gearDown ? $t('TAKIM AÇIK') : s.gearUp ? $t('TAKIM KAPALI') : $t('TAKIM...'), s.flaps > .02 ? green : white);
}

// The left portal can show up to three stations per side while the attitude and engine stay in view.
function inventory(g, load) {
  say(g, load.unlimited ? 'SMS ∞' : 'SMS', 22, 95, 26, cyan, 'left');
  say(g, Math.round(load.mass) + ' KG', MAP[1] - 22, 95, 24, white, 'right');
  if (!load.list.length) say(g, 'NO STORES', MAP[1] / 2, 224, 28, green);
  let left = 0, right = 0;
  for (const store of load.list) {
    const x = store.x < 0 ? 14 : 240, y = 120 + 80 * (store.x < 0 ? left++ : right++);
    fill(g, x, y, 216, 68, slab);
    say(g, store.station, x + 12, y + 43, 25, cyan, 'left');
    say(g, shortName(store.name), x + 204, y + 43, 26, green, 'right');
  }
}

function createPanorama(env) {
  const map = new MapView(), small = env.w <= 720;
  let relief, world;
  return (g, s, ctx) => {
    if (world !== ctx.world) {
      world = ctx.world;
      relief = world?.getGroundHeight ? new LocalRelief(small ? 112 : 176, nightOf(world) ? 'night' : 'dark') : null;
    }
    relief?.update(world, s.x, s.z, rangeOf(s) * NM * 2.2, small ? .11 : .2);
    fill(g, 0, 0, VW, VH, ink);
    if (storesPage.on && s.spec?.load?.list) inventory(g, s.spec.load);
    else situation(g, s, ctx.nav, map, relief);
    attitude(g, s, world);
    aircraft(g, s, ctx.flight, small);
    feet(g, s, ctx.nav, small);
    strip(g, s, small);
    // Portal frames: a dark gap with a thin line, and a corner mark where the finger takes hold of a portal.
    stroke(g, edge, 2);
    for (const [x, w] of [MAP, ATT, JET]) {
      g.strokeRect(x + 2, TOP + 2, w - 4, FOOT - TOP - 4);
      g.strokeRect(x + 2, FOOT + 2, w - 4, VH - FOOT - 4);
      shape(g, [x + w - 22, TOP + 5, x + w - 5, TOP + 5, x + w - 5, TOP + 22], '#4b6677');
    }
    for (const x of [250, 666, 1056]) line(g, x, FOOT + 2, x, VH - 2);
  };
}

// ---------------------------------------------------------------- helmet symbols
// The upper 1400 units are the picture ahead (30° by 28°, conformal: it reaches down to the flight path at 15° angle of
// attack), the 160 below a line of figures for the pilot who looks elsewhere. The model hangs the two parts on two surfaces (src/aircraft/f35/helmet.js).
export const HELMET = { width: 30, height: 28, above: 11.5, units: 50, strip: 160 };
const HW = HELMET.width * HELMET.units, HH = HELMET.height * HELMET.units;
const SILL = 900;                       // the glareshield's edge
const glow = '#8dffa0';

function createHelmet(env) {
  // The cockpit is seen 100° high: 6 pixels a degree on a desk, 3 on a phone, which gets the same figures larger.
  const small = env.w <= 320, pen = small ? 11 : 7, reach = small ? 300 : 330;
  const major = small ? 146 : 92, minor = small ? 108 : 78, step = small ? 118 : 84, tape = small ? 21 : 17;
  const speed = small ? 300 : 210, height = small ? 390 : 270, side = small ? 58 : 100;
  const tall = (s) => Math.abs(s.alt) >= 9999.5 ? (small ? 110 : 77) : small ? 134 : major;
  const ahead = env.opts?.mesh?.userData;
  const q = new Quaternion(), e = new Euler(), v = new Vector3();
  const cx = HW / 2, cy = HELMET.above * HELMET.units, ppd = HELMET.units;
  // (the shadow that keeps the green readable against bright cloud is a second surface: src/aircraft/f35/helmet.js)
  const trace = (g, width, draw) => { stroke(g, glow, width); draw(); };
  const label = (g, s, x, y, size, align = 'center', color = glow) => {
    text(g, String(s), x, y, color, align, font(size));
  };
  const boxed = (g, s, x, y, w, size) => {
    fill(g, x - w / 2, y - size * .62, w, size * 1.24, '#0a261852');
    trace(g, pen, () => g.strokeRect(x - w / 2, y - size * .62, w, size * 1.24));
    label(g, s, x, y + size * .36, size);
  };
  return (g, s, ctx) => {
    g.lineCap = 'round';
    // Velocity in body axes: right through a loop or at 50° angle of attack.
    if (ctx.flight?.quaternion) q.copy(ctx.flight.quaternion); else q.setFromEuler(e.set(s.pitch * DEG, -s.hdg * DEG, -s.roll * DEG, 'YXZ'));
    v.set(s.vx, s.vy, s.vz).applyQuaternion(q.invert());
    let mx = cx, my = cy;
    if (v.lengthSq() > 25 && -v.z > .5) {
      mx = cx + Math.atan2(v.x, -v.z) / DEG * ppd;
      my = cy + Math.atan2(-v.y, -v.z) / DEG * ppd;
    }
    const fx = clamp(mx, 480, HW - 480), fy = clamp(my, 288, HH - 62), held = Math.abs(fx - mx) + Math.abs(fy - my) > 1;
    // Pitch lines slide along the horizon to stay about the marker.
    const r = s.roll * DEG, slide = (fx - cx) * Math.cos(r) - (fy - cy) * Math.sin(r);
    g.save();
    // (over the panel only the horizon and what belongs to the marker)
    g.beginPath(); g.rect(372, 244, HW - 744, SILL - 244); g.clip();
    g.translate(cx, cy); g.rotate(-r); g.translate(slide, s.pitch * ppd);
    // (two on either side fill the picture: its corners are 10° away)
    const near = Math.round(s.pitch / 5);
    trace(g, pen, () => {
      for (let i = near - 2; i <= near + 2; i++) {
        const d = i * 5, y = -d * ppd, gap = 74, end = 196;
        if (!d || Math.abs(d) > 90) continue;
        g.setLineDash(d < 0 ? [24, 15] : []);
        for (const k of [-1, 1]) { poly(g, [k * gap, y, k * end, y, k * end, y + Math.sign(d) * 20], false); g.stroke(); }
      }
    });
    g.setLineDash([]);
    for (let i = near - 2; i <= near + 2; i++) if (i && Math.abs(i) <= 18) for (const k of [-1, 1]) label(g, Math.abs(i * 5), k * (small ? 268 : 240), -i * 5 * ppd + (small ? 34 : 20), small ? 96 : 56);
    g.restore();
    g.save();
    g.beginPath(); g.rect(372, 244, HW - 744, HH - 244); g.clip();
    g.translate(cx, cy); g.rotate(-r); g.translate(slide, s.pitch * ppd);
    trace(g, pen, () => { line(g, -reach, 0, -74, 0); line(g, 74, 0, reach, 0); });
    g.restore();
    const rtb = returnCue(ctx.flight), target = rtb?.target;
    const landing = s.gearHandleDown && !s.onGround;
    const ils = !landing ? null : target ?? ilsFor(ctx.nav, s);
    // Nose and flight path. A marker held at the edge of the picture is crossed out.
    trace(g, pen, () => {
      poly(g, [cx - 40, cy, cx - 20, cy, cx - 10, cy + 14, cx, cy, cx + 10, cy + 14, cx + 20, cy, cx + 40, cy], false); g.stroke();
      circle(g, fx, fy, 19); g.stroke();
      line(g, fx - 19, fy, fx - 52, fy); line(g, fx + 19, fy, fx + 52, fy); line(g, fx, fy - 19, fx, fy - 40);
      if (held) { line(g, fx - 24, fy - 24, fx + 24, fy + 24); line(g, fx - 24, fy + 24, fx + 24, fy - 24); }
      if (landing) {
        // On speed (13° on the approach) the bracket's middle stands beside the marker.
        const by = fy + clamp(s.aoa - 13, -5, 5) * 16;
        poly(g, [fx - 66, by - 40, fx - 84, by - 40, fx - 84, by + 40, fx - 66, by + 40], false); g.stroke();
        line(g, fx - 84, by, fx - 70, by);
        if (target ? target.final : ils.valid && ils.dme < 15) {
          const lx = fx + clamp(ils.loc, -2.5, 2.5) * 44; line(g, lx, fy - 96, lx, fy + 96);
          if (target || ils.gsValid) { const gy = fy - clamp(ils.gs, -2.5, 2.5) * 30; line(g, fx - 120, gy, fx + 120, gy); }
        }
      }
    });
    // Heading.
    g.save(); g.beginPath(); g.rect(cx - 330, 78, 660, 160); g.clip();
    const mid = Math.round(s.hdg / 5) * 5;
    trace(g, pen, () => { for (let a = mid - 20; a <= mid + 20; a += 5) { const x = cx + (a - s.hdg) * tape; if (Math.abs(x - cx) > (small ? 130 : 96)) line(g, x, 224, x, a % 10 ? 210 : 200); } });
    for (let a = mid - 20; a <= mid + 20; a += 5) { const x = cx + (a - s.hdg) * tape, d = Math.abs(x - cx); if (!(a % 10) && d > (small ? 190 : 130) && d < (small ? 276 : 292)) label(g, pad(wrap360(a) / 10, 2), x, small ? 192 : 188, small ? 96 : 64); }
    g.restore();
    boxed(g, pad(Math.round(s.hdg) % 360, 3), cx, small ? 160 : 172, small ? 240 : 172, small ? 106 : 78);
    if (rtb) {
      stroke(g, glow, pen);
      drawReturnBug(g, rtb.turn, cx, 265, tape, 296, 22);
      label(g, target ? 'RWY ' + target.ident : 'RTB ' + rtb.base.icao, side, 1100, minor, 'left');
      label(g, (distTo(s.x, s.z, rtb.base.x, rtb.base.z) / NM).toFixed(1) + ' NM', HW - side, 1100, minor, 'right');
    }
    // Speed on the left, height on the right.
    const y = 470;
    boxed(g, Math.round(s.ias), side + speed / 2 - 8, y, speed, major);
    boxed(g, Math.round(s.alt), HW - side - height / 2 + 8, y, height, tall(s));
    label(g, 'M ' + s.mach.toFixed(2), side, y + 54 + step, minor, 'left');
    label(g, s.g.toFixed(1) + ' G', side, y + 54 + step * 2, minor, 'left');
    label(g, 'α ' + s.aoa.toFixed(0), side, y + 54 + step * 3, minor, 'left');
    const climb = Math.round(s.vs / 50) * 50;
    label(g, (climb > 0 ? '+' : '') + climb, HW - side, y + 54 + step, minor, 'right');
    if (s.agl < 5000) label(g, 'Y ' + Math.round(s.agl), HW - side, y + 54 + step * 2, minor, 'right');
    const alarm = s.warn.pullUp ? $t('YÜKSEL') : s.warn.stall ? 'STALL' : s.warn.overspeed ? $t('HIZ SINIRI') : s.warn.gear ? $t('TAKIM') : '';
    if (alarm) {
      const size = Math.min(small ? 130 : 92, 600 / alarm.length / .7), w = alarm.length * size * .7;     // (clear of both boxes)
      fill(g, cx - w / 2, 340 - size * .62, w, size * 1.24, '#2b1503d8');
      label(g, alarm, cx, 340 + size * .36, size, 'center', '#ffd27a');
    }
    g.lineCap = 'butt';
    if (ahead && !ahead.turned) return;
    // The line for a turned head: speed, heading, height and a small horizon.
    g.lineCap = 'round';
    const by = HH + HELMET.strip / 2 + 4;
    fill(g, 190, HH + 12, HW - 380, HELMET.strip - 20, '#0a2618a0');
    if (small) {
      label(g, Math.round(s.ias), 330, by + 43, 120);
      label(g, pad(Math.round(s.hdg) % 360, 3), cx - 40, by + 34, 96);
      label(g, Math.round(s.alt), HW - 390, by + 43, Math.abs(s.alt) >= 9999.5 ? 108 : 120);
      g.lineCap = 'butt';
      return;
    }
    boxed(g, Math.round(s.ias), 330, by, 210, 92);
    boxed(g, Math.round(s.alt), HW - 336, by, 260, Math.abs(s.alt) >= 9999.5 ? 70 : 92);
    label(g, pad(Math.round(s.hdg) % 360, 3), cx - 178, by + 26, 70);
    label(g, s.g.toFixed(1) + ' G', cx + 190, by + 22, 58);
    g.save(); g.translate(cx, by); g.rotate(-r);
    trace(g, pen, () => { line(g, -70, 0, -24, 0); line(g, 24, 0, 70, 0); line(g, 0, -16, 0, -34); });
    g.restore();
    trace(g, pen, () => { circle(g, cx, by, 12); g.stroke(); });
    g.lineCap = 'butt';
  };
}

// A phone draws the view at some 7 pixels a degree, a tablet at 15, and each upload costs them most of all.
const device = () => { try { return detectDevice().kind; } catch { return ''; } };
const handheld = () => /phone|tablet/.test(device());

export const F35 = {
  // What the pilot flies by is in the helmet, at the full rate: the panel follows at 15 a second, on phones at 7.5.
  'f35.panorama': { vw: VW, vh: VH, size: 1250, get hz() { return handheld() ? 7.5 : 15; }, create: createPanorama },
  // On a phone the picture is 90 pixels wide, or 160 with the view drawn in: a canvas of that size needs no mip chain, and
  // the chain costs more than the drawing. (fovDeg set: conformal by construction, nothing to measure on a glass)
  'f35.hud': { vw: HW, vh: HH + HELMET.strip, get size() { return device() === 'phone' ? 160 : handheld() ? 512 : 640; }, get mipmaps() { return device() !== 'phone'; }, transparent: true, blending: NormalBlending, fovDeg: HELMET.height, create: createHelmet },
};
