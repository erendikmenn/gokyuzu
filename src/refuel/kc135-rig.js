// Boeing KC-135R Stratotanker rig for the refuelling activity.
//
// Frame: metres, nose -Z, up +Y, right wing +X. The origin is the fuselage
// reference centre, halfway along the 41.53 m overall length on the axis of the
// 3.66 m upper lobe. With the gear down and the struts loaded the ground plane
// is y = GROUND_Y (also rig.groundY).
//
// Signs
//   setSurfaces  -1..1 as in the player rigs. aileron + rolls right, elevator +
//                lifts the nose, rudder + yaws the nose right.
//   setBoom      pitch: radians below the fuselage axis (nominal contact 30 deg).
//                yaw: radians, + swings the tip to the right wing side.
//                extend: metres of telescoping tube out of the fixed tube, 0..BOOM_EXTEND.
//                stowed: 0..1 (or boolean), blends to the latched position under the tail.
//   setDirectorLights  vertical + asks for UP, fore + asks for FORWARD (closer).
//                state: 'off' | 'ready' | 'contact' | 'disconnect'.
//   setWheels    angle: accumulated main wheel roll in radians, steer: nose wheel
//                angle in radians, + turns right.
import * as THREE from 'three';

export const GROUND_Y = -3.606;
export const BOOM_EXTEND = 5.8;                           // 8.7 m boom (28 ft) to 14.4 m (47 ft)
export const BOOM_LIMITS = { pitch: [.22, .87], yaw: .52, contactPitch: [.35, .70], contactYaw: .26, extend: [1.8, 5.6] };
const BOOM_PIVOT = [0, -1.0, 12.31];
const TUBE = 8.65;            // pivot to the fixed tube's mouth
const NOZZLE = -.1;           // mouth to nozzle tip with the tube fully in (recessed)
const STOWED = -.208;

const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x || 0));
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

// Collision capsules in model space: fuselage, wings (leading edge, middle and
// trailing edge rows, so a thin wing is not a fat tube), nacelles, tail. The boom
// is not here: it moves, and contact with it is the refuelling logic's business.
const HULL = (() => {
  const both = (a, b, r) => [{ a, b, r }, { a: [-a[0], a[1], a[2]], b: [-b[0], b[1], b[2]], r }];
  return [
    { a: [0, -.62, -19.9], b: [0, -.45, -18.2], r: .95 },
    { a: [0, -.28, -16.6], b: [0, -.28, 4.6], r: 2.11 },
    { a: [0, .02, 4.6], b: [0, .55, 12], r: 1.82 },
    { a: [0, .66, 12], b: [0, 1, 17.6], r: 1.05 },
    { a: [0, 2.6, 13.4], b: [0, 8.7, 17.9], r: .75 },
    { a: [0, 2.6, 16.2], b: [0, 8.7, 18.5], r: .6 },
    ...both([1.8, -1.45, -8.5], [19.5, .55, 5.1], .5),
    ...both([1.8, -1.4, -4.6], [19.5, .55, 6.4], .6),
    ...both([1.8, -1.35, -.6], [19.5, .55, 7.6], .45),
    ...both([1.8, -1.4, -2.6], [10.5, -.45, 1.4], .55),
    ...both([8.28, -1.72, -7.9], [8.28, -1.72, -5.9], 1.17),
    ...both([14.05, -.98, -3.4], [14.05, -.98, -1.4], 1.17),
    ...both([.8, .7, 14.6], [5.8, 1.25, 18.3], .4),
    ...both([.8, .7, 17.2], [5.8, 1.25, 20], .35),
  ];
})();

function standIn() {
  const root = new THREE.Group();
  const grey = new THREE.MeshStandardMaterial({ color: 0x9aa1a6, roughness: .6, metalness: .1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x24272a, roughness: .8 });
  const group = (name, parent, p = [0, 0, 0]) => {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(...p);
    parent.add(g);
    return g;
  };
  const mesh = (parent, geo, mat = grey, p = [0, 0, 0]) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...p);
    parent.add(m);
    return m;
  };
  const body = group('airframe', root);
  const profile = [[-20.76, .02], [-20.2, .6], [-19, 1.2], [-17, 1.75], [-14.5, 1.95], [7, 1.95], [12, 1.5], [16, .8], [18.5, .15]];
  mesh(body, new THREE.LatheGeometry(profile.map(([z, r]) => new THREE.Vector2(r, z)), 32).rotateX(Math.PI / 2), grey, [0, -.2, 0]);
  const slab = (pts, thick) => {
    const v = [], idx = [];
    for (const s of [1, -1]) for (const [x, y, z] of pts) v.push(x, y + s * thick / 2, z);
    const n = pts.length;
    for (let i = 1; i < n - 1; i++) idx.push(0, i, i + 1, n, n + i + 1, n + i);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; idx.push(i, n + i, j, j, n + i, n + j); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.setIndex(idx);
    const flat = g.toNonIndexed();
    flat.computeVertexNormals();
    return flat;
  };
  grey.side = THREE.DoubleSide;
  for (const s of [-1, 1]) {
    mesh(body, slab([[0, -1.5, -10.5], [s * 19.94, .6, 5.1], [s * 19.94, .6, 7.9], [s * 3.5, -1.2, -.1], [0, -1.5, .5]], .5));
    mesh(body, slab([[0, .6, 13.1], [s * 6.05, 1.3, 18], [s * 6.05, 1.3, 20.45], [0, .6, 18.4]], .3));
    for (const [x, y, z] of [[8.28, -1.72, -6.95], [14.05, -.98, -2.45]]) mesh(body, new THREE.CylinderGeometry(.8, 1.08, 4, 24).rotateX(Math.PI / 2), grey, [s * x, y, z]);
    const main = group(s < 0 ? 'gear_main_L' : 'gear_main_R', root, [s * 3.365, -1.4, -1.51]);
    for (const dz of [-.7, .7]) for (const dx of [-.4, .4]) mesh(main, new THREE.CylinderGeometry(.62, .62, .36, 20).rotateZ(Math.PI / 2), dark, [dx, GROUND_Y + 1.4 + .62, dz]);
  }
  const fin = mesh(body, slab([[1.8, 0, 10.3], [3.8, 0, 12.9], [9.09, 0, 16.7], [9.09, 0, 19], [1.6, 0, 17.5]], .35));
  fin.rotation.z = Math.PI / 2;
  const nose = group('gear_nose', root, [0, -1.9, -15.43]);
  for (const dx of [-.3, .3]) mesh(nose, new THREE.CylinderGeometry(.48, .48, .25, 20).rotateZ(Math.PI / 2), dark, [dx, GROUND_Y + 1.9 + .48, 0]);
  const yaw = group('boom_yaw', root, BOOM_PIVOT), pitch = group('boom_pitch', yaw);
  mesh(pitch, new THREE.CylinderGeometry(.2, .3, TUBE, 16).rotateX(Math.PI / 2), grey, [0, 0, TUBE / 2]);
  for (const s of [-1, 1]) {
    const v = mesh(group(s < 0 ? 'ruddevator_L' : 'ruddevator_R', pitch, [0, .1, 7.7]), new THREE.BoxGeometry(1.7, .06, .8), grey, [s * .8, .55, 0]);
    v.rotation.z = s * .7;
  }
  const inner = group('boom_inner', pitch, [0, 0, TUBE]);
  mesh(inner, new THREE.CylinderGeometry(.11, .11, 6.4, 14).rotateX(Math.PI / 2), grey, [0, 0, NOZZLE - 3.2]);
  return root;
}

export async function loadTanker(loader, { night = false } = {}) {
  const root = new THREE.Group();
  root.name = 'kc135';
  const near = standIn(), far = new THREE.Group();
  root.add(near, far);
  const node = name => near.getObjectByName(name);
  const boomYaw = node('boom_yaw'), boomPitch = node('boom_pitch'), inner = node('boom_inner');
  const anchor = (name, parent, p) => {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(...p);
    parent.add(o);
    return o;
  };
  const operatorEye = anchor('operator_eye', root, [0, -1.42, 8.85]);
  operatorEye.rotation.set(-.44, Math.PI, 0, 'YXZ');       // looks along its own -Z: aft and down
  const c = Math.cos(.524), s = Math.sin(.524), reach = TUBE + NOZZLE + 3.4;
  const anchors = {
    boomPivot: anchor('boom_pivot', root, BOOM_PIVOT),
    boomTip: anchor('boom_tip', inner, [0, 0, NOZZLE]),
    operatorEye,
    // Boom tip of the nominal contact moved 15 m aft and slightly down.
    precontact: anchor('precontact', root, [0, BOOM_PIVOT[1] - s * reach - 1.5, BOOM_PIVOT[2] + c * reach + 15]),
  };
  const gears = ['gear_nose', 'gear_main_L', 'gear_main_R'].map(node);
  return {
    root, near, far, anchors, hull: HULL, groundY: GROUND_Y, night,
    setLod() {},
    setGear(v) { for (const g of gears) g.visible = clamp(v) > .02; },
    setFlaps() {}, setSpoilers() {}, setSurfaces() {}, setFans() {}, setWheels() {},
    setBoom({ pitch = .524, yaw = 0, extend = 0, stowed = 0 } = {}) {
      const k = clamp(Number(stowed));
      boomYaw.quaternion.setFromAxisAngle(Y, yaw * (1 - k));
      boomPitch.quaternion.setFromAxisAngle(X, pitch * (1 - k) + STOWED * k);
      inner.position.z = TUBE + clamp(extend, 0, BOOM_EXTEND) * (1 - k);
    },
    setDirectorLights() {}, setLights() {}, setOperatorView() {},
    dispose() {
      root.removeFromParent();
      root.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    },
  };
}
