import { NormalBlending } from 'three';
import { circle, clamp, DEG, line, poly } from './core.js';
import { dials, panel } from '../aircraft/nf5/instruments.js';

// From the game's pilot eye to the upper and lower combiner edges: +2.32° and −5.01°.
// With planar Y UVs, the eye line is (0.987 − 0.950) / 0.112 from the top.
const hud = {
  vw: 168, vh: 112, size: 256, fovDeg: 7.33, boresight: 37 / 112,
  transparent: true, blending: NormalBlending,
  create({ vw, vh, opts }) {
    const scale = vh / (opts.fovDeg ?? hud.fovDeg);
    const cx = vw / 2, cy = vh * (opts.boresight ?? hud.boresight);
    return (g, S, ctx) => {
      const bank = -S.roll * DEG, cos = Math.cos(bank), sin = Math.sin(bank);
      const dx = S.drift * scale, dy = (S.pitch - S.fpa) * scale;
      const fx = cx + cos * dx - sin * dy, fy = cy + sin * dx + cos * dy;
      g.beginPath();
      const segment = (x, y, u, v) => { g.moveTo(x, y); g.lineTo(u, v); };
      // Fixed centre reference and a broken ring. Keep the middle clear for the flight path marker.
      g.moveTo(cx + 1.2, cy); g.arc(cx, cy, 1.2, 0, 2 * Math.PI);
      for (let i = 0; i < 4; i++) {
        const a = (i * 90 + 9) * DEG;
        g.moveTo(cx + 18 * Math.cos(a), cy + 18 * Math.sin(a));
        g.arc(cx, cy, 18, a, a + 72 * DEG);
      }
      g.save(); g.translate(cx, cy); g.rotate(bank);
      const horizon = S.pitch * scale;
      segment(-vw, horizon, -24, horizon); segment(24, horizon, vw, horizon);
      g.restore();
      if (fx > 12 && fx < vw - 12 && fy > 9 && fy < vh - 9) {
        g.moveTo(fx + 4.2, fy); g.arc(fx, fy, 4.2, 0, 2 * Math.PI);
        segment(fx - 11, fy, fx - 4.2, fy); segment(fx + 4.2, fy, fx + 11, fy);
        segment(fx, fy - 4.2, fx, fy - 9);
      } else {
        // Off-glass flight path: show its direction with an open chevron at the edge.
        const k = Math.min((cx - 12) / Math.abs(fx - cx), (fy < cy ? cy - 9 : vh - cy - 9) / Math.abs(fy - cy));
        g.save(); g.translate(cx + (fx - cx) * k, cy + (fy - cy) * k); g.rotate(Math.atan2(fy - cy, fx - cx));
        g.moveTo(-4, -4); g.lineTo(0, 0); g.lineTo(-4, 4); g.restore();
      }
      // Bank index and rotating pointer below the sight picture.
      g.save(); g.translate(cx, vh - 20);
      for (const a of [-60, -30, 0, 30, 60]) {
        const x = Math.sin(a * DEG), y = -Math.cos(a * DEG);
        segment(x * 19, y * 19, x * 23, y * 23);
      }
      g.rotate(bank); g.moveTo(-3, -12); g.lineTo(0, -17); g.lineTo(3, -12); g.restore();
      // On a landscape phone the whole combiner can be just 48 pixels wide.
      g.lineCap = 'round'; g.strokeStyle = '#113824'; g.lineWidth = 5.6; g.stroke();
      g.strokeStyle = ctx.world?.environment?.night > 0.5 ? '#83ed99' : '#63ff7b';
      g.lineWidth = 3; g.stroke();
    };
  },
};

const ink = '#e0dfcd', gold = '#e6b752', face = '#202424';

// Ranges and sweep angles follow cockpit_art.py. All movement below uses readFlight's kt, ft, ft/min and degrees.
const scales = {
  asi: { low: 0, high: 550, start: 0, end: 330, step: 50, sub: 5, unit: 'KNOTS' },
  aoa: { low: 0, high: 30, start: -135, end: 135, step: 5, sub: 5, unit: 'AOA °' },
  g:   { low: -2, high: 8, start: -120, end: 144, step: 2, sub: 4, unit: 'ACCEL' },
  vvi: { low: -6, high: 6, start: -252, end: 72, step: 2, sub: 4, unit: '1000 FT/MIN' },
  alt: { low: 0, high: 10, start: 0, end: 360, step: 1, sub: 5, unit: 'FEET' },
};

function label(g, value, x, y, size) {
  g.font = 'bold ' + size + 'px sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = ink;
  g.fillText(String(value), x, y);
}

function needle(g, angle, length, width) {
  g.save(); g.rotate(angle * DEG);
  poly(g, [-width, 16, -width, -length * 0.62, 0, -length, width, -length * 0.62, width, 16]);
  g.fillStyle = ink; g.fill(); g.restore();
}

function graduatedDial(g, kind, value) {
  const { low, high, start, end, step, sub, unit } = scales[kind];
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
  label(g, unit, 0, 33, kind === 'vvi' ? 12 : 15);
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

function attitude(g, S) {
  g.save(); circle(g, 0, 0, 100); g.clip();
  g.rotate(-S.roll * DEG);
  const y = clamp(S.pitch * 2.6, -145, 145);
  g.fillStyle = '#4887a4'; g.fillRect(-145, -145, 290, y + 145);
  g.fillStyle = '#815535'; g.fillRect(-145, y, 290, 145 - y);
  g.strokeStyle = ink; g.lineWidth = 3; line(g, -110, y, 110, y);
  for (const angle of [-20, -10, 10, 20]) {
    const w = Math.abs(angle) === 20 ? 26 : 14;
    line(g, -w, y - angle * 2.6, w, y - angle * 2.6);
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

function compass(g, heading) {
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

function drawInstruments(g, S, ctx) {
  const values = { asi: S.ias, alt: S.alt, aoa: S.aoa, vvi: S.vs / 1000, g: S.g };
  const night = clamp(ctx.world?.environment?.night ?? 0, 0, 1);
  for (const [kind, x, height, radius] of dials) {
    g.save(); g.translate(x - panel.left, panel.top - height);
    g.scale(radius * 0.0098, radius * 0.0098);  // clear aperture inside the original bezel
    circle(g, 0, 0, 100); g.fillStyle = face; g.fill();
    if (kind === 'adi') attitude(g, S);
    else if (kind === 'hsi') compass(g, S.hdgMag);
    else graduatedDial(g, kind, values[kind]);
    if (night) {
      g.globalAlpha = 0.43 * night; circle(g, 0, 0, 100); g.fillStyle = '#190e05'; g.fill();
    }
    g.restore();
  }
}

export const NF5 = {
  'nf5.hud': hud,
  'nf5.instruments': { vw: panel.width, vh: panel.height, size: 512, hz: 10, transparent: true, alphaTest: 0.45, create: () => drawInstruments },
};
