// Gameplay markers for missions (CONTRACTS-SF.md §12): plain and cheap by the owner's rule — unlit basic materials, no
// textures, at most five draw calls (rings, frames, pad, runway box, beacon), each only while it has something to show.
// Instanced rings / rectangular gates share one geometry per shape; colours mark the state (next = orange, later = white,
// passed = hidden). Built by the mission runtime (src/missions/runtime.js), which is itself lazily loaded.
//
//   const mk = createMarkers(scene)
//   mk.setGates(shape, gates)            // 'ring' [{ x, y, z, r, nx, nz }] | 'frame' [{ x, y, z, hw, hh, nx, nz }] (nx, nz: plane normal)
//   mk.setActiveGate(i)                  // i = next gate (earlier ones hide); -1 hides all
//   mk.setPad({ x, y, z, r, open, groundAt } | null)
//                                        //   (groundAt: the ring follows the ground, for a slope)
//                                        // landing pad outline (ring + H; open: the ring alone, where nobody lands) at height y (just above the ground)
//   mk.setRunwayBox({ x, z, y, course, from, to, width, rise? } | null)   // touchdown target box along a runway end: y at the threshold, rising `rise` m per m
//   mk.setBeacon({ x, y, z, h } | null)  // thin vertical light column to find a point target from afar
//   mk.setProps([{ kind: 'boat', x, y, z, hdg }])  // mission props (the SAR boat): kept across clear(), gone with dispose()
//   mk.armProps(on)                      // the props' strobe flashes from any distance (else only within 2.5 km of the camera)
//   mk.update(dt, camera)                // gentle pulse of the next gate / beacon; the beacon fades out near the camera
//   mk.dispose()
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const MAX = 16;
const C_NEXT = new THREE.Color(0xffa24a), C_LATER = new THREE.Color(0xe8f2ff), C_PAD = new THREE.Color(0xffb257), C_BOX = new THREE.Color(0x5cf2c8);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();

function basic(color, opacity = 0.9, side = THREE.DoubleSide) {
  // (one colour, unlit: which wall comes first does not show, and three need not turn the material around twice a frame)
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side, forceSinglePass: true, fog: false, toneMapped: false });
}

const RING = 48 * 6, RIM = 49 * 2;   // indices and corners of the ring, the first part of the outline
/** Pad outline (unit radius, flat on XZ): ring + H. */
function padGeometry() {
  const ring = new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2);
  const bar = (w, d, x, z) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, 0, z);
  return mergeGeometries([ring, bar(0.1, 0.9, -0.28, 0), bar(0.1, 0.9, 0.28, 0), bar(0.56, 0.1, 0, 0)]);
}
/** Rectangle outline (unit: x ∈ [-1, 1] across, z ∈ [0, 1] along), flat on XZ. */
function boxGeometry(t = 0.06, tz = 0.02) {
  const bar = (w, d, x, z) => new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, 0, z);
  return mergeGeometries([bar(2, tz, 0, tz / 2), bar(2, tz, 0, 1 - tz / 2), bar(t, 1, -1 + t / 2, 0.5), bar(t, 1, 1 - t / 2, 0.5)]);
}

export function createMarkers(scene) {
  const group = new THREE.Group();
  group.name = 'mission-markers';
  scene.add(group);

  const ringMesh = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.035, 6, 56), basic(0xffffff, 0.92), MAX);
  // rectangular gates: four bar instances each (unit box scaled per bar), so the bars keep their thickness at any size
  const frameMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), basic(0xffffff, 0.92), MAX * 4);
  for (const m of [ringMesh, frameMesh]) {
    m.count = 0; m.visible = false; m.frustumCulled = false; m.renderOrder = 2;
    m.setColorAt(0, C_LATER);
    m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(m);
  }
  const padMat = basic(C_PAD, 0.95);
  padMat.polygonOffset = true; padMat.polygonOffsetFactor = -4; padMat.polygonOffsetUnits = -4;
  const pad = new THREE.Mesh(padGeometry(), padMat);
  pad.visible = false; pad.renderOrder = 2;
  /** The ring flat, or with every corner a little above the ground under it. */
  const lay = (p) => {
    const P = pad.geometry.attributes.position; if (!p.groundAt && !pad.userData.bent) return;
    for (let i = 0; i < RIM; i++) P.setY(i, p.groundAt ? (p.groundAt(p.x + P.getX(i) * p.r, p.z + P.getZ(i) * p.r) + 0.35 - p.y) / p.r : 0);
    pad.userData.bent = !!p.groundAt; P.needsUpdate = true; pad.geometry.computeBoundingSphere(); laid = p; at = 0; moved = false;
  };
  let laid = null, at = 0, moved = false;
  /** Four corners a frame: the ground comes finer as one gets nearer, the ring goes with it. */
  const settle = () => {
    const P = pad.geometry.attributes.position, p = laid;
    for (let k = 0; k < 4; k++) {
      const y = (p.groundAt(p.x + P.getX(at) * p.r, p.z + P.getZ(at) * p.r) + 0.35 - p.y) / p.r;
      if (Math.abs(y - P.getY(at)) * p.r > 0.1) { P.setY(at, y); moved = true; }
      if (++at === RIM) { at = 0; if (moved) { moved = false; P.needsUpdate = true; pad.geometry.computeBoundingSphere(); } }
    }
  };
  const boxMat = basic(C_BOX, 0.85);
  boxMat.polygonOffset = true; boxMat.polygonOffsetFactor = -4; boxMat.polygonOffsetUnits = -4;
  const box = new THREE.Mesh(boxGeometry(), boxMat);
  box.visible = false; box.renderOrder = 2; box.rotation.order = 'YXZ';
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffb257, forceSinglePass: true, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false, side: THREE.DoubleSide });
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 10, 1, true).translate(0, 0.5, 0), beaconMat);
  beacon.visible = false; beacon.renderOrder = 3;
  group.add(pad, box, beacon);

  // mission props: a small rescue boat (hull + cabin, ≈ 24 triangles, Lambert, no shadows) with a slow bob and a
  // white strobe (an additive sprite of a fixed pixel size: two short flashes a second, findable close in and at night;
  // from afar the hover objective's beacon column marks it). The strobe gives the boat away: it flashes only once the
  // runtime arms it (the hover objective over the boat: past the search ring) or within STROBE_NEAR of the camera.
  // Geometry, materials and the glow texture are built with the first boat (a gate run never needs them).
  const propGroup = new THREE.Group();
  propGroup.name = 'mission-props';
  group.add(propGroup);
  const STROBE_NEAR = 2500;
  let res = null;   // { hullGeo, cabGeo, hullMat, cabMat, strobeMat, glowTex }
  const resources = () => res || (res = (() => {
    const n = 32, a = new Uint8Array(n * n * 4);   // radial falloff, built in JS (no canvas: also loads in Node)
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const r = Math.hypot(x - n / 2 + 0.5, y - n / 2 + 0.5) / (n / 2), v = Math.max(0, 1 - r) ** 2;
      const i = (y * n + x) * 4; a[i] = a[i + 1] = a[i + 2] = 255; a[i + 3] = Math.round(255 * v);
    }
    const glowTex = new THREE.DataTexture(a, n, n); glowTex.needsUpdate = true;
    return {
      hullGeo: new THREE.BoxGeometry(3.2, 1.4, 9).translate(0, 0.3, 0), cabGeo: new THREE.BoxGeometry(2.4, 1.6, 3).translate(0, 1.8, -0.8),
      hullMat: new THREE.MeshLambertMaterial({ color: 0xff6a1a }), cabMat: new THREE.MeshLambertMaterial({ color: 0xf2f2ee }),
      strobeMat: new THREE.SpriteMaterial({ map: glowTex, color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: false, fog: false, toneMapped: false }),
      glowTex,
    };
  })());
  const props = [];
  let armed = false;

  let shape = null, gates = [], active = -1, t = 0;
  const meshFor = () => (shape === 'ring' ? ringMesh : frameMesh);

  const BARS = [[0, 1, 1, 0], [0, -1, 1, 0], [-1, 0, 0, 1], [1, 0, 0, 1]];   // (x, y) offset sign, horizontal / vertical bar
  function writeGate(mesh, i, g, scale = 1) {
    const yaw = Math.atan2(g.nx, g.nz);                  // the shape's +Z (its plane normal) along (nx, nz)
    _q.setFromEuler(_e.set(0, yaw, 0));
    if (shape === 'ring') {
      _p.set(g.x, g.y, g.z);
      _s.set(g.r * scale, g.r * scale, g.r * scale);
      mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
      return;
    }
    const t = Math.min(4, Math.max(1.2, Math.min(g.hw, g.hh) * 0.08)) * scale, hw = g.hw * scale, hh = g.hh * scale;
    const c = Math.cos(yaw), sn = Math.sin(yaw);
    for (let k = 0; k < 4; k++) {
      const [sx, sy, horiz] = BARS[k];
      const lx = sx * (hw - t / 2), ly = sy * (hh - t / 2);
      _p.set(g.x + lx * c, g.y + ly, g.z - lx * sn);   // local +X → world (cos, 0, -sin) for a yaw about Y
      if (horiz) _s.set(2 * hw, t, t); else _s.set(t, Math.max(0.01, 2 * hh - 2 * t), t);
      mesh.setMatrixAt(i * 4 + k, _m.compose(_p, _q, _s));
    }
  }
  function refresh() {
    const mesh = meshFor();
    if (!mesh) return;
    const per = shape === 'ring' ? 1 : 4;
    for (let i = 0; i < gates.length; i++) {
      const hidden = active < 0 || i < active;
      writeGate(mesh, i, gates[i], hidden ? 0 : 1);
      for (let k = 0; k < per; k++) mesh.setColorAt(i * per + k, i === active ? C_NEXT : C_LATER);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    mesh.visible = gates.length > 0 && active >= 0 && active < gates.length;
  }

  return {
    group,
    setGates(sh, list) {
      ringMesh.visible = false; frameMesh.visible = false;
      shape = sh; gates = (list || []).slice(0, MAX);
      const mesh = meshFor();
      mesh.count = gates.length * (sh === 'ring' ? 1 : 4);
      active = gates.length ? 0 : -1;
      refresh();
    },
    setActiveGate(i) { if (i === active) return; active = i; refresh(); },
    setPad(p) {
      pad.visible = !!p;
      if (p) { pad.position.set(p.x, p.y, p.z); pad.scale.setScalar(p.r); pad.geometry.setDrawRange(0, p.open ? RING : Infinity); lay(p); }
    },
    setRunwayBox(b) {
      box.visible = !!b;
      if (!b) return;
      const rise = b.rise || 0;
      box.position.set(b.x + Math.sin(b.course) * b.from, b.y + rise * b.from, b.z - Math.cos(b.course) * b.from);
      box.rotation.set(-Math.atan(rise), Math.PI - b.course, 0);         // box +Z (along) → runway course, up its slope
      box.scale.set(b.width / 2, 1, (b.to - b.from) * Math.hypot(1, rise));
    },
    setBeacon(b) {
      beacon.visible = !!b;
      if (b) { beacon.position.set(b.x, b.y, b.z); beacon.scale.set(b.w || 4, b.h || 400, b.w || 4); }
    },
    setProps(list) {
      armed = false;   // (a new set: the runtime arms it again at its hover objective)
      for (const p of props) propGroup.remove(p.obj);
      props.length = 0;
      for (const p of list || []) {
        if (p.kind !== 'boat') continue;
        const R = resources(), obj = new THREE.Group();
        obj.add(new THREE.Mesh(R.hullGeo, R.hullMat), new THREE.Mesh(R.cabGeo, R.cabMat));
        const strobe = new THREE.Sprite(R.strobeMat);
        strobe.visible = false;
        strobe.position.set(0, 3.2, -0.8); strobe.scale.setScalar(0.035); strobe.renderOrder = 3;
        obj.add(strobe);
        obj.position.set(p.x, p.y || 0, p.z);
        obj.rotation.y = -((p.hdg || 0) * Math.PI / 180);
        propGroup.add(obj);
        props.push({ obj, strobe, y: p.y || 0, ph: props.length * 1.7 });
      }
    },
    armProps(on) { armed = !!on; },
    update(dt, cam = null) {
      t += dt;
      for (const p of props) {   // bob and roll; strobe: two 0.1 s flashes a second (armed, or the camera within 2.5 km)
        p.obj.position.y = p.y + 0.15 * Math.sin(t * 0.8 + p.ph);
        p.obj.rotation.z = 0.05 * Math.sin(t * 0.6 + p.ph);
        const f = t % 1;
        const near = armed || (cam && Math.hypot(cam.position.x - p.obj.position.x, cam.position.z - p.obj.position.z) < STROBE_NEAR);
        p.strobe.visible = !!near && (f < 0.1 || (f > 0.2 && f < 0.3));
      }
      if (pad.visible && pad.userData.bent) settle();
      if (beacon.visible) {   // a far-away finder: fades out within ~600 m of the camera (it would cover the aircraft)
        let k = 1;
        if (cam) { const d = Math.hypot(cam.position.x - beacon.position.x, cam.position.z - beacon.position.z); k = Math.min(1, Math.max(0, (d - 200) / 400)); }
        beaconMat.opacity = (0.22 + 0.13 * Math.sin(t * 3)) * k;
      }
      const mesh = meshFor();
      if (mesh && mesh.visible && active >= 0 && active < gates.length) {   // one gate (1 or 4 instances), ≤ 64 matrices uploaded
        writeGate(mesh, active, gates[active], 1 + 0.035 * Math.sin(t * 4));
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
    clear() { this.setGates(null, []); this.setPad(null); this.setRunwayBox(null); this.setBeacon(null); },
    dispose() {
      scene.remove(group);
      for (const m of [ringMesh, frameMesh, pad, box, beacon]) { m.geometry.dispose(); m.material.dispose(); if (m.dispose) m.dispose(); }
      props.length = 0;
      armed = false;
      if (res) for (const x of Object.values(res)) x.dispose();
      res = null;
    },
  };
}
