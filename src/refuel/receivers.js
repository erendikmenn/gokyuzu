// Receiver side of a boom contact: where the receptacle sits on each jet of the
// game and the small detail drawn there while it refuels. Positions are in the
// aircraft model frame (metres, nose -Z, up +Y), on the skin of the shipped GLBs.
// Height and slope were read off the decoded meshes at x = 0; the F-16 and F-22
// stations are those of the receptacle already painted on their skins.
//
// openDoor(rigObject, 0..1) hangs the open slipway on the aircraft's rig: a plate
// that follows the spine, drawn a few millimetres above it, and for the stealthy
// ones the two doors standing up beside it. Its own lamps light it (day and
// night). Nothing is made before the first call, and at 0 nothing is drawn. The first opening
// shows a few frames late, when its program is ready, instead of holding a frame up.
import * as THREE from 'three';
import { uploadContext } from '../core/canvas-upload.js';
import { warmUp } from './kc135-rig.js';

// sag: how fast the spine falls away sideways (y = -sag x^2). doors: outer colour of a pair of doors, null = one slipway door
// part: the F-4's receptacle is a box of the model itself, hinged at its rear edge; the port is the mouth of the raised box
const PORTS = {
  f4: { port: [0, 1.391, -1.12], normal: [0, 1, .01], part: 'ctl_refuel_port' },
  f16: { port: [0, .795, -1.72], normal: [0, .993, .116], sag: .42, doors: null },
  f22: { port: [0, .65, -.22], normal: [0, 1, .005], sag: 0, doors: '#4a4d50' },
  f35: { port: [0, 1.265, -.92], normal: [0, .993, .118], sag: 1.65, doors: '#5d6163' },
  kaan: { port: [0, .973, -2.85], normal: [0, .986, .17], sag: .07, doors: '#6d7681' },
};

const W = .30, L = .56, AHEAD = .43;       // plate: width, length, metres of it in front of the port
const HINGE = .115, DOOR = [.112, .36];    // doors: hinge line beside the middle, width and length
const OPEN = 1.92;

let art = null;                            // the one material all receivers share
const plates = new WeakMap();              // rig object -> what hangs on it

/** The slipway from above, front edge at the top: 384 x 512 px, the last 64 columns are the doors' two sides. */
function draw(light) {   // (in flight: painted by the processor on Windows, as in spray.js)
  const c = document.createElement('canvas');
  c.width = 384; c.height = 512;
  const g = uploadContext(c), K = 320 / W, X = (x) => 160 + x * K, Y = (z) => (z + AHEAD) * (512 / L);
  const path = (pts) => { g.beginPath(); pts.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](X(x), Y(z))); g.closePath(); };
  const grad = (z0, z1, stops) => { const q = g.createLinearGradient(0, Y(z0), 0, Y(z1)); stops.forEach(([t, s]) => q.addColorStop(t, s)); return q; };
  const both = (f) => { f(1); f(-1); };
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = light ? '#000' : '#5b5f60'; g.fillRect(0, 0, 384, 512);
  // rim plate, bare metal with a dark joint round it
  if (!light) {
    g.fillStyle = grad(-AHEAD, L - AHEAD, [[0, '#8b8e8d'], [.5, '#7b7e7e'], [1, '#6d7070']]); g.fillRect(0, 0, 320, 512);
    g.strokeStyle = 'rgba(20,21,22,.9)'; g.lineWidth = 5; g.strokeRect(2.5, 2.5, 315, 507);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${rnd() < .5 ? '30,30,30' : '200,202,200'},${.05 * rnd()})`; g.fillRect(rnd() * 320, rnd() * 512, 1 + 2 * rnd(), 2 + 14 * rnd()); }
  }
  // trough: shallow and wide in front, deep and narrow at the well
  const trough = [[-.098, -.385], [.098, -.385], [.082, -.10], [.074, .045], [.040, .082], [-.040, .082], [-.074, .045], [-.082, -.10]];
  path(trough);
  g.fillStyle = light ? grad(-.39, .08, [[0, '#2a2418'], [.35, '#8a7650'], [.72, '#c9ae78'], [1, '#5a4c30']])
    : grad(-.39, .08, [[0, '#8f9291'], [.30, '#6c6f6f'], [.66, '#434647'], [.86, '#242627'], [1, '#141516']]);
  g.fill();
  if (!light) {
    both((s) => {                                                            // side walls: one in shadow, one catching the sky
      path([[s * .098, -.385], [s * .082, -.10], [s * .074, .045], [s * .052, .035], [s * .058, -.10], [s * .088, -.375]]);
      g.fillStyle = s > 0 ? 'rgba(12,13,14,.55)' : 'rgba(168,172,172,.35)'; g.fill();
    });
    g.strokeStyle = 'rgba(214,216,212,.8)'; g.lineWidth = 2.5; path(trough); g.stroke();
    for (let i = 0; i < 60; i++) {                                           // scuffs of a thousand nozzles
      const x = (rnd() - .5) * .10, z = -.34 + rnd() * .22;
      g.strokeStyle = `rgba(226,228,224,${.10 + .35 * rnd()})`; g.lineWidth = .8 + rnd() * 1.6;
      g.beginPath(); g.moveTo(X(x), Y(z)); g.lineTo(X(x * .75), Y(z + .05 + .12 * rnd())); g.stroke();
    }
  }
  // the well with its two latches and rollers
  const well = (r, s) => { g.beginPath(); g.arc(X(0), Y(0), r * K, 0, 7); g.fillStyle = s; g.fill(); };
  if (light) { well(.058, '#6d5c3c'); well(.034, '#241d12'); } else {
    well(.062, '#9b9e9c'); well(.055, '#2b2d2e'); well(.047, '#5d6060'); well(.036, '#060707');
    both((s) => { g.fillStyle = '#c9ccc8'; g.fillRect(X(s * .052) - 7, Y(-.014), 14, 26); g.fillStyle = '#1a1b1c'; g.fillRect(X(s * .052) - 7, Y(.0) - 2, 14, 3); });
    g.fillStyle = '#a9aca9'; g.fillRect(X(-.045), Y(-.092), .09 * K, 8); g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(X(-.045), Y(-.092) + 8, .09 * K, 4);
  }
  // slipway lamps
  both((s) => {
    for (const z of [-.30, -.13]) {
      const x = X(s * .113), y = Y(z);
      if (light) { const q = g.createRadialGradient(x, y, 1, x, y, 26); q.addColorStop(0, '#fff2d2'); q.addColorStop(.3, '#c9a868'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x - 26, y - 26, 52, 52); }
      else { g.fillStyle = '#26282a'; g.fillRect(x - 8, y - 13, 16, 26); g.fillStyle = '#efe7d0'; g.fillRect(x - 5, y - 10, 10, 20); }
    }
  });
  if (!light) for (let i = 0; i < 9; i++) both((s) => { g.fillStyle = '#34373a'; g.beginPath(); g.arc(X(s * .137), Y(-.40 + i * .064), 3.4, 0, 7); g.fill(); g.fillStyle = 'rgba(230,232,230,.5)'; g.fillRect(X(s * .137) - 2, Y(-.40 + i * .064) - 2.4, 3, 1.4); });
  // doors: inside (white, ribbed) and outside (white here, tinted by the vertex colour)
  g.fillStyle = light ? '#1c170e' : '#c4c7c2'; g.fillRect(320, 0, 32, 512);
  g.fillStyle = light ? '#000' : '#fff'; g.fillRect(352, 0, 32, 512);
  if (!light) { g.fillStyle = '#7c807c'; for (let y = 24; y < 512; y += 58) g.fillRect(320, y, 32, 6); g.fillStyle = '#55595a'; g.fillRect(320, 0, 3, 512); g.fillRect(349, 0, 3, 512); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function material() {
  return art ??= new THREE.MeshStandardMaterial({
    name: 'receptacle', map: draw(false), emissiveMap: draw(true), emissive: 0xffffff, emissiveIntensity: .4, roughness: .5, metalness: .25, vertexColors: true,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
}

function plate(p) {
  const nx = 8, nz = 8, v = [], uv = [], id = [], slope = -p.normal[2] / p.normal[1];
  for (let i = 0; i <= nz; i++) for (let j = 0; j <= nx; j++) {
    const x = (j / nx - .5) * W, z = -AHEAD + L * i / nz;
    v.push(x, .009 + slope * z - p.sag * x * x, z); uv.push(j / nx * (320 / 384), 1 - i / nz);
    if (i < nz && j < nx) { const a = i * (nx + 1) + j, b = a + nx + 1; id.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  return shape(v, uv, id, () => [1, 1, 1]);
}
/** A door lying shut: hinge at x = 0, reaching towards the middle (-x for the right one). */
function door(side, tint) {
  const [w, l] = DOOR, h = .012, x = -side * w, v = [], uv = [], id = [], c = new THREE.Color(tint), col = [];
  const face = (q, u0, u1, k) => {
    const n = v.length / 3;
    q.forEach((p, i) => { v.push(...p); uv.push((i === 1 || i === 2 ? u1 : u0) / 384, i > 1 ? .02 : .98); col.push(...(k ? [c.r, c.g, c.b] : [1, 1, 1])); });
    if (side > 0) id.push(n, n + 2, n + 1, n, n + 3, n + 2); else id.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  const a = -l / 2, b = l / 2, n = [x, -.0], e = .03;
  face([[0, h, a], [x, h, a + e], [x, h, b - e], [0, h, b]].reverse(), 382, 354, true);        // outside
  face([[0, 0, a], [x, 0, a + e], [x, 0, b - e], [0, 0, b]], 322, 350, false);                 // inside
  face([[n[0], 0, a + e], [n[0], h, a + e], [n[0], h, b - e], [n[0], 0, b - e]], 354, 358, true);
  face([[0, 0, a], [0, h, a], [x, h, a + e], [x, 0, a + e]], 354, 358, true);
  face([[x, 0, b - e], [x, h, b - e], [0, h, b], [0, 0, b]], 354, 358, true);
  return shape(v, uv, id, (i) => col.slice(3 * i, 3 * i + 3));
}
function shape(v, uv, id, colour) {
  const g = new THREE.BufferGeometry(), c = [];
  for (let i = 0; i < v.length / 3; i++) c.push(...colour(i));
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  g.setIndex(id); g.computeVertexNormals();
  return g;
}

function hang(rig, p, host) {
  const m = material(), group = new THREE.Group(), doors = [];
  group.name = 'receptacle';
  group.position.set(...p.port);
  const bed = new THREE.Mesh(p.plate ??= plate(p), m);
  bed.receiveShadow = true;
  group.add(bed);
  if (p.doors) for (const s of [1, -1]) {
    const d = new THREE.Mesh((p['door' + s] ??= door(s, p.doors)), m);
    d.position.set(s * HINGE, .010 - p.sag * HINGE * HINGE + p.normal[2] / p.normal[1] * .17, -.17);
    d.rotation.x = Math.atan2(p.normal[2], p.normal[1]);
    d.rotation.order = 'XZY';
    d.castShadow = d.receiveShadow = true;
    doors.push([d, s]);
    group.add(d);
  }
  group.visible = false;
  rig.add(group);
  const t = { group, doors, warm: false };
  if (host) warmUp(null, host).add(group, () => { t.warm = true; group.visible = t.wanted; });
  else {
    // an unseen dot of the lamps' own kind tells which renderer draws; the slipway shows once its program is ready
    const dot = new THREE.Sprite(new THREE.SpriteMaterial({ map: m.map, opacity: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }));
    dot.scale.setScalar(.001);
    rig.add(dot);
    warmUp(dot).add(group, () => { t.warm = true; group.visible = t.wanted; dot.removeFromParent(); dot.material.dispose(); });
  }
  plates.set(rig, t);
  return t;
}

/** null for aircraft without a boom receptacle (NF-5, airliners, helicopters). host: who draws it (kc135-rig.js warmUp). */
export function receiverFor(aircraftId, host = null) {
  const p = PORTS[aircraftId];
  if (!p) return null;
  return {
    kind: 'boom', port: [...p.port], normal: [...p.normal],
    openDoor(rig, k) {
      if (!rig?.isObject3D || (typeof document === 'undefined' && !p.part)) return;
      const v = Math.min(1, Math.max(0, k || 0));
      if (p.part) {
        const box = rig.getObjectByName(p.part);
        if (box) box.rotation.x = (box.userData.open_angle ?? 0) * v;
        return;
      }
      let t = plates.get(rig);
      if (!t && v <= 0) return;
      if (!t || t.group.parent !== rig) t = hang(rig, p, host);
      t.wanted = v > .02;
      t.group.visible = t.warm && t.wanted;
      if (!t.wanted) return;
      // the pair swings out; the single door sinks at its rear edge, so its slipway grows from the well forward
      for (const [d, s] of t.doors) d.rotation.z = -s * OPEN * v;
      t.group.children[0].scale.z = p.doors ? 1 : .25 + .75 * v;
    },
  };
}
