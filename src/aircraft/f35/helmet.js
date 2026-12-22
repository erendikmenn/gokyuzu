// The F-35 has no head-up display: its symbols are in the pilot's helmet. Ahead of the aircraft they form a picture that
// stays on the world (a surface about the eye that turns with the aircraft, so there is no parallax). When the head
// turns away, a line of figures goes with it. Both parts come from one canvas (src/avionics/f35.js, HELMET).
import * as THREE from 'three';

// The same numbers as HELMET there. The avionics are a chunk of their own that this file must not pull in.
const WIDTH = 30, HEIGHT = 28, ABOVE = 11.5, UNITS = 50, STRIP = 160;
const REACH = 1.24;                    // metres: beyond the glareshield, inside the windscreen
const LINE = { width: 23, up: 13.5 };  // degrees in the head's own frame
const DEG = Math.PI / 180;
const SHIFT = new THREE.Matrix4().makeTranslation(.0014, -.0014, 0);

/** A patch of a sphere about the eye: `v` runs from the top, and the canvas is linear in degrees. */
function patch(width, top, height, v0, v1, nu, nv) {
  const at = [], uv = [], index = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const az = (i / nu - .5) * width * DEG, el = (top - height * j / nv) * DEG;
    at.push(REACH * Math.sin(az) * Math.cos(el), REACH * Math.sin(el), -REACH * Math.cos(az) * Math.cos(el));
    uv.push(i / nu, 1 - (v0 + (v1 - v0) * j / nv));
    if (i < nu && j < nv) { const a = j * (nu + 1) + i, b = a + nu + 1; index.push(a, b, a + 1, b, b + 1, a + 1); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  return geo;
}

/** Adds the helmet's surfaces to the cockpit. The app binds the live canvas to `screen_helmet`. A cockpit keeps its
 *  helmet when it moves from the stand-in to the full aircraft. */
export const addHelmet = cabin => cabin.userData.helmet ??= build(cabin);

function build(cabin) {
  const part = HEIGHT * UNITS / (HEIGHT * UNITS + STRIP);
  const blank = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  const ahead = new THREE.Mesh(patch(WIDTH, ABOVE, HEIGHT, 0, part, 10, 6), blank);
  const tall = LINE.width * STRIP / (WIDTH * UNITS);
  const aside = new THREE.Mesh(patch(LINE.width, LINE.up + tall / 2, tall, part, 1, 8, 1), blank);
  // The same picture in black, a hair to the side: a shadow that costs no drawing on the canvas.
  const under = new THREE.Mesh(ahead.geometry, blank);
  ahead.name = 'screen_helmet';
  under.name = 'helmet_shadow';
  aside.name = 'helmet_line';
  aside.visible = under.visible = false;
  const nose = new THREE.Vector3(), sight = new THREE.Vector3(), up = new THREE.Vector3(), side = new THREE.Vector3();
  for (const mesh of [under, ahead, aside]) {
    mesh.frustumCulled = false;
    mesh.renderOrder = mesh === under ? 5 : 6;
    mesh.castShadow = mesh.receiveShadow = false;
    cabin.add(mesh);
  }
  ahead.onBeforeRender = (renderer, scene, camera) => {
    ahead.matrixWorld.copy(cabin.matrixWorld).copyPosition(camera.matrixWorld);
    nose.setFromMatrixColumn(cabin.matrixWorld, 2);
    sight.setFromMatrixColumn(camera.matrixWorld, 2);
    const away = nose.angleTo(sight) / DEG, low = Math.asin(sight.dot(up.setFromMatrixColumn(cabin.matrixWorld, 1))) / DEG;
    // (seen from the next frame on: this frame's list of meshes is made)
    // Eyes on the panel or the consoles: nothing in the way.
    const turn = Math.atan2(Math.abs(sight.dot(side.setFromMatrixColumn(cabin.matrixWorld, 0))), sight.dot(nose)) / DEG;
    const inside = low > (turn < 50 ? 14 : 30);
    aside.visible = !!ahead.material.map && !inside && away > (aside.visible ? 27 : 31);
  };
  under.onBeforeRender = (renderer, scene, camera) => {
    under.matrixWorld.copy(cabin.matrixWorld).copyPosition(camera.matrixWorld).multiply(SHIFT);
  };
  aside.onBeforeRender = (renderer, scene, camera) => { aside.matrixWorld.copy(camera.matrixWorld); };
  let source = blank;
  return {
    /** The line shares the live canvas, but nothing in the cockpit may cover it. */
    follow() {
      if (ahead.material === source) return;
      source = ahead.material;
      // The canvas is hardly finer than the screen: no mip chain to build 30 times a second.
      if (source.map) { source.map.generateMipmaps = false; source.map.minFilter = THREE.LinearFilter; }
      source.depthTest = false;          // on the approach the runway and its marker lie behind the panel
      aside.material = source.clone();
      aside.material.depthTest = false;
      under.material = source.clone();
      under.material.color.set('#04120a');
      under.material.opacity = .85;
      under.visible = !!source.map;
    },
    dim(night) {
      if (!source.map) return;
      source.color.setScalar(1 - .4 * night);
      aside.material.color.copy(source.color);
    },
  };
}
