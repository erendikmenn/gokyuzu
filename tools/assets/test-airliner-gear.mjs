// Run after generating assets: node tools/assets/test-airliner-gear.mjs
// Exercise the actual joints and Draco-decoded tyre surfaces. A transformed
// axis-aligned box overestimates the rotating tyre by up to sqrt(2).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { Box3, BufferGeometry, BufferAttribute, Group, Mesh, Vector3 } from 'three';
import { createRig as airbus } from '../../src/aircraft/a320neo/model.js';
import { createRig as boeing } from '../../src/aircraft/b737/model.js';
import { parseSkeleton, graftLod } from '../../src/app/aircraft-lod.js';

// Main wheels of the 737 with the gear up (blender/aircraft/b737/gear.py): the leg turns 75 degrees about a trunnion inside the
// wing, so the outer tyre closes the round opening in the belly and the inner one lies above and inboard of it.
const B737_BAY = { outer: 1.042, inner: .816, axle: .929, opening: 1.07 };

const ctx = new Proxy({}, { get() { return () => ctx; } });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });

// Load the exported hierarchy and only the materials we measure. No GPU.
function readNode(n, lod = false) {
  const g = new Group();
  g.name = n.getName();
  g.position.fromArray(n.getTranslation());
  g.quaternion.fromArray(n.getRotation());
  g.scale.fromArray(n.getScale());
  for (const p of n.getMesh()?.listPrimitives() || []) {
    const mat = p.getMaterial()?.getName();
    if (!lod && !['tire', 'hub', 'wheel_well', 'gear_bay', 'leg_door', 'gear', 'gear_chrome'].includes(mat)) continue;
    const pos = p.getAttribute('POSITION');
    const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(pos.getArray(), 3));
    if (lod) {
      geometry.setIndex(new BufferAttribute(p.getIndices().getArray(), 1));
      for (const [key, semantic] of [['normal', 'NORMAL'], ['uv', 'TEXCOORD_0']]) {
        const a = p.getAttribute(semantic);
        if (a) geometry.setAttribute(key, new BufferAttribute(a.getArray(), a.getElementSize(), a.getNormalized()));
      }
    }
    const m = new Mesh(geometry);
    m.material.name = mat;
    g.add(m);
  }
  for (const child of n.listChildren()) g.add(readNode(child, lod));
  return g;
}

// Slow download, with the full file still pending. Use its header and the
// actual parked-aircraft geometry, just like the first playable frames.
async function checkStandIn(url, id, variant, makeRig, full) {
  const bytes = await readFile(url), a320 = id === 'a320neo';
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  const skeleton = await parseSkeleton(json, { preload() {} });
  const file = id + '_lod' + (a320 ? variant : '') + '.glb';
  const source = await io.read(fileURLToPath(new URL(file, url)));
  const parked = new Group(), original = new Set();
  for (const n of source.getRoot().listScenes()[0].listChildren()) parked.add(readNode(n, true));
  let before = 0;
  parked.traverse(m => { if (m.isMesh) { original.add(m.geometry); before += m.geometry.index.count; } });
  const { geometries } = graftLod(skeleton, parked);
  assert.ok(geometries.every(g => !original.has(g)), 'temporary geometry must not own the cached airport copy');
  const memory = geometries.reduce((bytes, g) => bytes + g.index.array.byteLength +
    Object.values(g.attributes).reduce((sum, a) => sum + a.array.byteLength, 0), 0);
  assert.ok(memory < 192 * 1024, file + ' temporary gear memory');
  const tyres = [], meshes = [];
  skeleton.traverse(m => {
    if (!m.userData.lod) return;
    meshes.push(m);
    if (m.material.name === 'tire') tyres.push(m);
  });
  assert.equal(meshes.reduce((n, m) => n + m.geometry.index.count, 0), before, file + ' missing faces');
  assert.equal(tyres.length, 3, file + ' one tyre mesh per axle');
  for (const m of meshes) {
    if (/^(gear|gear_paint|gear_chrome|tire|hub|leg_door)$/.test(m.material.name)) {
      assert.ok(/^(gear_|wheel_)/.test(m.parent.name), file + ' detached ' + m.material.name);
    }
  }
  const rig = makeRig(skeleton), box = new Box3(), centre = new Vector3();
  assert.ok(rig.eye.pilot.distanceTo(full.eye.pilot) < 1e-9);
  for (const [i, c] of rig.contacts.entries()) assert.ok(c.position.distanceTo(full.contacts[i].position) < 1e-9);
  rig.setView('cockpit');
  rig.setView('exterior');
  for (let frame = 0; frame <= 200; frame++) {
    const gear = Math.abs(100 - frame) / 100, load = gear === 1 ? .35 : 0;
    rig.update(1 / 60, { gear, gearCompression: [load, load, load] });
    rig.object.updateMatrixWorld(true);
    for (const m of tyres) {
      const nose = m.parent.name.includes('_nose_');
      assert.ok(m.parent.name.startsWith('wheel_'), file + ' axle detached');
      assert.equal(m.visible, gear !== 0 || (!a320 && !nose));
      box.setFromObject(m, true).getCenter(centre);
      if (gear === 1) {
        const contact = rig.contacts[nose ? 0 : centre.x < 0 ? 1 : 2].position;
        assert.ok(Math.abs(box.min.y - contact.y) < .06, file + ' tyre contact mismatch');
        assert.ok(Math.hypot(centre.x - contact.x, centre.z - contact.z) < .02);
      } else if (gear === 0) {
        assert.ok(box.min.y > (a320 ? -1.8 : -1.75), file + ' gear remains down');
        if (!a320 && !nose) assert.ok(Math.abs(Math.abs(centre.x) - B737_BAY.axle) < .01);
      }
    }
  }
  const standing = tyres.map(m => box.setFromObject(m, true).min.y);
  rig.update(1 / 60, { gear: 1, gearCompression: [.1, .1, .1] });
  rig.object.updateMatrixWorld(true);
  for (const [i, m] of tyres.entries()) assert.ok(box.setFromObject(m, true).min.y < standing[i] - .05);
  console.log('PASS', file, '201 stand-in poses, contacts and eye unchanged,', Math.ceil(memory / 1024), 'KiB');
}

// Inner / outer radius about the axle of a wheel's part. The tyre has to reach
// down to the rim: a gap there shows the runway through the wheel.
function radii(mesh) {
  const pos = mesh.geometry.getAttribute('position'), v = new Vector3();
  let lo = Infinity, hi = 0;
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(v.fromBufferAttribute(pos, i).y, v.z);
    lo = Math.min(lo, r); hi = Math.max(hi, r);
  }
  return { lo, hi };
}

// Lowest point of these meshes in 10 cm steps of the span, between the door's
// inner and outer end. The stowed strut has to lie above its own door.
function undersides(meshes) {
  const low = new Map(), v = new Vector3();
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      const at = Math.round(v.x * 10);
      if (Math.abs(at) >= 23 && Math.abs(at) <= 36) low.set(at, Math.min(low.get(at) ?? Infinity, v.y));
    }
  }
  return low;
}

for (const [id, makeRig] of [['a320neo', airbus], ['b737', boeing]]) {
  for (const variant of ['', '.phone']) {
    const file = id + variant + '.glb', a320 = id === 'a320neo';
    const url = new URL('../../assets/aircraft/' + id + '/' + file, import.meta.url);
    const doc = await io.read(fileURLToPath(url));
    const root = new Group();
    for (const n of doc.getRoot().listScenes()[0].listChildren()) root.add(readNode(n));
    root.updateMatrixWorld();
    const tyres = [], stays = [], cavity = { nose: -Infinity, main: -Infinity };
    root.traverse((m) => {
      if (m.material?.name !== 'tire') return;
      const name = m.parent.name;
      tyres.push({ m, name, staticPosition: m.getWorldPosition(new Vector3()), nose: name.includes('_nose_') });
    });
    assert.equal(tyres.length, 6, file);
    for (const { m, name } of tyres) {
      const hub = m.parent.children.find((c) => c.material?.name === 'hub');
      assert.ok(radii(m).lo <= radii(hub).hi + .001, file + ' ' + name + ' gap between rim and tyre');
    }
    if (a320) for (const side of ['L', 'R']) {
      const stem = 'gear_main_' + side + '_stay_';
      const lo = root.getObjectByName(stem + 'lo'), end = root.getObjectByName(stem + 'end');
      stays.push({ lo, end, offset: lo.worldToLocal(end.getWorldPosition(new Vector3())) });
    }
    const legDoors = [], struts = [];
    if (a320) for (const side of ['L', 'R']) root.getObjectByName('gear_main_' + side).traverse((m) => {
      if (m.material?.name === 'leg_door') legDoors.push(m);
      else if (/^gear(_chrome)?$/.test(m.material?.name)) struts.push(m);
    });
    const rig = makeRig(root);
    root.traverse((m) => {
      if (a320 ? m.parent?.name !== 'gear_wells' : m.material?.name !== 'wheel_well') return;
      const pos = m.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const well = pos.getZ(i) < -10 ? 'nose' : 'main';
        cavity[well] = Math.max(cavity[well], pos.getY(i));
      }
    });
    const point = new Vector3(), box = new Box3();
    const move = (gear, compression = 0) => {
      const v = { gear, gearCompression: [compression, compression, compression] };
      // Let the rest of the rig settle before checking the bay clearance.
      for (let j = 0; j < 7; j++) rig.update(0.1, v);
      rig.object.updateMatrixWorld(true);
    };
    for (let frame = 0; frame <= 200; frame++) {
      const gear = Math.abs(100 - frame) / 100;
      move(gear);
      for (const { lo, end, offset } of stays) {
        const tip = lo.localToWorld(offset.clone());
        assert.ok(tip.distanceTo(end.getWorldPosition(point)) < 0.002, file + ' disconnected stay at ' + gear);
      }
      if (a320 && gear <= 0.18) {
        const door = undersides(legDoors);
        for (const [x, y] of undersides(struts)) {
          if (door.has(x)) assert.ok(y > door.get(x), file + ' strut hangs below its door at ' + gear);
        }
      }
      for (const { m, name, nose } of tyres) {
        const label = file + ' ' + name + ' gear ' + gear;
        box.setFromObject(m, true);
        assert.ok(box.max.y < cavity[nose ? 'nose' : 'main'], label + ' penetrates bay ceiling');
        if (nose) {
          assert.ok(box.min.z > (a320 ? -14.17 : -15.48), label + ' crosses forward lip');
          assert.ok(box.max.x < 0.36 && box.min.x > -0.36, label + ' crosses door hinge');
        }
        assert.equal(m.visible, gear !== 0 || (!a320 && !nose), label + ' wrong visibility');
        if (gear > 0.12) continue;
        if (nose) {
          assert.ok(box.min.y > (a320 ? -1.87 : -1.15), label + ' protrudes through door');
        } else if (a320) {
          assert.ok(box.min.z > -0.11 && box.max.z < 1.72, label + ' outside door length');
          assert.ok(Math.max(Math.abs(box.max.x), Math.abs(box.min.x)) < 2.02, label + ' outside door width');
          assert.ok(Math.min(Math.abs(box.max.x), Math.abs(box.min.x)) > 0.49, label + ' inside hinge');
          assert.ok(box.min.y > -1.79, label + ' protrudes through door');
        } else {
          const outer = name.endsWith('_1'), centre = m.getWorldPosition(point);
          assert.ok(Math.abs(Math.abs(centre.x) - (outer ? B737_BAY.outer : B737_BAY.inner)) < 0.002 && Math.abs(centre.z - 1.7) < 0.002, label + ' off centre');
          assert.ok(box.min.y > -1.75, label + ' hangs below the belly');
          if (!outer) continue;        // it lies deeper in the bay, inboard of the round opening
          const pos = m.geometry.getAttribute('position');
          for (let i = 0; i < pos.count; i++) {
            point.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
            assert.ok(Math.hypot(Math.abs(point.x) - B737_BAY.opening, point.z - 1.7) < 0.60, label + ' exceeds circular well');
          }
        }
      }
    }
    move(1, 0.35);
    for (const t of tyres) assert.ok(t.m.getWorldPosition(point).distanceTo(t.staticPosition) < 0.0001, t.name + ' changed static contact');
    // A runway reset publishes a settled aircraft in a single frame. No
    // previous wheel position may pull the tyres through the ground.
    for (const dt of [0, 1 / 120, 1 / 60, 1 / 30]) {
      move(0);
      rig.update(dt, { gear: 1, onGround: true, gearCompression: [.35, .35, .35] });
      rig.object.updateMatrixWorld(true);
      for (const t of tyres) {
        assert.ok(t.m.visible, file + ' hidden tyre on first runway frame');
        assert.ok(t.m.getWorldPosition(point).distanceTo(t.staticPosition) < .0001, file + ' stale gear after reset');
      }
    }
    console.log('PASS', file, '201 poses, 6 tyres, closed bays, original ground stance');
    await checkStandIn(url, id, variant, makeRig, rig);
  }
}
