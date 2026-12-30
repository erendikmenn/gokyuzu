// Each EFIS DU has two panes. Only the order changes across the centreline.
// Virtual 1200 × 750. S is the shared avionics snapshot in kt, ft and degrees.
import { clamp, DEG, font, FT, line, NM, pad, poly, stroke, text, wrap180, wrap360 } from '../../avionics/core.js';
import { approachGeometry, glideslopeDots } from '../../flight/fixedwing-autopilot.js';

export const white = '#f5faff', green = '#43ff77', cyan = '#38e3ff', yellow = '#ffed35';
export const amber = '#ffab2c', grey = '#798590', black = '#04090e', magenta = '#ff70ff';
export function label(g, s, x, y, size = 25, color = white, align = 'center') {
  text(g, String(s), x, y, color, align, font(size, true, true));
}
export function rect(g, x, y, w, h, color) {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
}
export function rule(g, x, y, u, v, color = grey, width = 3) {
  stroke(g, color, width);
  line(g, x, y, u, v);
}
function clip(g, x, y, w, h) {
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
}
function attitude(g, s, x, y, r) {
  g.save();
  g.translate(x, y);
  g.scale(r / 170, r / 170);
  g.save();
  g.beginPath();
  g.arc(0, 0, 170, 0, Math.PI * 2);
  g.clip();
  g.rotate(-s.roll * DEG);
  g.translate(0, s.pitch * 6);
  rect(g, -175, -800, 350, 800, '#1688e5');
  rect(g, -175, 0, 350, 800, '#98521d');
  rule(g, -175, 0, 175, 0, white, 4);
  for (let i = -8; i <= 8; i++) {
    if (!i || Math.abs(s.pitch - i * 5) > 28) continue;
    const h = i % 2 ? 24 : 53;
    rule(g, -h, -i * 30, h, -i * 30, white);
    if (h === 53) for (const d of [-1, 1]) label(g, Math.abs(i * 5), d * 74, 8 - i * 30, 20);
  }
  g.restore();
  for (let a = -60; a <= 60; a += 10) {
    g.save();
    g.rotate(a * DEG);
    rule(g, 0, -164, 0, a % 30 ? -174 : -182, white, 4);
    g.restore();
  }
  for (const color of [black, yellow]) {
    stroke(g, color, color === black ? 12 : 6);
    for (const d of [-1, 1]) {
      poly(g, [d * 150, 0, d * 57, 0, d * 57, 21], false);
      g.stroke();
    }
    g.strokeRect(-5, -5, 10, 10);
  }
  g.rotate(-s.roll * DEG);
  poly(g, [0, -162, -11, -142, 11, -142]);
  g.fillStyle = yellow;
  g.fill();
  g.restore();
}

function tape(g, value, x, alt, target) {
  const w = alt ? 114 : 79, step = alt ? 100 : 10, dir = alt ? 1 : -1;
  rect(g, x, 151, w, 368, '#484f57');
  g.save();
  clip(g, x, 151, w, 368);
  for (let i = Math.floor(value / step) - 5; i <= Math.floor(value / step) + 5; i++) {
    if (i < 0 && !alt) continue;
    const y = 335 + (value / step - i) * 43, edge = alt ? x : x + w;
    rule(g, edge, y, edge + dir * 13, y, white, 3);
    if (!(i % 2)) label(g, i * step, x + w / 2 + dir * 6, y + 9, 26);
  }
  g.restore();
  rect(g, x - 4, 307, w + 8, 56, black);
  stroke(g, yellow, 3);
  g.strokeRect(x - 4, 307, w + 8, 56);
  label(g, Math.round(value), x + w / 2, 347, 34, green);
  if (target != null) label(g, Math.round(target), x + w / 2, 138, 28, cyan);
}

// Use the FDM threshold, aim point and slope. Positive means steer right.
export function deviation(s, rw) {
  if (!rw || !rw.landing || s.onGround || Math.abs(wrap180(s.track - rw.course / DEG)) > 35) return null;
  const geo = approachGeometry(rw, s.x, s.z);
  if (geo.distThreshold < 0 || geo.along > 18 * NM) return null;
  const lateral = Math.atan2(-geo.lateral, geo.along + rw.length - rw.displaced) / DEG;
  if (Math.abs(lateral) > 10) return null;
  const vertical = -glideslopeDots(rw, s.alt / FT - rw.elevation, geo.along);
  return { lateral, vertical };
}

function landingScale(g, x, y, rotation, dots) {
  g.save();
  g.translate(x, y);
  g.rotate(rotation);
  for (const i of [-2, -1, 1, 2]) {
    stroke(g, white, 2);
    g.beginPath();
    g.arc(44 * i, 0, 5, 0, 2 * Math.PI);
    g.stroke();
  }
  rule(g, 0, -12, 0, 12, yellow, 4);
  g.translate(44 * clamp(dots, -2.35, 2.35), 0);
  poly(g, [-13, 0, 0, -9, 13, 0, 0, 9]);
  stroke(g, magenta, 5);
  g.stroke();
  g.restore();
}

function pfd(g, s, runway) {
  const ap = s.ap, toga = s.throttle > .95;
  for (const x of [138, 284, 416]) rule(g, x, 7, x, 87);
  label(g, ap.athr ? 'SPEED' : toga ? 'TOGA' : 'MAN', 68, 39, 28, green);
  label(g, ap.on ? ap.vert : '', 210, 39, 28, green);
  label(g, ap.on ? ap.lat : '', 348, 39, 28, green);
  label(g, ap.on ? 'AP 1' : 'MANUAL', 504, 39, 26);
  if (ap.on && ap.appArmed) label(g, 'APP', 210, 75, 24, cyan);
  if (ap.athr) label(g, 'A/THR', 505, 75, 24);
  rule(g, 8, 94, 582, 94);
  attitude(g, s, 261, 335, 157);
  const ils = deviation(s, runway);
  if (ils && (s.gearHandleDown || ap.appArmed || ap.lat === 'LOC')) {
    landingScale(g, 261, 520, 0, ils.lateral);
    landingScale(g, 414, 335, -Math.PI / 2, ils.vertical);
    if (ap.on && ap.lat === 'LOC' && ap.vert === 'G/S') {
      const x = 261 + clamp(ils.lateral * 17, -70, 70);
      const y = 335 - clamp(ils.vertical * 12, -70, 70);
      rule(g, x, 256, x, 414, green, 5);
      rule(g, 182, y, 340, y, green, 5);
    }
  }
  tape(g, s.ias, 12, false, ap.on && ap.hasSpd ? ap.spd : s.onGround ? s.vsp.vr : null);
  tape(g, s.alt, 431, true, ap.on && ap.hasAlt ? ap.alt : null);
  rule(g, 574, 170, 574, 500, grey, 9);
  rule(g, 553, 335 - clamp(s.vs / 20, -160, 160), 591, 335, green, 6);
  label(g, Math.round(s.vs / 10) * 10, 565, 532, 20, green, 'right');
  if (s.agl < 2500 && !s.onGround) {
    rect(g, 215, 437, 92, 35, '#613410');
    label(g, Math.round(s.agl), 261, 464, 29, yellow);
  }
  label(g, 'M ' + s.mach.toFixed(3), 12, 562, 25, green, 'left');
  label(g, 'QNH 1013', 577, 562, 25, cyan, 'right');
  rect(g, 99, 582, 368, 62, '#41474d');
  for (let i = -2; i <= 2; i++) {
    const h = Math.round(s.hdgMag / 10) * 10 + i * 10;
    const x = 283 + (h - s.hdgMag) * 7;
    rule(g, x, 582, x, 599, white);
    label(g, pad(wrap360(h) / 10, 2), x, 630, 27);
  }
  rule(g, 283, 574, 283, 604, yellow, 6);
  rule(g, 6, 666, 590, 666);
  label(g, s.gearDown ? 'GEAR DN' : s.gearUp ? 'GEAR UP' : 'L/G TRANS', 86, 716, 25, s.gearTransit ? amber : green);
  label(g, 'FLAPS ' + s.flapsLabel, 302, 716, 26, green);
  label(g, (s.onGround ? 'VR ' + Math.round(s.vsp.vr) : 'VLS ' + Math.round(s.vsp.vls)), 510, 716, 26, cyan);
}

function nd(g, s, runway, drawPlan) {
  const nm = runway ? Math.hypot(runway.x - s.x, runway.z - s.z) / NM : 0;
  label(g, 'GS ' + Math.round(s.gs) + ' TAS ' + Math.round(s.tas), 15, 35, 26, green, 'left');
  label(g, runway?.name || '---', 580, 35, 26, green, 'right');
  if (runway) label(g, nm.toFixed(1) + ' NM', 580, 69, 24, cyan, 'right');
  const range = nm > 4 ? 10 : 5, scale = 400 / (range * NM);
  g.save();
  clip(g, 4, 77, 592, 462);
  if (drawPlan) {
    g.save();
    drawPlan(g, s, scale);
    g.restore();
  }
  g.translate(300, 503);
  for (let i = 1; i <= 4; i++) {
    g.setLineDash(i === 4 ? [] : [11, 9]);
    stroke(g, i === 4 ? white : grey, 2);
    g.beginPath();
    g.arc(0, 0, i * 100, Math.PI, 2 * Math.PI);
    g.stroke();
  }
  if (runway) {
    g.save();
    g.rotate(-s.hdg * DEG);
    g.translate((runway.x - s.x) * scale, (runway.z - s.z) * scale);
    g.rotate(runway.course);
    g.setLineDash([10, 8]);
    rule(g, 0, 0, 0, 600, cyan);
    stroke(g, white, 3);
    g.setLineDash([]);
    g.strokeRect(-7, runway.displaced * scale, 14, -runway.length * scale);
    g.restore();
  }
  g.setLineDash([]);
  for (let h = 0; h < 360; h += 5) {
    const a = wrap180(h - s.hdgMag);
    if (Math.abs(a) > 52) continue;
    g.save();
    g.rotate(a * DEG);
    rule(g, 0, -400, 0, h % 10 ? -390 : -380, white);
    if (!(h % 10)) label(g, pad(h / 10, 2), 0, -348, 27);
    g.restore();
  }
  rule(g, 0, -418, 0, -380, yellow, 5);
  g.rotate(s.drift * DEG);
  rule(g, 0, -30, 0, -318, green, 4);
  g.rotate(-s.drift * DEG);
  for (const [a, b, c, d] of [[0, -33, 0, 29], [-32, -4, 32, -4], [-11, 20, 11, 20]]) rule(g, a, b, c, d, yellow, 7);
  g.restore();
  label(g, range + ' NM', 18, 530, 24, cyan, 'left');
  // Vertical display, altitude and projected track over the flat test strip.
  rule(g, 6, 557, 590, 557);
  label(g, 'VD', 20, 597, 23, cyan, 'left');
  const y = 698 - 101 * s.agl / Math.max(1500, s.agl * 1.2);
  rect(g, 74, 699, 506, 18, '#7c5226');
  rule(g, 74, 699, 580, 699, green);
  rule(g, 75, 582, 75, 720);
  rule(g, 102, y, 580, clamp(y - Math.tan(s.fpa * DEG) * 478 * 5, 580, 699), green, 4);
  poly(g, [86, y - 9, 113, y, 86, y + 9]);
  g.fillStyle = yellow;
  g.fill();
  label(g, Math.round(s.agl) + ' FT', 568, 598, 24, white, 'right');
}

export function efis(g, s, runway, right, drawPlan) {
  for (let i = 0; i < 2; i++) {
    g.save();
    g.translate(i * 600, 0);
    clip(g, 0, 0, 600, 750);
    if (i === Number(right)) pfd(g, s, runway);
    else nd(g, s, runway, drawPlan);
    g.restore();
  }
  rule(g, 600, 0, 600, 750, grey, 4);
}

export function standby(g, s) {
  attitude(g, s, 200, 190, 147);
  rect(g, 0, 154, 92, 59, black);
  rect(g, 283, 154, 117, 59, black);
  label(g, Math.round(s.ias), 46, 195, 32, green);
  label(g, Math.round(s.alt), 341, 195, 32, green);
  label(g, '1013 HPA', 200, 383, 26, cyan);
}
