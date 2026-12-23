// F-16 HUD regression reference: the stroke list of the F-16 HUD for a grid of flight states, hashed per state.
// `node tests/hud-f16-golden.mjs <src root> > tests/fixtures/hud-f16-golden.json` regenerates it from a source tree
// (it was made from staging fc6f155, before the F-22 ladder work); tests/hud-f16.test.mjs compares the current HUD.
import { createHash } from 'node:crypto';

export function f16States() {
  const out = [];
  for (const pitch of [-60, -25, -8, 0, 4, 10, 18, 35, 70]) for (const fpa of [-30, -3, 0, 5, 20]) for (const roll of [-150, -60, -20, 0, 15, 45, 120]) {
    out.push({ pitch, fpa, roll, drift: (roll % 7) * 0.8, gearHandleDown: pitch === 10, onGround: false });
  }
  return out;
}

export function strokeHash(createHud, state) {
  const ops = [];
  const r = (v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v);
  const g = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (...a) => ops.push([k, ...a.map(r)])), set: (t, k, v) => { t[k] = v; return true; } });
  const draw = createHud({ opts: {}, vw: 1000 }, 'f16');
  draw(g, { x: 0, z: 0, hdg: 124, hdgMag: 124, decl: 0, ias: 300, gs: 310, alt: 5000, radioAlt: 5000, vs: 0, g: 1, mach: 0.5,
    aoa: state.pitch - state.fpa, warn: {}, t: 0, ...state }, { flight: {}, nav: { airports: [] } });
  return createHash('sha1').update(JSON.stringify(ops)).digest('hex');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = process.argv[2];
  const { createHud } = await import(`${root}/src/avionics/hud.js`);
  const states = f16States();
  console.log(JSON.stringify({ source: 'staging fc6f155 src/avionics/hud.js', states: states.length, hashes: states.map((s) => strokeHash(createHud, s)) }));
}
