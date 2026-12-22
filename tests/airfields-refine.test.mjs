import assert from 'node:assert/strict';
import { refine } from '../tools/geo/tr/airfields-refine.mjs';

// A 400 m apron of 40 m squares over level ground with one hump.
const n = 11, p = [], i = [], label = [], along = [];
for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) { p.push(x*40, z*40); label.push(3); along.push(x*40, 7); }
for (let z = 0; z < n-1; z++) for (let x = 0; x < n-1; x++) { const a = z*n+x; i.push(a, a+n, a+1, a+1, a+n, a+n+1); }
const hump = (x, z) => 2*Math.exp(-((x-210)**2+(z-170)**2)/3000);
const mesh = { p: Float32Array.from(p), i: Uint16Array.from(i), attrs: { c: { a: Uint8Array.from(label), n: 1, step: true }, e: { a: Float32Array.from(along), n: 2 } } };

const same = refine(mesh, () => 12);
assert.deepEqual([...same.p], p, 'level ground needs no more triangles');
assert.deepEqual([...same.i], i);

const m = refine(mesh, hump);
const area = ({ p, i }) => { let s = 0; for (let t = 0; t < i.length; t += 3) { const [a, b, c] = [i[t], i[t+1], i[t+2]]; const v = ((p[2*b]-p[2*a])*(p[2*c+1]-p[2*a+1])-(p[2*c]-p[2*a])*(p[2*b+1]-p[2*a+1]))/2; assert.ok(v < 0, 'every triangle keeps its side up'); s -= v; } return s; };
assert.ok(Math.abs(area(m)-160000) < 1);
assert.ok(m.i.length > i.length*1.5 && m.i.length < i.length*14, `only the hump gets finer: ${m.i.length/3}`);
assert.ok(m.attrs.c.a.every(v => v === 3) && m.attrs.c.a.length === m.p.length/2);
for (let v = 0; v < m.p.length/2; v++) assert.ok(Math.abs(m.attrs.e.a[2*v]-m.p[2*v]) < 1e-3 && m.attrs.e.a[2*v+1] === 7);
// no cracks: an edge belongs to two triangles, or lies on the rim
const edges = new Map();
for (let t = 0; t < m.i.length; t += 3) for (let k = 0; k < 3; k++) { const e = [m.i[t+k], m.i[t+(k+1)%3]].sort((a, b) => a-b).join(); edges.set(e, (edges.get(e) || 0)+1); }
for (const [e, count] of edges) {
  const [a, b] = e.split(',').map(Number), rim = [0, 1].some(k => [0, 400].some(v => m.p[2*a+k] === v && m.p[2*b+k] === v));
  assert.equal(count, rim ? 1 : 2, 'open edge at '+[m.p[2*a], m.p[2*a+1]]);
}
let worst = 0;
for (let t = 0; t < m.i.length; t += 3) for (const [u, v] of [[1/3, 1/3], [.5, .5], [.5, 0], [0, .5]]) {
  const w = 1-u-v, q = [m.i[t], m.i[t+1], m.i[t+2]], x = u*m.p[2*q[0]]+v*m.p[2*q[1]]+w*m.p[2*q[2]], z = u*m.p[2*q[0]+1]+v*m.p[2*q[1]+1]+w*m.p[2*q[2]+1];
  worst = Math.max(worst, Math.abs(hump(x, z)-u*hump(m.p[2*q[0]], m.p[2*q[0]+1])-v*hump(m.p[2*q[1]], m.p[2*q[1]+1])-w*hump(m.p[2*q[2]], m.p[2*q[2]+1])));
}
assert.ok(worst < .032, 'follows the hump: '+worst);
console.log(`PASS pavement follows the ground without cracks: ${i.length/3} -> ${m.i.length/3} triangles, ${(worst*100).toFixed(1)} cm at most`);
