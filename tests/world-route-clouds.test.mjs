// node tests/world-route-clouds.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRouteClouds } from '../src/maps/world/route-clouds.js';

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(48,16/9,.5,118000);
const point = { lat:37.6, lon:-122.4, headingDeg:140, altitudeM:1250 };
const clouds = createRouteClouds({},scene);
const [mesh] = scene.children;
const u = mesh.material.uniforms, noise = u.uVolume.value;
function draw(height, frames = 1) {
  point.altitudeM = height;
  camera.position.set(39,height+105,105);
  camera.lookAt(0,height+6,-17);
  for (let i=0; i<frames; i++) clouds.update(point,1/60,camera);
}

assert.equal(mesh.visible,false);
draw(1250,60);
assert.equal(mesh.visible,false);
assert.equal(noise.version,0);
draw(10668);
assert.equal(mesh.visible,false);
draw(10668,60);
assert.equal(mesh.visible,true);
assert.equal(noise.version,1);
assert.equal(noise.wrapR,THREE.RepeatWrapping);
assert.ok(noise.image.data.some(v=>v>230));
assert.equal(mesh.material.depthTest,true);
assert.equal(mesh.material.depthWrite,false);
assert.ok(mesh.renderOrder < 0);
assert.equal(u.uFade.value,1);

// Same cloud on either side of the date line, even if the turn crosses north.
point.lon = 179.999999;
draw(18000);
const origin = u.uOrigin.value.clone();
point.lon = -179.999999;
point.headingDeg = 0;
draw(18000);
const delta = origin.sub(u.uOrigin.value);
assert.ok(delta.sub(delta.clone().round()).length() < .00001);
assert.ok(Math.abs(u.uAxes.value.determinant()-1) < 1e-12);
draw(1000);
assert.equal(mesh.visible,false);
assert.equal(noise.version,1);

const freed = [];
for (const item of [mesh.geometry,mesh.material,noise]) item.addEventListener('dispose',()=>freed.push(item));
clouds.dispose();
clouds.dispose();
draw(10668);
assert.equal(scene.children.length,0);
assert.equal(mesh.visible,false);
assert.equal(freed.length,3);
console.log('PASS  route cloud height, incremental volume, wraparound, depth and disposal');
