// node tests/world-route-clouds.test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createRouteClouds } from '../src/maps/world/route-clouds.js';

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(48,16/9,.5,118000);
const point = { lat:37.6, lon:-122.4, headingDeg:140, altitudeM:1250 };
const previous = {}, size = new THREE.Vector2(640,360);
let active = previous, march, small, passes = 0, fail = false;
const renderer = {
  getDrawingBufferSize: out => out.copy(size),
  getRenderTarget: () => active,
  getActiveCubeFace: () => 2,
  getActiveMipmapLevel: () => 1,
  setRenderTarget(t,face,mip) {
    if (t === previous) assert.deepEqual([face,mip],[2,1]);
    active = t;
  },
  render(o,cam) {
    assert.equal(cam,camera);
    assert.ok(o.isMesh && !o.parent);
    assert.notEqual(active,previous);
    assert.ok(active.width*active.height <= 864*486);
    small = active;
    march = o.material;
    passes++;
    if (fail) throw Error('lost context');
  },
};
const clouds = createRouteClouds(renderer,scene);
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
assert.equal(noise.image.data,null);
draw(10668);
assert.equal(mesh.visible,false);
draw(1250);
await new Promise(resolve=>setTimeout(resolve,10));
assert.equal(noise.image.data,null);
draw(10668);
for (let i=0; !noise.version && i<200; i++) await new Promise(resolve=>setTimeout(resolve,10));
assert.equal(noise.version,1);
draw(10668,60);
assert.equal(mesh.visible,true);
assert.equal(noise.version,1);
assert.equal(noise.wrapR,THREE.RepeatWrapping);
assert.ok(noise.image.data.some(v=>v>230));
assert.equal(mesh.material.depthTest,true);
assert.equal(mesh.material.depthWrite,false);
assert.ok(mesh.renderOrder < 0);
assert.equal(u.uFade.value,1);
assert.equal(u.uPixel.value,2*camera.projectionMatrixInverse.elements[5]/360);

// The route camera backs away from the aircraft as the canvas narrows.
camera.position.set(156,point.altitudeM+420,420);
clouds.update(point,0,camera);
assert.ok(u.uClearance.value > camera.position.distanceTo(new THREE.Vector3(0,point.altitudeM,0))+40);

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

// Direct at small sizes. At large sizes just the cloud quad goes through the smaller target.
assert.equal(passes,0);
const direct = mesh.material;
size.set(1920,1080);
draw(10668);
assert.equal(passes,1);
assert.equal(active,previous);
assert.equal(mesh.material.uniforms.uClouds.value,small.texture);
assert.equal(u.uPixel.value,2*camera.projectionMatrixInverse.elements[5]/small.height);
const composite = mesh.material;
size.set(1280,960);
draw(10668);
assert.ok(Math.abs(small.width/small.height-4/3) < .005);
assert.equal(mesh.material,composite);
draw(1250);
assert.equal(passes,2);
fail = true;
assert.throws(()=>draw(10668),/lost context/);
assert.equal(active,previous);
assert.equal(mesh.visible,false);
size.set(640,360);
draw(10668);
assert.equal(mesh.material,direct);
const freed = [];
const resources = [mesh.geometry,direct,noise,small,march,composite];
for (const item of resources) item.addEventListener('dispose',()=>freed.push(item));
clouds.dispose();
clouds.dispose();
draw(10668);
assert.equal(scene.children.length,0);
assert.equal(mesh.visible,false);
assert.equal(freed.length,resources.length);
assert.equal(new Set(freed).size,resources.length);

const pending = createRouteClouds(renderer,scene);
const pendingTexture = scene.children[0].material.uniforms.uVolume.value;
pending.update(point,1/60,camera);
pending.dispose();
await new Promise(resolve=>setTimeout(resolve,10));
assert.equal(pendingTexture.image.data,null);
console.log('PASS  route cloud height, incremental volume, wraparound, resolution, target restoration and disposal');
