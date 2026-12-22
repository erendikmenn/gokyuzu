// The day look's switches, the shared colour of air and the far plane (src/world-sf/lookfx.js, environment-atmosphere.js).
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { LOOK_PARTS, parseSwitches } from '../src/world-sf/lookfx.js';
import { ATMO, DAY_GRADE, dayAirGLSL, dayGrade, farPlane, patchAerialPerspective } from '../src/world-sf/environment-atmosphere.js';

const on = (q) => Object.entries(parseSwitches(q, 'lookfx', LOOK_PARTS)).filter(([, v]) => v).map(([k]) => k).join();
assert.equal(on(''), LOOK_PARTS.join()); assert.equal(on('?lookfx=0'), ''); assert.equal(on('?lookfx=grade'), 'grade');
assert.equal(on('?lookfx=-grade'), LOOK_PARTS.filter((k) => k !== 'grade').join());

// the ground drawn reaches the real horizon's direction at every height the aircraft reach
for (const h of [0, 150, 2000, 6000, 12000, 18000]) {
  const dip = Math.acos(ATMO.Rg / (ATMO.Rg + h)), far = farPlane(h);
  assert.ok(far >= 80000 && Math.atan(h / far) <= dip + 1e-9, `no sky below the horizon at ${h} m`);
}
assert.equal(farPlane(1700), 80000, 'nothing more is drawn in low flight');

// the classic look keeps its haze; the day look puts one colour of air on haze and dome
const p = { sunDir: new THREE.Vector3(0, 1, 0), sunColor: [1, 1, 1], ambient: [0.1, 0.1, 0.1] }, chunk = () => THREE.ShaderChunk.fog_pars_fragment;
patchAerialPerspective(p);
assert.ok(!chunk().includes('sfBend') && !chunk().includes(DAY_GRADE.add[2].toFixed(6)));
patchAerialPerspective({ ...p, grade: DAY_GRADE, curve: true });
assert.ok(chunk().includes('sfBend'));
const G = DAY_GRADE, lit = (a) => a.map((x) => x.toFixed(6)).join(','), less = (a, b) => a.map((x, k) => x - b[k]);
for (const g of [G.low, G.sun, G.add, G.glow]) assert.ok(dayAirGLSL(1).includes(lit(g)));   // (the haze has them as differences: near + w (low - near + m (sun - low)))
for (const g of [G.near, less(G.low, G.near), less(G.sun, G.low), G.add, G.glow]) assert.ok(chunk().includes(lit(g)), 'haze and dome share the grade');
// a low sun has a grade of its own (the day's gain of blue makes orange light lilac)
assert.deepEqual(dayGrade(20), DAY_GRADE); assert.ok(dayGrade(5).low[2] < dayGrade(10).low[2] && dayGrade(10).low[2] < DAY_GRADE.low[2]);
console.log('PASS look switches, one colour of air, far plane reaches the horizon');
