// Falling snow around the aircraft: the clouds' own near snow (src/world-sf/rain-near.js) without the clouds, which fly only
// in free flight. A mission sets how hard it snows (`snow`: 0 .. 1) and its air and ground (`air`: { haze, snowLine },
// src/world-sf/environment.js and terrain.js). One draw; nothing is allocated per frame.
import * as THREE from 'three';
import { createNearRain } from '../../../world-sf/rain-near.js';
import { stormUniforms } from '../../../world-sf/cloud-storm.js';
import { KT, dirOf } from '../../util.js';

export function create({ mission, state, scene, camera, flight }) {
  const w = mission.weather || {}, { dx, dz } = dirOf((w.windFromDeg || 0) + 180), blow = (w.windKt || 0) * KT / 6;   // (rain-near counts the wind in sixths)
  // the light a flake shows: the white of the overcast sky and of the snow under it
  const sky = new THREE.DataTexture(new Float32Array([0.62, 0.68, 0.78, 1, 0.55, 0.60, 0.68, 1]), 2, 1, THREE.RGBAFormat, THREE.FloatType);
  sky.needsUpdate = true;
  const fall = createNearRain({ scene, sky, storm: stormUniforms(false), wind: { x: dx * blow, z: dz * blow } });
  const o = { rate: mission.snow ?? 0.5, snow: 1, cam: camera.position, v: new THREE.Vector3(), dt: 0, inside: false, width: 1, height: 1 };
  const last = new THREE.Vector3().copy(camera.position), size = new THREE.Vector2((globalThis.innerWidth || 1280), (globalThis.innerHeight || 720)).multiplyScalar(globalThis.devicePixelRatio || 1);
  fall.mesh.onBeforeRender = (r) => { r.getDrawingBufferSize(size); };   // (the picture is drawn smaller than the screen on many phones: flakes keep their width in its pixels)
  const draw = (dt) => {
    // how fast the eye moves through the flakes: with the aircraft, or not at all from the tower; a cut to another view is no movement
    if (dt > 0) { o.v.subVectors(camera.position, last).divideScalar(dt); if (o.v.lengthSq() > 1e6) { const f = flight(); if (f && f.velocity) o.v.copy(f.velocity); else o.v.set(0, 0, 0); } }
    last.copy(camera.position);
    o.dt = dt; o.inside = !!state.cameraRig && state.cameraRig.view === 'cockpit';
    o.width = size.x; o.height = size.y;
    fall.update(o);
  };
  return {
    /** Visible before the pre-warm frames, so its program is compiled behind the loading screen. */
    prepare() { draw(0); },
    update(dt) { draw(dt); },
    get falling() { return fall.mesh.visible; },
  };
}
