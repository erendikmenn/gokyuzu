// Route points describe motion, not the A350's full air-data, FMS or engine
// state. Use the aircraft's DU drawing primitives without the TEST runway.
import * as THREE from 'three';
import { amber, black, cyan, green, grey, label, magenta, rect, rule, white, yellow } from '../../aircraft/a350/efis.js';
import { circle, NM, pad, poly, stroke } from '../../avionics/core.js';
import { uploadContext } from '../../core/canvas-upload.js';
import { DEG, FPM, FT, KT, wrap360 } from '../../flight/fixedwing-util.js';
import { bearing, distanceM, validPoint } from '../world-airports/geo.js';
import { SPEED_MPS } from './journey.js';

const dash = '---';
const digits = n => n == null ? dash : String(n);
const course = h => h == null ? dash : pad(wrap360(Math.round(h)), 3);
const gearText = gear => gear == null ? dash : gear === 0 ? 'UP' : gear === 100 ? 'DOWN' : 'TRANSIT';
const gearColor = gear => gear === 0 || gear === 100 ? green : amber;
const percent = value => value == null ? dash : value + '%';
const travel = v => Number.isFinite(v) && v >= 0 && v <= 1 ? v : null;
const measured = (v, unit = 1) => Number.isFinite(v) && v >= 0 ? Math.round(v / unit) : null;
const signed = v => v > 0 ? '+' + v : digits(v);

// Sample at EFIS cadence. Continuous legs expose simulated seconds. A free
// journey instead advances over the sphere at SPEED_MPS even in time warp.
// Discard discontinuities and reset on camera entry.
function verticalRate() {
  const last = {};
  return (p, trip, reset) => {
    let rate = trip?.physical?.verticalSpeed;
    if (!trip?.physical && !reset && last.source === (trip ?? p)) {
      let seconds;
      if (trip) seconds = trip.seconds - last.seconds;
      else if (p.speedMps === undefined && validPoint(p) && validPoint(last)) seconds = distanceM(last, p) / SPEED_MPS;
      if (seconds > .001 && seconds < 5) {
        const slope = (p.altitudeM - last.altitudeM) / seconds;
        if (Number.isFinite(p.altitudeM) && Number.isFinite(last.altitudeM) && Math.abs(slope) < 100) rate = slope;
      } else if (seconds === 0 && p.altitudeM === last.altitudeM) rate = last.rate;
    }
    last.lat = p.lat;
    last.lon = p.lon;
    last.altitudeM = p.altitudeM;
    last.source = trip ?? p;
    last.seconds = trip?.seconds;
    last.rate = rate;
    return Number.isFinite(rate) ? Math.round(rate / FPM / 10) * 10 : null;
  };
}

function coordinate(value, lat) {
  if (!Number.isFinite(value) || Math.abs(value) > (lat ? 90 : 180)) return dash;
  const hundredths = Math.round(Math.abs(value) * 6000);
  const hemi = (lat ? 'NS' : 'EW')[Number(value < 0)];
  return hemi + pad(Math.floor(hundredths / 6000), lat ? 2 : 3) + '°' +
    ((hundredths % 6000) / 100).toFixed(2).padStart(5, '0') + "'";
}

export function readPoint(p) {
  const pole = Math.abs(p.lat) > 89.999999;
  // createJourney omits speed and flies at SPEED_MPS. Continuous flight
  // supplies its own ground speed, including zero during the runway phases.
  const route = Number.isFinite(p.lat) && Number.isFinite(p.lon) && Number.isFinite(p.headingDeg) && Number.isFinite(p.altitudeM);
  const speed = route && p.speedMps === undefined ? SPEED_MPS : p.speedMps;
  return {
    hdg: !pole && Number.isFinite(p.headingDeg) ? Math.floor(wrap360(p.headingDeg) * 10) / 10 : null,
    gs: Number.isFinite(speed) && speed >= 0 ? Math.round(speed / KT) : null,
    alt: Number.isFinite(p.altitudeM) ? Math.round(p.altitudeM / FT) : null,
    lat: coordinate(p.lat, true), lon: pole ? dash : coordinate(p.lon, false),
  };
}

// Same pitch ladder, moving bank index and fixed yellow reference as the
// A350 PFD. YXZ rotation.z is the negative of the avionics roll angle.
function horizon(g, x, y, r, pitch, bank) {
  g.save();
  g.translate(x, y);
  g.scale(r / 100, r / 100);
  g.save();
  circle(g, 0, 0, 100);
  g.clip();
  g.rotate(bank);
  g.translate(0, pitch / DEG * 3.6);
  rect(g, -101, -450, 202, 450, '#1688e5');
  rect(g, -101, 0, 202, 450, '#98521d');
  rule(g, -101, 0, 101, 0, white, 3);
  for (let i = -8; i <= 8; i++) {
    if (!i || Math.abs(pitch / DEG - i * 5) > 28) continue;
    const w = i % 2 ? 14 : 31;
    rule(g, -w, -18 * i, w, -18 * i, white, 2);
    if (w === 31) for (const d of [-1, 1]) label(g, Math.abs(i * 5), d * 44, 5 - 18 * i, 13);
  }
  g.restore();
  for (let a = -60; a <= 60; a += 10) {
    const s = Math.sin(a * DEG), c = Math.cos(a * DEG), l = a % 30 ? 104 : 110;
    rule(g, 96 * s, -96 * c, l * s, -l * c, white, 3);
  }
  for (const color of [black, yellow]) {
    stroke(g, color, color === black ? 9 : 5);
    for (const d of [-1, 1]) {
      poly(g, [d * 89, 0, d * 34, 0, d * 34, 13], false);
      g.stroke();
    }
    g.strokeRect(-3, -3, 6, 6);
  }
  g.rotate(bank);
  poly(g, [0, -96, -8, -82, 8, -82]);
  g.fillStyle = yellow;
  g.fill();
  g.restore();
}

function tape(g, value, alt) {
  const x = alt ? 221 : 6, w = alt ? 72 : 53, step = alt ? 100 : 10;
  const edge = alt ? x : x + w, dir = alt ? 1 : -1;
  rect(g, x, 66, w, 196, '#414c58');
  if (value != null) {
    g.save();
    g.beginPath();
    g.rect(x, 66, w, 196);
    g.clip();
    for (let j = -4; j <= 4; j++) {
      const i = Math.round(value / step) + j;
      if (!alt && i < 0) continue;
      const y = 164 + (value / step - i) * 26;
      rule(g, edge, y, edge + dir * 8, y, white, 2);
      if (!(i % 2) && Math.abs(y - 164) > 26 && Math.abs(y - 164) < 91) {
        label(g, i * step, x + w / 2 + dir * 4, y + 6, 17);
      }
    }
    g.restore();
  }
  rect(g, x - 2, 144, w + 4, 40, black);
  stroke(g, yellow, 2);
  g.strokeRect(x - 2, 144, w + 4, 40);
  label(g, digits(value), x + w / 2, 173, alt ? (digits(value).length > 4 ? 23 : 28) : 29, value == null ? amber : green);
}

function navigation(g, hdg, gs, strip, miles, azimuth) {
  label(g, 'HDG', 352, 33, 21, cyan);
  label(g, course(hdg), 448, 36, 35, hdg == null ? amber : green);
  label(g, 'TRUE', 552, 33, 20, cyan);
  g.save();
  g.beginPath();
  g.rect(305, 50, 290, 248);
  g.clip();
  g.translate(450, 267);
  // A time ring gives the range scale meaning without inventing a waypoint
  // or treating true heading as a measured ground track.
  const nm = gs == null ? null : gs * 3 / 60;
  const range = nm == null || nm > 14 ? 40 : nm > 7 ? 20 : 10;
  for (let i = 1; i <= 4; i++) {
    g.setLineDash(i === 4 ? [] : [7, 5]);
    stroke(g, i === 4 ? white : '#93a9bc', 2.5);
    g.beginPath();
    g.arc(0, 0, i * 50, Math.PI, 2 * Math.PI);
    g.stroke();
  }
  if (hdg != null) {
    for (let j = -10; j <= 10; j++) {
      const h = Math.round(hdg / 5) * 5 + j * 5;
      g.save();
      g.rotate((h - hdg) * DEG);
      rule(g, 0, -200, 0, h % 10 ? -193 : -186, white, 2);
      if (!(h % 10) && Math.abs(h - hdg) < 50) label(g, pad(wrap360(h) / 10, 2), 0, -161, 19);
      g.restore();
    }
    rule(g, 0, -213, 0, -186, yellow, 4);
    rule(g, 0, -146, 0, -20, white, 2);
  }
  const radius = nm == null ? 0 : nm / range * 200;
  if (radius >= 30 && radius <= 145) {
    // Mark each minute of ground distance along the heading reference.
    // These are range graduations, independent of track or flight plan.
    for (let i = 1; i < 3 && radius >= 90; i++) {
      const y = -radius * i / 3;
      rule(g, -8, y, 8, y, green, 4);
      label(g, i, 20, y + 6, 18, green);
    }
    stroke(g, green, 4);
    g.beginPath();
    g.arc(0, 0, radius, -1.95, -1.19);
    g.stroke();
    label(g, '3 MIN', 99, 21, 21, green);
  }
  // Only plot the actual strip in use. Rotate from the true bearing
  // to the recorded runway axis and scale the pavement in nautical miles.
  if (strip && hdg != null && miles < range) {
    const scale = 200 / range, angle = (azimuth - hdg) * DEG;
    g.save();
    g.translate(scale * miles * Math.sin(angle), -scale * miles * Math.cos(angle));
    g.rotate(strip.heading - hdg * DEG);
    stroke(g, magenta, 3);
    g.strokeRect(-4, -scale * strip.length / NM, 8, scale * strip.length / NM);
    g.setLineDash([6, 5]);
    rule(g, 0, 0, 0, 3 * scale, magenta, 2);
    g.restore();
  }
  for (const [a, b, c, d] of [[0, -20, 0, 18], [-18, -3, 18, -3], [-7, 13, 7, 13]]) {
    rule(g, a, b, c, d, yellow, 4);
  }
  g.restore();
  rect(g, 364, 186, 26, 21, black);
  label(g, range / 2, 377, 202, 17, cyan);
  label(g, range + ' NM', 351, 288, 17, cyan);
}

function primary(g, hdg, gs, alt, pitch, bank, ias, tas, vs, strip, miles, azimuth) {
  rule(g, 300, 0, 300, 375, grey, 2);
  rule(g, 6, 46, 594, 46, grey, 2);
  label(g, ias == null ? 'GS' : 'IAS', 38, 33, 25, cyan);
  label(g, 'KT', 96, 33, 18);
  rule(g, 145, 5, 145, 40, grey, 2);
  label(g, 'ALT', 194, 33, 22, cyan);
  label(g, 'FT', 263, 33, 18);
  horizon(g, 140, 164, 79, pitch, bank);
  tape(g, ias ?? gs, false);
  tape(g, alt, true);
  rect(g, 43, 277, 216, 38, '#414c58');
  if (hdg != null) {
    for (let i = -2; i <= 2; i++) {
      const h = Math.round(hdg / 10) * 10 + i * 10;
      const x = 151 + (h - hdg) * 3.8;
      rule(g, x, 277, x, 285, white, 2);
      label(g, pad(wrap360(h) / 10, 2), x, 309, 19);
    }
    rule(g, 151, 269, 151, 289, yellow, 4);
  } else label(g, dash, 151, 303, 20);
  navigation(g, hdg, gs, strip, miles, azimuth);
  rule(g, 6, 326, 594, 326, grey, 2);
  label(g, ias != null || tas != null ? 'TAS ' + digits(tas) : 'IAS ---', 64, 359, 21, tas == null ? white : green);
  label(g, 'V/S ' + signed(vs), 211, 359, 21, vs == null ? white : green);
  label(g, 'GS ' + digits(gs) + ' KT', strip ? 365 : 450, 360, strip ? 21 : 26, gs == null ? amber : green);
  if (strip) label(g, 'RW' + strip.ends[0].ident + ' ' + miles.toFixed(1) + ' NM', 517, 360, 18, magenta);
}

function tabs(g, title, page) {
  rect(g, 0, 0, 600, 50, '#263745');
  label(g, title, 18, 34, 25, white, 'left');
  label(g, 'A350-900', 581, 33, 21, cyan, 'right');
  rect(g, 0, 329, 600, 46, '#1c2d38');
  rect(g, 150 * page + 4, 332, 142, 40, '#366373');
  for (const [i, name] of ['F-PLN', 'PERF', 'CHARTS', 'DATA'].entries()) {
    label(g, name, 75 + 150 * i, 361, 20, i === page ? white : cyan);
  }
}

function position(g, lat, lon, hdg) {
  tabs(g, 'OIS  /  POSITION', 3);
  rect(g, 9, 60, 252, 259, '#172e36');
  g.save();
  g.translate(135, 190);
  for (let i = -2; i <= 2; i++) {
    rule(g, -126, 50 * i, 126, 50 * i, '#2a444b', 2);
    rule(g, 50 * i, -130, 50 * i, 129, '#2a444b', 2);
  }
  for (const r of [46, 92]) {
    stroke(g, '#77959f', 2);
    circle(g, 0, 0, r);
    g.stroke();
  }
  for (let i = 0; i < 36; i++) {
    rule(g, 0, -92, 0, i % 3 ? -86 : -79, white, 2);
    g.rotate(10 * DEG);
  }
  for (const [dir, x, y] of [['N', 0, -103], ['E', 111, 8], ['S', 0, 120], ['W', -111, 8]]) {
    label(g, dir, x, y, 22);
  }
  if (hdg != null) {
    g.rotate(hdg * DEG);
    rule(g, 0, -91, 0, -27, magenta, 4);
    poly(g, [0, -36, 5, -24, 5, -8, 34, 8, 34, 14, 5, 7, 4, 24, 13, 30, 13, 34,
      0, 31, -13, 34, -13, 30, -4, 24, -5, 7, -34, 14, -34, 8, -5, -8, -5, -24]);
    g.fillStyle = magenta;
    g.fill();
  } else label(g, dash, 0, 9, 25);
  g.restore();
  for (const [i, key, value] of [[0, 'LAT', lat], [1, 'LON', lon], [2, 'HDG TRUE', course(hdg)]]) {
    const y = 87 + i * 87;
    label(g, key, 285, y, 20, cyan, 'left');
    label(g, value, 578, y + 41, 32, value === dash ? amber : green, 'right');
    rule(g, 280, y + 55, 580, y + 55, '#344854', 2);
  }
}

function flightData(g, hdg, gs, alt, gear, flap, fuel) {
  tabs(g, 'FMS 1  /  DATA', 3);
  for (const [i, key, value] of [[0, 'HDG TRUE', course(hdg)], [1, 'GS KT', digits(gs)], [2, 'ALT FT', digits(alt)],
    [3, 'GEAR', gearText(gear)], [4, 'FLAPS', percent(flap)], [5, 'FOB KG', digits(fuel)]]) {
    const x = 300 * Math.floor(i / 3), y = 115 + i % 3 * 87;
    label(g, key, x + 18, y, 22, white, 'left');
    label(g, value, x + 282, y, 25, i === 3 ? gearColor(gear) : value === dash ? amber : green, 'right');
    rule(g, x + 15, y + 22, x + 285, y + 22, '#344854', 2);
  }
}

function wheels(g, gear) {
  label(g, 'WHEEL', 150, 188, 22);
  const color = gearColor(gear), outline = gear === 0 ? grey : color;
  // A350-900: one nose axle, two axles on each main truck.
  rule(g, 49, 262, 251, 262);
  for (const [x, y, axles] of [[49, 284, 2], [150, 211, 1], [251, 284, 2]]) {
    if (axles === 2) rule(g, x, 262, x, y - 12);
    poly(g, [x - 19, y - 12, x + 19, y - 12, x, y + 13]);
    stroke(g, outline, 4);
    g.stroke();
    rule(g, x, y + 13, x, axles === 1 ? 262 : y + 60);
    for (let j = 0; j < axles; j++) {
      const axle = y + 31 + j * 29;
      rule(g, x - 14, axle, x + 14, axle);
      stroke(g, outline, 3);
      g.beginPath();
      for (const d of [-1, 1]) g.roundRect(x + d * 14 - 6, axle - 10, 12, 20, 3);
      g.stroke();
    }
  }
  label(g, gearText(gear), 150, 309, 24, color);
  label(g, percent(gear), 150, 346, 24, color);
}

function engines(g, left, right) {
  for (const [n, x] of [[1, 77], [2, 223]]) {
    label(g, 'ENG ' + n, x, 34, 22);
    stroke(g, white, 3);
    g.beginPath();
    g.arc(x, 128, 57, Math.PI, 2 * Math.PI);
    g.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = i * Math.PI / 10, c = Math.cos(a), s = Math.sin(a), r = i % 5 ? 50 : 44;
      rule(g, x - 57 * c, 128 - 57 * s, x - r * c, 128 - r * s, white, 2);
    }
    const n1 = n === 1 ? left : right;
    if (n1 != null) {
      const a = Math.min(1, n1 / 1100) * Math.PI;
      rule(g, x, 128, x - 57 * Math.cos(a), 128 - 57 * Math.sin(a), green, 5);
      rect(g, x - 41, 113, 82, 30, black);
    }
    label(g, n1 == null ? dash : (n1 / 10).toFixed(1), x, 136, 26, n1 == null ? amber : green);
  }
  label(g, 'N1 %', 150, 64, 18, cyan);
}

// The non-physical rig couples both leading and trailing edges to the
// same control. Show its actual travel instead of two inactive tachometers.
function highLift(g, flap) {
  label(g, 'SLATS / FLAPS', 150, 32, 24);
  const f = (flap ?? 0) / 100;
  for (const d of [-1, 1]) {
    g.save();
    g.translate(150, 49);
    g.scale(d, 1);
    poly(g, [9, 0, 128, 61, 137, 78, 66, 56, 9, 52]);
    stroke(g, white, 3);
    g.stroke();
    if (flap != null) {
      rule(g, 14, -6 - f * 9, 125, 51 - f * 9, green, 5);
      rule(g, 14, 60 + f * 20, 61, 64 + f * 20, green, 7);
      rule(g, 67, 65 + f * 19, 104, 77 + f * 19, green, 7);
    }
    g.restore();
  }
}

function configuration(g, gear, flap, left, right, fuel) {
  rule(g, 301, 0, 301, 375, grey, 2);
  if (left == null && right == null) highLift(g, flap);
  else engines(g, left, right);
  rule(g, 5, 159, 295, 159, grey, 2);
  wheels(g, gear);
  label(g, 'FLAPS', 450, 34, 22);
  const flapColor = flap == null ? amber : green;
  label(g, percent(flap), 450, 82, 34, flapColor);
  rule(g, 344, 97, 555, 145, grey, 5);
  for (let j = 0; j <= 4; j++) rect(g, 340 + j * 52.75, 93 + j * 12, 8, 8, white);
  if (flap != null) {
    const f = flap / 100;
    rule(g, 344, 97, 344 + 211 * f, 97 + 48 * f, green, 6);
    rect(g, 338 + 211 * f, 91 + 48 * f, 12, 12, green);
  }
  rule(g, 307, 159, 595, 159, grey, 2);
  label(g, 'MEMO', 450, 190, 22);
  label(g, 'L/G ' + gearText(gear), 326, 235, 25, gearColor(gear), 'left');
  label(g, 'FLAPS ' + percent(flap), 326, 275, 25, flapColor, 'left');
  rule(g, 307, 305, 595, 305, grey, 2);
  label(g, 'FOB', 360, 349, 23);
  label(g, digits(fuel), 458, 349, 26, fuel == null ? amber : green);
  label(g, 'KG', 556, 349, 22, cyan);
}

function guidance(g, hdg, gs, alt, ias, vs) {
  for (const [x, key, value] of [[66, ias == null ? 'GS KT' : 'IAS KT', digits(ias ?? gs)], [218, 'HDG T', course(hdg)],
    [385, 'ALT FT', digits(alt)], [535, 'V/S FPM', signed(vs)]]) {
    label(g, key, x, 16, 15);
    label(g, value, x, 47, 31, '#fff5cf');
  }
}

function standby(g, pitch, bank, alt, ias) {
  horizon(g, 100, 89, 77, pitch, bank);
  rect(g, 0, 74, 52, 31, black);
  rect(g, 132, 74, 68, 31, black);
  label(g, digits(ias), 25, 97, 21, ias == null ? amber : green);
  label(g, digits(alt), 166, 97, 21, alt == null ? amber : green);
  label(g, 'QNH ---', 100, 194, 18, cyan);
}

export function instruments(deck, renderer) {
  const attitude = new THREE.Euler(0, 0, 0, 'YXZ');
  const gearHandle = deck.getObjectByName('gear_handle'), flapLever = deck.getObjectByName('lever_R');
  if (!gearHandle || !flapLever) throw new Error('A350 kumandaları eksik');
  function panel(names, paint, width = 600, height = 375, scale = 1) {
    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const g = uploadContext(canvas, { alpha: false });
    g.scale(scale, scale);
    const map = new THREE.CanvasTexture(canvas);
    map.flipY = false;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    // Swap PFD/ND halves on the right without mirroring any glyphs. Both
    // texture views share one source, sampler settings and GPU upload.
    if (paint === primary) map.wrapS = THREE.RepeatWrapping;
    const maps = names.map((name, i) => {
      const view = i && paint === primary ? map.clone() : map;
      if (view !== map) view.offset.x = .5;
      deck.getObjectByName('screen_' + name).material = new THREE.MeshBasicMaterial({ map: view, toneMapped: false });
      return view;
    });
    const views = new Set(maps);
    let previous;
    return (...values) => {
      if (previous && values.every((v, i) => v === previous[i])) return;
      previous = values;
      rect(g, 0, 0, width, height, black);
      paint(g, ...values);
      for (const view of views) view.needsUpdate = true;
    };
  }
  const efis = panel(['efis_capt', 'efis_fo'], primary);
  const ois = panel(['ois_capt', 'ois_fo'], position, 600, 375, .8);
  const ecam = panel(['ecam'], configuration, 600, 375, .8);
  const mfd = panel(['mfd'], flightData, 600, 375, .6);
  const isis = panel(['isis'], standby, 200, 200, .6);
  const fcu = panel(['fcu'], guidance, 600, 53);
  let elapsed = 0, dataTime = 0;
  const vertical = verticalRate();
  return (point, rotation, dt, force, trip) => {
    // Match route-view's retracted defaults. Invalid telemetry must not
    // propagate into the model transforms or imply a locked gear.
    const gear = travel(point.gear ?? 0), flap = travel(point.flap ?? 0);
    if (gear != null) gearHandle.rotation.x = (gear - .5) * 1.25;
    if (flap != null) flapLever.rotation.x = -.75 + flap * 1.45;
    elapsed += dt;
    dataTime += dt;
    const fast = force || elapsed >= .1 - 1e-9, slow = force || dataTime >= .5 - 1e-9;
    if (!fast && !slow) return;
    const { hdg, gs, alt, lat, lon } = readPoint(point);
    const heading = hdg == null ? null : Math.round(hdg) % 360;
    const extension = gear == null ? null : Math.round(100 * gear);
    const flaps = flap == null ? null : Math.round(100 * flap);
    const flight = trip?.physical, fuel = measured(flight?.fuel);
    if (fast) {
      elapsed = 0;
      attitude.setFromQuaternion(rotation);
      const pitch = Math.round(attitude.x * 1000) / 1000, bank = Math.round(attitude.z * 1000) / 1000;
      const ias = measured(flight?.ias, KT), tas = measured(flight?.airspeed, KT);
      const vs = vertical(point, trip, force);
      const strip = validPoint(trip?.strip?.origin) && validPoint(point) ? trip.strip : null;
      const miles = strip ? Math.round(distanceM(point, strip.origin) / NM * 100) / 100 : null;
      const azimuth = strip ? Math.round(bearing(point, strip.origin) / DEG * 10) / 10 : null;
      efis(hdg, gs, alt, pitch, bank, ias, tas, vs, strip, miles, azimuth);
      isis(pitch, bank, alt, ias);
      fcu(heading, gs, alt, ias, vs);
      ecam(extension, flaps, measured(flight?.engines?.[0]?.n1, .001), measured(flight?.engines?.[1]?.n1, .001), fuel);
    }
    if (slow) {
      // Offset the two data pages by half a tick from the 10 Hz panels.
      dataTime = force ? .05 : 0;
      ois(lat, lon, heading);
      mfd(heading, gs, alt, extension, flaps, fuel);
    }
  };
}
