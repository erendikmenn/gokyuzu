// F-22A Raptor displays: HUD, UFD (up-front display: CNI + ICAWS), PMFD (tactical situation display over a dark
// relief map) and SMFD (engine / fuel page).
import { font, text, line, poly, circle, clamp, wrap360, wrap180, pad, DEG, NM, FT, smoothK, clockUTC, nightOf, nightVeil } from './core.js';
import { MapView, drawRunways, terrainGrid, reliefFor, traffic, clockSeconds, steerpoints, bearingTo, distTo, LANDMARKS } from './nav.js';
import { createStoresPage, withStores, shortName } from './stores-page.js';
import { createHud } from './hud.js';
import { tr } from '../i18n/index.js';
import { reducedFlash } from '../ui/display-prefs.js';   // settings.alerts.reduceFlash: warnings steady

export const RC = { green: '#3dff6a', cyan: '#3fdcff', white: '#f2f6fa', grey: '#8f9aa6', dgrey: '#4a525c', amber: '#ffb000', yellow: '#ffe24a', red: '#ff3a30', magenta: '#ff5cff' };

function bezel(g, labels) {
  g.font = font(28);
  (labels.top || []).forEach((s, i) => s && text(g, s, 170 + i * 165, 40, RC.cyan, 'center'));
  (labels.bottom || []).forEach((s, i) => s && text(g, s, 170 + i * 165, 985, RC.cyan, 'center'));
}

// ---------------------------------------------------------------- PMFD: tactical situation display
function f22Pmfd(env) {
  const OX = 500, OY = 620, R = 420;
  const view = new MapView();
  const frame = env.layer((g) => { bezel(g, { top: ['TSD', 'RNG', 'DCLTR', 'HDG UP', 'ZOOM'], bottom: ['ENG', 'FUEL', 'SMS', 'CNI', 'TSD'] }); });
  return (g, S, ctx) => {
    g.fillStyle = '#05080c'; g.fillRect(0, 0, 1000, 1000);
    const range = S.alt > 30000 ? 40 : S.alt > 15000 ? 20 : 10, k = R / (range * NM);
    view.set(OX, OY, S.x, S.z, S.hdg, k);
    const G = terrainGrid(ctx.world);
    g.save(); g.beginPath(); g.rect(20, 60, 960, 880); g.clip();
    if (G) {
      G.tick();
      const rel = reliefFor(G, nightOf(ctx.world) ? 'night' : 'dark');
      if (rel && rel.hasContent) { g.save(); view.apply(g); rel.draw(g); g.restore(); }
    }
    // rings + compass
    g.strokeStyle = RC.dgrey; g.lineWidth = 3; g.setLineDash([16, 14]);
    circle(g, OX, OY, R / 2); g.stroke(); g.setLineDash([]);
    g.strokeStyle = RC.grey; circle(g, OX, OY, R); g.stroke();
    g.font = font(28); g.textAlign = 'center'; g.fillStyle = RC.grey;
    for (let d = 0; d < 360; d += 10) {
      const a = (d - S.hdg) * DEG, s = Math.sin(a), c = Math.cos(a), l = d % 30 === 0 ? 24 : 12;
      line(g, OX + s * R, OY - c * R, OX + s * (R - l), OY - c * (R - l));
      if (d % 30 === 0) {
        const lbl = d === 0 ? 'N' : d === 90 ? 'E' : d === 180 ? 'S' : d === 270 ? 'W' : String(d / 10);
        g.fillText(lbl, OX + s * (R - 48), OY - c * (R - 48) + 10);
      }
    }
    // runways, airports, landmarks
    drawRunways(g, ctx.nav, view, RC.white, 4, 'rgba(255,255,255,0.25)');
    g.font = font(22); g.textAlign = 'left'; g.fillStyle = RC.grey;
    for (const a of ctx.nav.airports) { view.project(a.x, a.z); g.fillText(a.icao, view.px + 24, view.py + 30); }
    const placed = [];
    for (const l of LANDMARKS) {
      view.project(l.x, l.z);
      if (placed.some((p) => Math.abs(p[0] - view.px) < 170 && Math.abs(p[1] - view.py) < 30)) continue;
      placed.push([view.px, view.py]);
      g.strokeStyle = RC.grey; g.lineWidth = 2; poly(g, [view.px, view.py - 8, view.px + 7, view.py + 5, view.px - 7, view.py + 5]); g.stroke();
      g.fillText(l.name, view.px + 12, view.py + 6);
    }
    // route
    const sp = steerpoints(ctx.flight, S, ctx.world);
    g.strokeStyle = RC.cyan; g.lineWidth = 3; g.beginPath();
    sp.list.forEach((p, i) => { view.project(p.x, p.z); if (i) g.lineTo(view.px, view.py); else g.moveTo(view.px, view.py); });
    if (!sp.own) { view.project(sp.list[0].x, sp.list[0].z); g.lineTo(view.px, view.py); }   // (the round tour ends where it began, a route does not)
    g.stroke();
    g.font = font(24); g.textAlign = 'center';
    sp.list.forEach((p, i) => {
      view.project(p.x, p.z);
      g.fillStyle = i === sp.i ? RC.cyan : '#05080c'; circle(g, view.px, view.py, 14); g.fill(); g.stroke();
      text(g, String(p.n), view.px, view.py + 9, i === sp.i ? '#000' : RC.cyan, 'center');
    });
    // tracks
    for (const o of traffic(clockSeconds())) {
      view.project(o.x, o.z); const x = view.px, y = view.py;
      let c = RC.white;
      if (o.kind === 'hostile') {
        c = RC.red;
        g.strokeStyle = 'rgba(255,58,48,0.55)'; g.lineWidth = 2.5; g.setLineDash([10, 10]); circle(g, x, y, 12 * NM * k); g.stroke(); g.setLineDash([]);
      } else if (o.kind === 'fighter') c = RC.green;
      g.strokeStyle = c; g.lineWidth = 3.5;
      if (o.kind === 'hostile') { poly(g, [x, y - 16, x + 14, y + 10, x - 14, y + 10]); g.stroke(); }
      else if (o.kind === 'fighter') { circle(g, x, y, 13); g.stroke(); }
      else { poly(g, [x - 12, y + 6, x - 12, y - 10, x + 12, y - 10, x + 12, y + 6], false); g.stroke(); }
      const va = (o.hdg - S.hdg) * DEG, vl = 18 + o.gs * 0.12;
      line(g, x, y, x + Math.sin(va) * vl, y - Math.cos(va) * vl);
      text(g, String(Math.round(o.alt * FT / 1000)), x, y + 38, c, 'center', font(24));
    }
    g.restore();
    // ownship
    g.fillStyle = RC.white;
    poly(g, [OX, OY - 26, OX + 10, OY - 6, OX + 24, OY + 8, OX + 10, OY + 8, OX + 8, OY + 20, OX - 8, OY + 20, OX - 10, OY + 8, OX - 24, OY + 8, OX - 10, OY - 6]); g.fill();
    frame.blit(g);
    const p = sp.list[sp.i];
    text(g, 'RNG ' + range, 40, 96, RC.cyan, 'left', font(30));
    text(g, `STPT ${p.n} ${pad(Math.round(wrap360(bearingTo(S.x, S.z, p.x, p.z) - S.decl)), 3)}/${(distTo(S.x, S.z, p.x, p.z) / NM).toFixed(1)}`, 960, 96, RC.cyan, 'right', font(30));
    text(g, pad(Math.round(S.hdgMag), 3), OX, 96, RC.white, 'center', font(34));
    text(g, `${Math.round(S.gs)} GS`, 40, 930, RC.white, 'left', font(28));
    text(g, `${Math.round(S.alt / 100) * 100}`, 960, 930, RC.white, 'right', font(28));
  };
}

// ---------------------------------------------------------------- SMFD: engine + fuel
function f22Smfd(env) {
  const st = { nh: [0, 0], temp: [0, 0], noz: [0, 0], ff: 0 };
  const cols = [300, 700];
  const bars = [['NH', '%', 0, 110, 104], ['TEMP', '°C', 0, 1100, 1000], ['NOZ', '%', 0, 100, 100]];
  const frame = env.layer((g) => {
    g.fillStyle = '#05080c'; g.fillRect(0, 0, 1000, 1000);
    bezel(g, { top: ['ENG', 'FUEL', 'HYD', 'ELEC', 'ICAW'], bottom: ['TSD', 'SMS', 'CNI', 'CKLST', 'MENU'] });
    text(g, 'L ENG', cols[0], 110, RC.white, 'center', font(34)); text(g, 'R ENG', cols[1], 110, RC.white, 'center', font(34));
    g.strokeStyle = RC.dgrey; g.lineWidth = 2; line(g, 500, 80, 500, 560); line(g, 40, 580, 960, 580);
    for (const cx of cols) {
      bars.forEach(([lbl, unit, lo, hi, red], i) => {
        const x = cx - 120 + i * 120;
        g.strokeStyle = RC.grey; g.lineWidth = 2.5; g.strokeRect(x - 18, 190, 36, 300);
        const ry = 490 - (red - lo) / (hi - lo) * 300;
        g.strokeStyle = RC.red; g.lineWidth = 4; line(g, x - 26, ry, x + 26, ry);
        text(g, lbl, x, 530, RC.cyan, 'center', font(24)); text(g, unit, x, 556, RC.grey, 'center', font(20));
      });
    }
    // fuel plan view
    g.strokeStyle = RC.grey; g.lineWidth = 3;
    const pv = [500, 610, 530, 680, 540, 760, 690, 850, 690, 880, 545, 860, 540, 900, 590, 940, 410, 940, 460, 900, 455, 860, 310, 880, 310, 850, 460, 760, 470, 680];
    poly(g, pv.map((v, i) => (i % 2 ? 610 + (v - 610) * 0.95 : 560 + (v - 500) * 0.72))); g.stroke();
    text(g, 'FUEL', 80, 640, RC.white, 'left', font(34));
    for (const [s, y] of [['TOTAL', 700], ['INT', 750], ['EXT', 800], ['BINGO', 870], ['JOKER', 920]]) text(g, s, 80, y, RC.cyan, 'left', font(28));
    for (const [s, y] of [['FF', 700], ['HYD A', 800], ['HYD B', 850], ['OIL L/R', 920]]) text(g, s, 740, y, RC.cyan, 'left', font(26));
  });
  return (g, S) => {
    frame.blit(g);
    const k = smoothK(S.dt, 1.5);
    const n = Math.max(1, S.engineCount);
    let ffTot = 0;
    for (let i = 0; i < 2; i++) {
      const e = S.engines[Math.min(i, n - 1)] || { n1: 0, ab: 0, ff: 0 };
      // fighter models report a core-speed-like N (idle ≈ 68 %, MIL = 100 %): use it as NH directly
      const nh = e.n1;
      st.nh[i] += (nh - st.nh[i]) * k;
      st.temp[i] += ((e.n1 < 5 || e.out ? 30 : 300 + clamp((e.n1 - 60) / 40, 0, 1) * 560 + e.ab * 140) - st.temp[i]) * k;
      st.noz[i] += ((e.ab > 0.02 ? 70 + e.ab * 30 : clamp(40 - e.n1 * 0.3, 8, 40)) - st.noz[i]) * k;
      ffTot += e.ff > 0 ? e.ff * 2.2046 : (e.n1 < 5 || e.out ? 0 : 1500 + e.n1 * e.n1 * 1.1 + e.ab * 30000);
      const cx = cols[i], vals = [st.nh[i], st.temp[i], st.noz[i]];
      bars.forEach(([lbl, unit, lo, hi, red], j) => {
        const x = cx - 120 + j * 120, v = vals[j], f = clamp((v - lo) / (hi - lo), 0, 1);
        const c = v > red ? RC.red : j === 1 && v > red * 0.93 ? RC.amber : RC.green;
        g.fillStyle = c; g.fillRect(x - 14, 490 - f * 300, 28, f * 300 - 3);
        text(g, j === 1 ? String(Math.round(v / 5) * 5) : String(Math.round(v)), x, 172, c, 'center', font(30));
      });
      if (e.ab > 0.02) { g.fillStyle = RC.amber; g.fillRect(cx + 86, 86, 70, 32); text(g, 'AB', cx + 121, 112, '#000', 'center', font(28)); }
    }
    st.ff += (ffTot - st.ff) * k;
    const lbs = S.fuel * 2.2046;
    const tot = Math.round(lbs / 10) * 10;
    text(g, String(tot), 370, 700, lbs < 4000 ? RC.amber : RC.green, 'right', font(32));
    text(g, String(tot), 370, 750, RC.green, 'right', font(30));
    text(g, '0', 370, 800, RC.green, 'right', font(30));
    text(g, '4000', 370, 870, RC.white, 'right', font(30));
    text(g, '4500', 370, 920, RC.white, 'right', font(30));
    text(g, String(Math.round(st.ff / 10) * 10), 960, 740, RC.green, 'right', font(30));
    for (const [k, y] of [['A', 800], ['B', 850]]) { const low = S.hyd && S.hyd[k] === false; text(g, low ? '0' : '4000', 960, y, low ? RC.amber : RC.green, 'right', font(28)); }
    text(g, `${Math.round(40 + st.nh[0] * 0.1)}/${Math.round(40 + st.nh[1] * 0.1)}`, 960, 920, RC.green, 'right', font(28));
    // fuel quantity fill in the plan view (wing + fuselage tanks)
    const fr = clamp(lbs / 18000, 0, 1);
    g.fillStyle = 'rgba(61,255,106,0.35)';
    g.fillRect(538, 920 - 230 * fr, 44, 230 * fr);
    g.fillRect(439, 865 - 18 * fr, 86, 18 * fr); g.fillRect(595, 865 - 18 * fr, 86, 18 * fr);
  };
}

// ---------------------------------------------------------------- UFDs (4:3): left = CNI, right = ICAWS
function f22UfdCni(env) {
  return (g, S, ctx) => {
    g.fillStyle = '#04070a'; g.fillRect(0, 0, 1000, 750);
    const sp = steerpoints(ctx.flight, S, ctx.world), p = sp.list[sp.i];
    const brg = pad(Math.round(wrap360(bearingTo(S.x, S.z, p.x, p.z) - S.decl)), 3), rng = (distTo(S.x, S.z, p.x, p.z) / NM).toFixed(1);
    const ttg = S.gs > 30 ? distTo(S.x, S.z, p.x, p.z) / NM / S.gs * 3600 : 0;
    const row = (y, parts) => { let x = 36; for (const [s2, c, w] of parts) { text(g, s2, x, y, c, 'left', font(52, true, true)); x += w; } };
    row(90, [['COM1', RC.cyan, 170], ['305.00', RC.green, 0]]);
    row(170, [['COM2', RC.cyan, 170], ['121.50', RC.green, 0]]);
    row(250, [['NAV ', RC.cyan, 170], ['TCN 071X', RC.green, 0]]);
    row(330, [['IFF ', RC.cyan, 170], ['M3 4432 C', RC.green, 0]]);
    g.strokeStyle = RC.dgrey; g.lineWidth = 3; line(g, 20, 365, 980, 365);
    row(440, [['STPT', RC.cyan, 170], [`${p.n} ${tr(p.name)}`, RC.white, 0]]);
    row(520, [['BRG ', RC.cyan, 170], [brg + '°', RC.green, 250], ['RNG', RC.cyan, 160], [rng, RC.green, 0]]);
    row(600, [['TTG ', RC.cyan, 170], [pad(Math.floor(ttg / 60), 2) + ':' + pad(Math.floor(ttg % 60), 2), RC.green, 250], ['GS', RC.cyan, 160], [String(Math.round(S.gs)), RC.green, 0]]);
    const lbs = Math.round(S.fuel * 2.2046 / 10) * 10;
    row(690, [['FUEL', RC.cyan, 170], [String(lbs), lbs < 4000 ? RC.amber : RC.green, 250], ['BNGO', RC.cyan, 160], ['4000', RC.white, 0]]);
  };
}
// The right UFD's canvas (1000 x 1150) also carries the standby display (0, 750, 400 x 400) and the data windows of the ICP
// (420, 750, 369 x 400): one texture and one draw for all three (mesh screen_ufd_R, blender/aircraft/f22/cklayout.py).
function standby(g, S, world) {
  const cx = 200, cy = 965, k = 6.2;                            // px per degree of pitch
  g.save(); g.beginPath(); g.rect(6, 756, 388, 388); g.clip();
  g.save(); g.translate(cx, cy); g.rotate(-S.roll * DEG); g.translate(0, clamp(S.pitch, -80, 80) * k);
  g.fillStyle = '#1d5fb4'; g.fillRect(-700, -1200, 1400, 1200);
  g.fillStyle = '#6e4a26'; g.fillRect(-700, 0, 1400, 1200);
  nightVeil(g, world, 0.46, -700, -1200, 1400, 2400);
  g.strokeStyle = g.fillStyle = '#f2f6fa'; g.lineWidth = 3; line(g, -700, 0, 700, 0);
  for (let d = -80; d <= 80; d += 10) {
    if (!d || Math.abs(d - S.pitch) > 26) continue;
    line(g, -46, -d * k, 46, -d * k); text(g, Math.abs(d), 72, -d * k + 9, '#f2f6fa', 'center', font(26, true, true));
  }
  g.restore();
  g.strokeStyle = '#ffd400'; g.lineWidth = 8;
  poly(g, [cx - 96, cy, cx - 40, cy, cx - 26, cy + 18], false); g.stroke(); poly(g, [cx + 96, cy, cx + 40, cy, cx + 26, cy + 18], false); g.stroke();
  g.fillStyle = '#05080b'; g.fillRect(6, 756, 388, 58);
  text(g, pad(Math.round(wrap360(S.hdgMag)) % 360, 3), cx, 800, '#f2f6fa', 'center', font(44, true, true));
  for (const [x, w, v] of [[6, 92, Math.round(S.ias)], [282, 112, Math.round(S.alt / 10) * 10]]) {
    g.fillStyle = '#05080b'; g.fillRect(x, cy - 30, w, 60);
    g.strokeStyle = '#8f9aa6'; g.lineWidth = 3; g.strokeRect(x, cy - 30, w, 60);
    text(g, v, x + w - 8, cy + 14, '#f2f6fa', 'right', font(38, true, true));
  }
  g.restore();
}
function icpLines(g, S) {
  g.fillStyle = '#04110a'; g.fillRect(420, 750, 369, 400);
  const ap = S.ap || {};
  const rows = [['C1', '305.000'], ['C2', '121.500'], ['HDG', pad(Math.round(wrap360(S.hdgMag)) % 360, 3)], ['ALT', Math.round(S.alt / 10) * 10], ['A/P', ap.on ? 'ON' : 'STBY']];
  rows.forEach(([a, b], i) => {
    text(g, a, 436, 812 + i * 80, '#59b978', 'left', font(48, true, true));
    text(g, b, 776, 812 + i * 80, '#8dffb0', 'right', font(54, true, true));
  });
}
/** What has failed, the worst first, as ICAWS lines [text, colour] added to `list`. */
function failures(S, list = []) {
  const each = (what, text, color) => { for (let i = 0; i < 2; i++) { const e = S.engines[i]; if (e && e.present && e[what]) list.push(['LR'[i] + text, color]); } };
  each('fire', ' ENG FIRE', RC.red);
  each('out', ' ENG FAIL', RC.amber);
  for (const k of ['A', 'B']) if (S.hyd && S.hyd[k] === false) list.push(['HYD ' + k, RC.amber]);
  return list;
}

function f22UfdIcaws(env) {
  return (g, S, ctx) => {
    g.fillStyle = '#04070a'; g.fillRect(0, 0, 1000, 1150);
    standby(g, S, ctx.world); icpLines(g, S);
    text(g, 'ICAWS', 36, 80, RC.grey, 'left', font(44, true, true));
    text(g, clockUTC() + 'Z', 964, 80, RC.green, 'right', font(48, true, true));
    g.strokeStyle = RC.dgrey; g.lineWidth = 3; line(g, 20, 110, 980, 110);
    const msgs = [];
    if (S.warn.pullUp) msgs.push(['PULL UP', RC.red]);
    failures(S, msgs);
    if (S.warn.stall) msgs.push(['AOA LIMIT', RC.red]);
    if (S.warn.overspeed) msgs.push(['OVERSPEED', RC.red]);
    if (S.warn.gear && !S.gearDown) msgs.push(['GEAR NOT DOWN', RC.red]);
    if (S.warn.sinkRate) msgs.push(['SINK RATE', RC.amber]);
    if (S.warn.bank) msgs.push(['BANK ANGLE', RC.amber]);
    if (S.fuel * 2.2046 < 5000) msgs.push(['FUEL LOW', RC.amber]);
    if (S.canopy > 0.02) msgs.push(['CANOPY', RC.amber]);
    if (S.parkingBrake) msgs.push(['PARK BRAKE', RC.amber]);
    if (S.engines[0] && S.engines[0].ab > 0.02) msgs.push(['AB ON', RC.green]);
    if (!S.gearUp && !S.onGround) msgs.push([S.gearDown ? 'GEAR DOWN' : 'GEAR TRANSIT', S.gearDown ? RC.green : RC.amber]);
    if (S.speedbrake > 0.05) msgs.push(['SPD BRK', RC.green]);
    if (S.ap.on) msgs.push(['AUTOPILOT', RC.green]);
    if (!msgs.length) msgs.push(['NO ALERTS', RC.grey]);
    msgs.slice(0, 6).forEach(([m, c], i) => {
      const flash = c === RC.red && (reducedFlash() || Math.floor(S.t * 2) % 2 === 0);   // (reduced: steady inverse bar)
      if (flash) { g.fillStyle = c; g.fillRect(30, 140 + i * 96, 940, 80); }
      text(g, m, 60, 200 + i * 96, flash ? '#000' : c, 'left', font(56, true, true));
    });
  };
}

// ---------------------------------------------------------------- SMFD pages: stores (SMS) and phase checklist
function f22Sms(env) {
  const frame = env.layer((g) => {
    g.fillStyle = '#05080c'; g.fillRect(0, 0, 1000, 1000);
    bezel(g, { top: ['SMS', 'A/A', 'A/G', 'JETT', 'INV'], bottom: ['TSD', 'ENG', 'CNI', 'CKLST', 'MENU'] });
    // planform
    g.strokeStyle = RC.grey; g.lineWidth = 3;
    poly(g, [500, 120, 540, 250, 560, 420, 820, 600, 820, 660, 600, 660, 640, 760, 680, 900, 560, 880, 540, 820, 460, 820, 440, 880, 320, 900, 360, 760, 400, 660, 180, 660, 180, 600, 440, 420, 460, 250]); g.stroke();
    text(g, 'MAIN BAY', 500, 470, RC.cyan, 'center', font(26));
    text(g, 'L SIDE', 330, 520, RC.cyan, 'center', font(24)); text(g, 'R SIDE', 670, 520, RC.cyan, 'center', font(24));
  });
  // Keep the plan visible even after the last release. A clean aircraft has no green slots.
  let previous, counts;
  return (g, S) => {
    frame.blit(g);
    const load = S.spec?.load, list = load?.list;
    if (list !== previous) {
      previous = list;
      counts = new Map();
      for (const entry of list ?? []) {
        const name = shortName(entry.name);
        counts.set(name, (counts.get(name) ?? 0) + entry.count);
      }
    }
    g.fillStyle = RC.green;
    if (list) for (const { station } of list) {
      const side = station === 'L' || station === 'R';
      const i = Number(station.slice(1)) - 1;
      const x = side ? (station === 'L' ? 330 : 670) : 440 + (i % 3) * 60;
      const y = side ? 600 : 540 + Math.floor(i / 3) * 110;
      g.beginPath(); g.roundRect(x - 12, y - 46, 24, 92, 12); g.fill();
    }
    let y = 180;
    if (!list?.length) text(g, 'NO STORES', 60, y, RC.white, 'left', font(34));
    else for (const [name, n] of counts) {
      text(g, name + '  ' + (load.unlimited ? '∞' : n), 60, y, RC.white, 'left', font(34));
      y += 50;
    }
    if (load?.gun != null) text(g, 'GUN  ' + (load.unlimited ? '∞' : load.gun), 60, Math.max(230, y), RC.white, 'left', font(34));
    text(g, 'BAY DOORS', 940, 180, RC.cyan, 'right', font(28)); text(g, 'CLSD', 940, 220, RC.green, 'right', font(32));
  };
}

function primary(env) {
  const frame = env.layer((g) => {
    g.fillStyle = '#05080c'; g.fillRect(0, 0, 1000, 1000);
    bezel(g, { top: ['SMS', 'A/A', 'A/G', 'JETT', 'INV'] });
  });
  return withStores(f22Pmfd(env), createStoresPage(env, { colors: { ...RC, dim: RC.dgrey }, frame }));
}

function f22Checklist(env) {
  const frame = env.layer((g) => { g.fillStyle = '#05080c'; g.fillRect(0, 0, 1000, 1000); bezel(g, { top: ['CKLST', 'NORM', 'EMER', '', 'PAGE'], bottom: ['TSD', 'ENG', 'SMS', 'CNI', 'MENU'] }); });
  return (g, S) => {
    frame.blit(g);
    let title, items;
    const eng = S.engines[0] || { n1: 0 };
    if (S.onGround && S.gs < 30) {
      title = 'BEFORE TAKEOFF';
      items = [['CANOPY', 'CLOSED', S.canopy < 0.02], ['FLAPS', 'AUTO', true], ['TRIM', 'SET', true], ['IFF', 'ON', true],
        ['MASTER ARM', 'SAFE', true], ['ENGINES', 'CHECKED', eng.n1 > 60], ['PARK BRAKE', 'RELEASED', !S.parkingBrake]];
    } else if (!S.onGround && (S.gearHandleDown || S.agl < 3000) && S.vs < 200) {
      title = 'LANDING';
      items = [['GEAR', 'DOWN 3 GREEN', S.gearDown], ['SPEEDBRAKE', 'AS REQD', true], ['HOOK', 'UP', true], ['LDG LIGHT', 'ON', S.gearDown],
        ['AOA', 'ON SPEED', S.aoa > 11 && S.aoa < 15], ['FUEL', 'CHECKED', S.fuel > 500]];
    } else if (!S.onGround && S.agl < 5000) {
      title = 'AFTER TAKEOFF';
      items = [['GEAR', 'UP', S.gearUp], ['FLAPS', 'AUTO', true], ['AB', 'AS REQD', true], ['CLIMB', 'CHECKED', S.vs > 0]];
    } else if (!S.onGround) {
      title = 'CRUISE';
      items = [['FUEL', 'BALANCED', true], ['OXYGEN', 'CHECKED', true], ['ALTIMETER', S.alt > 18000 ? 'STD' : '29.92', true], ['ICAWS', 'CLEAR', !S.warn.stall && !S.warn.overspeed && !failures(S).length]];
    } else {
      title = 'AFTER LANDING';
      items = [['SPEEDBRAKE', 'RETRACT', S.speedbrake < 0.05], ['FLAPS', 'AUTO', true], ['MASTER ARM', 'SAFE', true], ['CANOPY', 'AS REQD', true]];
    }
    text(g, title, 500, 140, RC.white, 'center', font(44));
    g.strokeStyle = RC.dgrey; g.lineWidth = 3; line(g, 60, 170, 940, 170);
    items.forEach(([a, b, ok], i) => {
      const y = 250 + i * 90;
      text(g, a, 80, y, ok ? RC.green : RC.white, 'left', font(36));
      g.font = font(36); const wa = g.measureText(a).width, wb = g.measureText(b).width;
      g.setLineDash([4, 10]); g.strokeStyle = RC.dgrey; g.lineWidth = 3; line(g, 96 + wa, y - 10, 884 - wb, y - 10); g.setLineDash([]);
      text(g, b, 900, y, ok ? RC.green : RC.cyan, 'right', font(36));
      if (ok) { g.strokeStyle = RC.green; g.lineWidth = 5; poly(g, [920, y - 18, 932, y - 4, 956, y - 34], false); g.stroke(); }
    });
    const done = items.filter((x) => x[2]).length;
    text(g, done === items.length ? 'CHECKLIST COMPLETE' : `${done}/${items.length}`, 500, 920, done === items.length ? RC.green : RC.amber, 'center', font(32));
  };
}

export const F22 = {
  'f22.hud': { vw: 1300, vh: 1000, size: 1024, transparent: true, create: (env) => createHud(env, 'f22') },
  'f22.ufd': { vw: 1000, vh: 750, size: 512, variants: ['f22.ufd.cni', 'f22.ufd.icaws'] },
  'f22.ufd.cni': { vw: 1000, vh: 750, size: 512, hz: 4, create: f22UfdCni },
  'f22.ufd.icaws': { vw: 1000, vh: 1150, size: 768, hz: 10, create: f22UfdIcaws },
  'f22.pmfd': { vw: 1000, vh: 1000, size: 1024, hz: 10, create: primary },
  'f22.smfd': { vw: 1000, vh: 1000, size: 512, variants: ['f22.smfd.sms', 'f22.smfd.cklst', 'f22.smfd.eng'] },
  'f22.smfd.sms': { vw: 1000, vh: 1000, size: 512, hz: 2, create: f22Sms },
  'f22.smfd.cklst': { vw: 1000, vh: 1000, size: 512, hz: 4, create: f22Checklist },
  'f22.smfd.eng': { vw: 1000, vh: 1000, size: 512, hz: 10, create: f22Smfd },
};
