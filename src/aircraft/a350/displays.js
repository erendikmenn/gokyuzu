// Loaded with the cockpit GLB only. One flight snapshot for all six DUs, ISIS and AFS.
import * as THREE from 'three';
import { CanvasRecorder, circle, createFlightState, DEG, fontVersion, FT, loadAvionicsFonts, makeCanvas,
  NM, pad, poly, readFlight, stroke } from '../../avionics/core.js';
import { uploadContext } from '../../core/canvas-upload.js';
import { approachGeometry, runwayEnds } from '../../flight/fixedwing-autopilot.js';
import { amber, black, cyan, efis, green, grey, label, magenta, rect, rule, standby, white, yellow } from './efis.js';

function gauge(g, x, engine, number) {
  const y = 184, r = 109, v = engine.n1;
  const status = engine.fire ? ' FIRE' : engine.out ? ' OUT' : '';
  const color = status ? amber : green;
  label(g, 'ENG ' + number + status, x, 41, 29, status ? amber : white);
  // The sector and pointer use the same measured N1. Clip the sweep, never the readout.
  const a = Math.PI * Math.min(1, Math.max(0, v / 100));
  g.beginPath();
  g.moveTo(x, y);
  g.arc(x, y, r - 5, Math.PI, Math.PI + a);
  g.fillStyle = status ? '#54381b' : '#114134';
  g.fill();
  stroke(g, white, 5);
  g.beginPath();
  g.arc(x, y, r, Math.PI, 2 * Math.PI);
  g.stroke();
  for (let j = 0; j <= 10; j++) {
    const a = Math.PI * j / 10, c = Math.cos(a), s = Math.sin(a);
    const inner = j % 5 ? 98 : 89;
    rule(g, x - c * r, y - s * r, x - c * inner, y - s * inner, white);
    if (j % 5 === 0) label(g, j * 10, x - c * 104, j === 5 ? 67 : 210, 21);
  }
  rule(g, x, y, x - r * Math.cos(a), y - r * Math.sin(a), color, 7);
  rect(g, x - 69, y - 22, 138, 58, black);
  stroke(g, status ? amber : grey, 2);
  g.strokeRect(x - 69, y - 22, 138, 58);
  label(g, v.toFixed(1), x, y + 22, 41, color);
  label(g, Math.round(engine.thrust / 1000), x, 273, 33, color);
  label(g, Math.round(engine.ff), x, 318, 33, color);
}

function wheels(g, s) {
  label(g, 'WHEEL', 300, 398, 30);
  const lock = s.gearTransit || s.warn.gearUnsafe ? amber : s.gearDown ? green : grey;
  label(g, 'L/G LEVER', 127, 434, 23, cyan);
  label(g, s.gearHandleDown ? 'DN' : 'UP', 127, 474, 31);
  label(g, 'EXTENSION', 473, 434, 23, cyan);
  label(g, Math.round(s.gear * 100) + '%', 473, 474, 31, lock);
  rule(g, 139, 514, 461, 514);
  // A350-900: one twin nose axle and two twin axles on each main truck.
  for (const [x, y, axles] of [[300, 451, 1], [139, 560, 2], [461, 560, 2]]) {
    const main = axles === 2;
    if (main) rule(g, x, 514, x, y - 26);
    stroke(g, lock, 6);
    poly(g, [x - 32, y - 26, x + 32, y - 26, x, y + 23]);
    g.stroke();
    const first = y + (main ? 52 : 45), spacing = 46;
    const w = main ? 20 : 16, h = main ? 32 : 22;
    rule(g, x, y + 23, x, main ? first + spacing : 514, grey, 4);
    for (let j = 0; j < axles; j++) {
      const axle = first + j * spacing;
      rule(g, x - w, axle, x + w, axle, grey, 4);
      stroke(g, lock, 4);
      g.beginPath();
      for (const d of [-1, 1]) g.roundRect(x + 1.5 * w * d - w / 2, axle - h / 2, w, h, 5);
      g.stroke();
    }
  }
  label(g, s.gearTransit ? 'TRANSIT' : s.gearDown ? 'DOWN' : 'UP', 300, 605, 29, lock);
  for (const d of [-1, 1]) {
    const x = 300 + d * 104;
    rule(g, x, 712, x + d * 145, 712, grey, 11);
    rule(g, x, 712, x + d * 145 * s.brakes, 712, green, 11);
  }
  label(g, 'BRAKE ' + Math.round(s.brakes * 100) + '%', 300, 721, 27, green);
}

function controls(g, s) {
  label(g, 'F/CTL', 300, 398, 30);
  for (const [i, key, value] of [[0, 'SLATS', s.slats], [1, 'FLAPS', s.flaps],
    [2, 'SPLR', s.spoilers], [3, 'SPD BRK', s.speedbrake]]) {
    const y = 453 + i * 77;
    label(g, key, 32, y + 9, 26, white, 'left');
    rule(g, 184, y, 449, y, grey, 5);
    for (let j = 0; j <= 4; j++) rule(g, 184 + 66 * j, y - 13, 184 + 66 * j, y + 13);
    rule(g, 184, y, 184 + 264 * value, y, green, 10);
    label(g, Math.round(100 * value) + '%', 575, y + 9, 28, green, 'right');
  }
}

function ecam(g, s) {
  for (const [i, x] of [154, 446].entries()) gauge(g, x, s.engines[i], i + 1);
  label(g, 'N1 %', 300, 108, 27, cyan);
  label(g, 'THR kN', 300, 273, 24, cyan);
  label(g, 'FF KG/H', 300, 318, 24, cyan);
  rule(g, 6, 350, 590, 350);
  rule(g, 600, 0, 600, 750);
  if (!s.onGround && s.gearUp) controls(g, s);
  else wheels(g, s);
  label(g, 'S', 659, 78, 33);
  label(g, 'F', 1132, 78, 33);
  label(g, s.flapsLabel, 900, 83, 45, green);
  for (const d of [-1, 1]) {
    const k = d < 0 ? s.slats : s.flaps;
    rule(g, 900, 116, 900 + 223 * d, 194, grey, 5);
    for (let i = 1; i <= 4; i++) rect(g, 894 + d * 55 * i, 110 + 19.5 * i, 12, 12, white);
    rule(g, 900, 116, 900 + 223 * d * k, 116 + 78 * k, green, 10);
  }
  rule(g, 610, 234, 1190, 234);
  label(g, 'MEMO', 897, 280, 29);
  const messages = [[s.warn.engineFire, 'ENG FIRE'], [s.warn.stall, 'STALL'], [s.warn.overspeed, 'OVERSPEED'], [s.warn.gear || s.warn.gearUnsafe, 'L/G'],
    [s.warn.engineFail, 'ENG FAIL'], [s.warn.lowFuel, 'FUEL LOW'], [s.parkingBrake, 'PARK BRK', green],
    [s.reverser > .1, 'REV', green], [s.speedbrake > .05, 'SPEED BRK', green], [s.autobrake, 'AUTO BRK ' + s.autobrake, green],
    [s.ap.on, 'AP 1   ' + s.ap.mode, green], [s.gearDown && !s.onGround, 'GEAR DOWN', green]];
  let y = 324;
  for (const [active, msg, color] of messages) if (active && y < 580) {
    label(g, msg, 644, y, 31, color || amber, 'left');
    y += 36;
  }
  rule(g, 609, 590, 1191, 590);
  label(g, 'FF TOTAL', 712, 633, 26);
  label(g, Math.round(s.engines[0].ff + s.engines[1].ff), 923, 635, 32, green);
  label(g, 'KG/H', 1114, 633, 25, cyan);
  const fuelColor = s.warn.lowFuel ? amber : green, capacity = s.spec?.mass?.fuelCapacity;
  if (capacity > 0) {
    rule(g, 643, 661, 1157, 661, grey, 9);
    rule(g, 643, 661, 643 + 514 * Math.min(1, s.fuel / capacity), 661, fuelColor, 9);
    for (let i = 0; i <= 4; i++) rule(g, 643 + 128.5 * i, 651, 643 + 128.5 * i, 671, white);
  }
  label(g, 'FOB', 712, 717, 28);
  label(g, Math.round(s.fuel), 923, 719, 40, fuelColor);
  label(g, 'KG', 1114, 717, 26, cyan);
}

function tabs(g, s, title, page) {
  rect(g, 0, 0, 1200, 73, '#263745');
  label(g, title, 36, 49, 32, white, 'left');
  label(g, 'A350-900   ' + (s.registration || 'TC-IRF'), 1166, 49, 27, cyan, 'right');
  rect(g, 0, 681, 1200, 69, '#1c2d38');
  for (const [i, name] of ['F-PLN', 'PERF', 'CHARTS', 'DATA'].entries()) {
    if (i === page) rect(g, 301 * i + 4, 686, 286, 59, '#366373');
    label(g, name, 150 + i * 300, 728, 29, i === page ? white : cyan);
  }
}

function fields(g, x, values) {
  values.forEach(([key, value], i) => {
    const y = 193 + 88 * i;
    rule(g, x + 27, y + 24, x + 573, y + 24, '#344854');
    label(g, key, x + 37, y, 29, white, 'left');
    label(g, value, x + 558, y, 33, green, 'right');
  });
}

function mfd(g, s, to) {
  tabs(g, s, 'FMS 1      F-PLN     /     PERF', 0);
  rule(g, 600, 76, 600, 677);
  label(g, 'FROM  PPOS', 300, 123, 29, cyan);
  label(g, s.onGround ? 'TAKE OFF' : 'APPR', 900, 123, 29, cyan);
  fields(g, 0, [['TO', to?.name || '---'], ['DIST', to ? (Math.hypot(to.x - s.x, to.z - s.z) / NM).toFixed(2) + ' NM' : '---'],
    ['TRK', pad(s.trackMag, 3) + '°'], ['GS', Math.round(s.gs) + ' KT'], ['ALT', Math.round(s.alt) + ' FT'], ['GW', (s.mass / 1000).toFixed(1) + ' T']]);
  const v = s.vsp;
  fields(g, 600, [['CONF', s.flapsLabel], ['VR', Math.round(v.vr)], ['V2', Math.round(v.v2)],
    ['VLS', Math.round(v.vls)], ['VREF', Math.round(v.vref)], ['VAPP', Math.round(v.vapp)]]);
}

function performancePage(g, s) {
  tabs(g, s, 'FMS     /     PERF     TEST 36', 1);
  label(g, 'SPEEDS   KT', 300, 124, 29, cyan);
  label(g, 'LIMITS   KT', 900, 124, 29, cyan);
  const v = s.vsp, speed = (n) => n > 0 ? Math.round(n) : '---';
  fields(g, 0, [['VR', speed(v.vr)], ['V2', speed(v.v2)], ['VLS', speed(v.vls)],
    ['GREEN DOT', speed(v.greenDot)], ['VREF', speed(v.vref)], ['VAPP', speed(v.vapp)]]);
  fields(g, 600, [['CONF', s.flapsLabel], ['VFE', speed(v.vfe)], ['VFE NEXT', speed(v.vfeNext)],
    ['VLE', speed(v.vle)], ['VMO', speed(v.vmo)], ['MMO', v.mmo.toFixed(2)]]);
}

// TEST 36 is north-up. These metre offsets follow the local scenery in airfield.js.
// Widen the painted lines at small scales without moving the taxiway or exits.
function airportPlan(g, rw, x, top, bottom, scale) {
  const z = (station) => bottom + (station - rw.z) * scale;
  if (rw.airport === 'TEST' && rw.ident === '36' && scale > .028) {
    const taxi = x + 162 * scale;
    rect(g, x + 212 * scale, z(-2310), 410 * scale, 2800 * scale, '#455863');
    rect(g, x + 410 * scale, z(-1848), 92 * scale, 1932 * scale, '#91a2ab');
    if (scale > .07) {
      for (let i = 0; i < 28; i++) {
        const y = z(410 - i * 68);
        rule(g, x + 373 * scale, y, x + 410 * scale, y, '#9aabb0', 3);
      }
    }
    for (const [color, width] of [['#768791', Math.max(4, 32 * scale)], [yellow, 1.5]]) {
      rule(g, taxi, z(-3970), taxi, z(230), color, width);
      for (let i = 0; i < 6; i++) {
        const y = z(52 - i * 753);
        rule(g, x, y, taxi, y, color, width);
      }
    }
    const edge = x + 622 * scale, y = z(-910);
    rule(g, edge, y, edge + 36, y, grey, 2);
    label(g, 'APRON', edge + 45, y + 8, 23, white, 'left');
  }
  const width = Math.max(7, rw.width * scale);
  rule(g, x, top, x, bottom, white, width + 5);
  rule(g, x, top, x, bottom, black, width);
  g.setLineDash([9, 8]);
  rule(g, x, top, x, bottom, white, 2);
  g.setLineDash([]);
  for (const [id, y, d] of [[rw.opposite, top, 1], [rw.ident, bottom, -1]]) {
    rule(g, x - width / 2, y, x + width / 2, y, white, 5);
    if (bottom - top > 80) {
      rule(g, x - 42, y, x - 12, y, white, 2);
      if (id) label(g, id, x - 70, y + 10, 29);
      rule(g, x - 9, y + d * 9, x + 9, y + d * 9, white, 3);
    }
  }
}

function chart(g, s, rw) {
  if (!rw) return label(g, 'NO RUNWAY DATA', 600, 375, 32, amber);
  tabs(g, s, 'OIS   /   ' + rw.airport + '     AIRPORT', 2);
  // Runway up. Project position, motion, heading and north into the same frame.
  const { lateral: dx, distThreshold } = approachGeometry(rw, s.x, s.z);
  const x = 358, dz = distThreshold - rw.displaced;
  const span = Math.max(rw.length, rw.length + dz, -dz);
  const scale = 456 / Math.max(span, 1.6 * Math.abs(dx));
  const top = 373 - span * scale / 2 + Math.max(0, -rw.length - dz) * scale;
  const bottom = top + rw.length * scale;
  const px = x + dx * scale, py = bottom + dz * scale;
  const km = 2 ** Math.ceil(Math.log2(80 / (1000 * scale))), step = km * 1000 * scale;
  g.save();
  g.beginPath();
  g.rect(16, 88, 732, 576);
  g.clip();
  rect(g, 16, 88, 732, 576, '#172e36');
  for (let i = -4; i <= 4; i++) rule(g, x + i * step, 88, x + i * step, 664, '#2a444b', 2);
  for (let y = bottom + Math.ceil((88 - bottom) / step) * step; y < 664; y += step) {
    rule(g, 16, y, 748, y, '#2a444b', 2);
  }
  stroke(g, '#45616a', 2);
  for (let i = 1; i <= 3; i++) {
    circle(g, x, bottom, step * i);
    g.stroke();
  }
  g.setLineDash([13, 8]);
  rule(g, x, 88, x, 664, cyan, 2);
  g.setLineDash([]);
  airportPlan(g, rw, x, top, bottom, scale);

  // North pointer and a scale bar spanning exactly one grid interval.
  label(g, 'N', 89, 136, 26);
  g.save();
  g.translate(89, 177);
  g.rotate(-rw.course);
  poly(g, [0, -31, 17, 31, 0, 17, -17, 31]);
  g.fillStyle = white;
  g.fill();
  rule(g, 0, -21, 0, 16, black, 3);
  g.restore();
  rect(g, 709 - step, 142, step, 8, white);
  rect(g, 709 - step, 142, step / 2, 8, grey);
  label(g, km + ' KM', 709 - step / 2, 131, 22);
  if (s.gs > 2) rule(g, px, py, px + 30 * (-rw.dz * s.vx + rw.dx * s.vz) * scale,
    py - 30 * (rw.dx * s.vx + rw.dz * s.vz) * scale, magenta, 4);
  g.translate(px, py);
  g.rotate(s.hdg * DEG - rw.course);
  poly(g, [0, -35, 5, -24, 5, -8, 34, 8, 34, 14, 5, 7, 4, 24, 13, 30, 13, 34,
    0, 31, -13, 34, -13, 30, -4, 24, -5, 7, -34, 14, -34, 8, -5, -8, -5, -24]);
  stroke(g, black, 4);
  g.stroke();
  g.fillStyle = magenta;
  g.fill();
  g.restore();

  rect(g, 764, 88, 420, 576, '#101e28');
  label(g, rw.opposite ? rw.airport + '  ' + rw.opposite + ' / ' + rw.ident : rw.name, 974, 144, 31);
  label(g, Math.round(rw.length) + ' × ' + Math.round(rw.width) + ' M', 974, 195, 31);
  label(g, 'ELEV ' + Math.round(rw.elevation * FT) + ' FT', 974, 241, 27, cyan);
  rule(g, 790, 266, 1158, 266);
  label(g, 'THR ' + rw.ident, 794, 316, 26, white, 'left');
  label(g, (Math.hypot(dx, distThreshold) / NM).toFixed(2) + ' NM', 1153, 316, 33, green, 'right');
  label(g, 'OFFSET', 794, 374, 26, white, 'left');
  const offset = Math.round(Math.abs(dx));
  const side = offset ? (dx > 0 ? 'R ' : 'L ') : '';
  label(g, side + (offset < 10000 ? offset + ' M' : (offset / 1000).toFixed(1) + ' KM'), 1153, 374, 31, green, 'right');
  rule(g, 790, 406, 1158, 406);
  label(g, 'HDG ' + pad(Math.round(s.geographicHdg ?? s.hdg) % 360, 3) + '°', 974, 462, 32, green);
  label(g, 'TRK ' + pad(s.track, 3) + '°', 974, 516, 32, green);
  label(g, 'GS ' + Math.round(s.gs) + ' KT', 974, 570, 32, green);
  label(g, 'VECTOR   30 S', 974, 631, 24, magenta);
}

function data(g, s) {
  tabs(g, s, 'OIS   /   FLIGHT DATA', 3);
  label(g, 'WEIGHT   /   FUEL', 300, 124, 29, cyan);
  label(g, 'CONFIGURATION', 900, 124, 29, cyan);
  fields(g, 0, [['GW KG', Math.round(s.mass)], ['ZFW KG', Math.round(s.mass - s.fuel)], ['FOB KG', Math.round(s.fuel)],
    ['FF KG/H', Math.round(s.engines[0].ff + s.engines[1].ff)], ['VR KT', Math.round(s.vsp.vr)], ['VAPP KT', Math.round(s.vsp.vapp)]]);
  fields(g, 600, [['GEAR', s.gearDown ? 'DOWN' : s.gearUp ? 'UP' : 'TRANSIT'], ['FLAPS', s.flapsLabel],
    ['SLATS', Math.round(100 * s.slats) + '%'], ['SPLR', Math.round(100 * s.spoilers) + '%'],
    ['PARK BRK', s.parkingBrake ? 'ON' : 'OFF'], ['AP', s.ap.on ? s.ap.mode : 'OFF']]);
}

function fcu(g, s) {
  const a = s.ap;
  for (const [x, key, value] of [[118, 'SPD', a.hasSpd ? pad(a.spd, 3) : '---'],
    [369, 'HDG', a.hasHdg ? pad(a.hdgMag, 3) : '---'], [831, 'ALT', pad(a.alt, 5)], [1082, 'V/S', '----']]) {
    label(g, key, x, 31, 27);
    label(g, value, x, 89, 58, '#fff5cf');
  }
  label(g, a.on ? 'AP 1' : 'FD', 600, 61, 33, a.on ? green : yellow);
}

export const pages = {
  'a350.capt': [(g, s, rw, plan) => efis(g, s, rw, false, plan), 30],
  'a350.fo': [(g, s, rw, plan) => efis(g, s, rw, true, plan), 30],
  'a350.ecam': [ecam, 10], 'a350.mfd': [mfd, 4], 'a350.chart': [chart, 5], 'a350.data': [data, 4],
  'a350.isis': [standby, 30, 400, 400], 'a350.fcu': [fcu, 10, 1200, 105],
};

const tabsByType = ['a350.mfd', 'a350.perf', 'a350.chart', 'a350.data'];
const selectable = { ...pages, 'a350.perf': [performancePage, 4] };

export function bindDisplays(screens, types, flight, world, registration = 'TC-IRF') {
  loadAvionicsFonts();
  const ends = runwayEnds(world.runways);
  const state = createFlightState(), runway = { ...ends[0], opposite: ends[1].ident };
  state.registration = registration;
  const touch = new Map();
  const panels = Object.entries(types).map(([name, type]) => {
    const [, , w = 1200, h = 750] = pages[type];
    const canvas = makeCanvas(w, h), texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    let draw, hz;
    function select(id) {
      [draw, hz] = selectable[id];
      texture.name = id;
    }
    select(type);
    const rec = new CanvasRecorder(uploadContext(canvas, { alpha: false }));
    const mesh = screens[name];
    mesh.material = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false });
    let next = 0, seen = 0;
    mesh.onBeforeRender = () => { seen = performance.now(); };
    if (tabsByType.includes(type)) touch.set(mesh, select);
    return (now, force) => {
      if (state.newFlight) select(type);
      if (!force && (now < next || now - seen > 300)) return;
      next = now + 1000 / hz - 2;
      rec.begin(fontVersion());
      rect(rec.ctx, 0, 0, w, h, black);
      draw(rec.ctx, state, runway);
      if (rec.end()) texture.needsUpdate = true;
    };
  });
  function update(dt, force = false) {
    readFlight(state, flight, world, dt);
    const now = performance.now();
    for (const render of panels) render(now, force);
  }
  function tap(camera, point) {
    // The tab bar occupies the bottom 69 of 750 pixels. Hit-test on release
    // only. A lever between the eye and the glass must block the tap.
    const ray = new THREE.Raycaster();
    ray.setFromCamera(point, camera);
    const hit = ray.intersectObject(screens.screen_mfd.parent, true)[0];
    if (!touch.has(hit?.object) || hit.uv.y > 69 / 750) return;
    touch.get(hit.object)(tabsByType[Math.min(3, Math.floor(hit.uv.x * 4))]);
    update(0, true);
  }
  return { update, tap };
}
