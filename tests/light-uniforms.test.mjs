// The lights go to a program once per render() call, every other uniform as before (src/core/light-uniforms.js).
import assert from 'node:assert/strict';
import { sendLightsOnce } from '../src/core/light-uniforms.js';

const sent = [];
const uniform = (id, tag) => ({ id, setValue(gl, v, textures) { assert.equal(this.id, id); sent.push([tag, id, v, textures]); } });
const program = (tag, ready = true) => { const seq = ['sunLights', 'sunShadowMatrix', 'diffuse', 'map'].map((id) => uniform(id, tag)); let asked = 0;
  return { tag, ready, isReady() { return this.ready; }, getUniforms() { asked++; return { seq }; }, get asked() { return asked; }, seq }; };
const draw = (p, values) => { for (const u of p.seq) u.setValue('gl', values[u.id], 'tex'); };
const inMats = [3, 4];
const count = (f) => { sent.length = 0; f(); return sent.length; };

const A = program('A'), B = program('B', false), sun = [{ color: 1 }], other = [{ color: 2 }], mats = [1, 2], val = (l = sun) => ({ sunLights: l, sunShadowMatrix: mats, diffuse: 7, map: 't' });
let body = () => {};
const renderer = { info: { programs: [A, B], render: { frame: 0 } }, render(...a) { this.info.render.frame++; body(...a); return a.length; } };
const once = sendLightsOnce(renderer);

// the first draw sends everything, the later ones all but the lights; a program that is still linking is left alone and not asked for its uniforms
body = () => {
  assert.equal(count(() => draw(A, val())), 4); assert.equal(count(() => draw(A, val())), 2); assert.deepEqual(sent.map((x) => x[1]), ['diffuse', 'map']);
  assert.equal(count(() => draw(B, val())), 4); assert.equal(count(() => draw(B, val())), 4);
  assert.equal(count(() => draw(A, val())), 2);   // (back to a program of this picture)
  assert.equal(count(() => draw(A, val(other))), 3);   // (another render state's lights)
  assert.equal(count(() => draw(A, val())), 3);
};
assert.equal(renderer.render(1, 2, 3), 3); assert.equal(B.asked, 0); assert.equal(A.asked, 1);
// the next picture: once again, though the arrays are the same ones (their numbers are new); B has linked meanwhile
B.ready = true;
body = () => { for (const p of [A, B]) { assert.equal(count(() => draw(p, val())), 4); assert.equal(count(() => draw(p, val())), 2); } };
renderer.render(); assert.equal(B.asked, 1); assert.equal(A.asked, 1);
// a render() inside a render(): what comes after it sends again
let inner = false;
body = () => {
  if (inner) { draw(A, { ...val(other), sunShadowMatrix: inMats }); return; }   // (each depth of render() has arrays of its own)
  assert.equal(count(() => draw(A, val())), 4); inner = true; renderer.render(); inner = false;
  assert.equal(count(() => draw(A, val())), 4); assert.equal(count(() => draw(A, val())), 2);
};
renderer.render();
// a program that comes and goes, in the middle of a picture too
const C = program('C'), D = program('D', false);
body = () => { if (!renderer.info.programs.includes(C)) renderer.info.programs.push(C); assert.equal(count(() => { draw(C, val()); draw(C, val()); }), 8); };
renderer.render();
body = () => { assert.equal(count(() => { draw(C, val()); draw(C, val()); }), 6); };
renderer.render();
renderer.info.programs = [A, D]; body = () => {}; renderer.render(); renderer.info.programs = [A]; D.ready = true; renderer.render(); assert.equal(D.asked, 0);
// a lamp that is off goes out once and not again while it stays off, wherever it moves; lit, it goes every picture; put out, once more
const lamp = (n) => ({ id: String(n), setValue(gl, v) { sent.push([n, v.color.r, v.position]); } });
const spots = { id: 'spotLights', seq: [lamp(0), lamp(1)], setValue(gl, v) { for (const u of this.seq) u.setValue(gl, v[u.id]); } };
const E = { isReady: () => true, getUniforms: () => ({ seq: [spots] }) }, colour = (r) => ({ r, g: 0, b: 0 });
const beams = [{ color: colour(0), position: 1 }, { color: colour(3), position: 1 }];
renderer.info.programs = [E];
const step = () => { let n; body = () => { n = count(() => { spots.setValue('gl', beams); spots.setValue('gl', beams); }); }; renderer.render(); return [n, sent.map((x) => x[0]).join('')]; };
assert.deepEqual(step(), [2, '01']); beams[0].position = 2; assert.deepEqual(step(), [1, '1']); assert.deepEqual(step(), [1, '1']);
beams[0].color.r = 5; beams[0].position = 3; assert.deepEqual(step(), [2, '01']); assert.equal(sent[0][2], 3); assert.deepEqual(step(), [2, '01']);
beams[0].color.r = beams[1].color.r = 0; assert.deepEqual(step(), [2, '01']); assert.deepEqual(step(), [0, '']);
// off: as three does it
once.on = false; body = () => { assert.equal(count(() => { draw(A, val()); draw(A, val()); }), 8); }; renderer.render();
console.log('light-uniforms: ok');
