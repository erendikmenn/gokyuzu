// Run after generating assets: node tools/assets/test-airliner-gear.mjs
// Exercise the actual joints and Draco-decoded tyre surfaces. A transformed
// axis-aligned box overestimates the rotating tyre by up to sqrt(2).
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { Box3, BufferGeometry, BufferAttribute, Group, Mesh, Vector3 } from 'three';
import { createRig as airbus } from '../../src/aircraft/a320neo/model.js';
import { createRig as boeing } from '../../src/aircraft/b737/model.js';

const ctx = new Proxy({}, { get() { return () => ctx; } });
globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });

// Load the exported hierarchy and only the materials we measure. No GPU.
function readNode(n) {
  const g = new Group();
  g.name = n.getName();
  g.position.fromArray(n.getTranslation());
  g.quaternion.fromArray(n.getRotation());
  g.scale.fromArray(n.getScale());
  for (const p of n.getMesh()?.listPrimitives() || []) {
    const mat = p.getMaterial()?.getName();
    if (!['tire', 'wheel_well', 'gear_bay', 'leg_door'].includes(mat)) continue;
    const pos = p.getAttribute('POSITION');
    const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(pos.getArray(), 3));
    const m = new Mesh(geometry);
    m.material.name = mat;
    g.add(m);
  }
  for (const child of n.listChildren()) g.add(readNode(child));
  return g;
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
    if (a320) for (const side of ['L', 'R']) {
      const stem = 'gear_main_' + side + '_stay_';
      const lo = root.getObjectByName(stem + 'lo'), end = root.getObjectByName(stem + 'end');
      stays.push({ lo, end, offset: lo.worldToLocal(end.getWorldPosition(new Vector3())) });
    }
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
          const centre = m.getWorldPosition(point);
          assert.ok(Math.abs(Math.abs(centre.x) - 1.415) < 0.002 && Math.abs(centre.z - 1.7) < 0.002, label + ' off centre');
          const pos = m.geometry.getAttribute('position');
          for (let i = 0; i < pos.count; i++) {
            point.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
            assert.ok(Math.hypot(Math.abs(point.x) - 1.415, point.z - 1.7) < 0.60, label + ' exceeds circular well');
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
  }
}
