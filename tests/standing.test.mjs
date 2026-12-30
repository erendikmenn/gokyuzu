// What stands still is placed once (src/world-sf/standing.js): no matrix is composed again, everything is where it was, and what comes later still gets its place.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { freeze } from '../src/world-sf/standing.js';

let composed = 0;
const compose = THREE.Object3D.prototype.updateMatrix;
THREE.Object3D.prototype.updateMatrix = function () { composed++; return compose.call(this); };
const field = () => {
  const scene = new THREE.Scene(), group = new THREE.Group(), apt = new THREE.Group(); scene.add(group); group.add(apt);
  for (let i = 0; i < 20; i++) { const part = new THREE.Group(); part.position.set(100 * i, 5, -30); part.rotation.y = i / 5; const m = new THREE.Mesh(); m.position.y = 2; m.visible = i % 2 > 0; part.add(m); apt.add(part); }
  return { scene, group, apt };
};
const places = (root) => { const out = []; root.traverse((o) => out.push(...o.matrixWorld.elements)); return out; };
const a = field(), b = field();
a.scene.updateMatrixWorld(); freeze(b.apt, '');
assert.deepEqual(places(b.apt), places(a.apt), 'where three puts them');
composed = 0; a.scene.updateMatrixWorld(); const before = composed;
composed = 0; b.scene.updateMatrixWorld(); assert.ok(before === 43 && composed === 2, `${before} → ${composed}: only the scene and the layer`);
const late = new THREE.Mesh(); late.position.set(1, 2, 3); b.apt.children[4].add(late); b.scene.updateMatrixWorld();
assert.deepEqual(new THREE.Vector3().setFromMatrixPosition(late.matrixWorld).toArray(), new THREE.Vector3(1, 2, 3).applyMatrix4(b.apt.children[4].matrixWorld).toArray(), 'what comes later is placed');
freeze(b.apt, ''); composed = 0; b.scene.updateMatrixWorld(); assert.equal(composed, 2);
const c = field(); freeze(c.apt, '?freeze=0'); composed = 0; c.scene.updateMatrixWorld(); assert.equal(composed, 43, 'switched off: as before');
// the airports freeze a field when it is built, when its heavy part has come and when that was refined; the world its stand-ins
{
  const text = (f) => fs.readFileSync(new URL(`../src/world-sf/${f}`, import.meta.url), 'utf8'), A = text('airports.js');
  assert.match(A, /group\.updateMatrixWorld\(true\);\s*freeze\(apt\.root\);\s*return apt;/); assert.match(A, /applyQuality\(apt\);\s*freeze\(apt\.root\);\s*if \(!apt\.propsLost\) refine\(apt\);/); assert.match(A, /if \(here\(\)\) freeze\(apt\.root\);/);
  assert.match(text('index.js'), /freeze\(group\);\s*scene\.add\(group\);/);
}
console.log(`PASS standing things: ${before} matrices a frame → 2`);
