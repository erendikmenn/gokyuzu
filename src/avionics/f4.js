// F-4E 2020 front cockpit (docs/aircraft/f4-veri.md section 12): wide HUD, the one green MFD on its map page, the round
// green threat ring, and the round dials with live needles. The first three are the F-16's painters in one colour.
import { circle, clamp, DEG, line } from './core.js';
import { createHud } from './hud.js';
import { drawOsb, f16Hsd, f16Rwr } from './f16.js';
import { createStoresPage, withStores } from './stores-page.js';
import { attitude, compass, face, graduatedDial, ink, label, needle } from './nf5.js';
import { atlas, cells, gutter, hudView } from '../aircraft/f4/instruments.js';

const GREEN = '#3dff5c';
const mono = { green: GREEN, dim: '#1f8a33', white: GREEN, cyan: GREEN, yellow: GREEN, red: GREEN, amber: GREEN };

/** Angle of attack in the F-4's units: 19 units = 11.7° [K3], 0.95° a unit [K16]. On speed is 19.2 [K1]. */
export const aoaUnits = (deg) => 19 + (deg - 11.7) / 0.95;
const ON_SPEED = 19.2, onSpeedDeg = 11.7 + (ON_SPEED - 19) * 0.95;

const scales = {
  asi: { low: 0, high: 800, start: 0, end: 330, step: 100, sub: 4, unit: 'KNOTS' },
  aoa: { low: 0, high: 30, start: -135, end: 135, step: 5, sub: 5, unit: 'UNITS' },
  g: { low: -4, high: 10, start: -140, end: 140, step: 2, sub: 2, unit: 'G' },
  vvi: { low: -6, high: 6, start: -252, end: 72, step: 2, sub: 4, unit: '1000 FT/MIN' },
  alt: { low: 0, high: 10, start: 0, end: 360, step: 1, sub: 5, unit: 'FEET' },
};
// engine gauges: 270° of arc from the lower left; `red` = where the red line starts
const gauges = {
  flow: { high: 12, step: 3, unit: 'FUEL', sub: '1000 LB/H' },
  rpm: { high: 110, step: 20, unit: 'RPM', sub: '%', red: 104 },
  egt: { high: 1000, step: 200, unit: 'EGT', sub: '100 °C', red: 678 },   // [K18]
  nozzle: { high: 1, step: 0.25, unit: 'NOZ', sub: 'OPEN' },
};

/** What the four gauges of engine i show. The model has no turbine temperature: EGT follows rpm (idle ≈ 320 °C, at most 678 °C in
 *  afterburner [K18]), an estimate. The flow gauge has the main engine only: with afterburner a quarter of the total [K16]. */
export function engineReadings(e, nozzle = 0) {
  if (!e || !e.present) return { flow: 0, rpm: 0, egt: 0, nozzle: 0 };
  const power = clamp((e.n1 - 65) / 35, 0, 1);
  return {
    flow: e.ff * 2.20462 / 1000 / (1 + 3 * e.ab), rpm: e.n1,
    egt: e.running ? 320 * clamp(e.n1 / 65, 0, 1) + 310 * power ** 1.5 + 48 * e.ab : 15 + 305 * clamp(e.n1 / 65, 0, 1), nozzle,
  };
}

function engineGauge(g, kind, value) {
  const { high, step, unit, sub, red } = gauges[kind], at = (v) => (-135 + 270 * v / high) * DEG;
  if (red) { g.strokeStyle = '#c8382c'; g.lineWidth = 9; g.beginPath(); g.arc(0, 0, 91, at(red) - Math.PI / 2, at(high) - Math.PI / 2); g.stroke(); }
  g.strokeStyle = ink; g.lineWidth = 4;
  for (let v = 0; v <= high + 1e-9; v += step / 2) {
    const a = at(v), major = Math.abs(v / step - Math.round(v / step)) < 1e-9, x = Math.sin(a), y = -Math.cos(a), inner = major ? 74 : 84;
    line(g, inner * x, inner * y, 96 * x, 96 * y);
    if (major) label(g, kind === 'nozzle' ? ['0', '¼', '½', '¾', '1'][Math.round(v * 4)] : kind === 'egt' ? v / 100 : v, 54 * x, 54 * y, 25);
  }
  label(g, unit, 0, 50, 24); label(g, sub, 0, 74, 15);
  needle(g, -135 + 270 * clamp(value, 0, high) / high, 84, 6);
  circle(g, 0, 0, 10); g.fillStyle = '#515650'; g.fill();
}

// the approach index of the AOA dial: a tick across the scale at 19.2 units
function onSpeedMark(g) {
  const a = (-135 + 270 * ON_SPEED / 30) * DEG, x = Math.sin(a), y = -Math.cos(a);
  g.strokeStyle = '#e6b752'; g.lineWidth = 7; line(g, 80 * x, 80 * y, 99 * x, 99 * y);
}

function drawInstruments(g, S, ctx) {
  const night = clamp(ctx.world?.environment?.night ?? 0, 0, 1);
  const engines = [0, 1].map((i) => engineReadings(S.engines[i], ctx.flight?.engines?.[i]?.nozzle ?? 0));
  const values = { asi: S.ias, alt: S.alt, vvi: S.vs / 1000, aoa: aoaUnits(S.aoa), g: S.g };
  for (const [kind, [x, y, size]] of Object.entries(cells)) {
    g.save(); g.translate(x + size / 2, y + size / 2);
    const k = (size / 2 - gutter) / 100; g.scale(k, k);
    circle(g, 0, 0, 100); g.fillStyle = face; g.fill();
    const [gauge, side] = kind.split('_');
    if (kind === 'adi' || kind === 'standby') attitude(g, S, night / 3);      // (under red light its ground would be the panel's brightest field)
    else if (kind === 'hsi') compass(g, S.hdgMag);
    else if (side) engineGauge(g, gauge, engines[side === 'L' ? 0 : 1][gauge]);
    else { if (kind === 'aoa') onSpeedMark(g); graduatedDial(g, kind, values[kind], scales); }
    if (night) { g.globalAlpha = 0.43 * night; circle(g, 0, 0, 100); g.fillStyle = '#190e05'; g.fill(); }
    g.restore();
  }
}

// The keys' real legends are not known (no free photo of the display lit): only the page and its scale are written
const mapPage = { colors: mono, title: 'NAV', labels: { top: [], bottom: ['', '', 'NAV', '', ''], left: ['▲', '', '▼'], right: [] } };

const STORES_LABELS = { top: [], bottom: ['', '', 'STORES', '', ''], left: [], right: [] };
function f4Mfd(env) {
  const frame = env.layer((g) => { g.fillStyle = '#000'; g.fillRect(0, 0, 1000, 1000); drawOsb(g, STORES_LABELS, 'STORES', mono.green); });
  return withStores(f16Hsd(env, mapPage), createStoresPage(env, { colors: mono, frame, title: 'STORES' }));
}

export const F4 = {
  // (fovDeg here: the glass carries its own layout in degrees, nothing is left to calibrate)
  'f4.hud': { vw: 1140, vh: 1000, size: 1024, transparent: true, fovDeg: hudView.height,
    create: (env) => createHud({ ...env, opts: { ...env.opts, fovDeg: hudView.height, boresight: hudView.top / hudView.height } }, 'f16', { onSpeed: onSpeedDeg }) },
  'f4.mfd': { vw: 1000, vh: 1000, size: 512, hz: 10, create: f4Mfd },
  'f4.rwr': { vw: 1000, vh: 1000, size: 256, hz: 10, create: (env) => f16Rwr(env, { colors: mono, legends: false }) },
  'f4.instruments': { vw: atlas, vh: atlas, size: 512, hz: 10, transparent: true, alphaTest: 0.45, create: () => drawInstruments },
};
