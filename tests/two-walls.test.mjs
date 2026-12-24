// A canopy's far and near wall with a material each (src/aircraft/two-walls.js): drawn from the same geometry in the same order as three's own two passes,
// the far one always with the near one's values. Run: node tests/two-walls.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { splitWalls, turned } from '../src/aircraft/two-walls.js';
import { installInnerGlass } from '../src/aircraft/inner-glass.js';
import { kinds } from '../src/core/program-switch.js';

const glass = () => Object.assign(new THREE.MeshPhysicalMaterial({ name: 'canopy_glass_rt', transparent: true, opacity: 0.26, side: THREE.DoubleSide, color: 0x445566 }), { onBeforeCompile() { return 'patched'; } });
const root = new THREE.Group(), g = new THREE.BoxGeometry(2, 1, 1), mat = glass(), a = new THREE.Mesh(g, mat), b = new THREE.Mesh(new THREE.BoxGeometry(), mat), flat = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ transparent: true, side: THREE.DoubleSide }));
g.clearGroups(); b.geometry.clearGroups(); flat.material.forceSinglePass = true; root.add(a, b, flat);
assert.ok(turned(mat) && !turned(flat.material));
assert.equal(splitWalls(root), 2);
const [far, near] = a.material;
assert.equal(near, mat); assert.equal(b.material, a.material); assert.equal(flat.material.side, THREE.DoubleSide);
assert.equal(far.side, THREE.BackSide); assert.equal(near.side, THREE.FrontSide); assert.ok(far.isMeshPhysicalMaterial && far.id !== near.id && far.uuid !== near.uuid);
assert.equal(kinds(root).filter((o) => o.material === far || o.material === near).length, 2);   // (a change of quality links both ahead)
assert.deepEqual(g.groups, [{ start: 0, count: Infinity, materialIndex: 0 }, { start: 0, count: Infinity, materialIndex: 1 }]);
// neither is one three would turn around again, whatever the rig changes; what it changes reaches both, a patch too
near.opacity = 0.035; near.color.set(0xff0000); near.envMapIntensity = 0.5; const v = far.version; near.needsUpdate = true;
assert.equal(far.opacity, 0.035); assert.equal(far.color.getHex(), 0xff0000); assert.equal(far.envMapIntensity, 0.5); assert.equal(far.version, v + 1); assert.equal(far.onBeforeCompile(), 'patched'); assert.ok(!turned(far) && !turned(near));
assert.equal(splitWalls(root), 0);   // (a model from the cache comes by again)
// each has its own listeners (three frees a material's programs there), and the far one goes with the near one, once
let gone = []; near.addEventListener('dispose', () => gone.push('near')); far.addEventListener('dispose', () => gone.push('far')); near.dispose(); assert.deepEqual(gone.sort(), ['far', 'near']); near.dispose(); assert.deepEqual(gone.filter((x) => x === 'far').length, 1);
// the simple glass of the pilot's seat takes the place of both and gives it back
const env = new THREE.CubeTexture(); env.mipmaps = [1, 2, 3]; let seen = 0;
const rig = { object: root, setView() { seen++; } }, inner = installInnerGlass(rig, () => true, () => ({ env, envIntensity: 1, sun: new THREE.Color(1, 1, 1), sunDir: new THREE.Vector3(0, 1, 0) }));
assert.equal(inner.panes.length, 2); const both = a.material;
rig.setView('cockpit'); assert.ok(a.material.isShaderMaterial); assert.equal(a.material.uniforms.uAlpha.value, 0.035);
rig.setView('chase'); assert.equal(a.material, both); assert.equal(seen, 2);
let compiled = null; inner.warm((o) => { compiled = o.material; }); assert.ok(compiled.isShaderMaterial); assert.equal(a.material, both);
// the sun under the floor stays off both walls of the full glass (inner-glass.test.mjs has the rule itself; a pair was passed over once)
const texts = [far, near].map((m) => { const sh = { uniforms: {}, fragmentShader: THREE.ShaderLib.physical.fragmentShader }; m.onBeforeCompile(sh); return sh; });
assert.ok(texts[0].uniforms.uSunIn && texts[0].uniforms.uSunIn === texts[1].uniforms.uSunIn); assert.ok(texts.every((t) => t.fragmentShader.includes('directLight.color *= uSunIn;'))); assert.equal(far.customProgramCacheKey(), near.customProgramCacheKey());
console.log('two-walls: ok');
