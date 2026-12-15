// A peer is a display-only object. It never registers a collision surface,
// adds a light or shadow pass, or constructs a flight model / cockpit rig.
import * as THREE from 'three';
import { MotionTrack } from './motion.js';
import { createTrails } from './trails.js';
import { MAX_PLAYERS, FLAGS, validId, validPlane } from './protocol.js';

export const displayPaint = (plane, name) => (plane === 'f16' && name === 'soloturk')
  || (plane === 'nf5' && name === 'turkishstars');
const replica = (plane, paint) => plane + (paint && (plane === 'f16' || plane === 'nf5') ? '-display' : '');
const airliner = (id) => id === 'b737' || id === 'a320neo';
const spanOf = (id) => airliner(id) ? 39 : id === 'nf5' ? 14 : id === 'f16' ? 16 : 21;

// Subpixel distant contacts, and a placeholder during decode. The same
// small mesh is shared by every peer. Larger nearby silhouettes use the
// baked airframe with its actual paint, animated wheels and rotors.
function distant() {
  const positions = [];
  function panel(a, b, c, d) { positions.push(...a, ...b, ...c, ...a, ...c, ...d); }
  for (const side of [1, -1]) {
    panel([0, 0, -0.5], [side * .052, 0, -.21], [side * .042, 0, .29], [0, 0, .50]);
    panel([side * .02, 0, -.19], [side * .4, 0, .09], [side * .4, 0, .14], [side * .015, 0, .09]);
    panel([0, 0, .29], [side * .15, 0, .41], [side * .13, 0, .46], [0, 0, .43]);
  }
  panel([0, 0, -.5], [0, .065, -.21], [0, .05, .29], [0, 0, .50]);
  panel([0, 0, -.5], [0, -.05, -.21], [0, -.05, .29], [0, 0, .50]);
  panel([0, 0, .24], [0, .16, .41], [0, .16, .46], [0, 0, .46]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x6e8290, side: THREE.DoubleSide }));
}

function dispose(model) {
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.dispose();
    o.material.map?.dispose();
    o.material.dispose();
  });
}

// Each GLB is owned by this flight. Bounded decode concurrency and cloning
// prevent simultaneous joins in matching planes from multiplying VRAM.
function hangar(loader, phone) {
  const models = new Map();
  let inflight = 0, closed = false;
  return {
    fetch(url) {
      const record = models.get(url);
      if (record) return record.model;
      if (inflight >= (phone ? 1 : 2)) return null;
      const job = { model: null };
      models.set(url, job);
      inflight++;
      loader.loadGLTF(url, { cache: false }).then(({ scene }) => {
        if (closed) dispose(scene);
        else job.model = scene;
      }).catch(() => {
        // The shared silhouette and callsign keep a flight usable offline.
        console.warn('[online] aircraft replica unavailable', url);
      }).finally(() => { inflight--; });
      return null;
    },
    close() {
      closed = true;
      for (const job of models.values()) if (job.model) dispose(job.model);
      models.clear();
    },
  };
}

function newSeat(pilot, proxy) {
  const id = pilot.id, plane = pilot.plane, span = spanOf(plane);
  const group = new THREE.Group();
  group.name = 'online-seat-' + id;
  group.visible = false;
  const simple = proxy.clone();
  simple.scale.setScalar(span);
  group.add(simple);
  const farUrl = plane === 'kaan' || plane === 'f35' ? 'assets/aircraft/' + plane + '/' + plane + '_lod.glb' : '';
  return { id, pilot, plane, span, group, simple, key: '', modelUrl: '', farUrl, far: null, detailed: false,
    track: new MotionTrack(), distance: Infinity,
    x: 0, y: 0, radius: 0, front: false, sampled: false, model: null, gear: null, main: null, tail: null };
}

function attach(s, source) {
  s.model = source.clone(true);
  s.model.name = s.key;
  s.gear = s.model.getObjectByName('gear');
  s.main = s.model.getObjectByName('rotor_main');
  s.tail = s.model.getObjectByName('rotor_tail');
  s.group.add(s.model);
}

export function createFleet({ scene, camera, loader, phone }) {
  const library = hangar(loader, phone);
  const trails = createTrails(scene, phone);
  const proxy = distant();
  const seats = new Array(MAX_PLAYERS).fill(null);
  const clip = new THREE.Vector4(), matrix = new THREE.Matrix4();
  const near = [];
  const range = phone ? 2800 : 5200;
  let moving = false, count = 0;

  function remove(i) {
    if (!seats[i]) return;
    seats[i].group.removeFromParent();
    trails.clear(i);
    seats[i] = null;
    count--;
  }
  function sync(pilots, self) {
    let keep = 0;
    for (const p of pilots) {
      if (!validId(p.id) || p.id === self || !p.flying || !p.connected || p.away || !validPlane(p.plane, 'free')) continue;
      keep |= 1 << p.id;
      if (seats[p.id]?.plane !== p.plane) {
        remove(p.id);
        seats[p.id] = newSeat(p, proxy);
        count++;
        scene.add(seats[p.id].group);
      }
      seats[p.id].pilot = p;
    }
    for (let i = 0; i < seats.length; i++) if (!(keep & (1 << i))) remove(i);
  }

  function push(p, now) {
    const s = seats[p.id];
    if (!s || !s.track.push(p, now)) return;
    if (p.flags & FLAGS.reset) trails.clear(p.id);
    // Paint is fixed for the lifetime of this seat. A packet cannot select
    // a material name, arbitrary URL, or trigger a sequence of reloads.
    if (!s.key) {
      s.key = replica(s.plane, p.display);
      s.modelUrl = 'assets/online/' + s.key + '.glb';
    }
  }

  function update(now, local) {
    moving = false;
    near.length = 0;
    if (!count) { trails.update(now); return; }
    camera.updateMatrixWorld();
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    for (let i = 0; i < seats.length; i++) {
      const s = seats[i];
      if (!s) continue;
      const group = s.group;
      group.visible = false;
      s.sampled = s.track.sample(now, group);
      if (!s.sampled) { s.distance = Infinity; trails.updateSeat(s, now); continue; }
      const p = group.position;
      s.distance = p.distanceTo(local);
      trails.updateSeat(s, now);
      clip.set(p.x, p.y, p.z, 1).applyMatrix4(matrix);
      const scale = 1 / Math.max(.01, Math.abs(clip.w));
      s.x = clip.x * scale;
      s.y = clip.y * scale;
      s.front = clip.w > 0;
      s.radius = s.span * .56 * camera.projectionMatrix.elements[5] * scale;
      const onscreen = s.front && Math.abs(s.x) < 1 + s.radius && Math.abs(s.y) < 1 + s.radius;
      if (s.distance > 13000 || s.distance < 2) continue;
      const latest = s.track.latest;
      if (onscreen && !(latest.flags & FLAGS.paused) &&
          (Math.abs(latest.vx) + Math.abs(latest.vy) + Math.abs(latest.vz) > .5 || s.plane === 'uh60')) moving = true;
      group.visible = onscreen;
      if (!onscreen && s.distance > (s.farUrl ? 250 : 900)) continue;
      s.simple.visible = true;
      if (s.model) s.model.visible = false;
      if (s.far) s.far.visible = false;
      if (s.distance > range) continue;
      // At most seven peers. Insertion in distance order reuses the array
      // and avoids sorting allocations or scanning hidden planes in the UI.
      let k = near.length;
      while (k && s.distance < near[k - 1].distance) { near[k] = near[k - 1]; k--; }
      near[k] = s;
    }
    trails.update(now);
    for (let i = 0; i < near.length; i++) {
      const s = near[i];
      const budget = !phone || i < 3 || s.distance <= 200;
      // KAAN and F-35 ship tiny single-draw silhouettes. Keep their textured
      // exteriors unloaded until close formation or a zoomed-in view. The
      // wider return threshold prevents switching twice at a range boundary.
      const limit = (phone ? 540 : 810) * (s.detailed ? 1.25 : 1);
      const detail = budget && (!s.farUrl || s.distance < limit || s.radius > .048);
      if (detail && !s.model) {
        const source = library.fetch(s.modelUrl);
        if (source) attach(s, source);
      }
      if (!detail && s.farUrl && !s.far) {
        const source = library.fetch(s.farUrl);
        if (source) {
          s.far = source.clone(true);
          s.far.name = s.plane + '-far';
          s.group.add(s.far);
        }
      }
      s.detailed = !!(budget && s.model && (detail || !s.far));
      if (!s.detailed) {
        if (s.far) { s.far.visible = true; s.simple.visible = false; }
        continue;
      }
      s.simple.visible = false;
      s.model.visible = true;
      if (s.gear) s.gear.visible = s.track.latest.gear > .42;
      if (s.main) s.main.rotation.y = now * .018;
      if (s.tail) s.tail.rotation.x = now * .062;
    }
  }

  return {
    sync, push, update, seats,
    get moving() { return moving; },
    dispose() {
      for (let i = 0; i < seats.length; i++) remove(i);
      near.length = 0;
      dispose(proxy);
      trails.dispose();
      library.close();
    },
  };
}
