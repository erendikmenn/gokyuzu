import { Euler, NormalBlending, Quaternion, Vector3 } from 'three';
import { circle, clamp, DEG, line, poly } from './core.js';
import { dials, panel, standbyCompass } from '../aircraft/nf5/instruments.js';

// From the game's pilot eye to the upper and lower combiner edges: +2.57° and −5.59°.
// With planar Y UVs, the eye line is (0.942 − 0.905) / 0.112 from the top.
// At that height the glass is 0.805 m ahead of the eye. Its top leans forward 0.52 m per metre of height.
const glassSlope = 0.52;
const hud = {
  vw: 168, vh: 112, size: 256, fovDeg: 8.16, boresight: 37 / 112,
  transparent: true, blending: NormalBlending,
  create({ vw, vh, opts }) {
    const pxPerMetre = vh / 0.112;
    const eyeDistance = 0.805 * hud.fovDeg / (opts.fovDeg ?? hud.fovDeg);
    const bx = vw / 2, by = vh * (opts.boresight ?? hud.boresight);
    const cueY = clamp(by, 10, vh - 10);  // edge cues point outwards from a reference inside the glass
    const eye = opts.eyeOffset ?? new Vector3();
    const inverse = new Quaternion(), attitude = new Euler(), velocity = new Vector3(), up = new Vector3();
    return (g, S, ctx) => {
      if (ctx.flight?.quaternion) inverse.copy(ctx.flight.quaternion);
      else inverse.setFromEuler(attitude.set(S.pitch * DEG, -S.hdg * DEG, -S.roll * DEG, 'YXZ'));
      inverse.invert();
      velocity.set(S.vx, S.vy, S.vz).applyQuaternion(inverse);
      if (velocity.lengthSq() < 0.25) velocity.set(0, 0, -1);  // parked / below 0.5 m/s (residual creep): centre the marker
      up.set(0, 1, 0).applyQuaternion(inverse);
      const cx = bx + eye.x * pxPerMetre, cy = by - eye.y * pxPerMetre;
      const depth = (eyeDistance + eye.z + glassSlope * eye.y) * pxPerMetre;
      g.beginPath();
      const segment = (x, y, u, v) => { g.moveTo(x, y); g.lineTo(u, v); };
      // Aircraft centreline reference and a broken ring. Keep the middle clear for the flight path marker.
      g.moveTo(cx + 1.2, cy); g.arc(cx, cy, 1.2, 0, 2 * Math.PI);
      for (let i = 0; i < 4; i++) {
        const a = (i * 90 + 9) * DEG;
        g.moveTo(cx + 18 * Math.cos(a), cy + 18 * Math.sin(a));
        g.arc(cx, cy, 18, a, a + 72 * DEG);
      }
      // A ray to the horizon is perpendicular to world up. Intersect that plane with the tilted glass.
      const hx = up.y - glassSlope * up.z, hy = up.x, length = Math.hypot(hx, hy);
      if (Math.abs(depth * up.z) < 2 * vw * length) {
        const horizon = -depth * up.z / length;
        g.save(); g.translate(cx, cy); g.rotate(Math.atan2(hy, hx));
        segment(-2 * vw, horizon, -24, horizon); segment(24, horizon, 2 * vw, horizon);
        g.restore();
      }
      // Ray from the displaced eye along ground velocity. Clip in homogeneous coordinates so even a
      // flight path parallel to the glass yields a finite edge cue without reversing its direction.
      const w = Math.max(0, -velocity.z - glassSlope * velocity.y);
      const dx = (cx - bx) * w + depth * velocity.x, dy = (cy - cueY) * w - depth * velocity.y;
      const edge = Math.max(Math.abs(dx) / (bx - 12), dy < 0 ? -dy / (cueY - 9) : dy / (vh - cueY - 9));
      if (w > edge) {
        const fx = bx + dx / w, fy = cueY + dy / w;
        g.moveTo(fx + 4.2, fy); g.arc(fx, fy, 4.2, 0, 2 * Math.PI);
        segment(fx - 11, fy, fx - 4.2, fy); segment(fx + 4.2, fy, fx + 11, fy);
        segment(fx, fy - 4.2, fx, fy - 9);
      } else if (edge > 0) {
        // Off-glass flight path: show its direction with an open chevron at the edge.
        g.save(); g.translate(bx + dx / edge, cueY + dy / edge); g.rotate(Math.atan2(dy, dx));
        g.moveTo(-4, -4); g.lineTo(0, 0); g.lineTo(-4, 4); g.restore();
      }
      // Bank index and rotating pointer below the sight picture.
      g.save(); g.translate(bx, vh - 20);
      for (const a of [-60, -30, 0, 30, 60]) {
        const x = Math.sin(a * DEG), y = -Math.cos(a * DEG);
        segment(x * 19, y * 19, x * 23, y * 23);
      }
      g.rotate(-S.roll * DEG); g.moveTo(-3, -12); g.lineTo(0, -17); g.lineTo(3, -12); g.restore();
      // On a landscape phone the whole combiner can be just 48 pixels wide.
      g.lineCap = 'round'; g.strokeStyle = '#113824'; g.lineWidth = 5.6; g.stroke();
      g.strokeStyle = ctx.world?.environment?.night > 0.5 ? '#83ed99' : '#63ff7b';
      g.lineWidth = 3; g.stroke();
    };
  },
};

export const ink = '#e0dfcd', gold = '#e6b752', face = '#202424';

// Ranges and sweep angles follow cockpit_art.py. All movement below uses readFlight's kt, ft, ft/min and degrees.
const scales = {
  asi: { low: 0, high: 550, start: 0, end: 330, step: 50, sub: 5, unit: 'KNOTS' },
  aoa: { low: 0, high: 30, start: -135, end: 135, step: 5, sub: 5, unit: 'AOA °' },
  g:   { low: -2, high: 8, start: -120, end: 144, step: 2, sub: 4, unit: 'ACCEL' },
  vvi: { low: -6, high: 6, start: -252, end: 72, step: 2, sub: 4, unit: '1000 FT/MIN' },
  alt: { low: 0, high: 10, start: 0, end: 360, step: 1, sub: 5, unit: 'FEET' },
};

export function label(g, value, x, y, size) {
  g.font = 'bold ' + size + 'px sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = ink;
  g.fillText(String(value), x, y);
}

export function needle(g, angle, length, width) {
  g.save(); g.rotate(angle * DEG);
  poly(g, [-width, 16, -width, -length * 0.62, 0, -length, width, -length * 0.62, width, 16]);
  g.fillStyle = ink; g.fill(); g.restore();
}

/** One dial, 100 units in radius. `table`: the scales by kind (the F-4E 2020 brings its own). */
export function graduatedDial(g, kind, value, table = scales) {
  const { low, high, start, end, step, sub, unit } = table[kind];
  const count = (high - low) / step * sub;
  g.strokeStyle = ink; g.lineWidth = 2.1; g.beginPath();
  for (let i = 0; i <= count; i++) {
    if (i === count && kind === 'alt') break;  // 10 shares the 0 index
    const major = i % sub === 0, a = (start + (end - start) * i / count) * DEG;
    const x = Math.sin(a), y = -Math.cos(a), inner = major ? 78 : 87;
    g.moveTo(inner * x, inner * y); g.lineTo(96 * x, 96 * y);
    if (major) {
      const mark = low + i * step / sub;
      label(g, kind === 'vvi' ? Math.abs(mark) : mark, 65 * x, 65 * y, kind === 'asi' ? 16 : 20);
    }
  }
  g.stroke();
  if (kind === 'asi' && value > high) {
    label(g, high + '+', 15, -31, 18);  // clear of the pegged needle at 330°
    label(g, Math.round(value) + ' KT', 0, 33, 18);
  } else label(g, unit, 0, 33, kind === 'vvi' ? 12 : 15);
  if (kind === 'alt') {
    const feet = Math.max(0, value);
    g.fillStyle = '#38403d'; g.fillRect(-34, -41, 68, 19);
    label(g, String(Math.floor(feet / 10) * 10).padStart(5, '0'), 0, -31, 16);
    needle(g, (feet % 10000) * 0.036, 52, 6);
    needle(g, (feet % 1000) * 0.36, 85, 3.3);
  } else {
    needle(g, start + (end - start) * (clamp(value, low, high) - low) / (high - low), 85, 3.8);
  }
  circle(g, 0, 0, 8); g.fillStyle = '#515650'; g.fill();
}

/** `dim`: how much darker sky and ground are drawn, before the lines. */
export function attitude(g, S, dim = 0) {
  g.save(); circle(g, 0, 0, 100); g.clip();
  g.rotate(-S.roll * DEG);
  // The ball is drawn in an extended pitch coordinate (angles past +-90 are the far side of the sphere), so the
  // Euler flip at the vertical (pitch 89 -> 89, roll +180) draws the same picture and nothing jumps.
  const k = 2.6, y = S.pitch * k;
  for (let band = -2; band <= 1; band++) {
    const top = y + (band * 180) * k - 180 * k, bottom = y + band * 180 * k;   // extended angles (-(band)*180 .. +180)
    g.fillStyle = band % 2 === 0 ? '#4887a4' : '#815535';
    const t = Math.max(top, -110), b = Math.min(bottom, 110);
    if (b > t) g.fillRect(-110, t, 220, b - t);
  }
  if (dim) { g.fillStyle = `rgba(0,0,0,${dim.toFixed(3)})`; g.fillRect(-110, -110, 220, 220); }
  g.strokeStyle = ink; g.lineWidth = 3;
  for (let a = -270; a <= 270; a += 10) {
    const rung = (S.pitch - a) * k;
    if (Math.abs(rung) > 100) continue;
    if (a % 180 === 0) { line(g, -110, rung, 110, rung); continue; }
    const real = a > 90 ? 180 - a : a < -90 ? -180 - a : a;   // elevation of that line on the sphere
    const w = real % 20 === 0 ? 26 : 14;
    line(g, -w, rung, w, rung);
  }
  g.restore();
  g.strokeStyle = ink; g.lineWidth = 3;
  for (const a of [-60, -30, 0, 30, 60]) {
    const x = Math.sin(a * DEG), y = -Math.cos(a * DEG);
    line(g, 82 * x, 82 * y, 96 * x, 96 * y);
  }
  poly(g, [-65, 0, -20, 0, -10, 9, 0, 0, 10, 9, 20, 0, 65, 0], false);
  g.strokeStyle = '#403521'; g.lineWidth = 9; g.stroke();
  g.strokeStyle = gold; g.lineWidth = 5; g.stroke();
}

export function compass(g, heading) {
  g.save(); g.rotate(-heading * DEG);
  for (let d = 0; d < 360; d += 5) {
    const major = d % 30 === 0;
    g.strokeStyle = ink; g.lineWidth = major ? 3 : 1.8;
    line(g, 0, -96, 0, major ? -77 : -86);
    if (major) label(g, ['N', 'E', 'S', 'W'][d / 90] ?? d / 10, 0, -62, 21);
    g.rotate(5 * DEG);
  }
  g.restore();
  circle(g, 0, 0, 44); g.strokeStyle = '#69716b'; g.lineWidth = 2; g.stroke();
  g.strokeStyle = gold; g.lineWidth = 4;
  line(g, 0, -28, 0, 32); line(g, -24, 4, 24, 4); line(g, -9, 24, 9, 24);
  poly(g, [-7, -99, 7, -99, 0, -85]); g.fillStyle = gold; g.fill();
}

// Standby magnetic compass strip under the coaming (cockpit_art.py: centre right -12 mm, height 2095 mm, 74 × 27.5 mm,
// 0.5 mm per degree, majors every 30°). The baked "33 N 03" card is covered by this live one.
function compassStrip(g, heading, night) {
  const { x, height, width, depth, mmPerDeg } = standbyCompass;
  g.save(); g.translate(x - panel.left, panel.top - height);
  g.beginPath(); g.rect(-width / 2 + 1, -depth / 2 + 1, width - 2, depth - 2); g.clip();
  g.fillStyle = '#0c1212'; g.fillRect(-width / 2, -depth / 2, width, depth);
  g.strokeStyle = ink; g.lineWidth = 0.75;
  const first = Math.ceil((heading - 75) / 10) * 10;
  for (let d = first; d <= heading + 75; d += 10) {
    const xx = (d - heading) * mmPerDeg, a = ((d % 360) + 360) % 360, major = a % 30 === 0;
    line(g, xx, -11.5, xx, major ? -6.25 : -8.75);
    if (major) label(g, ['N', 'E', 'S', 'W'][a / 90] ?? String(a / 10).padStart(2, '0'), xx, 2, 9);
  }
  g.strokeStyle = '#d99a2b'; g.lineWidth = 1.25; line(g, 0, 5.5, 0, 11.5);
  if (night) { g.globalAlpha = 0.43 * night; g.fillStyle = '#000'; g.fillRect(-width / 2, -depth / 2, width, depth); }
  g.restore();
}

function drawInstruments(g, S, ctx) {
  const values = { asi: S.ias, alt: S.alt, aoa: S.aoa, vvi: S.vs / 1000, g: S.g };
  const night = clamp(ctx.world?.environment?.night ?? 0, 0, 1);
  for (const [kind, x, height, radius] of dials) {
    g.save(); g.translate(x - panel.left, panel.top - height);
    g.scale(radius * 0.0098, radius * 0.0098);  // clear aperture inside the original bezel
    circle(g, 0, 0, 100); g.fillStyle = night ? '#070808' : face; g.fill();      // (lit from within: only the print shines)
    if (kind === 'adi') attitude(g, S);
    else if (kind === 'hsi') compass(g, S.hdgMag);
    else graduatedDial(g, kind, values[kind]);
    if (night) {
      g.globalAlpha = 0.43 * night; circle(g, 0, 0, 100); g.fillStyle = '#000'; g.fill();
    }
    g.restore();
  }
  compassStrip(g, S.hdgMag, night);
}

export const NF5 = {
  'nf5.hud': hud,
  'nf5.instruments': { vw: panel.width, vh: panel.height, size: 512, hz: 10, transparent: true, alphaTest: 0.45, create: () => drawInstruments },
};
