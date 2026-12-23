// The far shadow cascade is drawn every second frame, and at once after a camera cut (src/world-sf/environment-shadows.js).
import assert from 'node:assert/strict';
import * as THREE from 'three';
globalThis.location = { search: '' };
const { createShadowEconomy, cameraCut } = await import('../src/world-sf/environment-shadows.js');

const cam = new THREE.PerspectiveCamera(), at = cam.position.clone(), turn = cam.quaternion.clone();
assert.equal(cameraCut(at, turn, cam), false);
cam.rotateY(0.18); assert.equal(cameraCut(at, turn, cam), false, 'a fast turn: 10 degrees in a frame');
cam.rotateZ(0.15); assert.equal(cameraCut(at, turn, cam), true, 'with a roll on top');
cam.quaternion.identity(); cam.position.x = 8; assert.equal(cameraCut(at, turn, cam), false, '500 kt at 30 frames per second');
cam.position.x = 60; assert.equal(cameraCut(at, turn, cam), true, 'another camera');

let drawn = 0;
const sun = { castShadow: true, shadow: { mapSize: new THREE.Vector2(64, 64), map: { scissor: new THREE.Vector4(), texture: {}, depthTexture: {} }, _matrices: [new THREE.Matrix4(), new THREE.Matrix4()], _cascadeData: [0, 0], _frameExtents: new THREE.Vector2(2, 1), updateMatrices() {}, getViewportCount: () => 2 } };
const renderer = { properties: { get: () => ({}) }, shadowMap: { enabled: true, autoUpdate: true, render() { drawn = sun.shadow.getViewportCount(); } } };
const eco = createShadowEconomy(renderer, sun);
cam.position.set(0, 0, 0);
const frame = (c = cam) => { eco.beforeRender(c); renderer.shadowMap.render(); return drawn; };
frame(); const steady = [frame(), frame(), frame(), frame()];
assert.deepEqual([...steady].sort(), [1, 1, 2, 2], 'every second frame'); assert.notEqual(steady[0], steady[1]);
while (frame() !== 2);          // the next one would keep the far cascade
cam.rotateY(Math.PI);           // look back
assert.equal(frame(), 2, 'the cut draws both cascades');
for (let i = 0; i < 6; i++) { cam.rotateY(0.3); assert.equal(frame(), 2, 'and so does every frame of a turn that fast'); }
assert.ok([frame(), frame()].includes(1), 'then every second frame again');
assert.ok([frame(null), frame(null)].includes(1), 'no camera given: the plain schedule');
console.log('shadow-schedule: tamam');
