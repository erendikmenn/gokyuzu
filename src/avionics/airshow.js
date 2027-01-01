// Original civil instruments for the airshow aircraft. One live texture across
// the panoramic panel, plus the transparent flight symbology on the combiner.
import { DEG, NM, clamp, circle, font, line, pad, poly, stroke, text, wrap360, nightOf, nightVeil } from './core.js';
import { storesPage } from '../aircraft/display-options.js';
import { drawReturnBug, returnCue } from './return-cue.js';
import { LocalRelief, MapView, nearestAirport } from './nav.js';
import { NormalBlending } from 'three';
import { $t } from '../i18n/index.js';

const base = '#080e19', shelf = '#111a2c', grid = '#385064', white = '#eff4f7';
const cyan = '#79e8fc', mint = '#86f89d', amber = '#ffce70', lilac = '#ff8cf5';
const center = 'center', right = 'right', glass = '#89ff9d', outline = '#132c20c4', caution = '#ff7141';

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

function horizon(g, s, cyanLine, ppd, withFill, world) {
  g.save();
  g.rotate(-s.roll * DEG);
  g.translate(0, s.pitch * ppd);
  if (withFill) {
    box(g, -400, -1300, 800, 1300, '#152b47');
    box(g, -400, 0, 800, 1300, '#342e30');
    box(g, -400, -67, 800, 67, '#1b3757');
    box(g, -400, 0, 800, 67, '#423a39');
    box(g, -400, -23, 800, 23, '#244568');
    box(g, -400, 0, 800, 23, '#564a43');
    nightVeil(g, world, .2, -400, -1300, 800, 2600);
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
  box(g, left, 56, w, 368, '#07111fe8');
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
  const size = !speed && Math.abs(value) >= 9999.5 ? 32 : 40;
  label(g, Math.round(value), left + w / 2, 260, size, mint);
  if (!compact) label(g, speed ? 'KT' : 'FT', left + w / 2, 86, 19, cyan);
}

function primary(g, s, compact, world) {
  g.save();
  clip(g, 372, 57, 517, 369);
  g.translate(621, 246);
  horizon(g, s, white, 7.4, true, world);
  stroke(g, '#b3d9ee', 1.5);
  for (let x = -16; x <= 16; x += 8) line(g, x, 157, x, x % 16 ? 165 : 169);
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
  const alert = s.warn.stall ? 'STALL' : s.warn.overspeed ? $t('HIZ') : s.warn.gear ? $t('TAKIM') : '';
  if (alert) {
    box(g, 550, 123, 142, 35, '#b82d23');
    label(g, alert, 621, 150, 23);
  }
  const climb = Math.round(s.vs / 10) * 10;
  label(g, 'M ' + s.mach.toFixed(2), 430, 464, 24, mint);
  label(g, 'AGL ' + Math.round(s.agl), 612, 464, 24, white);
  label(g, 'VS ' + (climb > 0 ? '+' : '') + climb, 806, 464, 24, cyan);
}

function chart(g, s, nav, map, relief, compact) {
  const cx = 178, cy = 247;
  const ap = nearestAirport(nav, s.x, s.z);
  const scale = s.onGround ? 3 : s.agl < 5000 ? 12 : 40;
  map.set(cx, cy, s.x, s.z, s.hdg, 142 / (scale * NM));
  g.save();
  clip(g, 4, 56, 349, 370);
  if (relief?.shown) {
    g.save();
    map.apply(g);
    relief.draw(g);
    g.restore();
    box(g, 4, 56, 349, 370, '#04172b36');
  }
  stroke(g, '#93abc34d', 1.5);
  for (let i = -2; i <= 2; i++) {
    line(g, cx + 73*i, 56, cx + 73*i, 425);
    line(g, 4, cy + 73*i, 353, cy + 73*i);
  }
  stroke(g, '#a4c6cf99', 2);
  for (const r of [71, 142]) { circle(g, cx, cy, r); g.stroke(); }
  g.save();
  g.translate(cx, cy);
  g.rotate(-s.hdg * DEG);
  for (let i = 0; i < 36; ++i) {
    stroke(g, i % 9 ? '#91b8c6' : white, i % 9 ? 3 : 5);
    line(g, 0, -142, 0, i % 3 ? -134 : -129);
    if (!(i % 9)) label(g, 'NESW'[i / 9], 0, -149, 21, cyan);
    g.rotate(10 * DEG);
  }
  g.restore();
  stroke(g, mint, 2.2);
  const drift = s.drift * DEG;
  line(g, cx, cy, cx + 133 * Math.sin(drift), cy - 133 * Math.cos(drift));
  for (const airport of nav.airports) {
    map.project(airport.x, airport.z);
    const x = map.px, y = map.py;
    if (Math.hypot(x - cx, y - cy) > 200) continue;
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
      if (d < 21) continue;
      circle(g, x, y, 6); g.stroke();
      const tx = clamp(x, 35, 322), ty = clamp(y + (y < cy ? 23 : -12), 85, 393);
      box(g, tx-29, ty-17, 58, 21, '#051426c7');
      label(g, airport.icao, tx, ty, 17, white);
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
  label(g, $t('HARİTA'), 20, 36, 23, cyan, 'left');
  if (!compact) label(g, 'TRK ' + pad(Math.round(s.track)%360,3), 185, 34, 18);
  label(g, scale + ' NM', 335, 36, 23, white, right);
  label(g, ap?.icao || '—', 20, 464, 25, mint, 'left');
  label(g, 'GS ' + Math.round(s.gs) + ' KT', 335, 464, 22, white, right);
}

// A paired vertical strip for the twin-engine panel and a large dial on
// the single-engine one. All readings come from the same civil flight state.
/** In place of the engines (F6): what is carried, station by station from the left wing to the right one. The fuel stays in sight. */
function stores(g, s) {
  const { list, mass } = s.spec.load;
  label(g, $t('YÜK') + (s.spec.load.unlimited ? ' ∞' : ''), 918, 35, 21, cyan, 'left');
  label(g, Math.round(mass / 10) * 10 + ' KG', 1230, 36, 23, mint, right);
  const step = Math.min(38, 350 / list.length);
  list.forEach((e, i) => {
    const y = 88 + i * step;
    label(g, e.station, 922, y, 21, cyan, 'left');
    label(g, e.name, 1000, y, 23, white, 'left');
    label(g, (e.bay ? $t('İÇ', 'bay') + '  ' : '') + (e.count || 1), 1228, y, 21, mint, right);
  });
  label(g, Math.round(s.fuel) + ' KG', 1228, 464, 26, s.warn.lowFuel ? caution : white, right);
  label(g, $t('YAKIT'), 922, 464, 22, cyan, 'left');
}

function systems(g, s, compact) {
  if (storesPage.on && s.spec?.load?.list?.length) { stores(g, s); return; }
  const capacity = s.spec?.mass?.fuelCapacity || 0;
  const twin = s.engineCount > 1;
  const fuel = Math.round(s.fuel), throttle = Math.round(s.throttle * 100);
  const gear = s.gearDown ? $t('TAKIM AÇIK') : s.gearUp ? $t('TAKIM KAPALI') : $t('TAKIM HAREKETTE');
  const flying = s.onGround ? $t('YER') : $t('UÇUŞ');
  label(g, compact ? $t('MOT') : twin ? $t('MOTORLAR') : $t('MOTOR'), 918, 35, 21, cyan, 'left');
  if (twin && !compact) label(g, '01  02', 1105, 35, 17);
  label(g, flying, 1230, 36, 23, mint, right);
  if (twin) {
    label(g, 'N1', 1075, 104, 25, cyan);
    label(g, $t('GAZ', 'short'), 1075, 199, 17, white);
    label(g, throttle + '%', 1075, 231, 26, mint);
    for (let i = 0; i < 2; i++) {
      const e = s.engines[i], x = i ? 1179 : 970;
      const rpm = e.n1;
      const color = rpm > 100 || !e.running ? caution : mint;
      box(g, x-44, 65, 88, 39, '#101b28');
      stroke(g, grid, 1.7); g.strokeRect(x-44, 65, 88, 39);
      label(g, rpm.toFixed(0) + '%', x, 95, compact ? 32 : 29, color);
      const h = Math.round(128 * clamp(rpm / 100, 0, 1));
      box(g, x-12, 118, 24, 128, shelf);
      box(g, x-12, 246-h, 24, h, color);
      stroke(g, white, 2);
      for (let j = 0; j <= 10; j++) {
        const y = 246 - j*12.8, k = j%5 ? 5 : 12;
        line(g, x-17, y, x-17-k, y);
        line(g, x+17, y, x+17+k, y);
      }
      box(g, x-16, 116, 32, 4, amber);
      box(g, x-16, 244-h, 32, 4, white);
      if (!compact) {
        label(g, $t('MOT ') + (i+1), x, 273, 18, cyan);
        label(g, Math.round(e.ff), x, 302, 23);
      }
    }
    if (!compact) label(g, 'KG/H', 1075, 300, 16, cyan);
  } else {
    const rpm = s.engines[0]?.n1 ?? 0;
    const theta = 2.22 + clamp(rpm / 100, 0, 1) * 4.98;
    stroke(g, grid, 11);
    g.beginPath(); g.arc(1006, 171, 70, 2.22, 7.2); g.stroke();
    stroke(g, rpm > 100 ? caution : mint, 11);
    g.beginPath(); g.arc(1006, 171, 70, 2.22, theta); g.stroke();
    label(g, 'N1', 1006, 153, 20, cyan);
    label(g, rpm.toFixed(0) + '%', 1006, 195, 34);
    label(g, $t('GAZ', 'short'), 1165, 140, 22, cyan);
    label(g, throttle + '%', 1165, 184, 32, mint);
    if (!compact) label(g, Math.round(s.engines[0]?.ff || 0) + ' KG/H', 1075, 281, 22);
  }
  const y = compact ? 297 : 342;
  stroke(g, grid, 1.6);
  line(g, 919, y-29, 1231, y-29);
  label(g, $t('YAKIT'), 922, y, 22, cyan, 'left');
  label(g, fuel + ' KG', 1230, y, 26, s.warn.lowFuel ? caution : white, right);
  box(g, 925, y+11, 301, 10, grid);
  if (capacity) box(g, 925, y+11, 301*clamp(s.fuel/capacity, 0, 1), 10, s.warn.lowFuel ? caution : mint);
  if (compact) label(g, 'FLAP ' + Math.round(s.flaps * 100) + '%', 1074, 366, 22);
  label(g, gear, 1074, 403, 22, s.gearTransit ? amber : mint);
  label(g, compact ? (twin ? 'KAAN' : 'F-35A') : 'FLAP  ' + Math.round(s.flaps * 100) + '%', 922, 464, 22, cyan, 'left');
  label(g, s.g.toFixed(1)+' G', 1228, 464, 23, white, right);
}

function createWide(env) {
  const map = new MapView();
  const compact = env.w <= 720;
  // Build the terrain inset incrementally from the already loaded world.
  // LocalRelief double-buffers so a partially painted map is never displayed.
  let relief, world;
  return (g, s, ctx) => {
    if (world !== ctx.world) {
      world = ctx.world;
      relief = world?.getGroundHeight ? new LocalRelief(compact ? 112 : 176, nightOf(world) ? 'night' : 'dark') : null;
    }
    if (relief) {
      const radius = s.onGround ? 3 : s.agl < 5000 ? 12 : 40;
      relief.update(world, s.x, s.z, radius*NM*2.98, compact ? .11 : .2);
    }
    box(g, 0, 0, 1250, 500, base);
    box(g, 0, 0, 1250, 51, shelf);
    box(g, 0, 430, 1250, 70, shelf);
    box(g, 357, 0, 3, 500, grid);
    box(g, 900, 0, 3, 500, grid);
    chart(g, s, ctx.nav, map, relief, compact);
    primary(g, s, compact, world);
    systems(g, s, compact);
    for (const x of [5, 365, 907]) {
      const w = x === 365 ? 530 : x === 907 ? 338 : 346;
      stroke(g, '#537184', 1.5);
      g.strokeRect(x, 4, w, 488);
      box(g, x+3, 486, w-6, 3, grid);
      box(g, x+3, 486, w*.21, 3, cyan);
    }
  };
}

// The symbols are light from far away: the pane goes wherever the pilot's head goes, so looking around,
// a pull or a shake never takes the horizon line off the horizon. At rest again after each draw.
function collimate(mesh, eye) {
  if (!mesh?.isMesh || !eye || mesh.userData.collimated) return;
  const rest = mesh.position.clone(), { onBeforeRender, onAfterRender } = mesh;
  mesh.userData.collimated = true;
  mesh.onBeforeRender = function (...a) { this.position.add(eye); this.updateMatrixWorld(); onBeforeRender?.apply(this, a); };
  mesh.onAfterRender = function (...a) { onAfterRender?.apply(this, a); this.position.copy(rest); this.updateMatrixWorld(); };
}

function createGlass(env) {
  collimate(env.opts.mesh, env.opts.eyeOffset);
  const cx = env.vw * .5, cy = env.vh * (env.opts.boresight ?? .42);
  const ppd = env.vh / (env.opts.fovDeg || 22);
  const k = Math.min(1, env.vw / 1340);
  const left = 165*k, right = env.vw - 202*k;
  const span = Math.min(312, Math.max(120, cx - 416*k));
  // A thin green outline and its soft shadow stay legible over both clouds
  // and terrain. Empty space in the centre belongs to the view outside.
  const scale = (g, value, x, side, step, title) => {
    const w = (side > 0 ? 119 : 164)*k;
    const y = cy - 34;
    for (const color of [outline,glass]) {
      stroke(g, color, color === outline ? 14 : 5);
      const tick = x+side*(w+26*k);
      for (let j=-4; j<=4; j++) {
        const i = Math.round(value / step)+j;
        const yo = y + (value / step-i)*50;
        if (Math.abs(yo-y)<73 || i<0) continue;
        line(g, tick, yo, tick + side*(i%2 ? 16 : 31)*k, yo);
      }
      poly(g,[x-w,y-52,x+w,y-52,x+w,y+52,x-w,y+52]);
      g.stroke();
      poly(g,[tick,y-21,tick+side*28*k,y,tick,y+21],false);
      g.stroke();
    }
    box(g,x-w+3,y-49,2*w-6,98,'#0a302642');
    const size = Math.abs(value)>=9999.5 ? 76 : 85;
    label(g, Math.round(value), x, y+28, size*k, glass);
    label(g, title, x, y+118, 49*k, glass);
  };
  return (g, s, ctx) => {
    g.save();
    clip(g, cx-span, 155, span*2, 579);
    g.translate(cx,cy);
    horizon(g, s, outline, ppd, false);
    horizon(g, s, glass, ppd, false);
    for (const color of [outline,glass]) {
      stroke(g,color,color === outline ? 17 : 7);
      poly(g,[-111,0,-50,0,-23,24,0,5,23,24,50,0,111,0],false); g.stroke();
    }
    g.restore();
    heading(g,cx,125,s.hdg,glass,glass);
    const rtb = returnCue(ctx?.flight);
    if (rtb) {
      for (const color of [outline,glass]) {
        stroke(g,color,color === outline ? 16 : 8);
        drawReturnBug(g,rtb.turn,cx,153,15,315,18);
      }
      label(g,rtb.target ? 'RWY ' + rtb.target.ident : 'RTB ' + rtb.base.icao,cx,220,44,glass);
    }
    scale(g,s.ias,left,1,10,'KT');
    scale(g,s.alt,right,-1,100,'FT');
    // Runway lights and pale clouds can pass directly under this readout. It shares the lowest
    // row with Mach and g: any lower and it would lie on the coaming.
    const agl='AGL '+Math.round(s.agl);
    const width=(agl.length*38+26)*k;
    box(g,cx-width*.5,809-58*k,width,72*k,'#08271287');
    label(g,agl,cx,809,59*k,glass);
    if (env.vw > 1330) {
      label(g,'M '+s.mach.toFixed(2),left+21,809,50,glass);
      label(g,s.g.toFixed(1)+' G',right,809,50,glass);
    }
  };
}

export const AIRSHOW = {
  'airshow.wide': { vw: 1250, vh: 500, size: 1250, create: createWide },
  'airshow.hud': { vw: 1100, vh: 1000, size: 768, transparent: true, blending: NormalBlending, create: createGlass },
};
