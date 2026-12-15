// Original civil instruments for the airshow aircraft. One live texture across
// the panoramic panel, plus the transparent flight symbology on the combiner.
import { DEG, NM, clamp, circle, font, line, pad, poly, stroke, text, wrap360 } from './core.js';
import { MapView, nearestAirport } from './nav.js';
import { NormalBlending } from 'three';

const base = '#030910', shelf = '#0f2130', grid = '#2d566a', white = '#eef9ff';
const cyan = '#54d6ff', mint = '#65f9c8', amber = '#ffca60', lilac = '#f985ff';
const center = 'center', right = 'right', glass = '#73ffc6', outline = '#07272cb8', caution = '#ff703e';

function box(g, x, y, w, h, color) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}

function label(g, value, x, y, size = 21, color = white, align = center) {
  if (color === glass) {
    g.save();
    stroke(g, outline, 11);
    g.textAlign = align;
    g.font = font(size);
    g.strokeText(String(value), x, y);
    g.restore();
  }
  text(g, String(value), x, y, color, align, font(size));
}

function clip(g, x, y, w, h) {
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
}

function heading(g, cx, cy, heading, color, window) {
  const hud = color === glass;
  stroke(g, color, hud ? 6 : 3);
  const centerDeg = Math.round(heading / 5) * 5;
  for (let i = -5; i <= 5; i++) {
    const angle = centerDeg + i * 5;
    const x = cx + (angle - heading) * (hud ? 15 : 9);
    const big = !(angle % 10);
    if (Math.abs(x - cx) < (hud ? 120 : 65) || Math.abs(x - cx) > (hud ? 336 : 238)) continue;
    line(g, x, cy - 3, x, cy - (big ? 15 : 10));
    if (big) label(g, pad(wrap360(angle) / 10, 2), x, cy - 20, hud ? 50 : 24, color);
  }
  const dx = hud ? 78 : 44, dy = hud ? 82 : 43;
  if (hud) box(g, cx - dx, cy - dy, 2 * dx, dy, '#0718247d');
  g.strokeRect(cx - dx, cy - dy, 2 * dx, dy - 1);
  label(g, pad(Math.round(heading) % 360, 3), cx, cy - (hud ? 16 : 10), hud ? 67 : 33, window);
}

function horizon(g, s, cyanLine, ppd, withFill) {
  g.save();
  g.rotate(-s.roll * DEG);
  g.translate(0, s.pitch * ppd);
  if (withFill) {
    box(g, -400, -1300, 800, 1300, '#106aa6');
    box(g, -400, 0, 800, 1300, '#734c34');
    box(g, -400, 0, 800, 39, '#996843');
    box(g, -400, -40, 800, 40, '#247eb1');
  }
  stroke(g, cyanLine, withFill ? 3 : cyanLine === outline ? 13 : 6);
  const first = Math.floor(s.pitch / 5);
  for (let i = first - 5; i <= first + 5; i++) {
    const degree = i * 5;
    if (Math.abs(degree) > 90) continue;
    const y = -degree * ppd;
    const d = !degree ? 400 : i % 2 ? 53 : 88;
    line(g, -d, y, -21, y);
    line(g, 21, y, d, y);
    if (degree && i % 2 === 0 && cyanLine !== outline) {
      label(g, Math.abs(degree), -113, y + 7, withFill ? 22 : 31, cyanLine);
      label(g, Math.abs(degree), 113, y + 7, withFill ? 22 : 31, cyanLine);
    }
  }
  g.restore();
}

function tape(g, value, step, speed, compact) {
  const edge = speed ? 469 : 773;
  const side = speed ? -1 : 1;
  const left = speed ? 372 : 773;
  const w = speed ? 97 : 116;
  box(g, left, 69, w, 354, '#04101bce');
  stroke(g, white, 3);
  const origin = Math.round(value / step);
  for (let i = origin - 5; i <= origin + 5; ++i) {
    const y = 246 - (i - value / step) * 35;
    if (y < (compact ? 86 : 112) || y > 397 || (speed && i < 0)) continue;
    line(g, edge, y, edge + side * (i % 2 ? 10 : 17), y);
    if (i % 2 === 0 && Math.abs(y - 246) > 37) label(g, i * step, edge + side * 24, y + 8, 25, white, speed ? right : 'left');
  }
  box(g, left, 220, w, 52, base);
  stroke(g, mint, 3);
  g.strokeRect(left + 1, 220, w - 2, 52);
  const size = !speed && Math.abs(value) >= 9999.5 ? 34 : 40;
  label(g, Math.round(value), left + w / 2, 260, size, mint);
  if (!compact) label(g, speed ? 'KT' : 'FT', left + w / 2, 92, 22, cyan);
}

function primary(g, s, compact) {
  g.save();
  clip(g, 372, 57, 517, 369);
  g.translate(621, 246);
  horizon(g, s, white, 7.4, true);
  stroke(g, white, 3);
  for (let a = -60; a <= 60; a += 10) {
    g.save();
    g.rotate(a * DEG);
    line(g, 0, -153, 0, -153 + (a % 30 ? 7 : 13));
    g.restore();
  }
  const bank = clamp(-s.roll, -70, 70) * DEG;
  g.save();
  g.rotate(bank);
  g.fillStyle = amber;
  poly(g, [-8, -123, 0, -139, 8, -123]);
  g.fill();
  g.restore();
  stroke(g, '#111923', 13);
  for (let i = 0; i < 2; ++i) {
    poly(g, [-128, 0, -61, 0, -54, 12, -28, 12], false); g.stroke();
    poly(g, [128, 0, 61, 0, 54, 12, 28, 12], false); g.stroke();
    stroke(g, amber, 6);
  }
  box(g, -6, -5, 12, 10, amber);
  g.restore();
  tape(g, s.ias, 10, true, compact);
  tape(g, s.alt, 100, false, compact);
  heading(g, 625, 47, s.hdg, white, mint);
  const alert = s.warn.stall ? 'STALL' : s.warn.overspeed ? 'HIZ' : s.warn.gear ? 'TAKIM' : '';
  if (alert) {
    box(g, 550, 123, 142, 35, '#b82d23');
    label(g, alert, 621, 150, 23);
  }
  const climb = Math.round(s.vs / 10) * 10;
  label(g, 'M ' + s.mach.toFixed(2), 430, 464, 24, mint);
  label(g, 'AGL ' + Math.round(s.agl), 612, 464, 24, white);
  label(g, 'VS ' + (climb > 0 ? '+' : '') + climb, 806, 464, 24, cyan);
}

function chart(g, s, nav, map) {
  const cx = 178, cy = 247;
  const ap = nearestAirport(nav, s.x, s.z);
  const scale = s.onGround ? 3 : s.agl < 5000 ? 20 : 60;
  map.set(cx, cy, s.x, s.z, s.hdg, 142 / (scale * NM));
  stroke(g, grid, 3);
  for (const r of [71, 142]) { circle(g, cx, cy, r); g.stroke(); }
  g.save();
  g.translate(cx, cy);
  g.rotate(-s.hdg * DEG);
  for (let i = 0; i < 36; ++i) {
    stroke(g, i % 9 ? '#91b8c6' : white, i % 9 ? 3 : 5);
    line(g, 0, -142, 0, i % 3 ? -134 : -129);
    if (!(i % 9)) label(g, 'NESW'[i / 9], 0, -148, 22, cyan);
    g.rotate(10 * DEG);
  }
  g.restore();
  g.save();
  circle(g, cx, cy, 131);
  g.clip();
  for (const airport of nav.airports) {
    map.project(airport.x, airport.z);
    const x = map.px, y = map.py;
    if (Math.hypot(x - cx, y - cy) > 155) continue;
    stroke(g, cyan, 3);
    if (s.onGround) {
      for (const rw of airport.runways) {
        map.project(rw.x0, rw.z0);
        const ax = map.px, ay = map.py;
        map.project(rw.x1, rw.z1);
        line(g, ax, ay, map.px, map.py);
      }
    } else {
      const d = Math.hypot(x - cx, y - cy);
      if (d > 123 || d < 24) continue;
      circle(g, x, y, 6); g.stroke();
      const k = Math.min(1, 91 / d);
      label(g, airport.icao, cx + (x - cx) * k, cy + (y - cy) * k + (y < cy ? 20 : -9), 18, cyan);
    }
  }
  if (s.route) {
    stroke(g, lilac, 3);
    g.beginPath();
    g.moveTo(cx, cy);
    const points = s.route.waypoints;
    for (let i = s.route.active; i < points.length; i++) {
      map.project(points[i].x, points[i].z);
      g.lineTo(map.px, map.py);
    }
    g.stroke();
  }
  g.fillStyle = white;
  poly(g, [cx, cy - 20, cx + 5, cy - 3, cx + 20, cy + 5, cx + 20, cy + 8, cx + 4, cy + 4,
    cx + 1, cy + 17, cx - 1, cy + 17, cx - 4, cy + 4, cx - 20, cy + 8, cx - 20, cy + 5, cx - 5, cy - 3]);
  g.fill();
  g.restore();
  label(g, 'NAV', 20, 36, 23, cyan, 'left');
  label(g, scale + ' NM', 335, 36, 23, white, right);
  label(g, ap?.icao || '—', 20, 464, 25, mint, 'left');
  label(g, 'GS ' + Math.round(s.gs) + ' KT', 335, 464, 22, white, right);
}

function systems(g, s, compact) {
  const capacity = s.spec?.mass?.fuelCapacity || 0;
  const count = s.engineCount > 1 ? 2 : 1;
  label(g, 'N1', 925, 36, 22, cyan, 'left');
  label(g, s.onGround ? 'YER' : 'UÇUŞ', 1224, 36, 22, mint, right);
  for (let i = 0; i < count; i++) {
    const x = count === 1 ? 1075 : 994 + i * 159;
    const rpm = s.engines[i]?.n1 ?? 0;
    const theta = 2.22 + clamp(rpm / 100, 0, 1) * 4.98;
    const radius = count === 1 ? 78 : 62;
    stroke(g, grid, 14);
    g.beginPath(); g.arc(x, 149, radius, 2.22, 7.2); g.stroke();
    stroke(g, rpm > 100 ? caution : mint, 14);
    g.beginPath(); g.arc(x, 149, radius, 2.22, theta); g.stroke();
    label(g, rpm.toFixed(0) + '%', x, 162, count === 1 ? 39 : 33);
    if (!compact) label(g, count === 1 ? 'MOTOR' : 'MOT ' + (i + 1), x, 219, 21, cyan);
  }
  label(g, 'YAKIT', 925, 266, 25, cyan, 'left');
  label(g, Math.round(s.fuel) + ' KG', 1224, 266, 27, s.warn.lowFuel ? caution : white, right);
  box(g, 925, 282, 299, 11, grid);
  if (capacity) box(g, 925, 282, 299 * clamp(s.fuel / capacity, 0, 1), 11, s.warn.lowFuel ? caution : mint);
  label(g, 'GAZ', 925, 337, 25, cyan, 'left');
  label(g, Math.round(s.throttle * 100) + '%', 1224, 337, 27, white, right);
  box(g, 925, 352, 299, 11, grid);
  box(g, 925, 352, 299 * s.throttle, 11, cyan);
  label(g, s.gearDown ? 'TAKIM AÇIK' : s.gearUp ? 'TAKIM KAPALI' : 'TAKIM HAREKETTE', 1074, 406, 25, s.gearTransit ? amber : mint);
  label(g, 'FLAP  ' + Math.round(s.flaps * 100) + '%', 1074, 464, 25);
}

function createWide(env) {
  const map = new MapView();
  const compact = env.w <= 720;
  return (g, s, ctx) => {
    box(g, 0, 0, 1250, 500, base);
    box(g, 0, 0, 1250, 51, shelf);
    box(g, 0, 430, 1250, 70, shelf);
    box(g, 357, 0, 3, 500, grid);
    box(g, 900, 0, 3, 500, grid);
    chart(g, s, ctx.nav, map);
    primary(g, s, compact);
    systems(g, s, compact);
  };
}

function createGlass(env) {
  const cx = env.vw * .5, cy = env.vh * (env.opts.boresight ?? .42);
  const color = glass;
  const ppd = env.vh / (env.opts.fovDeg || 22);
  // Fit the digits to the calibrated pane. Leave a clear window between the
  // dark backplates so the horizon is legible over land, cloud and water.
  const k = Math.min(1, env.vw / 1110), left = 117 * k, right = env.vw - 154 * k;
  const span = Math.min(276, cx - 318 * k);
  return (g, s) => {
    g.save();
    clip(g, cx - span, 155, span * 2, 575);
    g.translate(cx, cy);
    horizon(g, s, outline, ppd, false);
    horizon(g, s, color, ppd, false);
    poly(g, [-110, 0, -46, 0, 0, 23, 46, 0, 110, 0], false);
    stroke(g, outline, 18); g.stroke();
    stroke(g, color, 8); g.stroke();
    g.restore();
    heading(g, cx, 119, s.hdg, color, color);
    box(g, left - 103 * k, 311, 206 * k, 104, '#07182470');
    box(g, right - 140 * k, 311, 280 * k, 104, '#07182470');
    label(g, Math.round(s.ias), left, 389, (s.ias < 999.5 ? 87 : 74) * k, color);
    label(g, Math.round(s.alt), right, 389, 83 * k, color);
    label(g, 'KT', left, 470, 49 * k, color);
    label(g, 'FT', right, 470, 49 * k, color);
    label(g, 'AGL  ' + Math.round(s.agl), cx, 900, 62 * k, color);
  };
}

export const AIRSHOW = {
  'airshow.wide': { vw: 1250, vh: 500, size: 1250, create: createWide },
  'airshow.hud': { vw: 1100, vh: 1000, size: 768, transparent: true, blending: NormalBlending, create: createGlass },
};
