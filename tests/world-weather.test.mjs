// node tests/world-weather.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRouteClouds } from '../src/maps/world/route-clouds.js';

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(48,16/9,.5,118000);
const point = { lat:36.59, lon:29.12, headingDeg:0, altitudeM:0 };
const renderer = { getDrawingBufferSize: out => out.set(640,360) };
const clouds = createRouteClouds(renderer,scene);
const [deck] = scene.children;
const uniforms = deck.material.uniforms;
function trail(height, dt=1/60, ground=0) {
  point.altitudeM = height;
  camera.position.set(8,height+27,112);
  camera.lookAt(0,height+3,-28);
  camera.updateMatrixWorld();
  clouds.update(point,dt,camera,ground);
}

trail(0);
for (let i=0; !uniforms.uVolume.value.version && i<200; i++) {
  await new Promise(resolve=>setTimeout(resolve,10));
}
for (const height of [0,500,1800,2072,2073,2074,3200,7000]) {
  trail(height);
  assert.ok(deck.visible && uniforms.uFade.value>0, 'trail at '+height);
}
trail(4900,1/60,4500);
assert.equal(deck.visible,false);
assert.equal(uniforms.uFade.value,0);
trail(3800,0,3100);
assert.ok(uniforms.uFade.value>0 && uniforms.uFade.value<1);

trail(200);
camera.rotation.set(-.55,0,0);
camera.updateMatrixWorld();
clouds.update(point,0,camera);
assert.equal(deck.visible,false);
camera.rotateZ(Math.PI/2);
camera.updateMatrixWorld();
clouds.update(point,0,camera);
assert.equal(deck.visible,true,'sky visible on banked wing');
clouds.setLandscape(false);
trail(200);
assert.equal(deck.visible,false);
clouds.setLandscape(true);
trail(200);
assert.equal(deck.visible,true);
clouds.dispose();
assert.equal(scene.children.length,0);
console.log('PASS  ground-to-cruise sky, banked wing, high terrain and classic view');
