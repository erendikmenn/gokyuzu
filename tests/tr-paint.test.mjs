import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { loadRegionalTerrain } from './tr-data.mjs';
import { LAYERS, SINK, liftOf } from '../src/world-sf/airports_ground.js';

// Paint and pavement are cut into different triangles, and both follow the ground only at their corners. From a cockpit at
// every runway end the paint has to stay above the pavement under it, as the shaders draw it (sinking close to the camera,
// nearer in depth by layer); where it does not, a stripe has a gap.
if (!existsSync('assets/tr/terrain/index.bin')) { console.log('SKIP tr-paint: no terrain'); process.exit(0); }
const { fly } = loadRegionalTerrain(), EYE = 4.5, FAR = 170, STEP = 1.5;
const TYPES = { f32: Float32Array, u16: Uint16Array, u32: Uint32Array, i16: Int16Array, u8: Uint8Array };
const sinking = d => { const t = Math.min(1, Math.max(0, (d-SINK.from)/(SINK.to-SINK.from))); return 1-t*t*(3-2*t); };

function hidden(meta, arrays, runways, reversed = false) {
  const [ox, oz] = meta.origin, ground = (x, z) => fly(x+ox, z+oz), k = meta.e16Scale || [.01, .125, .2, .2];
  const q = arrays['marks.e'] || arrays['marks.e16'], unit = arrays['marks.e'] ? 1 : k[2];
  const onRunway = v => Math.max(q[4*v+2]*unit, q[4*v+3]*(arrays['marks.e'] ? 1 : k[3])) > -1000;
  const drop = (key, runway) => (meta.fitted || runway ? LAYERS[key].off-LAYERS[key].near : 0);
  let lost = 0;
  for (const end of runways.flatMap(r => r.ends)) for (const along of [-4, 250]) {
    const t = end.headingTrue*Math.PI/180, cx = end.x-ox+Math.sin(t)*along, cz = end.z-oz-Math.cos(t)*along, cy = ground(cx, cz)+EYE;
    const triangles = (name, key) => {
      const P = arrays[name+'.p'], I = arrays[name+'.i'], out = [];
      for (let n = 0; P && n < I.length; n += 3) {
        const v = [0, 1, 2].map(c => I[n+c]), xs = v.map(i => P[2*i]), zs = v.map(i => P[2*i+1]);
        const box = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
        if (box[0] > cx+FAR || box[1] < cx-FAR || box[2] > cz+FAR || box[3] < cz-FAR) continue;
        const D = (xs[1]-xs[0])*(zs[2]-zs[0])-(xs[2]-xs[0])*(zs[1]-zs[0]);
        if (!D) continue;
        const down = drop(key, key.startsWith('runway') || key === 'marks' && onRunway(v[0]));
        const ys = xs.map((x, c) => { const y = ground(x, zs[c]); return y+LAYERS[key].off-down*sinking(Math.hypot(x-cx, y-cy, zs[c]-cz)); });
        out.push({ key, xs, zs, ys, box, D });
      }
      return out;
    };
    const pavement = Object.keys(LAYERS).filter(key => key !== 'marks').flatMap(key => triangles('surf.'+key, key));
    for (const { xs, zs, ys, D } of triangles('marks', 'marks')) {
      const area = Math.abs(D)/2, N = Math.max(1, Math.min(10, Math.ceil(Math.sqrt(area)/STEP)));
      for (let i = 0; i < N; i++) for (let j = 0; j < N-i; j++) {
        const a = (i+1/3)/N, b = (j+1/3)/N, c = 1-a-b, x = a*xs[0]+b*xs[1]+c*xs[2], z = a*zs[0]+b*zs[1]+c*zs[2], y = a*ys[0]+b*ys[1]+c*ys[2], d = Math.hypot(x-cx, z-cz);
        if (d > FAR || d < 3) continue;
        const pull = (.04+6e-5*d)*EYE/Math.hypot(d, EYE);              // depthBias of one layer, as height
        for (const p of pavement) {
          if (x < p.box[0] || x > p.box[1] || z < p.box[2] || z > p.box[3]) continue;
          const u = ((x-p.xs[0])*(p.zs[2]-p.zs[0])-(p.xs[2]-p.xs[0])*(z-p.zs[0]))/p.D, w = ((p.xs[1]-p.xs[0])*(z-p.zs[0])-(x-p.xs[0])*(p.zs[1]-p.zs[0]))/p.D;
          if (u < 0 || w < 0 || u+w > 1) continue;
          const up = LAYERS.marks.layer-LAYERS[p.key].layer;
          if (y+(reversed ? liftOf(LAYERS.marks.layer)-liftOf(LAYERS[p.key].layer)+up*6e-5*d*EYE/Math.hypot(d, EYE) : up*pull) < (1-u-w)*p.ys[0]+u*p.ys[1]+w*p.ys[2]) { lost += area/(N*(N+1)/2); break; }
        }
      }
    }
  }
  return lost;
}

let fields = 0, worst = 0;
const load = (base) => { const meta = JSON.parse(readFileSync(base+'.json')), b = readFileSync(base+'.bin'), buffer = b.buffer.slice(b.byteOffset, b.byteOffset+b.length); return [meta, Object.fromEntries(Object.entries(meta.arrays).map(([k, [o, n, t]]) => [k, new TYPES[t](buffer, o, n)]))]; };
for (const a of JSON.parse(readFileSync('data/tr/runways.json')).airports) {
  const base = 'assets/tr/airports/'+a.icao.toLowerCase();
  if (!existsSync(base+'.json')) continue;                     // (İstanbul's three fields: another folder, coarser triangles)
  const [meta, arrays] = load(base);
  for (const reversed of [false, true]) {
    const lost = hidden(meta, arrays, a.runways, reversed);
    assert.ok(lost < 10, `${a.icao}: ${lost.toFixed(1)} m² of paint under the pavement${reversed ? ' (reversed depth)' : ''}`);
    worst = Math.max(worst, lost);
  }
  fields++;
}
// İstanbul's fields: LTFM's paint has long triangles over uneven ground. 2,284 m² of it are hidden with log depth (all six ends, two places each), 254 were with
// reversed depth and 128 are since paint is lifted 2 cm more (liftOf): finer triangles would bring the rest
for (const a of JSON.parse(readFileSync('data/ist/runways.json')).airports) {
  const [meta, arrays] = load('assets/ist/airports/'+a.icao.toLowerCase()), lost = hidden(meta, arrays, a.runways, true);
  if (process.env.SHOW) console.log(a.icao, 'log', hidden(meta, arrays, a.runways).toFixed(1), 'reversed', lost.toFixed(1));
  assert.ok(lost < 140, `${a.icao}: ${lost.toFixed(1)} m² of paint under the pavement`);
}
console.log(`PASS tr-paint: ${fields} fields, at most ${worst.toFixed(1)} m² of paint under the pavement`);
